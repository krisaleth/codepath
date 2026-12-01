import { FieldPath } from 'firebase-admin/firestore';
import { db, Timestamp } from '../../db/firestore.js';
import { AppError } from '../../errors/AppError.js';
import { requireCategory, withLanguageDetails } from '../catalog/catalog.service.js';
import {
  courses, readCourse, readCourseLesson, requireReviewReady, serializeCourse, serializeDetail,
} from '../instructor/course.service.js';
import type { CourseStatus } from '../instructor/course.service.js';
import { requireActiveAdmin } from './admin-users.service.js';

const pageSize = 25;

async function ownerNames(ownerIds: string[]) {
  const ids = [...new Set(ownerIds)];
  if (ids.length === 0) return new Map<string, string>();
  const documents = await db.getAll(...ids.map((id) => db.collection('users').doc(id)), { fieldMask: ['displayName'] });
  return new Map(documents.map((document) => [document.id, document.get('displayName') as string | undefined ?? '']));
}

export async function listAdminCourses(status: CourseStatus, after?: string) {
  let query = courses.where('status', '==', status).orderBy(FieldPath.documentId()).limit(pageSize + 1);
  if (after) query = query.startAfter(after);
  const page = await query.get();
  const items = page.docs.slice(0, pageSize).map((document) => ({ id: document.id, course: readCourse(document) }));
  const names = await ownerNames(items.map(({ course }) => course.ownerId));
  return {
    items: items.map(({ id, course }) => ({
      ...serializeCourse(id, course), ownerId: course.ownerId, ownerName: names.get(course.ownerId) || course.ownerId,
    })),
    next: page.size > pageSize ? items[pageSize - 1].id : null,
  };
}

export async function getAdminCourse(courseId: string) {
  const course = readCourse(await courses.doc(courseId).get());
  const names = await ownerNames([course.ownerId]);
  return { ...serializeDetail(courseId, course), ownerId: course.ownerId, ownerName: names.get(course.ownerId) || course.ownerId };
}

export async function getAdminLesson(courseId: string, lessonId: string) {
  const course = readCourse(await courses.doc(courseId).get());
  const lesson = await readCourseLesson(courseId, course, lessonId);
  return lesson.type === 'CODING' ? { ...lesson, languages: await withLanguageDetails(lesson.languages) } : lesson;
}

type Decision = { submittedAt: string } & ({ decision: 'APPROVE' } | { decision: 'REJECT'; reason: string });

export async function reviewCourse(actorId: string, courseId: string, input: Decision) {
  return db.runTransaction(async (transaction) => {
    await requireActiveAdmin(transaction, actorId);
    const ref = courses.doc(courseId);
    const course = readCourse(await transaction.get(ref));
    if (course.status !== 'PENDING_REVIEW' || course.submittedAt?.toDate().toISOString() !== input.submittedAt) {
      throw new AppError(409, 'REVIEW_CHANGED', 'Khóa học đã thay đổi trạng thái hoặc đã được gửi lại. Hãy tải lại trước khi duyệt.');
    }
    if (input.decision === 'APPROVE') {
      await requireCategory(transaction, course.categoryId);
      requireReviewReady(course);
    }
    const now = Timestamp.now();
    const status = input.decision === 'APPROVE' ? 'PUBLISHED' as const : 'REJECTED' as const;
    const rejectionReason = input.decision === 'REJECT' ? input.reason : null;
    transaction.update(ref, {
      status, rejectionReason, updatedAt: now, reviewedAt: now, reviewedBy: actorId,
      ...(status === 'PUBLISHED' ? { publishedAt: now } : {}),
    });
    return serializeDetail(courseId, { ...course, status, rejectionReason, updatedAt: now });
  });
}

export async function archiveCourse(actorId: string, courseId: string) {
  return db.runTransaction(async (transaction) => {
    await requireActiveAdmin(transaction, actorId);
    const ref = courses.doc(courseId);
    const course = readCourse(await transaction.get(ref));
    if (course.status !== 'PUBLISHED') {
      throw new AppError(409, 'COURSE_NOT_ARCHIVABLE', 'Chỉ lưu trữ được khóa học đang xuất bản.');
    }
    const now = Timestamp.now();
    transaction.update(ref, { status: 'ARCHIVED', updatedAt: now, archivedAt: now, archivedBy: actorId });
    return serializeDetail(courseId, { ...course, status: 'ARCHIVED', updatedAt: now });
  });
}
