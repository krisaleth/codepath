import { execFile } from 'node:child_process';
import { createReadStream, createWriteStream } from 'node:fs';
import { mkdtemp, readFile, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { promisify } from 'node:util';
import { GetObjectCommand, PutObjectCommand } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import type { DocumentReference, DocumentSnapshot, Timestamp as FirestoreTimestamp, Transaction } from 'firebase-admin/firestore';
import { env } from '../../config/env.js';
import { db, Timestamp } from '../../db/firestore.js';
import { createR2Client } from '../../storage/r2.js';
import { courseVideoCollection } from './course.schema.js';

const ffmpeg = promisify(execFile);
const jobs = db.collection('lesson_video_hls_encodes');
const leaseMs = 35 * 60_000;
const encodingMs = 30 * 60_000;
const maxManifestBytes = 1024 * 1024;
const hlsVersion = 2;
const playlistName = 'video.m3u8';
const initName = 'init.mp4';
const segmentName = /^segment-\d{5,}\.m4s$/;
const mapLine = `#EXT-X-MAP:URI="${initName}"`;
export const videoStorage = env.r2 && { client: createR2Client(env.r2), bucket: env.r2.bucket };
export const maxVideoBytes = 200 * 1024 * 1024;
export const hlsContentType = 'application/vnd.apple.mpegurl';

type EncodeJob = { videoPath: string; runAt: FirestoreTimestamp; failures?: number };
const corsChecks = new Map<string, { until: number; result: Promise<boolean> }>();

export function lessonVideoObjectKey(courseId: string, assetId: string) {
  return `lesson-videos/${courseId}/${assetId}`;
}

function hlsPrefix(courseId: string, assetId: string) {
  return `${lessonVideoObjectKey(courseId, assetId)}/hls-v${hlsVersion}`;
}

function jobRef(video: DocumentReference) {
  return jobs.doc(`${video.parent.parent!.id}_${video.id}`);
}

function initialJob(video: DocumentReference) {
  return { videoPath: video.path, runAt: Timestamp.now() };
}

export function hasHlsVersion(version: unknown) {
  return version === hlsVersion;
}

export function validVideoDuration(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0 && value <= 86_400_000;
}

export async function probeVideoDuration(path: string, contentType: string) {
  const { stdout } = await ffmpeg('ffprobe', [
    '-v', 'error', '-protocol_whitelist', 'file,pipe', '-f', contentType === 'video/mp4' ? 'mov' : 'matroska',
    '-i', path, '-select_streams', 'V:0', '-show_entries', 'format=duration:stream=codec_type', '-of', 'json',
  ], { timeout: 10_000, killSignal: 'SIGKILL', maxBuffer: 8192 });
  const metadata = JSON.parse(stdout) as { format?: { duration?: string }; streams?: { codec_type?: string }[] };
  const durationMs = Math.round(Number(metadata.format?.duration) * 1000);
  return metadata.streams?.some(({ codec_type }) => codec_type === 'video') && validVideoDuration(durationMs) ? durationMs : undefined;
}

function needsEncodingMetadata(video: DocumentSnapshot) {
  return !hasHlsVersion(video.get('hlsVersion')) || !validVideoDuration(video.get('durationMs'));
}

export function scheduleVideoEncode(transaction: Transaction, video: DocumentReference) {
  if (videoStorage) transaction.create(jobRef(video), initialJob(video));
}

export async function queueExistingVideoEncodes(apply: boolean) {
  if (apply && !videoStorage) throw new Error('R2 credentials are required');

  let eligible = 0;
  let queued = 0;
  const videos = db.collectionGroup(courseVideoCollection).select('hlsVersion', 'contentType', 'durationMs');
  const pageSize = 100;
  let page = await videos.limit(pageSize).get();
  while (!page.empty) {
    for (const video of page.docs) {
      const type = video.get('contentType');
      if (!needsEncodingMetadata(video) || (type !== 'video/mp4' && type !== 'video/webm')) continue;
      eligible++;
      if (!apply) continue;
      const job = jobRef(video.ref);
      const added = await db.runTransaction(async (transaction) => {
        const [asset, existing] = await transaction.getAll(video.ref, job);
        if (!asset.exists || !needsEncodingMetadata(asset) || existing.exists) return false;
        transaction.create(job, initialJob(video.ref));
        return true;
      });
      if (added) queued++;
    }
    if (page.size < pageSize) break;
    page = await videos.startAfter(page.docs[page.size - 1]).limit(pageSize).get();
  }
  return { eligible, queued };
}

function playlistLines(content: string) {
  const lines = content.split('\n');
  if (lines[0] !== '#EXTM3U' || !lines.includes('#EXT-X-ENDLIST') || !lines.includes(mapLine) ||
      !lines.some((line) => segmentName.test(line)) ||
      lines.some((line) => line && !line.startsWith('#') && !segmentName.test(line))) {
    throw new Error('Invalid HLS playlist');
  }
  return lines;
}

async function signedHlsObject(key: string, expiresIn: number) {
  if (!videoStorage) throw new Error('R2 disabled');
  return getSignedUrl(videoStorage.client, new GetObjectCommand({ Bucket: videoStorage.bucket, Key: key }), { expiresIn });
}

export async function canReadHlsFromR2(courseId: string, assetId: string, origin: string) {
  if (!env.corsOrigins.includes(origin)) return false;
  const cached = corsChecks.get(origin);
  if (cached && Date.now() < cached.until) return cached.result;

  const check = { until: Date.now() + 30_000, result: Promise.resolve(false) };
  check.result = (async () => {
    const url = await signedHlsObject(`${hlsPrefix(courseId, assetId)}/${initName}`, 30);
    const response = await fetch(url, { headers: { Origin: origin, Range: 'bytes=0-0' },
      redirect: 'error', signal: AbortSignal.timeout(2_000) });
    await response.body?.cancel();
    const allowedOrigin = response.headers.get('Access-Control-Allow-Origin');
    const allowed = response.status === 206 && (allowedOrigin === origin || allowedOrigin === '*');
    if (allowed) check.until = Date.now() + 300_000;
    return allowed;
  })().catch(() => false);
  corsChecks.set(origin, check);
  return check.result;
}

async function readStoredHlsPlaylist(prefix: string, signal: AbortSignal) {
  if (!videoStorage) throw new Error('R2 disabled');
  const { client, bucket } = videoStorage;
  const { Body, ContentLength } = await client.send(
    new GetObjectCommand({ Bucket: bucket, Key: `${prefix}/${playlistName}` }), { abortSignal: signal },
  );
  if (!Body || !ContentLength || ContentLength > maxManifestBytes) {
    (Body as Readable | undefined)?.destroy();
    throw new Error('Invalid HLS playlist size');
  }
  return playlistLines(await Body.transformToString());
}

function hlsDuration(lines: string[]) {
  const seconds = lines.reduce((total, line) => {
    const entry = /^#EXTINF:(\d+(?:\.\d+)?),/.exec(line);
    return total + (entry ? Number(entry[1]) : 0);
  }, 0);
  const durationMs = Math.round(seconds * 1000);
  if (!validVideoDuration(durationMs)) throw new Error('Invalid HLS duration');
  return durationMs;
}

export async function readSignedHlsPlaylist(courseId: string, assetId: string, expiresIn: number) {
  const prefix = hlsPrefix(courseId, assetId);
  const lines = await readStoredHlsPlaylist(prefix, AbortSignal.timeout(5_000));
  const signed = await Promise.all(lines.map(async (line) => {
    if (line === mapLine) return `#EXT-X-MAP:URI="${await signedHlsObject(`${prefix}/${initName}`, expiresIn)}"`;
    if (segmentName.test(line)) return signedHlsObject(`${prefix}/${line}`, expiresIn);
    return line;
  }));
  return signed.join('\n');
}

export function startVideoEncodes() {
  if (!videoStorage) return;
  const { client, bucket } = videoStorage;
  const shutdown = new AbortController();
  let running: Promise<void> | undefined;

  async function encode(videoRef: DocumentReference, contentType: string, signal: AbortSignal) {
    const courseId = videoRef.parent.parent!.id;
    const prefix = hlsPrefix(courseId, videoRef.id);
    const folder = await mkdtemp(join(tmpdir(), 'codepath-hls-'));
    try {
      const source = join(folder, 'source');
      const { Body, ContentLength } = await client.send(
        new GetObjectCommand({ Bucket: bucket, Key: lessonVideoObjectKey(courseId, videoRef.id) }), { abortSignal: signal },
      );
      if (!Body || !ContentLength || ContentLength > maxVideoBytes) {
        (Body as Readable | undefined)?.destroy();
        throw new Error('Invalid R2 source');
      }
      await pipeline(Body as Readable, createWriteStream(source, { mode: 0o600 }), { signal });

      await ffmpeg('ffmpeg', [
        '-nostdin', '-hide_banner', '-loglevel', 'error', '-protocol_whitelist', 'file,pipe',
        '-threads', '2', '-f', contentType === 'video/mp4' ? 'mov' : 'matroska', '-i', source,
        '-map', '0:V:0', '-map', '0:a:0?', '-map_metadata', '-1', '-map_chapters', '-1', '-filter_threads', '1',
        '-vf', "scale=w='min(1280,iw)':h='min(720,ih)':force_original_aspect_ratio=decrease:force_divisible_by=2,setsar=1",
        '-c:v', 'libx264', '-threads', '2', '-preset', 'veryfast', '-crf', '24', '-maxrate', '1800k', '-bufsize', '3600k',
        '-pix_fmt', 'yuv420p', '-force_key_frames', 'expr:gte(t,n_forced*6)', '-sc_threshold', '0',
        '-c:a', 'aac', '-b:a', '96k', '-ac', '2',
        '-f', 'hls', '-hls_time', '6', '-hls_playlist_type', 'vod', '-hls_segment_type', 'fmp4',
        '-hls_flags', 'independent_segments', '-hls_fmp4_init_filename', initName,
        '-hls_segment_filename', 'segment-%05d.m4s', playlistName,
      ], { cwd: folder, signal, killSignal: 'SIGKILL', maxBuffer: 16_384 });

      const playlist = await readFile(join(folder, playlistName));
      if (playlist.byteLength > maxManifestBytes) throw new Error('HLS playlist is too large');
      const lines = playlistLines(playlist.toString());
      const durationMs = hlsDuration(lines);
      const segments = [initName, ...lines.filter((line) => segmentName.test(line))];
      let size = playlist.byteLength;
      for (let start = 0; start < segments.length; start += 4) {
        const results = await Promise.allSettled(segments.slice(start, start + 4).map(async (name) => {
          const path = join(folder, name);
          const { size } = await stat(path);
          const body = createReadStream(path);
          try {
            await client.send(new PutObjectCommand({ Bucket: bucket, Key: `${prefix}/${name}`,
              Body: body, ContentType: 'video/mp4', ContentLength: size, StorageClass: 'STANDARD' }), { abortSignal: signal });
          } finally {
            body.destroy();
          }
          return size;
        }));
        for (const result of results) {
          if (result.status === 'rejected') throw result.reason;
          size += result.value;
        }
      }
      await client.send(new PutObjectCommand({ Bucket: bucket, Key: `${prefix}/${playlistName}`,
        Body: playlist, ContentType: hlsContentType, StorageClass: 'STANDARD' }), { abortSignal: signal });
      return { hlsSize: size, durationMs };
    } finally {
      await rm(folder, { recursive: true, force: true });
    }
  }

  async function processNext() {
    const ready = await jobs.orderBy('runAt').endAt(Timestamp.now()).limit(1).get();
    const ref = ready.docs[0]?.ref;
    if (!ref || shutdown.signal.aborted) return;
    const job = await db.runTransaction(async (transaction) => {
      const data = (await transaction.get(ref)).data() as EncodeJob | undefined;
      const now = Date.now();
      if (!data || data.runAt.toMillis() > now) return;
      transaction.update(ref, { runAt: Timestamp.fromMillis(now + leaseMs) });
      return data;
    });
    if (!job) return;

    const videoRef = db.doc(job.videoPath);
    const signal = AbortSignal.any([AbortSignal.timeout(encodingMs), shutdown.signal]);
    try {
      const video = await videoRef.get();
      const type = video.get('contentType');
      if (!video.exists || !needsEncodingMetadata(video) || (type !== 'video/mp4' && type !== 'video/webm')) {
        await ref.delete();
        return;
      }
      const prefix = hlsPrefix(videoRef.parent.parent!.id, videoRef.id);
      const metadata = hasHlsVersion(video.get('hlsVersion'))
        ? { durationMs: hlsDuration(await readStoredHlsPlaylist(prefix, AbortSignal.any([AbortSignal.timeout(5_000), signal]))) }
        : await encode(videoRef, type, signal);
      const originalDuration = video.get('durationMs');
      const batch = db.batch();
      batch.update(videoRef, { hlsVersion, ...metadata, durationMs: validVideoDuration(originalDuration) ? originalDuration : metadata.durationMs });
      batch.delete(ref);
      await batch.commit();
      console.info('[video] Video metadata ready', { assetId: videoRef.id, ...metadata });
    } catch {
      const failures = (job.failures ?? 0) + 1;
      if (shutdown.signal.aborted) await ref.update({ runAt: Timestamp.now() });
      else if (failures < 3) await ref.update({ failures, runAt: Timestamp.fromMillis(Date.now() + 60_000 * failures) });
      else await ref.delete();
      console.error('[video] HLS encoding interrupted or failed', { assetId: videoRef.id, failures });
    }
  }

  function check() {
    running ??= processNext().catch(() => console.error('[video] HLS queue unavailable'))
      .finally(() => { running = undefined; });
  }
  check();
  const timer = setInterval(check, env.SCHEDULER_INTERVAL_SECONDS * 1000).unref();
  return async () => {
    clearInterval(timer);
    shutdown.abort();
    await running;
  };
}
