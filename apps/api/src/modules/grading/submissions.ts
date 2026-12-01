import { createHash } from 'node:crypto';
import type { DocumentReference, DocumentSnapshot, Timestamp as FirestoreTimestamp } from 'firebase-admin/firestore';
import { z } from 'zod';
import { env } from '../../config/env.js';
import { db, Timestamp } from '../../db/firestore.js';
import { AppError } from '../../errors/AppError.js';
import type { UserResponse } from '../../types/auth.types.js';
import { documentIdSchema } from '../instructor/course.schema.js';
import type { CodingLesson } from '../instructor/reference-proof.js';
import { courses, readCourse } from '../instructor/course.service.js';
import { courseProgress, enrollmentKey, learningAccess, learningLesson, requireEnrollment, summarizeProgress } from '../learning/learning-access.js';
import type { CourseProgress } from '../learning/learning-access.js';
import { runtimeMinimumMemory } from '@codepath/sandbox-runner';
import { languageIdSchema } from '../catalog/catalog.config.js';
import type { LanguageId } from '../catalog/catalog.config.js';
import { runtimeForLanguage, withLanguageDetails } from '../catalog/catalog.service.js';
import { codeSource } from '../sandbox/code-sandbox.js';
import { enqueueGrading, gradingEnabled } from './queue.js';

export const submissions = db.collection('submissions');
export type TestCase = CodingLesson['testCases'][number];
export type GradingSnapshot = Pick<CodingLesson, 'testCases' | 'timeLimitMs' | 'memoryLimitMb'>;
export type TestOutcome = {
  passed: boolean;
  stdout?: string;
  stderr?: string;
  outputTruncated?: boolean;
};
export type Verdict = 'ACCEPTED' | 'PARTIAL' | 'WRONG_ANSWER' | 'COMPILE_ERROR' | 'RUNTIME_ERROR'
  | 'TIME_LIMIT_EXCEEDED' | 'MEMORY_LIMIT_EXCEEDED' | 'OUTPUT_LIMIT_EXCEEDED' | 'INTERNAL_ERROR';
export interface Grade {
  verdict: Verdict;
  score: number | null;
  tests: TestOutcome[];
}
export interface Submission {
  id: string;
  userId: string;
  courseId: string;
  lessonId: string;
  revision: string;
  language: LanguageId;
  code: string;
  historyKey?: string;
  assessment?: { attemptId: string; itemId: string };
  status: 'QUEUED' | 'RUNNING' | 'COMPLETED';
  queueAttempt: number;
  requeueCount?: number;
  recoverAt?: FirestoreTimestamp;
  createdAt: FirestoreTimestamp;
  startedAt?: FirestoreTimestamp;
  finishedAt?: FirestoreTimestamp;
  gradingDurationMs?: number;
  verdict: Verdict | null;
  score: number | null;
  maxScore: number;
  tests?: TestOutcome[];
}

export const submissionInput = z.object({
  submissionId: documentIdSchema,
  language: languageIdSchema,
  revision: z.string().regex(/^\d+:\d+$/).max(30),
  code: codeSource.refine((value) => Boolean(value.trim()), 'Hãy nhập mã trước khi nộp.'),
}).strict();

export const submissionFilters = z.object({
  limit: z.coerce.number().int().min(1).max(50).default(10),
  after: documentIdSchema.optional(),
});

export const snapshotRef = (submission: DocumentReference) => submission.collection('grading_snapshot').doc('tests');
export const queuedDeadline = (now: number) => Timestamp.fromMillis(now + env.GRADING_QUEUED_TIMEOUT_SECONDS * 1000);
const historyPrefix = (userId: string, courseId: string, lessonId: string) =>
  createHash('sha256').update(JSON.stringify([userId, courseId, lessonId])).digest('hex') + '/';

function summary(submission: Submission) {
  const { id, language, status, verdict, score, maxScore, createdAt, finishedAt } = submission;
  return { id, language, status, verdict, score, maxScore,
    createdAt: createdAt.toDate().toISOString(), finishedAt: finishedAt?.toDate().toISOString() ?? null };
}

function readOwned(document: DocumentSnapshot, userId: string, courseId: string, lessonId: string) {
  const data = document.data() as Submission | undefined;
  if (!data || data.assessment || data.userId !== userId || data.courseId !== courseId || data.lessonId !== lessonId) {
    throw new AppError(404, 'SUBMISSION_NOT_FOUND', 'Không tìm thấy bài nộp.');
  }
  return data;
}

export async function submitCode(user: UserResponse, courseId: string, lessonId: string, input: z.infer<typeof submissionInput>) {
  if (!gradingEnabled) throw new AppError(503, 'GRADING_UNAVAILABLE', 'Hệ thống chấm bài đang tạm gián đoạn.');
  const ref = submissions.doc(`${user.id}_${input.submissionId}`);
  const saved = await db.runTransaction(async (transaction) => {
    const previous = await transaction.get(ref);
    if (previous.exists) {
      const data = readOwned(previous, user.id, courseId, lessonId);
      if (data.language !== input.language || data.revision !== input.revision || data.code !== input.code) {
        throw new AppError(409, 'SUBMISSION_ID_CONFLICT', 'Mã lượt nộp đã được dùng cho nội dung khác.');
      }
      return data;
    }

    const access = await learningAccess(transaction, courseId, user);
    requireEnrollment(access);
    const { data, revision } = await learningLesson(transaction, access, lessonId);
    if (input.revision !== revision) {
      throw new AppError(409, 'CODING_LESSON_UPDATED', 'Bài tập vừa thay đổi. Hãy tải lại trước khi nộp.');
    }
    if (data.type !== 'CODING' || !data.languages.some(({ language }) => language === input.language) || !data.testCases.some(({ isHidden }) => isHidden)) {
      throw new AppError(422, 'LANGUAGE_GRADING_NOT_AVAILABLE', 'Bài học này chưa đủ điều kiện chấm ngôn ngữ đã chọn.');
    }
    const runtime = await runtimeForLanguage(input.language, transaction);
    if (data.memoryLimitMb < runtimeMinimumMemory(runtime)) {
      throw new AppError(422, 'LANGUAGE_GRADING_NOT_AVAILABLE', 'Bài học này chưa đủ điều kiện chấm ngôn ngữ đã chọn.');
    }

    const now = Date.now();
    const submission: Submission = {
      id: input.submissionId, userId: user.id, courseId, lessonId, revision, language: input.language, code: input.code,
      historyKey: `${historyPrefix(user.id, courseId, lessonId)}${String(now).padStart(13, '0')}/${input.submissionId}`,
      status: 'QUEUED', queueAttempt: 0, createdAt: Timestamp.fromMillis(now), recoverAt: queuedDeadline(now),
      verdict: null, score: null, maxScore: data.testCases.reduce((sum, test) => sum + test.weight, 0),
    };
    const snapshot: GradingSnapshot = { timeLimitMs: data.timeLimitMs, memoryLimitMb: data.memoryLimitMb, testCases: data.testCases };
    transaction.create(ref, submission);
    transaction.create(snapshotRef(ref), snapshot);
    return submission;
  });

  if (saved.status === 'QUEUED') {
    void enqueueGrading({ key: ref.id, attempt: saved.queueAttempt }).catch(() => {
      console.error('[grading] Enqueue failed', { submissionId: saved.id });
    });
  }
  return summary(saved);
}

export async function listSubmissions(userId: string, courseId: string, lessonId: string, filters: z.infer<typeof submissionFilters>) {
  const prefix = historyPrefix(userId, courseId, lessonId);
  const scoped = submissions.where('historyKey', '>=', prefix).where('historyKey', '<', `${prefix}~`);
  let page = scoped.orderBy('historyKey', 'desc');
  if (filters.after) {
    const last = readOwned(await submissions.doc(`${userId}_${filters.after}`).get(), userId, courseId, lessonId);
    page = page.startAfter(last.historyKey!);
  }
  const [result, total] = await Promise.all([
    page.select('id', 'language', 'status', 'verdict', 'score', 'maxScore', 'createdAt', 'finishedAt').limit(filters.limit + 1).get(),
    scoped.count().get(),
  ]);
  const items = await withLanguageDetails(result.docs.slice(0, filters.limit).map((doc) => summary(doc.data() as Submission)));
  return { items, total: total.data().count, nextCursor: result.size > filters.limit ? items.at(-1)!.id : null };
}

export async function getSubmission(userId: string, courseId: string, lessonId: string, id: string) {
  const ref = submissions.doc(`${userId}_${id}`);
  const data = readOwned(await ref.get(), userId, courseId, lessonId);
  const base = { ...summary(data), code: data.code };
  if (data.status !== 'COMPLETED') return base;

  const [snapshot, progress, course] = await Promise.all([
    snapshotRef(ref).get(), courseProgress.doc(enrollmentKey(userId, courseId)).get(), courses.doc(courseId).get(),
  ]);
  const tests = (snapshot.data() as GradingSnapshot | undefined)?.testCases ?? [];
  return { ...base, gradingDurationMs: data.gradingDurationMs ?? null,
    tests: data.tests?.map((test, index) => {
      const source = tests[index];
      const identity = { number: index + 1, passed: test.passed };
      if (!source || source.isHidden !== false) return { ...identity, isHidden: true };
      return { ...identity, isHidden: false, input: source.input, expectedOutput: source.expectedOutput,
        stdout: test.stdout ?? '', stderr: test.stderr ?? '', outputTruncated: test.outputTruncated === true };
    }) ?? [],
    progress: course.exists ? summarizeProgress(readCourse(course), progress.get('lessons') as CourseProgress | undefined ?? {}) : null,
  };
}
