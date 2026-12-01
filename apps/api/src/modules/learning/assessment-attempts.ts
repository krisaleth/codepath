import { randomInt, randomUUID } from 'node:crypto';
import type { Transaction } from 'firebase-admin/firestore';
import { z } from 'zod';
import { env } from '../../config/env.js';
import { db, FieldValue, Timestamp } from '../../db/firestore.js';
import { AppError } from '../../errors/AppError.js';
import type { UserResponse } from '../../types/auth.types.js';
import { languageIdSchema } from '../catalog/catalog.config.js';
import type { LanguageId } from '../catalog/catalog.config.js';
import { withLanguageDetails } from '../catalog/catalog.service.js';
import { enqueueGrading, gradingEnabled } from '../grading/queue.js';
import type { GradingJob } from '../grading/queue.js';
import { queuedDeadline, snapshotRef, submissions } from '../grading/submissions.js';
import type { Grade, Submission } from '../grading/submissions.js';
import { readAssessment } from '../instructor/assessment.service.js';
import type { AssessmentDocument } from '../instructor/assessment.service.js';
import { courses } from '../instructor/course.service.js';
import { codeSource } from '../sandbox/code-sandbox.js';
import { learningAccess, requireEnrollment } from './learning-access.js';

const attempts = db.collection('assessment_attempts');
const states = db.collection('assessment_attempt_state');
const stateRef = (userId: string, assessmentId: string) => states.doc(`${userId}_${assessmentId}`);
const assessmentRef = (courseId: string, assessmentId: string) => courses.doc(courseId).collection('assessments').doc(assessmentId);

export const answerInput = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('QUIZ'), choices: z.array(z.number().int().nonnegative()).max(1000) }).strict(),
  z.object({ kind: z.literal('CODING'), language: languageIdSchema, code: codeSource }).strict(),
]);

type Answer = z.infer<typeof answerInput>;
type ItemGrade = { points: number; score: number; verdict?: Submission['verdict'] | 'SKIPPED'; pending?: true; correct?: boolean };
type Attempt = {
  userId: string; courseId: string; assessmentId: string; number: number; status: 'IN_PROGRESS' | 'SUBMITTED' | 'GRADED';
  startedAt: number; dueAt: number; autoSubmitAt?: ReturnType<typeof Timestamp.now>;
  order: { id: string; choices?: number[] }[]; grades?: Record<string, ItemGrade>;
  score?: number; submittedAt?: number; gradedAt?: number; tabLeaves?: number;
  historyKey: string;
};
type State = { used: number; activeId: string | null; latestId: string | null; bestScore: number | null };
const initialState: State = { used: 0, activeId: null, latestId: null, bestScore: null };
const historyPrefix = (userId: string, assessmentId: string) => `${userId}/${assessmentId}/`;

function arrange<T>(items: T[], shuffle: boolean) {
  if (!shuffle) return items;
  for (let index = items.length - 1; index > 0; index--) {
    const other = randomInt(index + 1);
    [items[index], items[other]] = [items[other], items[index]];
  }
  return items;
}

function attemptNotFound() {
  return new AppError(404, 'ATTEMPT_NOT_FOUND', 'Không tìm thấy lần làm bài.');
}

function canEdit(attempt: Attempt, now: number) {
  return attempt.status === 'IN_PROGRESS' && attempt.autoSubmitAt!.toMillis() > now;
}

function summary(id: string, document: AssessmentDocument, state: State) {
  const { title, description, opensAt, closesAt, durationMinutes, totalScore, passingScore, attemptLimit } = document;
  return { id, title, description, opensAt, closesAt, durationMinutes, totalScore, passingScore, attemptLimit,
    attemptsUsed: state.used, activeId: state.activeId, latestId: state.latestId, bestScore: state.bestScore };
}

export async function listLearningAssessments(user: UserResponse, courseId: string) {
  await db.runTransaction(async (transaction) => requireEnrollment(await learningAccess(transaction, courseId, user)), { readOnly: true });
  const docs = await courses.doc(courseId).collection('assessments').get();
  const progress = docs.empty ? [] : await db.getAll(...docs.docs.map(({ id }) => stateRef(user.id, id)));
  return docs.docs.map((doc, index) => summary(doc.id, readAssessment(doc), progress[index].data() as State | undefined ?? initialState));
}

export async function assessmentScores(userId: string, courseId: string) {
  const exams = await courses.doc(courseId).collection('assessments').select('title', 'totalScore').get();
  if (exams.empty) return [];
  const records = await db.getAll(...exams.docs.map(({ id }) => stateRef(userId, id)));
  return exams.docs.flatMap((exam, index) => {
    const bestScore = records[index].get('bestScore');
    return typeof bestScore === 'number' ? [{ id: exam.id, title: exam.get('title') as string,
      totalScore: exam.get('totalScore') as number, bestScore }] : [];
  });
}

export async function listAssessmentAttempts(user: UserResponse, courseId: string, assessmentId: string, after?: string) {
  const prefix = historyPrefix(user.id, assessmentId);
  let page = attempts.where('historyKey', '>=', prefix).where('historyKey', '<', `${prefix}~`).orderBy('historyKey', 'desc');
  if (after) {
    const current = (await attempts.doc(after).get()).data() as Attempt | undefined;
    if (!current || current.userId !== user.id || current.courseId !== courseId || current.assessmentId !== assessmentId) throw attemptNotFound();
    page = page.startAfter(current.historyKey);
  }
  const result = await page.select('courseId', 'number', 'status', 'score', 'startedAt').limit(11).get();
  const items = result.docs.slice(0, 10).filter((doc) => doc.get('courseId') === courseId).map((doc) => ({
    attemptId: doc.id, number: doc.get('number') as number, status: doc.get('status') as Attempt['status'],
    score: doc.get('score') as number | undefined ?? null, startedAt: doc.get('startedAt') as number,
  }));
  return { items, next: result.size > 10 ? result.docs[9].id : null };
}

export async function startAssessment(user: UserResponse, courseId: string, assessmentId: string) {
  const ref = attempts.doc(randomUUID());
  const saved = await db.runTransaction(async (transaction) => {
    requireEnrollment(await learningAccess(transaction, courseId, user));
    const assessment = readAssessment(await transaction.get(assessmentRef(courseId, assessmentId)));
    const progress = stateRef(user.id, assessmentId);
    const state = (await transaction.get(progress)).data() as State | undefined ?? initialState;
    if (state.activeId) return state.activeId;
    const now = Date.now();
    const closes = Date.parse(assessment.closesAt);
    if (now < Date.parse(assessment.opensAt) || now >= closes) throw new AppError(409, 'ASSESSMENT_CLOSED', 'Bài đánh giá nằm ngoài thời gian mở.');
    if (state.used >= assessment.attemptLimit) throw new AppError(409, 'ATTEMPT_LIMIT', 'Bạn đã dùng hết số lần làm bài.');
    if (!gradingEnabled && assessment.items.some(({ kind }) => kind === 'CODING')) {
      throw new AppError(503, 'GRADING_UNAVAILABLE', 'Hệ thống chấm bài code đang gián đoạn.');
    }
    const dueAt = Math.min(closes, now + assessment.durationMinutes * 60_000);
    const attempt: Attempt = {
      userId: user.id, courseId, assessmentId, number: state.used + 1, status: 'IN_PROGRESS', startedAt: now, dueAt,
      historyKey: `${historyPrefix(user.id, assessmentId)}${String(state.used + 1).padStart(16, '0')}/${ref.id}`,
      autoSubmitAt: Timestamp.fromMillis(dueAt + env.ASSESSMENT_GRACE_SECONDS * 1000), tabLeaves: 0,
      order: arrange(assessment.items.map((item) => ({ id: item.id, ...(item.kind === 'QUIZ' ? {
        choices: arrange(item.content.choices.map((_, index) => index), assessment.shuffleChoices),
      } : {}) })), assessment.shuffleQuestions),
    };
    transaction.create(ref, attempt);
    transaction.set(progress, { ...state, used: attempt.number, activeId: ref.id, latestId: ref.id });
    return ref.id;
  });
  return getAssessmentAttempt(user, courseId, assessmentId, saved);
}

async function ownAttempt(transaction: Transaction, user: UserResponse, courseId: string, assessmentId: string, attemptId: string) {
  const ref = attempts.doc(attemptId);
  const attempt = (await transaction.get(ref)).data() as Attempt | undefined;
  if (!attempt || attempt.userId !== user.id || attempt.courseId !== courseId || attempt.assessmentId !== assessmentId) throw attemptNotFound();
  return { ref, attempt, assessment: readAssessment(await transaction.get(assessmentRef(courseId, assessmentId))) };
}

export async function saveAssessmentAnswer(user: UserResponse, courseId: string, assessmentId: string, attemptId: string, itemId: string, answer: Answer) {
  return db.runTransaction(async (transaction) => {
    requireEnrollment(await learningAccess(transaction, courseId, user));
    const { ref, attempt, assessment } = await ownAttempt(transaction, user, courseId, assessmentId, attemptId);
    if (!canEdit(attempt, Date.now())) throw new AppError(409, 'ATTEMPT_FINISHED', 'Lần làm đã hết giờ hoặc đã nộp.');
    const item = assessment.items.find(({ id }) => id === itemId);
    if (!item || item.kind !== answer.kind) throw new AppError(422, 'INVALID_ANSWER', 'Mục này không nhận loại câu trả lời đã gửi.');
    if (item.kind === 'QUIZ' && answer.kind === 'QUIZ') {
      if (answer.choices.some((index) => index >= item.content.choices.length) || new Set(answer.choices).size !== answer.choices.length ||
          (item.content.mode === 'SINGLE' && answer.choices.length > 1)) throw new AppError(422, 'INVALID_ANSWER', 'Có lựa chọn không hợp lệ.');
    }
    if (item.kind === 'CODING' && answer.kind === 'CODING' && !item.content.languages.some(({ language }) => language === answer.language)) {
      throw new AppError(422, 'INVALID_ANSWER', 'Ngôn ngữ này chưa bật cho bài tập.');
    }
    transaction.set(ref.collection('answers').doc(itemId), answer);
    return { saved: true };
  });
}

function finishScore(assessment: AssessmentDocument, grades: Record<string, ItemGrade>) {
  const max = assessment.items.reduce((total, item) => total + item.points, 0);
  return Object.values(grades).reduce((total, item) => total + item.score, 0) / max * assessment.totalScore;
}

async function submitAttempt(attemptId: string, actor?: UserResponse, context?: { courseId: string; assessmentId: string }) {
  const ref = attempts.doc(attemptId);
  const jobs = await db.runTransaction(async (transaction) => {
    const attempt = (await transaction.get(ref)).data() as Attempt | undefined;
    if (!attempt || actor && (attempt.userId !== actor.id || attempt.courseId !== context?.courseId ||
        attempt.assessmentId !== context?.assessmentId)) throw attemptNotFound();
    const now = Date.now();
    if (attempt.status !== 'IN_PROGRESS' || (!actor && canEdit(attempt, now))) return [];
    const assessment = readAssessment(await transaction.get(assessmentRef(attempt.courseId, attempt.assessmentId)));
    const progress = stateRef(attempt.userId, attempt.assessmentId);
    const state = (await transaction.get(progress)).data() as State;
    const answers = new Map((await transaction.get(ref.collection('answers'))).docs.map((doc) => [doc.id, doc.data() as Answer]));
    const grades: Record<string, ItemGrade> = {};
    const planned: GradingJob[] = [];
    for (const item of assessment.items) {
      const answer = answers.get(item.id);
      if (item.kind === 'QUIZ') {
        const order = attempt.order.find(({ id }) => id === item.id)!.choices!;
        const choices = answer?.kind === 'QUIZ' ? answer.choices.map((index) => order[index]) : [];
        const correct = choices.length === item.content.choices.filter(({ isCorrect }) => isCorrect).length &&
          choices.every((index) => item.content.choices[index]?.isCorrect);
        grades[item.id] = { points: item.points, score: correct ? item.points : 0, correct };
        continue;
      }
      if (answer?.kind !== 'CODING' || !answer.code.trim()) {
        grades[item.id] = { points: item.points, score: 0, verdict: 'SKIPPED' };
        continue;
      }
      const submissionRef = submissions.doc(`assessment_${attemptId}_${item.id}`);
      const submission: Submission = {
        id: item.id, userId: attempt.userId, courseId: attempt.courseId, lessonId: item.lessonId, code: answer.code,
        revision: attempt.assessmentId, language: answer.language, assessment: { attemptId, itemId: item.id },
        status: 'QUEUED', queueAttempt: 0, createdAt: Timestamp.fromMillis(now), recoverAt: queuedDeadline(now),
        verdict: null, score: null, maxScore: item.content.testCases.reduce((total, test) => total + test.weight, 0),
      };
      transaction.create(submissionRef, submission);
      const { testCases, timeLimitMs, memoryLimitMb } = item.content;
      transaction.create(snapshotRef(submissionRef), { testCases, timeLimitMs, memoryLimitMb });
      grades[item.id] = { points: item.points, score: 0, pending: true };
      planned.push({ key: submissionRef.id, attempt: 0 });
    }
    const score = planned.length ? undefined : finishScore(assessment, grades);
    transaction.update(ref, { status: score === undefined ? 'SUBMITTED' : 'GRADED', submittedAt: now,
      autoSubmitAt: FieldValue.delete(), grades, ...(score === undefined ? {} : { score, gradedAt: now }) });
    transaction.set(progress, { ...state, activeId: null,
      bestScore: score === undefined ? state.bestScore : Math.max(state.bestScore ?? 0, score) });
    return planned;
  });
  for (const job of jobs) void enqueueGrading(job).catch(() => console.error('[assessment] Enqueue failed', { attemptId }));
}

export async function submitAssessment(user: UserResponse, courseId: string, assessmentId: string, attemptId: string) {
  await submitAttempt(attemptId, user, { courseId, assessmentId });
  return getAssessmentAttempt(user, courseId, assessmentId, attemptId);
}

export async function gradeAssessmentItem(transaction: Transaction, submission: Submission, grade: Grade) {
  const link = submission.assessment!;
  const ref = attempts.doc(link.attemptId);
  const attempt = (await transaction.get(ref)).data() as Attempt | undefined;
  const current = attempt?.grades?.[link.itemId];
  if (!attempt || attempt.status !== 'SUBMITTED' || !current || !attempt.grades) return;
  const assessment = readAssessment(await transaction.get(assessmentRef(attempt.courseId, attempt.assessmentId)));
  const progress = stateRef(attempt.userId, attempt.assessmentId);
  const state = (await transaction.get(progress)).data() as State;
  const score = grade.score === null || !submission.maxScore ? 0 : grade.score / submission.maxScore * current.points;
  const grades: Record<string, ItemGrade> = { ...attempt.grades, [link.itemId]: { points: current.points, score, verdict: grade.verdict } };
  const finished = Object.values(grades).every((item) => !item.pending && item.verdict !== 'INTERNAL_ERROR');
  if (finished) {
    const total = finishScore(assessment, grades);
    transaction.update(ref, { grades, status: 'GRADED', score: total, gradedAt: Date.now() });
    transaction.set(progress, { ...state, bestScore: Math.max(state.bestScore ?? 0, total) });
  } else transaction.update(ref, { grades });
}

export async function getAssessmentAttempt(user: UserResponse, courseId: string, assessmentId: string, attemptId: string) {
  const result = await db.runTransaction(async (transaction) => {
    const { ref, attempt, assessment } = await ownAttempt(transaction, user, courseId, assessmentId, attemptId);
    const state = (await transaction.get(stateRef(user.id, assessmentId))).data() as State;
    const now = Date.now();
    if (attempt.status === 'IN_PROGRESS' && !canEdit(attempt, now)) return null;
    const drafts = await transaction.get(ref.collection('answers'));
    const noMoreAttempts = !state.activeId && (state.used >= assessment.attemptLimit || now >= Date.parse(assessment.closesAt));
    const reveal = attempt.status === 'GRADED' && (assessment.answerVisibility === 'AFTER_GRADED' || noMoreAttempts);
    const codeLanguages = await withLanguageDetails(assessment.items.flatMap((item) => item.kind === 'CODING'
      ? item.content.languages.map(({ language }) => ({ language })) : []), transaction);
    const languageById = new Map(codeLanguages.map((option) => [option.language, option]));
    const items = attempt.order.map((order) => {
      const item = assessment.items.find(({ id }) => id === order.id)!;
      const base = { id: item.id, kind: item.kind, points: item.points, ...(reveal ? { grade: attempt.grades?.[item.id] } : {}) };
      if (item.kind === 'QUIZ') return { ...base, prompt: item.content.prompt, mode: item.content.mode,
        choices: order.choices!.map((index) => item.content.choices[index].text),
        ...(reveal ? { correctChoices: order.choices!.flatMap((source, index) => item.content.choices[source].isCorrect ? [index] : []),
          explanation: item.content.explanation } : {}) };
      return { ...base, prompt: item.content.problem,
        languages: item.content.languages.map(({ language, starterCode }) => ({ ...languageById.get(language), language, starterCode })) };
    });
    return { number: attempt.number, status: attempt.status, serverNow: now, dueAt: attempt.dueAt,
      score: attempt.score ?? null, ...summary(assessmentId, assessment, state), assessmentId, attemptId,
      waitingForRejudge: Object.values(attempt.grades ?? {}).some(({ verdict }) => verdict === 'INTERNAL_ERROR'),
      items, answers: Object.fromEntries(drafts.docs.map((doc) => [doc.id, doc.data() as Answer])) };
  }, { readOnly: true });
  if (result) return result;
  await submitAttempt(attemptId);
  return getAssessmentAttempt(user, courseId, assessmentId, attemptId);
}

export async function recordAssessmentTab(user: UserResponse, courseId: string, assessmentId: string, attemptId: string) {
  await db.runTransaction(async (transaction) => {
    const { ref, attempt } = await ownAttempt(transaction, user, courseId, assessmentId, attemptId);
    if (canEdit(attempt, Date.now())) transaction.update(ref, { tabLeaves: FieldValue.increment(1) });
  });
  return { recorded: true };
}

export async function recoverAssessments() {
  const overdue = await attempts.where('autoSubmitAt', '<=', Timestamp.now()).orderBy('autoSubmitAt').select().limit(25).get();
  const results = await Promise.allSettled(overdue.docs.map(({ id }) => submitAttempt(id)));
  if (results.some(({ status }) => status === 'rejected')) console.error('[assessment] Some expired attempts could not be submitted');
}
