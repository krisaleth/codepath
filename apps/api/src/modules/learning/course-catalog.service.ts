import { db } from '../../db/firestore.js';
import { FieldPath } from 'firebase-admin/firestore';
import type { QueryDocumentSnapshot, Transaction } from 'firebase-admin/firestore';
import { env } from '../../config/env.js';
import type { UserResponse } from '../../types/auth.types.js';
import type { LanguageId } from '../catalog/catalog.config.js';
import { listCategories, listLanguages, withLanguageDetails } from '../catalog/catalog.service.js';
import { courses, readCourse } from '../instructor/course.service.js';
import type { CourseDocument } from '../instructor/course.service.js';
import type { StoredLesson } from '../instructor/course.schema.js';
import { courseProgress, enrollmentKey, enrollments, learningAccess, learningLesson, summarizeProgress } from './learning-access.js';
import type { CourseProgress } from './learning-access.js';
import { assessmentScores } from './assessment-attempts.js';
import { issueWatchToken, readVideoProgress } from './video-progress.js';

const users = db.collection('users');

type CatalogFilters = {
  q?: string;
  categoryId?: string;
  difficulty?: CourseDocument['difficulty'];
  language?: LanguageId;
  sort: 'newest' | 'popular';
  page: number;
};

function normalizedText(value: string) {
  return value.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().replace(/đ/g, 'd');
}

function publicSummary(id: string, course: CourseDocument) {
  const lessons = course.sections.flatMap(({ lessons }) => lessons.filter(({ assessmentOnly }) => !assessmentOnly));
  return {
    id, title: course.title, description: course.description, categoryId: course.categoryId, difficulty: course.difficulty,
    publishedAt: (course.publishedAt ?? course.submittedAt ?? course.createdAt).toDate().toISOString(),
    enrollmentCount: course.enrollmentCount ?? 0,
    lessonCount: lessons.length,
    codingCount: lessons.filter(({ type }) => type === 'CODING').length,
    languages: [...new Set(lessons.flatMap(({ languageIds }) => languageIds ?? []))],
  };
}

async function publicOwnerNames(ownerIds: string[]) {
  const ids = [...new Set(ownerIds)];
  if (!ids.length) return new Map<string, string>();
  const snapshots = await db.getAll(...ids.map((id) => users.doc(id)), { fieldMask: ['displayName'] });
  return new Map(snapshots.map((owner) => [owner.id, (owner.get('displayName') as string | undefined) ?? 'Giảng viên']));
}

function cachePublicData<T>(load: () => Promise<T>) {
  let value: T | undefined;
  let expiresAt = 0;
  let pending: Promise<T> | undefined;
  return () => {
    if (env.NODE_ENV === 'test') return load();
    if (value !== undefined && Date.now() < expiresAt) return Promise.resolve(value);
    pending ??= load().then((next) => {
      value = next;
      expiresAt = Date.now() + 30_000;
      return next;
    }).finally(() => { pending = undefined; });
    return pending;
  };
}

export const listCatalogFilters = cachePublicData(async () => {
  const [categories, languages] = await Promise.all([listCategories(), listLanguages()]);
  return { categories, languages };
});

const readPublishedCatalog = cachePublicData(async () => {
  // Substring search needs a shared projection. Read it in batches and reuse it across filter combinations.
  const batchSize = 100;
  const query = courses.where('status', '==', 'PUBLISHED').orderBy(FieldPath.documentId())
    .select('title', 'description', 'categoryId', 'difficulty', 'publishedAt', 'submittedAt', 'createdAt',
      'enrollmentCount', 'sections', 'ownerId').limit(batchSize);
  const entries: { item: ReturnType<typeof publicSummary> & { ownerName: string }; searchTitle: string }[] = [];
  let after: QueryDocumentSnapshot | undefined;
  while (true) {
    const snapshot = await (after ? query.startAfter(after) : query).get();
    const batch = snapshot.docs.map((document) => {
      const course = readCourse(document);
      return { ref: document.ref, course, summary: publicSummary(document.id, course) };
    });
    const names = await publicOwnerNames(batch.map(({ course }) => course.ownerId));
    const legacy = batch.flatMap(({ ref, course, summary }) => course.sections.flatMap(({ lessons }) => lessons)
      .filter(({ type, languageIds }) => type === 'CODING' && !languageIds)
      .map(({ id }) => ({ ref: ref.collection('lessons').doc(id), summary })));
    for (let index = 0; index < legacy.length; index += batchSize) {
      const chunk = legacy.slice(index, index + batchSize);
      const documents = await db.getAll(...chunk.map(({ ref }) => ref), { fieldMask: ['languages'] });
      for (const [position, document] of documents.entries()) {
        const ids = ((document.get('languages') ?? []) as { language: LanguageId }[]).map(({ language }) => language);
        const { summary } = chunk[position];
        summary.languages = [...new Set([...summary.languages, ...ids])];
      }
    }
    entries.push(...batch.map(({ course, summary }) => ({
      item: { ...summary, ownerName: names.get(course.ownerId) ?? 'Giảng viên' },
      searchTitle: normalizedText(summary.title),
    })));
    if (snapshot.size < batchSize) break;
    after = snapshot.docs.at(-1);
  }
  const newest = entries.sort(({ item: first }, { item: second }) =>
    second.publishedAt.localeCompare(first.publishedAt) || first.id.localeCompare(second.id));
  // A stable sort keeps publication order for courses with equal enrollment.
  const popular = [...newest].sort(({ item: first }, { item: second }) => second.enrollmentCount - first.enrollmentCount);
  return { newest, popular };
});

export async function listPublishedCourses(filters: CatalogFilters) {
  const query = normalizedText(filters.q ?? '');
  const pageSize = 12;
  const start = (filters.page - 1) * pageSize;
  const catalog = (await readPublishedCatalog())[filters.sort];
  const items: typeof catalog[number]['item'][] = [];
  let total = 0;
  for (const { item, searchTitle } of catalog) {
    if ((filters.categoryId && item.categoryId !== filters.categoryId) ||
        (filters.difficulty && item.difficulty !== filters.difficulty) ||
        (filters.language && !item.languages.includes(filters.language)) || !searchTitle.includes(query)) continue;
    if (total >= start && items.length < pageSize) items.push(item);
    total++;
  }
  return {
    items,
    page: filters.page,
    total,
    hasNext: total > start + pageSize,
  };
}

export async function getCourseForLearning(courseId: string, user?: UserResponse) {
  return db.runTransaction(async (transaction) => {
    const access = await learningAccess(transaction, courseId, user);
    const { course, enrolled, learner, privileged } = access;
    const owner = await transaction.get(users.doc(course.ownerId));
    const progress = enrolled && learner
      ? (await transaction.get(courseProgress.doc(enrollmentKey(learner.id, courseId)))).get('lessons') as CourseProgress | undefined
      : undefined;
    return {
      ...publicSummary(courseId, course),
      status: course.status,
      ownerName: (owner.get('displayName') as string | undefined) ?? 'Giảng viên',
      ownerBio: (owner.get('bio') as string | undefined) ?? '',
      enrolled,
      canEnroll: Boolean(learner && course.status === 'PUBLISHED' && !enrolled),
      canLearn: enrolled,
      sections: course.sections.filter(({ lessons }) => !lessons.length || lessons.some(({ assessmentOnly }) => !assessmentOnly)).map((section) => ({
        id: section.id, title: section.title,
        lessons: section.lessons.filter(({ assessmentOnly }) => !assessmentOnly).map(({ id, title, type, isPreview }) => ({
          id, title, type, isPreview, accessible: enrolled || privileged || (course.status === 'PUBLISHED' && isPreview),
        })),
      })),
      progress: enrolled ? summarizeProgress(course, progress ?? {}) : null,
    };
  }, { readOnly: true });
}

async function lessonForLearner(data: StoredLesson, revision: string, transaction: Transaction) {
  const base = { title: data.title, isPreview: data.isPreview };
  switch (data.type) {
    case 'TEXT': return { ...base, type: data.type, markdown: data.markdown, html: data.html };
    case 'VIDEO': return { ...base, type: data.type, videoUrl: data.videoUrl, videoAsset: data.videoAsset, revision };
    case 'QUIZ': return {
      ...base, type: data.type, passingScore: data.passingScore, revision,
      questions: data.questions.map(({ prompt, mode, choices }) => ({ prompt, mode, choices: choices.map(({ text }) => text) })),
    };
    case 'CODING': return {
      ...base, type: data.type, revision, problem: data.problem, hint: data.hint,
      memoryLimitMb: data.memoryLimitMb, timeLimitMs: data.timeLimitMs,
      languages: await withLanguageDetails(data.languages.map(({ language, starterCode }) => ({ language, starterCode })), transaction),
      examples: data.testCases.filter(({ isHidden }) => isHidden === false).map(({ input, expectedOutput }) => ({ input, expectedOutput })),
    };
  }
}

export async function getLessonForLearning(courseId: string, lessonId: string, user?: UserResponse) {
  return db.runTransaction(async (transaction) => {
    const access = await learningAccess(transaction, courseId, user);
    const { data, revision } = await learningLesson(transaction, access, lessonId);
    const view = { id: lessonId, ...await lessonForLearner(data, revision, transaction) };
    if (data.type !== 'VIDEO' || !data.videoAsset || !access.enrolled || !access.learner) return view;
    const userId = access.learner.id;
    const assetId = data.videoAsset.id;
    const videoProgress = await readVideoProgress(transaction, userId, courseId, lessonId, assetId);
    return { ...view, videoProgress, watchToken: issueWatchToken(userId, courseId, lessonId, assetId) };
  }, { readOnly: true });
}

export async function listMyCourses(userId: string) {
  const rows = await enrollments.where('userId', '==', userId).select('courseId', 'createdAt').get();
  const entries = rows.docs.map((row) => ({ id: row.get('courseId') as string, at: row.get('createdAt')?.toMillis() ?? 0 }))
    .sort((first, second) => second.at - first.at);
  if (!entries.length) return [];
  const documents = await db.getAll(...entries.map(({ id }) => courses.doc(id)));
  const byId = new Map(documents.filter((document) => document.exists).map((document) => [document.id, readCourse(document)]));
  const progress = await db.getAll(...entries.map(({ id }) => courseProgress.doc(enrollmentKey(userId, id))));
  const progressById = new Map(progress.map((document) => [document.id, document.get('lessons') as CourseProgress | undefined]));
  const names = await publicOwnerNames([...byId.values()].map(({ ownerId }) => ownerId));
  const matched = entries.flatMap(({ id }) => {
    const course = byId.get(id);
    if (!course || (course.status !== 'PUBLISHED' && course.status !== 'ARCHIVED')) return [];
    return [{ id, course }];
  });
  return Promise.all(matched.map(async ({ id, course }) => {
    const saved = progressById.get(enrollmentKey(userId, id)) ?? {};
    const next = course.sections.flatMap(({ lessons }) => lessons).find(({ id: lessonId, assessmentOnly }) => !assessmentOnly && !saved[lessonId]?.completedAt);
    return {
      ...publicSummary(id, course), status: course.status, ownerName: names.get(course.ownerId) ?? 'Giảng viên',
      progress: summarizeProgress(course, saved),
      nextLesson: next ? { id: next.id, title: next.title, type: next.type } : null,
      assessments: await assessmentScores(userId, id),
    };
  }));
}
