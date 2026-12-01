import { randomUUID } from 'node:crypto';
import type { DocumentSnapshot, Timestamp, Transaction } from 'firebase-admin/firestore';
import { db, Timestamp as firestoreTimestamp } from '../../db/firestore.js';
import { AppError } from '../../errors/AppError.js';
import { requireCategory, requireEnabledLanguages } from '../catalog/catalog.service.js';
import type { LanguageId } from '../catalog/catalog.config.js';
import type { CourseInput, LessonInput, StoredLesson } from './course.schema.js';
import { courseVideoCollection } from './course.schema.js';
import { checkStoredReference } from './reference-proof.js';

export const courseStatuses = ['DRAFT', 'PENDING_REVIEW', 'PUBLISHED', 'REJECTED', 'ARCHIVED'] as const;
export type CourseStatus = typeof courseStatuses[number];
type LessonSummary = Pick<LessonInput, 'title' | 'type' | 'isPreview'> & {
  id: string;
  reviewIssues: string[];
  languageIds?: LanguageId[];
  assessmentOnly?: boolean;
};
type Section = { id: string; title: string; lessons: LessonSummary[] };
export type CourseDocument = CourseInput & {
  ownerId: string;
  status: CourseStatus;
  rejectionReason: string | null;
  sections: Section[];
  hasEverEnrolled: boolean;
  enrollmentCount?: number;
  createdAt: Timestamp;
  updatedAt: Timestamp;
  submittedAt: Timestamp | null;
  publishedAt?: Timestamp;
};

export const courses = db.collection('courses');
export function readCourse(snapshot: DocumentSnapshot): CourseDocument {
  const course = snapshot.data() as CourseDocument | undefined;
  if (!course) throw new AppError(404, 'COURSE_NOT_FOUND', 'Khóa học không tồn tại.');
  return course;
}

export function readOwnedCourse(snapshot: DocumentSnapshot, ownerId: string): CourseDocument {
  const course = readCourse(snapshot);
  if (course.ownerId !== ownerId) throw new AppError(403, 'COURSE_FORBIDDEN', 'Bạn không có quyền truy cập khóa học này.');
  return course;
}

export function requireEditable(course: CourseDocument) {
  if (course.status === 'PENDING_REVIEW' || course.status === 'ARCHIVED') {
    throw new AppError(409, 'COURSE_LOCKED', 'Trạng thái hiện tại không cho phép sửa khóa học.');
  }
}

function reviewIssues(course: CourseDocument): string[] {
  if (course.sections.length === 0) return ['Thêm ít nhất một chương có mục học.'];
  return course.sections.flatMap((section) => {
    if (section.lessons.length === 0) return [`Chương “${section.title}” cần ít nhất một mục học.`];
    return section.lessons.flatMap((lesson) => lesson.reviewIssues.map((issue) => `“${lesson.title}” · ${issue}`));
  });
}

export function requireReviewReady(course: CourseDocument) {
  const issues = reviewIssues(course);
  if (issues.length > 0) {
    throw new AppError(422, 'COURSE_INCOMPLETE', 'Khóa học chưa đáp ứng điều kiện gửi duyệt.', issues);
  }
}

export function serializeCourse(id: string, course: CourseDocument) {
  const { title, description, categoryId, difficulty, status, rejectionReason, updatedAt, submittedAt } = course;
  return {
    id, title, description, categoryId, difficulty, status, rejectionReason,
    updatedAt: updatedAt.toDate().toISOString(),
    submittedAt: submittedAt?.toDate().toISOString() ?? null,
  };
}

export function serializeDetail(id: string, course: CourseDocument) {
  return { ...serializeCourse(id, course), sections: course.sections, reviewIssues: reviewIssues(course) };
}

export async function listCourses(ownerId: string) {
  const result = await courses.where('ownerId', '==', ownerId)
    .select('title', 'description', 'categoryId', 'difficulty', 'status', 'rejectionReason', 'updatedAt', 'submittedAt',
      'sections', 'enrollmentCount', 'hasEverEnrolled')
    .get();
  const summaries = await Promise.all(result.docs.map(async (doc) => {
    const course = readCourse(doc);
    const mayHaveEnrollments = course.hasEverEnrolled || course.status === 'PUBLISHED' || course.status === 'ARCHIVED';
    const enrollmentCount = course.enrollmentCount ?? (mayHaveEnrollments
      ? (await db.collection('enrollments').where('courseId', '==', doc.id).count().get()).data().count : 0);
    return {
      ...serializeCourse(doc.id, course),
      lessonCount: (course.sections ?? []).reduce((total, { lessons }) => total + lessons.length, 0),
      enrollmentCount,
    };
  }));
  return summaries.sort((first, second) => second.updatedAt.localeCompare(first.updatedAt));
}

export async function getCourse(ownerId: string, courseId: string) {
  const course = readOwnedCourse(await courses.doc(courseId).get(), ownerId);
  return serializeDetail(courseId, course);
}

export async function createCourse(ownerId: string, input: CourseInput) {
  return db.runTransaction(async (transaction) => {
    await requireCategory(transaction, input.categoryId);
    const ref = courses.doc(randomUUID());
    const now = firestoreTimestamp.now();
    const course: CourseDocument = {
      ...input, ownerId, status: 'DRAFT', rejectionReason: null, sections: [], hasEverEnrolled: false,
      createdAt: now, updatedAt: now, submittedAt: null, enrollmentCount: 0,
    };
    transaction.create(ref, course);
    return serializeDetail(ref.id, course);
  });
}

export async function updateCourse(ownerId: string, courseId: string, input: CourseInput) {
  return db.runTransaction(async (transaction) => {
    const ref = courses.doc(courseId);
    const course = readOwnedCourse(await transaction.get(ref), ownerId);
    requireEditable(course);
    await requireCategory(transaction, input.categoryId);
    if (course.status === 'PUBLISHED') requireReviewReady(course);
    const changes = { ...input, updatedAt: firestoreTimestamp.now() };
    transaction.update(ref, changes);
    return serializeDetail(courseId, { ...course, ...changes });
  });
}

export async function submitCourse(ownerId: string, courseId: string) {
  return db.runTransaction(async (transaction) => {
    const ref = courses.doc(courseId);
    const course = readOwnedCourse(await transaction.get(ref), ownerId);
    if (course.status !== 'DRAFT' && course.status !== 'REJECTED') {
      throw new AppError(409, 'COURSE_NOT_SUBMITTABLE', 'Chỉ khóa học nháp hoặc bị từ chối mới được gửi duyệt.');
    }
    await requireCategory(transaction, course.categoryId);
    requireReviewReady(course);
    const now = firestoreTimestamp.now();
    const changes = { status: 'PENDING_REVIEW' as const, submittedAt: now, updatedAt: now, rejectionReason: null };
    transaction.update(ref, changes);
    return serializeDetail(courseId, { ...course, ...changes });
  });
}

export async function deleteCourse(ownerId: string, courseId: string) {
  await db.runTransaction(async (transaction) => {
    const ref = courses.doc(courseId);
    const course = readOwnedCourse(await transaction.get(ref), ownerId);
    if ((course.status !== 'DRAFT' && course.status !== 'REJECTED') || course.hasEverEnrolled) {
      throw new AppError(409, 'COURSE_NOT_DELETABLE', 'Chỉ xóa được khóa học nháp hoặc bị từ chối chưa từng có ghi danh.');
    }
    const enrollments = await transaction.get(db.collection('enrollments').where('courseId', '==', courseId).limit(1));
    if (!enrollments.empty) {
      throw new AppError(409, 'COURSE_NOT_DELETABLE', 'Khóa học đã có ghi danh.');
    }
    const attempts = await transaction.get(db.collection('assessment_attempts').where('courseId', '==', courseId).limit(1));
    if (!attempts.empty) {
      throw new AppError(409, 'COURSE_NOT_DELETABLE', 'Khóa học đã có lần làm bài đánh giá.');
    }
    const assessments = await transaction.get(ref.collection('assessments').select());
    for (const section of course.sections) {
      for (const lesson of section.lessons) transaction.delete(ref.collection('lessons').doc(lesson.id));
    }
    for (const assessment of assessments.docs) transaction.delete(assessment.ref);
    transaction.delete(ref);
  });
}

function findSection(course: CourseDocument, sectionId: string) {
  const section = course.sections.find((candidate) => candidate.id === sectionId);
  if (!section) throw new AppError(404, 'SECTION_NOT_FOUND', 'Chương không tồn tại.');
  return section;
}

function lessonNotFound() {
  return new AppError(404, 'LESSON_NOT_FOUND', 'Mục học không tồn tại.');
}

function validateOrder<T extends { id: string }>(items: T[], ids: string[]): T[] {
  const byId = new Map(items.map((item) => [item.id, item]));
  if (ids.length !== items.length || new Set(ids).size !== items.length || ids.some((id) => !byId.has(id))) {
    throw new AppError(409, 'OUTLINE_CHANGED', 'Danh sách đã thay đổi. Hãy tải lại khóa học trước khi sắp xếp.');
  }
  return ids.map((id) => byId.get(id)!);
}

async function editOutline(
  ownerId: string, courseId: string,
  edit: (course: CourseDocument, transaction: Transaction) => Promise<void> | void,
  writeLessons: (transaction: Transaction) => Promise<void> | void = () => {},
) {
  return db.runTransaction(async (transaction) => {
    const ref = courses.doc(courseId);
    const course = readOwnedCourse(await transaction.get(ref), ownerId);
    requireEditable(course);
    await edit(course, transaction);
    if (course.status === 'PUBLISHED') {
      await requireCategory(transaction, course.categoryId);
      requireReviewReady(course);
    }
    await writeLessons(transaction);
    const updatedAt = firestoreTimestamp.now();
    transaction.update(ref, { sections: course.sections, updatedAt });
    return serializeDetail(courseId, { ...course, updatedAt });
  });
}

export function createSection(ownerId: string, courseId: string, title: string, firstLesson?: LessonInput) {
  const id = randomUUID();
  const lessonId = firstLesson ? randomUUID() : undefined;
  const courseRef = courses.doc(courseId);
  return editOutline(ownerId, courseId, async (course, transaction) => {
    const lessons = firstLesson && lessonId
      ? [summarizeLesson(lessonId, firstLesson, await checkStoredReference(transaction, courseRef, firstLesson))]
      : [];
    course.sections.push({ id, title, lessons });
  }, async (transaction) => {
    if (lessonId && firstLesson) {
      if (firstLesson.type === 'CODING') {
        await requireEnabledLanguages(transaction, firstLesson.languages.map(({ language }) => language));
      }
      const saved = await checkStoredVideo(transaction, courseId, firstLesson);
      transaction.create(courseRef.collection('lessons').doc(lessonId), { ...saved, sectionId: id });
    }
  });
}

export function updateSection(ownerId: string, courseId: string, sectionId: string, title: string) {
  return editOutline(ownerId, courseId, (course) => { findSection(course, sectionId).title = title; });
}

export function deleteSection(ownerId: string, courseId: string, sectionId: string) {
  let removed: LessonSummary[] = [];
  return editOutline(ownerId, courseId, (course) => {
    removed = findSection(course, sectionId).lessons;
    course.sections = course.sections.filter((section) => section.id !== sectionId);
  }, (transaction) => {
    const lessons = courses.doc(courseId).collection('lessons');
    for (const lesson of removed) transaction.delete(lessons.doc(lesson.id));
  });
}

export function reorderSections(ownerId: string, courseId: string, ids: string[]) {
  return editOutline(ownerId, courseId, (course) => { course.sections = validateOrder(course.sections, ids); });
}

export function reorderLessons(ownerId: string, courseId: string, sectionId: string, ids: string[]) {
  return editOutline(ownerId, courseId, (course) => {
    const section = findSection(course, sectionId);
    section.lessons = validateOrder(section.lessons, ids);
  });
}

function summarizeLesson(id: string, input: LessonInput, referenceVerified: boolean): LessonSummary {
  const { title, type, isPreview } = input;
  const issues: string[] = [];
  if (input.type === 'QUIZ' && input.questions.length === 0) issues.push('Thêm ít nhất một câu hỏi hợp lệ.');
  if (input.type === 'CODING') {
    if (!input.testCases.some((test) => test.isHidden)) issues.push('Thêm ít nhất một test case ẩn.');
    if (input.languages.some((language) => !language.referenceSolution.trim())) issues.push('Thêm lời giải cho từng ngôn ngữ.');
    if (!referenceVerified) issues.push('Lời giải tham chiếu chưa được kiểm tra bằng sandbox.');
  }
  const summary: LessonSummary = { id, title, type, isPreview, reviewIssues: issues };
  if (input.type === 'QUIZ' && input.assessmentOnly) summary.assessmentOnly = true;
  if (input.type === 'CODING') summary.languageIds = input.languages.map(({ language }) => language);
  return summary;
}

export async function getLesson(ownerId: string, courseId: string, lessonId: string) {
  const course = readOwnedCourse(await courses.doc(courseId).get(), ownerId);
  return readCourseLesson(courseId, course, lessonId);
}

export async function readCourseLesson(courseId: string, course: CourseDocument, lessonId: string) {
  if (!course.sections.some((section) => section.lessons.some((lesson) => lesson.id === lessonId))) {
    throw lessonNotFound();
  }
  const lesson = await courses.doc(courseId).collection('lessons').doc(lessonId).get();
  if (!lesson.exists) throw lessonNotFound();
  return { ...(lesson.data() as StoredLesson), id: lesson.id };
}

async function checkStoredVideo(transaction: Transaction, courseId: string, lesson: LessonInput): Promise<LessonInput> {
  if (lesson.type !== 'VIDEO') return lesson;
  const { id } = lesson.videoAsset;
  const video = await transaction.get(courses.doc(courseId).collection(courseVideoCollection).doc(id));
  const name = video.get('name') as unknown;
  if (typeof name !== 'string') {
    throw new AppError(422, 'INVALID_LESSON_VIDEO', 'Video này chưa được tải lên khóa học.');
  }
  return { ...lesson, videoAsset: { id, name } };
}

export function saveLesson(ownerId: string, courseId: string, sectionId: string, input: LessonInput, existingId?: string) {
  const id = existingId ?? randomUUID();
  const courseRef = courses.doc(courseId);
  const ref = courseRef.collection('lessons').doc(id);
  return editOutline(ownerId, courseId, async (course, transaction) => {
    const section = findSection(course, sectionId);
    const summary = summarizeLesson(id, input, await checkStoredReference(transaction, courseRef, input));
    if (existingId === undefined) {
      section.lessons.push(summary);
      return;
    }
    const index = section.lessons.findIndex((lesson) => lesson.id === id);
    if (index < 0) throw lessonNotFound();
    if (Boolean(section.lessons[index].assessmentOnly) !== Boolean(summary.assessmentOnly)) {
      throw new AppError(422, 'QUIZ_VISIBILITY_LOCKED', 'Hãy tạo mục mới khi chuyển giữa câu hỏi luyện tập và câu hỏi dành riêng cho bài đánh giá.');
    }
    section.lessons[index] = summary;
  }, async (transaction) => {
    if (input.type === 'CODING') {
      const previous = existingId ? (await transaction.get(ref)).data() as LessonInput | undefined : undefined;
      const priorLanguages = previous?.type === 'CODING' ? previous.languages.map(({ language }) => language) : [];
      await requireEnabledLanguages(transaction, input.languages.map(({ language }) => language), priorLanguages);
    }
    const saved = await checkStoredVideo(transaction, courseId, input);
    transaction.set(ref, { ...saved, sectionId });
  });
}

export function deleteLesson(ownerId: string, courseId: string, sectionId: string, lessonId: string) {
  return editOutline(ownerId, courseId, (course) => {
    const section = findSection(course, sectionId);
    if (!section.lessons.some((lesson) => lesson.id === lessonId)) throw lessonNotFound();
    section.lessons = section.lessons.filter((lesson) => lesson.id !== lessonId);
  }, (transaction) => { transaction.delete(courses.doc(courseId).collection('lessons').doc(lessonId)); });
}
