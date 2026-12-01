import type { Transaction } from 'firebase-admin/firestore';
import { db, Timestamp } from '../../db/firestore.js';
import { AppError } from '../../errors/AppError.js';
import type { UserResponse } from '../../types/auth.types.js';
import { courses, readCourse } from '../instructor/course.service.js';
import type { CourseDocument } from '../instructor/course.service.js';
import { enrollmentKey, enrollments } from './learning-access.js';

async function activeCount(transaction: Transaction, courseId: string, course: CourseDocument) {
  if (typeof course.enrollmentCount === 'number') return course.enrollmentCount;
  return (await transaction.get(enrollments.where('courseId', '==', courseId).select())).size;
}

export async function setEnrollment(user: UserResponse, courseId: string, enrolled: boolean) {
  return db.runTransaction(async (transaction) => {
    const courseRef = courses.doc(courseId);
    const course = readCourse(await transaction.get(courseRef));
    if (user.id === course.ownerId) {
      throw new AppError(403, 'OWN_COURSE', 'Giảng viên không thể đăng ký khóa học của mình.');
    }
    const ref = enrollments.doc(enrollmentKey(user.id, courseId));
    const snapshot = await transaction.get(ref);
    if (course.status !== 'PUBLISHED' && !(course.status === 'ARCHIVED' && snapshot.exists)) {
      throw new AppError(404, 'COURSE_NOT_FOUND', 'Khóa học đã đóng đăng ký.');
    }
    if (snapshot.exists === enrolled) return { enrolled };

    const count = await activeCount(transaction, courseId, course);
    if (enrolled) {
      transaction.create(ref, { userId: user.id, courseId, createdAt: Timestamp.now() });
    } else {
      transaction.delete(ref);
    }
    transaction.update(courseRef, { enrollmentCount: Math.max(0, count + (enrolled ? 1 : -1)), hasEverEnrolled: true });
    return { enrolled };
  });
}
