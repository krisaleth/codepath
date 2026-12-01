import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import { createReadStream, createWriteStream } from 'node:fs';
import { mkdtemp, open, rmdir, unlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { DeleteObjectCommand, GetObjectCommand, HeadObjectCommand, PutObjectCommand } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import type { Request, Response } from 'express';
import { env } from '../../config/env.js';
import { db, Timestamp } from '../../db/firestore.js';
import { AppError } from '../../errors/AppError.js';
import type { UserResponse } from '../../types/auth.types.js';
import { learningAccess, learningLesson } from '../learning/learning-access.js';
import { courseVideoCollection } from './course.schema.js';
import { courses, readOwnedCourse, requireEditable } from './course.service.js';
import { canReadHlsFromR2, hasHlsVersion, hlsContentType, lessonVideoObjectKey, maxVideoBytes, probeVideoDuration, readSignedHlsPlaylist,
  scheduleVideoEncode, videoStorage as storage } from './lesson-hls.js';

const playbackSeconds = 15 * 60;
const hlsPlaybackSeconds = 60 * 60;
let activeUploads = 0;

function storageUnavailable() {
  return new AppError(503, 'LESSON_VIDEOS_UNAVAILABLE', 'Kho video hiện không khả dụng. Vui lòng thử lại.');
}

function videoNotFound() {
  return new AppError(404, 'LESSON_VIDEO_NOT_FOUND', 'Không tìm thấy video bài học.');
}

function validVideoHeader(bytes: Buffer, type: string) {
  if (type === 'video/mp4') return bytes.length >= 16 && bytes.toString('ascii', 4, 8) === 'ftyp';
  return bytes.length >= 12 && bytes.readUInt32BE(0) === 0x1a45dfa3 && bytes.includes(Buffer.from([0x42, 0x82, 0x84, 0x77, 0x65, 0x62, 0x6d]));
}

export async function uploadLessonVideo(req: Request, owner: string, courseId: string, name: string) {
  const courseRef = courses.doc(courseId);
  requireEditable(readOwnedCourse(await courseRef.get(), owner));

  const contentType = req.get('Content-Type');
  if ((contentType !== 'video/mp4' && contentType !== 'video/webm') ||
      (req.get('Content-Encoding') && req.get('Content-Encoding') !== 'identity')) {
    throw new AppError(415, 'INVALID_LESSON_VIDEO', 'Chọn tệp video MP4 hoặc WebM.');
  }
  const contentLength = Number(req.get('Content-Length'));
  if (!Number.isSafeInteger(contentLength) || contentLength <= 0) {
    throw new AppError(400, 'INVALID_LESSON_VIDEO', 'Tệp video trống hoặc thiếu kích thước.');
  }
  if (contentLength > maxVideoBytes) throw new AppError(413, 'VIDEO_TOO_LARGE', 'Video tối đa 200 MiB.');
  if (!storage) throw storageUnavailable();
  if (activeUploads >= 3) throw new AppError(429, 'VIDEO_UPLOAD_BUSY', 'Đang có nhiều video tải lên. Vui lòng thử lại.');

  activeUploads++;
  let folder: string | undefined;
  let file: string | undefined;
  const id = randomUUID();
  const videoRef = courseRef.collection(courseVideoCollection).doc(id);
  const target = { Bucket: storage.bucket, Key: lessonVideoObjectKey(courseId, id) };
  let attemptedPut = false;
  try {
    folder = await mkdtemp(join(tmpdir(), 'codepath-video-'));
    file = join(folder, 'video');
    await pipeline(req, createWriteStream(file, { mode: 0o600 }));
    const descriptor = await open(file);
    try {
      const header = Buffer.alloc(4096);
      const { bytesRead } = await descriptor.read(header, 0, header.length, 0);
      if (!validVideoHeader(header.subarray(0, bytesRead), contentType)) {
        throw new AppError(415, 'INVALID_LESSON_VIDEO', 'Tệp không đúng định dạng video MP4 hoặc WebM.');
      }
    } finally {
      await descriptor.close();
    }

    const durationMs = await probeVideoDuration(file, contentType).catch(() => undefined);
    const body = createReadStream(file);
    attemptedPut = true;
    try {
      await storage.client.send(new PutObjectCommand({ ...target, Body: body, ContentType: contentType,
        ContentLength: contentLength, StorageClass: 'STANDARD' }), { abortSignal: AbortSignal.timeout(300_000) });
    } catch {
      throw storageUnavailable();
    } finally {
      body.destroy();
    }
    await db.runTransaction(async (transaction) => {
      requireEditable(readOwnedCourse(await transaction.get(courseRef), owner));
      transaction.create(videoRef, { name, contentType, size: contentLength, createdAt: Timestamp.now(),
        ...(durationMs === undefined ? {} : { durationMs }) });
      scheduleVideoEncode(transaction, videoRef);
    });
    return { id, name };
  } catch (error) {
    if (attemptedPut) {
      try {
        if (!(await videoRef.get()).exists) {
          await storage.client.send(new DeleteObjectCommand(target), { abortSignal: AbortSignal.timeout(10_000) });
        }
      } catch {
        console.error('Could not clean up incomplete lesson video', { courseId, assetId: id });
      }
    }
    throw error;
  } finally {
    activeUploads--;
    if (file) await unlink(file).catch(() => {});
    if (folder) await rmdir(folder).catch(() => {});
  }
}

export async function getVideoPlayback(courseId: string, assetId: string, lessonId: string | undefined, user?: UserResponse,
  preferOriginal = false, browserOrigin?: string) {
  const { contentType, hlsVersion } = await db.runTransaction(async (transaction) => {
    const access = await learningAccess(transaction, courseId, user);
    if (!access.privileged) {
      if (!lessonId) throw videoNotFound();
      const { data } = await learningLesson(transaction, access, lessonId);
      if (data.type !== 'VIDEO' || data.videoAsset?.id !== assetId) throw videoNotFound();
    }
    const video = await transaction.get(access.ref.collection(courseVideoCollection).doc(assetId));
    const type = video.get('contentType') as unknown;
    if (type !== 'video/mp4' && type !== 'video/webm') throw videoNotFound();
    return { contentType: type, hlsVersion: video.get('hlsVersion') };
  }, { readOnly: true });

  if (storage && hasHlsVersion(hlsVersion) && !preferOriginal &&
      (!browserOrigin || await canReadHlsFromR2(courseId, assetId, browserOrigin))) {
    const expiresAt = Date.now() + hlsPlaybackSeconds * 1000;
    const claims = `${expiresAt}.hls`;
    const ticket = `${claims}.${playbackSignature(courseId, assetId, claims).toString('hex')}`;
    const url = `/api/v1/courses/${courseId}/lesson-videos/${assetId}/hls.m3u8?ticket=${ticket}`;
    return { url, expiresAt, contentType: hlsContentType };
  }
  const expiresAt = Date.now() + playbackSeconds * 1000;
  const url = await signVideoUrl(courseId, assetId, playbackSeconds);
  return { url, expiresAt, contentType };
}

async function signVideoUrl(courseId: string, assetId: string, expiresIn: number, headersOnly = false) {
  if (!storage) throw storageUnavailable();
  const target = { Bucket: storage.bucket, Key: lessonVideoObjectKey(courseId, assetId) };
  const options = { expiresIn };
  try {
    return headersOnly
      ? await getSignedUrl(storage.client, new HeadObjectCommand(target), options)
      : await getSignedUrl(storage.client, new GetObjectCommand(target), options);
  } catch {
    throw storageUnavailable();
  }
}

function playbackSignature(courseId: string, assetId: string, ticket: string) {
  return createHmac('sha256', env.JWT_ACCESS_SECRET)
    .update(`codepath-lesson-stream\0${courseId}\0${assetId}\0${ticket}`).digest();
}

export async function sendLessonHls(req: Request, res: Response, courseId: string, assetId: string) {
  const ticket = typeof req.query.ticket === 'string' ? req.query.ticket : '';
  const claims = /^(\d{13}\.hls)\.([a-f0-9]{64})$/.exec(ticket);
  const expiresIn = claims ? Math.floor((Number(claims[1].slice(0, 13)) - Date.now()) / 1000) : 0;
  if (!claims || expiresIn < 1 ||
      !timingSafeEqual(playbackSignature(courseId, assetId, claims[1]), Buffer.from(claims[2], 'hex'))) {
    throw videoNotFound();
  }
  let playlist: string;
  try {
    playlist = await readSignedHlsPlaylist(courseId, assetId, expiresIn);
  } catch {
    throw storageUnavailable();
  }
  res.type(hlsContentType).send(playlist);
}

export async function redirectLessonVideo(req: Request, res: Response, courseId: string, assetId: string) {
  const ticket = typeof req.query.ticket === 'string' ? req.query.ticket : '';
  const claims = /^(\d{13})\.(?:mp4|webm)\.\d{1,9}\.([a-f0-9]{64})$/.exec(ticket);
  const expiresIn = claims ? Math.floor((Number(claims[1]) - Date.now()) / 1000) : 0;
  if (!claims || expiresIn < 1 ||
      !timingSafeEqual(playbackSignature(courseId, assetId, ticket.slice(0, -65)), Buffer.from(claims[2], 'hex'))) {
    throw videoNotFound();
  }
  const url = await signVideoUrl(courseId, assetId, expiresIn, req.method === 'HEAD');
  res.status(307).location(url).end();
}
