import { createHmac, timingSafeEqual } from 'node:crypto';
import type { Transaction } from 'firebase-admin/firestore';
import { z } from 'zod';
import { db, Timestamp } from '../../db/firestore.js';
import { AppError } from '../../errors/AppError.js';
import { env } from '../../config/env.js';
import type { UserResponse } from '../../types/auth.types.js';
import { courseVideoCollection } from '../instructor/course.schema.js';
import { validVideoDuration } from '../instructor/lesson-hls.js';
import { courseProgress, enrollmentKey, learningAccess, learningLesson, requireEnrollment, summarizeProgress } from './learning-access.js';
import type { CourseProgress } from './learning-access.js';

const maxRanges = 512;
const heartbeatWindowMs = 15_000;
const watchSessionMs = 24 * 60 * 60_000;
export const videoWatchClock = { now: () => Math.trunc(performance.timeOrigin + performance.now()) };
const milliseconds = z.number().int().min(0).max(24 * 60 * 60 * 1000);
const range = z.object({ startMs: milliseconds, endMs: milliseconds }).refine(({ startMs, endMs }) => endMs > startMs);
export const videoProgressInput = z.object({
  revision: z.string().regex(/^\d+:\d+$/).max(30),
  watchToken: z.string().regex(/^\d{13}\.[a-f0-9]{64}$/),
  durationMs: milliseconds.min(1),
  positionMs: milliseconds,
  ranges: z.array(range).min(1).max(maxRanges),
}).strict().refine(({ durationMs, positionMs, ranges }) =>
  positionMs <= durationMs && ranges.every(({ endMs }) => endMs <= durationMs), 'Tiến độ vượt quá thời lượng video.');

type Range = z.infer<typeof range>;
type WatchState = { assetId: string; durationMs: number; positionMs: number; watchedMs: number; ranges: Range[]; recordedAtMs: number; creditMs: number };

function watchSignature(userId: string, courseId: string, lessonId: string, assetId: string, issuedAt: number) {
  return createHmac('sha256', env.JWT_ACCESS_SECRET)
    .update(JSON.stringify(['codepath-watch', userId, courseId, lessonId, assetId, issuedAt])).digest();
}

export function issueWatchToken(userId: string, courseId: string, lessonId: string, assetId: string) {
  const issuedAt = videoWatchClock.now();
  return `${issuedAt}.${watchSignature(userId, courseId, lessonId, assetId, issuedAt).toString('hex')}`;
}

function watchStarted(token: string, userId: string, courseId: string, lessonId: string, assetId: string, now: number) {
  const [timestamp, signature] = token.split('.');
  const issuedAt = Number(timestamp);
  const actual = Buffer.from(signature, 'hex');
  const expected = watchSignature(userId, courseId, lessonId, assetId, issuedAt);
  if (issuedAt > now || now - issuedAt >= watchSessionMs || !timingSafeEqual(actual, expected)) {
    throw new AppError(403, 'VIDEO_WATCH_EXPIRED', 'Hãy mở lại bài học để tiếp tục ghi nhận tiến độ video.');
  }
  return issuedAt;
}

const videoRef = (userId: string, courseId: string, lessonId: string) =>
  courseProgress.doc(enrollmentKey(userId, courseId)).collection('videos').doc(lessonId);

function summarizeVideo({ watchedMs, durationMs, positionMs }: WatchState) {
  return { percent: Math.floor(watchedMs * 100 / durationMs), positionMs };
}

function unionRanges(ranges: Range[], durationMs: number) {
  const merged: Range[] = [];
  for (const { startMs, endMs } of ranges.sort((a, b) => a.startMs - b.startMs)) {
    if (startMs >= durationMs) break;
    const end = Math.min(endMs, durationMs);
    const last = merged.at(-1);
    if (last && startMs <= last.endMs) last.endMs = Math.max(last.endMs, end);
    else merged.push({ startMs, endMs: end });
  }
  // Bound storage even if a viewer repeatedly skips to small disjoint parts of a video.
  return merged.length <= maxRanges ? merged :
    merged.sort((a, b) => (b.endMs - b.startMs) - (a.endMs - a.startMs)).slice(0, maxRanges);
}

function creditRanges(existing: Range[], incoming: Range[], durationMs: number, creditMs: number) {
  const watched = unionRanges([...existing], durationMs);
  const additions: Range[] = [];
  let coveredIndex = 0;
  function credit(startMs: number, endMs: number) {
    const length = Math.min(creditMs, endMs - startMs);
    if (length <= 0) return;
    additions.push({ startMs, endMs: startMs + length });
    creditMs -= length;
  }
  for (const range of unionRanges([...incoming], durationMs)) {
    let cursor = range.startMs;
    while (creditMs > 0 && coveredIndex < watched.length && watched[coveredIndex].startMs < range.endMs) {
      const covered = watched[coveredIndex];
      credit(cursor, covered.startMs);
      cursor = Math.max(cursor, covered.endMs);
      if (cursor >= range.endMs) break;
      coveredIndex++;
    }
    credit(cursor, range.endMs);
    if (creditMs <= 0) break;
  }
  return { ranges: unionRanges([...watched, ...additions], durationMs), creditMs };
}

async function currentWatch(transaction: Transaction, userId: string, courseId: string, lessonId: string, assetId: string) {
  const saved = (await transaction.get(videoRef(userId, courseId, lessonId))).data() as WatchState | undefined;
  return saved?.assetId === assetId && Number.isFinite(saved.recordedAtMs) ? saved : undefined;
}

export async function readVideoProgress(transaction: Transaction, userId: string, courseId: string, lessonId: string, assetId: string) {
  const state = await currentWatch(transaction, userId, courseId, lessonId, assetId);
  return state ? summarizeVideo(state) : null;
}

export async function saveVideoProgress(user: UserResponse, courseId: string, lessonId: string, input: z.infer<typeof videoProgressInput>) {
  return db.runTransaction(async (transaction) => {
    const access = await learningAccess(transaction, courseId, user);
    requireEnrollment(access);
    const { data, revision } = await learningLesson(transaction, access, lessonId);
    if (data.type !== 'VIDEO' || !data.videoAsset) {
      throw new AppError(422, 'VIDEO_PROGRESS_UNAVAILABLE', 'Chỉ video phát trong CodePath được theo dõi tự động.');
    }
    if (input.revision !== revision) {
      throw new AppError(409, 'VIDEO_UPDATED', 'Video vừa thay đổi. Hãy tải lại bài học.');
    }
    const assetId = data.videoAsset.id;
    const now = videoWatchClock.now();
    const startedAt = watchStarted(input.watchToken, user.id, courseId, lessonId, assetId, now);
    const durationMs = (await transaction.get(access.ref.collection(courseVideoCollection).doc(assetId))).get('durationMs');
    if (!validVideoDuration(durationMs)) {
      throw new AppError(409, 'VIDEO_METADATA_PENDING', 'Máy chủ đang xác nhận thời lượng video. Tiến độ sẽ được ghi khi có thời lượng.');
    }
    const previous = await currentWatch(transaction, user.id, courseId, lessonId, assetId);
    if (Math.abs(durationMs - input.durationMs) > 1000) {
      throw new AppError(422, 'VIDEO_DURATION_CHANGED', 'Thời lượng video không khớp. Hãy tải lại bài học.');
    }
    const sameSession = previous && previous.recordedAtMs >= startedAt;
    const elapsed = Math.max(0, now - Math.max(startedAt, previous?.recordedAtMs ?? 0));
    const available = Math.min(heartbeatWindowMs, elapsed + (sameSession ? previous.creditMs : 0));
    const { ranges, creditMs } = creditRanges(previous?.ranges ?? [], input.ranges, durationMs, available);
    const watchedMs = ranges.reduce((total, { startMs, endMs }) => total + endMs - startMs, 0);
    const lastWatched = ranges.reduce((last, { endMs }) => Math.max(last, endMs), 0);
    const state: WatchState = { assetId, durationMs, positionMs: Math.min(input.positionMs, lastWatched), watchedMs, ranges,
      recordedAtMs: Math.max(now, previous?.recordedAtMs ?? 0), creditMs };
    const ref = courseProgress.doc(enrollmentKey(user.id, courseId));
    const progress = (await transaction.get(ref)).get('lessons') as CourseProgress | undefined ?? {};
    if (watchedMs * 100 >= durationMs * 90 && !progress[lessonId]?.completedAt) {
      progress[lessonId] = { ...progress[lessonId], completedAt: Timestamp.now() };
      transaction.set(ref, { courseId, userId: user.id, lessons: progress });
    }
    transaction.set(videoRef(user.id, courseId, lessonId), state);
    return { video: summarizeVideo(state), progress: summarizeProgress(access.course, progress) };
  });
}
