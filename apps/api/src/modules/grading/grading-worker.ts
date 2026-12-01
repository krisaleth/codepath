import { Worker, createNodeRedisClient } from 'bullmq';
import type { DocumentReference, Timestamp as FirestoreTimestamp } from 'firebase-admin/firestore';
import { env } from '../../config/env.js';
import { db, FieldValue, Timestamp } from '../../db/firestore.js';
import { courseProgress, enrollmentKey } from '../learning/learning-access.js';
import type { CourseProgress } from '../learning/learning-access.js';
import { gradeAssessmentItem } from '../learning/assessment-attempts.js';
import { gradeCode, internalGrade } from './grade-code.js';
import { closeGradingQueue, enqueueGrading, gradingEnabled, gradingRedis, queueName, queuePrefix, reportGradingConnectionError } from './queue.js';
import type { GradingJob } from './queue.js';
import { queuedDeadline, snapshotRef, submissions } from './submissions.js';
import type { Grade, GradingSnapshot, Submission } from './submissions.js';

function completed(grade: Grade, now: FirestoreTimestamp, startedAt?: Submission['startedAt']) {
  return { ...grade, status: 'COMPLETED', finishedAt: now, recoverAt: FieldValue.delete(),
    ...(startedAt ? { gradingDurationMs: Math.max(0, now.toMillis() - startedAt.toMillis()) } : {}) };
}

async function gradeSubmission({ key, attempt }: GradingJob) {
  const ref = submissions.doc(key);
  const work = await db.runTransaction(async (transaction) => {
    const data = (await transaction.get(ref)).data() as Submission | undefined;
    if (data?.status !== 'QUEUED' || data.queueAttempt !== attempt) return;
    const snapshot = (await transaction.get(snapshotRef(ref))).data() as GradingSnapshot | undefined;
    const now = Date.now();
    const deadline = now + env.GRADING_RUNNING_TIMEOUT_SECONDS * 1000;
    transaction.update(ref, { status: 'RUNNING', startedAt: Timestamp.fromMillis(now), recoverAt: Timestamp.fromMillis(deadline) });
    return { data, snapshot, deadline };
  });
  if (!work) return;

  const { data, deadline, snapshot } = work;
  const grade = snapshot?.testCases.length ? await gradeCode(data.language, data.code, snapshot, deadline) : internalGrade;
  const result = await db.runTransaction(async (transaction) => {
    const current = (await transaction.get(ref)).data() as Submission | undefined;
    if (current?.status !== 'RUNNING' || current.queueAttempt !== attempt) return;
    const now = Timestamp.now();
    const final = now.toMillis() >= deadline ? internalGrade : grade;
    if (data.assessment) await gradeAssessmentItem(transaction, data, final);
    else if (final.score !== null) {
      const progressRef = courseProgress.doc(enrollmentKey(data.userId, data.courseId));
      const progress = (await transaction.get(progressRef)).get('lessons') as CourseProgress | undefined ?? {};
      const previous = progress[data.lessonId] ?? {};
      const bestCodingScore = Math.max(previous.bestCodingScore ?? 0, final.score);
      const completedAt = previous.completedAt ?? (final.verdict === 'ACCEPTED' ? now : undefined);
      progress[data.lessonId] = { ...previous, bestCodingScore, ...(completedAt ? { completedAt } : {}) };
      transaction.set(progressRef, { userId: data.userId, courseId: data.courseId, lessons: progress });
    }
    const fields = completed(final, now, current.startedAt);
    transaction.update(ref, fields);
    return { submissionId: data.id, verdict: final.verdict, durationMs: fields.gradingDurationMs };
  });
  if (result) console.info('[grading] Submission completed', result);
}

async function recoverSubmission(ref: DocumentReference) {
  const recovery = await db.runTransaction(async (transaction) => {
    const data = (await transaction.get(ref)).data() as Submission | undefined;
    const now = Timestamp.now();
    if (!data?.recoverAt || data.recoverAt.toMillis() > now.toMillis()) return;
    const requeueCount = data.requeueCount ?? data.queueAttempt;
    if (data.status === 'RUNNING' || (data.status === 'QUEUED' && requeueCount >= env.GRADING_MAX_REQUEUE)) {
      if (data.assessment) await gradeAssessmentItem(transaction, data, internalGrade);
      transaction.update(ref, completed(internalGrade, now, data.startedAt));
      return { action: 'fail' as const, submissionId: data.id };
    }
    if (data.status === 'QUEUED') {
      const attempt = data.queueAttempt + 1;
      transaction.update(ref, { queueAttempt: attempt, requeueCount: requeueCount + 1, recoverAt: queuedDeadline(now.toMillis()) });
      return { action: 'retry' as const, attempt };
    }
  });
  if (recovery?.action === 'retry') await enqueueGrading({ key: ref.id, attempt: recovery.attempt });
  if (recovery?.action === 'fail') console.info('[grading] Submission expired', { submissionId: recovery.submissionId });
}

export async function recoverGrading() {
  const overdue = await submissions.where('recoverAt', '<=', Timestamp.now()).orderBy('recoverAt').select().limit(25).get();
  const recovered = await Promise.allSettled(overdue.docs.map(({ ref }) => recoverSubmission(ref)));
  if (recovered.some(({ status }) => status === 'rejected')) console.error('[grading] Could not recover some submissions');
}

export function startGradingWorker() {
  if (!gradingEnabled) return;
  const redis = gradingRedis(false);
  const worker = new Worker<GradingJob>(queueName, async (job) => gradeSubmission(job.data), {
    prefix: queuePrefix, connection: createNodeRedisClient(redis), concurrency: env.GRADING_CONCURRENCY,
  });
  worker.on('error', reportGradingConnectionError);
  worker.on('failed', (job) => console.error('[grading] Job failed', { jobId: job?.id }));
  let recovering: Promise<void> | undefined;
  function recover() {
    recovering ??= recoverGrading().catch(() => {
      console.error('[grading] Recovery scan unavailable');
    }).finally(() => { recovering = undefined; });
  }
  recover();
  const timer = setInterval(recover, env.SCHEDULER_INTERVAL_SECONDS * 1000).unref();
  return async () => {
    clearInterval(timer);
    try {
      await worker.close();
    } finally {
      if (redis.isOpen) redis.destroy();
      await recovering;
      await closeGradingQueue();
    }
  };
}
