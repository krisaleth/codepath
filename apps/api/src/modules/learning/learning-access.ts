import type { Timestamp, Transaction } from 'firebase-admin/firestore';
import { db } from '../../db/firestore.js';
import { AppError } from '../../errors/AppError.js';
import type { UserResponse } from '../../types/auth.types.js';
import { courses, readCourse } from '../instructor/course.service.js';
import type { CourseDocument } from '../instructor/course.service.js';
import type { StoredLesson } from '../instructor/course.schema.js';

export const enrollments = db.collection('enrollments');
export const courseProgress = db.collection('course_progress');

export function enrollmentKey(userId: string, courseId: string) {
  return `${userId}_${courseId}`;
}

export interface LessonProgress {
  completedAt?: Timestamp;
  bestQuizScore?: number;
  bestCodingScore?: number;
}
export type CourseProgress = Record<string, LessonProgress>;

export function summarizeProgress(course: CourseDocument, progress: CourseProgress) {
  const lessons = course.sections.flatMap((section) => section.lessons.filter(({ assessmentOnly }) => !assessmentOnly));
  const completed = lessons.filter(({ id }) => Boolean(progress[id]?.completedAt));
  const quizBestScores: Record<string, number> = {};
  const codingBestScores: Record<string, number> = {};
  for (const { id, type } of lessons) {
    const score = progress[id]?.bestQuizScore;
    if (type === 'QUIZ' && typeof score === 'number') quizBestScores[id] = score;
    const codingScore = progress[id]?.bestCodingScore;
    if (type === 'CODING' && typeof codingScore === 'number') codingBestScores[id] = codingScore;
  }
  return {
    completedLessonIds: completed.map(({ id }) => id),
    completed: completed.length,
    total: lessons.length,
    percent: lessons.length ? Math.floor(completed.length * 100 / lessons.length) : 0,
    solvedExercises: completed.filter(({ type }) => type === 'CODING').length,
    quizBestScores,
    codingBestScores,
  };
}

export async function learningAccess(transaction: Transaction, courseId: string, user?: UserResponse) {
  const ref = courses.doc(courseId);
  const course = readCourse(await transaction.get(ref));
  const privileged = Boolean(user && (user.role === 'ADMIN' || user.id === course.ownerId));
  const learner = user && user.role !== 'ADMIN' && user.id !== course.ownerId ? user : undefined;
  const enrolled = learner
    ? (await transaction.get(enrollments.doc(enrollmentKey(learner.id, courseId)))).exists
    : false;
  if (course.status !== 'PUBLISHED' && !(course.status === 'ARCHIVED' && enrolled) && !privileged) {
    throw new AppError(404, 'COURSE_NOT_FOUND', 'Khóa học không tồn tại hoặc chưa được xuất bản.');
  }
  return { ref, course, privileged, enrolled, learner };
}

export function requireEnrollment(access: Awaited<ReturnType<typeof learningAccess>>) {
  if (!access.enrolled || !access.learner || !['PUBLISHED', 'ARCHIVED'].includes(access.course.status)) {
    throw new AppError(403, 'ENROLLMENT_REQUIRED', 'Hãy đăng ký khóa học để học và lưu tiến độ.');
  }
}

export async function learningLesson(
  transaction: Transaction, access: Awaited<ReturnType<typeof learningAccess>>, lessonId: string,
) {
  const summary = access.course.sections.flatMap((section) => section.lessons).find(({ id }) => id === lessonId);
  if (!summary || summary.assessmentOnly && !access.privileged) throw new AppError(404, 'LESSON_NOT_FOUND', 'Mục học không tồn tại.');
  if (!access.enrolled && !access.privileged && !(access.course.status === 'PUBLISHED' && summary.isPreview)) {
    throw new AppError(403, 'ENROLLMENT_REQUIRED', 'Hãy đăng ký khóa học để mở mục học này.');
  }
  const snapshot = await transaction.get(access.ref.collection('lessons').doc(lessonId));
  if (!snapshot.exists) throw new AppError(404, 'LESSON_NOT_FOUND', 'Mục học không tồn tại.');
  const data = snapshot.data() as StoredLesson;
  if (data.type === 'QUIZ' && data.assessmentOnly && !access.privileged) {
    throw new AppError(404, 'LESSON_NOT_FOUND', 'Mục học không tồn tại.');
  }
  const updated = snapshot.updateTime!;
  return { data, revision: `${updated.seconds}:${updated.nanoseconds}` };
}
