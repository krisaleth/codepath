import { FieldPath } from 'firebase-admin/firestore';
import { db } from '../../db/firestore.js';
import { withLanguageDetails } from '../catalog/catalog.service.js';
import { submissions } from '../grading/submissions.js';
import { courseProgress, enrollmentKey, enrollments, summarizeProgress } from '../learning/learning-access.js';
import type { CourseProgress } from '../learning/learning-access.js';
import { courses, readOwnedCourse } from './course.service.js';
import { documentIdSchema } from './course.schema.js';
import { readAssessment } from './assessment.service.js';

const pageSize = 20;
const mean = (values: number[]) => values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null;

export async function courseInsights(ownerId: string, courseId: string) {
  const ref = courses.doc(courseId);
  const course = readOwnedCourse(await ref.get(), ownerId);
  const [members, progress, coding, attempts, quizzes, assessments] = await Promise.all([
    enrollments.where('courseId', '==', courseId).select('userId').get(),
    courseProgress.where('courseId', '==', courseId).select('userId', 'lessons').get(),
    submissions.where('courseId', '==', courseId).select('lessonId', 'verdict', 'assessment').get(),
    db.collection('assessment_attempts').where('courseId', '==', courseId).select('assessmentId', 'userId', 'score', 'status', 'grades').get(),
    db.collection('quiz_attempts').where('courseId', '==', courseId).select('lessonId', 'result').get(),
    ref.collection('assessments').get(),
  ]);
  const byUser = new Map(progress.docs.map((doc) => [doc.get('userId'), doc.get('lessons') as CourseProgress]));
  const lessons = course.sections.flatMap((section) => section.lessons);
  const titles = new Map(lessons.map(({ id, title }) => [id, title]));
  const gradeCounts = new Map<string, { total: number; passed: number }>();
  for (const doc of coding.docs) {
    if (doc.get('assessment') || !doc.get('verdict') || doc.get('verdict') === 'INTERNAL_ERROR') continue;
    const lessonId = doc.get('lessonId') as string;
    const entry = gradeCounts.get(lessonId) ?? { total: 0, passed: 0 };
    entry.total++;
    if (doc.get('verdict') === 'ACCEPTED') entry.passed++;
    gradeCounts.set(lessonId, entry);
  }

  const questionCounts = new Map<string, { label: string; wrong: number; answered: number }>();
  function observe(id: string, label: string, correct: boolean) {
    const count = questionCounts.get(id) ?? { label, wrong: 0, answered: 0 };
    count.answered++;
    if (!correct) count.wrong++;
    questionCounts.set(id, count);
  }
  for (const doc of quizzes.docs) {
    const lessonId = doc.get('lessonId') as string;
    const questions = doc.get('result.questions') as { correct: boolean }[] | undefined;
    questions?.forEach(({ correct }, index) => observe(`${lessonId}:${index}`, `${titles.get(lessonId) ?? 'Trắc nghiệm'} · Câu ${index + 1}`, correct));
  }

  const attemptsByAssessment = new Map<string, Map<string, number>>();
  const assessmentsById = new Map(assessments.docs.map((doc) => [doc.id, readAssessment(doc)]));
  for (const doc of attempts.docs) {
    if (doc.get('status') !== 'GRADED' || typeof doc.get('score') !== 'number') continue;
    const assessmentId = doc.get('assessmentId') as string;
    const learner = doc.get('userId') as string;
    const results = attemptsByAssessment.get(assessmentId) ?? new Map<string, number>();
    results.set(learner, Math.max(results.get(learner) ?? 0, doc.get('score') as number));
    attemptsByAssessment.set(assessmentId, results);
    for (const item of assessmentsById.get(assessmentId)?.items ?? []) {
      const correct = doc.get(`grades.${item.id}.correct`);
      if (item.kind === 'QUIZ' && typeof correct === 'boolean') observe(`${assessmentId}:${item.id}`, item.content.prompt, correct);
    }
  }
  return {
    title: course.title, learners: members.size,
    averageProgress: mean(members.docs.map((doc) => summarizeProgress(course, byUser.get(doc.get('userId')) ?? {}).percent)),
    coding: lessons.filter(({ type }) => type === 'CODING').map(({ id, title }) => ({ id, title, ...(gradeCounts.get(id) ?? { total: 0, passed: 0 }) })),
    assessments: Array.from(assessmentsById, ([id, assessment]) => ({ id, title: assessment.title,
      average: mean([...(attemptsByAssessment.get(id)?.values() ?? [])]), totalScore: assessment.totalScore })),
    hardestQuestions: [...questionCounts.values()].filter(({ wrong }) => wrong > 0)
      .sort((a, b) => b.wrong / b.answered - a.wrong / a.answered || b.answered - a.answered).slice(0, 10),
  };
}

export async function courseLearners(ownerId: string, courseId: string, after?: string) {
  const course = readOwnedCourse(await courses.doc(courseId).get(), ownerId);
  let query = enrollments.where('courseId', '==', courseId).orderBy(FieldPath.documentId()).select('userId').limit(pageSize + 1);
  if (after) query = query.startAfter(after);
  const result = await query.get();
  const page = result.docs.slice(0, pageSize);
  const ids = page.map((doc) => doc.get('userId') as string);
  const [users, progress] = ids.length ? await Promise.all([
    db.getAll(...ids.map((id) => db.collection('users').doc(id)), { fieldMask: ['displayName'] }),
    db.getAll(...ids.map((id) => courseProgress.doc(enrollmentKey(id, courseId)))),
  ]) : [[], []];
  return { items: ids.map((id, index) => ({ id, name: users[index].get('displayName') ?? 'Học viên',
    progress: summarizeProgress(course, progress[index].get('lessons') as CourseProgress | undefined ?? {}) })),
  next: result.size > pageSize ? page.at(-1)!.id : null };
}

export async function courseSubmissions(ownerId: string, courseId: string, after?: string) {
  const course = readOwnedCourse(await courses.doc(courseId).get(), ownerId);
  let query = submissions.where('courseId', '==', courseId).orderBy(FieldPath.documentId())
    .select('userId', 'lessonId', 'language', 'createdAt', 'status', 'verdict', 'score', 'maxScore', 'queueAttempt', 'assessment').limit(pageSize + 1);
  if (after) query = query.startAfter(after);
  const result = await query.get();
  const page = result.docs.slice(0, pageSize);
  const lessonTitles = new Map((course.sections ?? []).flatMap(({ lessons }) => lessons.map(({ id, title }) => [id, title] as const)));
  const userIds = [...new Set(page.map((doc) => doc.get('userId')).filter((id): id is string => documentIdSchema.safeParse(id).success))];
  const users = userIds.length
    ? await db.getAll(...userIds.map((id) => db.collection('users').doc(id)), { fieldMask: ['displayName'] }) : [];
  const names = new Map(users.map((user) => [user.id, user.get('displayName')]));
  const items = await withLanguageDetails(page.map((doc) => {
    const { userId, lessonId, language, createdAt, status, verdict, score, maxScore, queueAttempt, assessment } = doc.data();
    const name = names.get(userId);
    return { id: doc.id, userId, lessonId, lessonTitle: lessonTitles.get(lessonId) ?? null,
      userName: typeof name === 'string' && name.trim() ? name : null, language, createdAt: createdAt?.toDate().toISOString() ?? null, status,
      verdict: verdict ?? null, score: score ?? null, maxScore: maxScore ?? null, assessment: Boolean(assessment),
      canRejudge: status === 'COMPLETED' && verdict === 'INTERNAL_ERROR' && Number.isInteger(queueAttempt) };
  }));
  return { items, next: result.size > pageSize ? page.at(-1)!.id : null };
}
