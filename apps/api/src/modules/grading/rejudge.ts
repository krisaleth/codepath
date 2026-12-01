import { z } from 'zod';
import { db, FieldValue, Timestamp } from '../../db/firestore.js';
import { AppError } from '../../errors/AppError.js';
import type { UserResponse } from '../../types/auth.types.js';
import { courses, readOwnedCourse } from '../instructor/course.service.js';
import { enqueueGrading, gradingEnabled } from './queue.js';
import { queuedDeadline, snapshotRef, submissions } from './submissions.js';
import type { Submission } from './submissions.js';

export const submissionKey = z.string().regex(/^[a-zA-Z0-9_-]{1,200}$/);

export async function rejudge(actor: UserResponse, key: string, courseId?: string) {
  if (!gradingEnabled) throw new AppError(503, 'GRADING_UNAVAILABLE', 'Hệ thống chấm bài đang tạm gián đoạn.');
  const ref = submissions.doc(key);
  const attempt = await db.runTransaction(async (transaction) => {
    if (actor.role !== 'ADMIN') {
      if (actor.role !== 'INSTRUCTOR' || !courseId) throw new AppError(403, 'REJUDGE_FORBIDDEN', 'Bạn không có quyền chấm lại.');
      readOwnedCourse(await transaction.get(courses.doc(courseId)), actor.id);
    }
    const row = (await transaction.get(ref)).data() as Submission | undefined;
    if (!row || courseId && row.courseId !== courseId) throw new AppError(404, 'SUBMISSION_NOT_FOUND', 'Không tìm thấy bài nộp.');
    if (row.status !== 'COMPLETED' || row.verdict !== 'INTERNAL_ERROR' || !Number.isInteger(row.queueAttempt) ||
        !(await transaction.get(snapshotRef(ref))).exists) {
      throw new AppError(409, 'SUBMISSION_NOT_REJUDGEABLE', 'Chỉ bài lỗi hệ thống có đủ dữ liệu chấm mới được chấm lại.');
    }
    const now = Timestamp.now();
    const next = row.queueAttempt + 1;
    transaction.create(ref.collection('grading_runs').doc(String(row.queueAttempt)), {
      verdict: row.verdict, score: row.score, tests: row.tests ?? [],
      finishedAt: row.finishedAt ?? null, requestedAt: now, requestedBy: actor.id, replacementAttempt: next,
    });
    transaction.update(ref, { status: 'QUEUED', verdict: null, score: null, queueAttempt: next, requeueCount: 0,
      recoverAt: queuedDeadline(now.toMillis()), startedAt: FieldValue.delete(), finishedAt: FieldValue.delete(),
      gradingDurationMs: FieldValue.delete(), tests: FieldValue.delete() });
    return next;
  });
  void enqueueGrading({ key, attempt }).catch(() => console.error('[grading] Could not enqueue rejudge', { key }));
  return { status: 'QUEUED' };
}
