import { createHash } from 'node:crypto';
import type { DocumentData } from 'firebase-admin/firestore';
import { Timestamp } from '../../db/firestore.js';
import { isBuiltinLanguage } from '../../modules/catalog/catalog.config.js';
import type { BuiltinLanguageId } from '../../modules/catalog/catalog.config.js';
import type { Grade, Submission, Verdict } from '../../modules/grading/submissions.js';
import type { AssessmentDocument } from '../../modules/instructor/assessment.service.js';
import type { LessonInput } from '../../modules/instructor/course.schema.js';
import type { CodingLesson } from '../../modules/instructor/reference-proof.js';
import type { CourseProgress } from '../../modules/learning/learning-access.js';
import { enrollmentKey } from '../../modules/learning/learning-access.js';

export type AddDocument = (path: string, data: DocumentData) => void;
export type SavedLesson = { id: string; data: LessonInput };
type AssessmentItem = AssessmentDocument['items'][number];
type QuizLesson = Extract<LessonInput, { type: 'QUIZ' }>;
type Lesson<Type extends LessonInput> = { id: string; data: Type };

export const tick = (millis: number) => Timestamp.fromMillis(millis);
export const day = 86_400_000;

export function demoId(key: string) {
  const hex = createHash('sha256').update(`codepath-campus-v1/${key}`).digest('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-8${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

export function assessmentItems(quiz: Lesson<QuizLesson>, coding: Lesson<CodingLesson>, scope: string): AssessmentDocument['items'] {
  return [
    { kind: 'QUIZ', id: demoId(`${scope}/quiz`), lessonId: quiz.id, lessonTitle: quiz.data.title,
      questionIndex: 0, content: quiz.data.questions[0], points: 3 },
    { kind: 'CODING', id: demoId(`${scope}/code`), lessonId: coding.id, lessonTitle: coding.data.title,
      content: coding.data, points: 7 },
  ];
}

function submittedCode(language: BuiltinLanguageId, verdict: Verdict, reference: string, output: string) {
  if (verdict === 'ACCEPTED' || verdict === 'INTERNAL_ERROR') return reference;
  if (verdict === 'COMPILE_ERROR') return { python3: 'print(', javascript: 'const result = ;', cpp17: 'int main( {' }[language];
  if (verdict === 'RUNTIME_ERROR') return { python3: 'raise ValueError("Thiếu dữ liệu")', javascript: 'throw new Error("Thiếu dữ liệu");',
    cpp17: 'int main(){ return 1; }' }[language];
  const value = JSON.stringify(output);
  return { python3: `print(${value})`, javascript: `console.log(${value});`,
    cpp17: `#include <iostream>\nint main(){ std::cout << ${value} << '\\n'; }` }[language];
}

function outcome(lesson: CodingLesson, verdict: Verdict, output: string, language: Submission['language']): Grade {
  if (verdict === 'INTERNAL_ERROR') return { verdict, score: null, tests: [] };
  const tests = (verdict === 'COMPILE_ERROR' ? lesson.testCases.slice(0, 1) : lesson.testCases).map((test) => {
    const stdout = verdict === 'ACCEPTED' ? `${test.expectedOutput}\n` : verdict === 'PARTIAL' || verdict === 'WRONG_ANSWER' ? `${output}\n` : '';
    const passed = stdout !== '' && stdout.trimEnd() === test.expectedOutput;
    if (test.isHidden) return { passed };
    const stderr = verdict === 'COMPILE_ERROR' ? (language === 'python3' ? 'SyntaxError: thiếu dấu ngoặc đóng' : 'Lỗi cú pháp trong mã nộp')
      : verdict === 'RUNTIME_ERROR' ? 'Chương trình kết thúc với mã lỗi.' : '';
    return { passed, stdout, stderr, outputTruncated: false };
  });
  return { verdict, tests, score: tests.reduce((score, test, index) => score + (test.passed ? lesson.testCases[index].weight : 0), 0) };
}

function stageSubmission(add: AddDocument, context: { scope: string; userId: string; courseId: string; lessonId: string;
  lesson: CodingLesson; verdict: Verdict; at: number; variant: number; assessment?: Submission['assessment'] }) {
  const { scope, userId, courseId, lessonId, lesson, verdict, at, variant, assessment } = context;
  const id = demoId(scope);
  const key = assessment ? `assessment_${assessment.attemptId}_${assessment.itemId}` : `${userId}_${id}`;
  const language = lesson.languages[variant % lesson.languages.length];
  if (!isBuiltinLanguage(language.language)) throw new Error(`Không có dữ liệu demo cho ${language.language}.`);
  const output = verdict === 'PARTIAL' ? lesson.testCases[0].expectedOutput : 'KHONG_RO';
  const grading = outcome(lesson, verdict, output, language.language);
  const maxScore = lesson.testCases.reduce((total, test) => total + test.weight, 0);
  const gradingDurationMs = 450 + (variant % 12) * 157 + (language.language === 'cpp17' ? 1200 : 0);
  const history = createHash('sha256').update(JSON.stringify([userId, courseId, lessonId])).digest('hex');
  const submission: Submission = {
    id: assessment?.itemId ?? id, userId, courseId, lessonId, language: language.language,
    revision: assessment?.attemptId ?? `${Math.floor(at / 1000)}:0`,
    code: submittedCode(language.language, verdict, language.referenceSolution, output), status: 'COMPLETED',
    createdAt: tick(at), startedAt: tick(at + 220), finishedAt: tick(at + 220 + gradingDurationMs), gradingDurationMs,
    queueAttempt: 0, requeueCount: 0, maxScore, ...grading,
    ...(assessment ? { assessment } : { historyKey: `${history}/${String(at).padStart(13, '0')}/${id}` }),
  };
  const { timeLimitMs, memoryLimitMb, testCases } = lesson;
  add(`submissions/${key}`, submission);
  add(`submissions/${key}/grading_snapshot/tests`, { timeLimitMs, memoryLimitMb, testCases });
  return { score: submission.score ?? 0, maxScore, language: submission.language, code: submission.code };
}

function stageQuiz(add: AddDocument, context: { userId: string; courseId: string; quiz: Lesson<QuizLesson>; at: number; passed: boolean }) {
  const { userId, courseId, quiz, at, passed } = context;
  const selections = quiz.data.questions.map((question, index) => ({ choices: question.choices.flatMap(({ isCorrect }, choice) =>
    isCorrect && (passed || index === 0) ? [choice] : []) }));
  const questions = quiz.data.questions.map((question, index) => ({
    correct: passed || index === 0, explanation: question.explanation,
    correctChoiceIndices: question.choices.flatMap(({ isCorrect }, choice) => isCorrect ? [choice] : []),
  }));
  const correctCount = questions.filter(({ correct }) => correct).length;
  const score = correctCount * 100 / questions.length;
  add(`quiz_attempts/${userId}_${demoId(`${userId}/${quiz.id}/quiz-attempt`)}`, { userId, courseId, lessonId: quiz.id,
    revision: `${Math.floor(at / 1000)}:0`, selections, result: { correctCount, score, passed: score >= quiz.data.passingScore, questions }, createdAt: tick(at) });
  return score;
}

function stageAssessment(add: AddDocument, context: { userId: string; courseId: string; assessmentId: string; assessment: AssessmentDocument;
  at: number; variant: number; active: boolean }) {
  const { userId, courseId, assessmentId, assessment, at, variant, active } = context;
  const attemptId = demoId(`${userId}/${assessmentId}/attempt`);
  const dueAt = at + assessment.durationMinutes * 60_000;
  const grades: Record<string, { points: number; score: number; correct?: boolean; verdict?: Verdict }> = {};
  const choiceOrder = (item: AssessmentItem) => item.kind === 'QUIZ' ? item.content.choices.map((_, i) => i).reverse() : [];
  const order = assessment.items.map((item) => ({ id: item.id, ...(item.kind === 'QUIZ' ? { choices: choiceOrder(item) } : {}) }));
  for (const item of assessment.items) {
    const answerPath = `assessment_attempts/${attemptId}/answers/${item.id}`;
    if (item.kind === 'QUIZ') {
      const correct = variant % 6 !== 4;
      const choice = choiceOrder(item).findIndex((original) => item.content.choices[original].isCorrect === correct);
      add(answerPath, { kind: 'QUIZ', choices: [choice] });
      if (!active) grades[item.id] = { points: item.points, score: correct ? item.points : 0, correct };
    } else if (!active) {
      const verdict = variant % 6 === 0 ? 'WRONG_ANSWER' : variant % 3 === 0 ? 'PARTIAL' : 'ACCEPTED';
      const result = stageSubmission(add, { scope: `${attemptId}/${item.id}`, userId, courseId, lessonId: item.lessonId, lesson: item.content,
        verdict, at: at + 9 * 60_000, variant, assessment: { attemptId, itemId: item.id } });
      grades[item.id] = { points: item.points, score: result.score / result.maxScore * item.points, verdict };
      add(answerPath, { kind: 'CODING', language: result.language, code: result.code });
    }
  }
  const points = assessment.items.reduce((total, item) => total + item.points, 0);
  const score = Object.values(grades).reduce((total, grade) => total + grade.score, 0) / points * assessment.totalScore;
  add(`assessment_attempts/${attemptId}`, {
    userId, courseId, assessmentId, number: 1, status: active ? 'IN_PROGRESS' : 'GRADED', startedAt: at, dueAt, order,
    historyKey: `${userId}/${assessmentId}/0000000000000001/${attemptId}`, tabLeaves: variant % 3,
    ...(active ? { autoSubmitAt: tick(dueAt + 10_000) } : { score, grades, submittedAt: at + 9 * 60_000, gradedAt: at + 9 * 60_000 + 2500 }),
  });
  add(`assessment_attempt_state/${userId}_${assessmentId}`, {
    used: 1, activeId: active ? attemptId : null, latestId: attemptId, bestScore: active ? null : score,
  });
}

export function courseActivity(add: AddDocument, context: { courseId: string; lessons: SavedLesson[]; members: string[]; courseNumber: number;
  publishedAt: number; now: number; archived: boolean; assessmentId: string; assessment: AssessmentDocument }) {
  const { courseId, lessons, members, courseNumber, publishedAt, now, archived, assessmentId, assessment } = context;
  const reading = lessons.filter(({ data }) => data.type === 'TEXT' || data.type === 'VIDEO');
  const coding = lessons.filter((lesson): lesson is Lesson<CodingLesson> => lesson.data.type === 'CODING');
  const quiz = lessons.find((lesson): lesson is Lesson<QuizLesson> => lesson.data.type === 'QUIZ')!;
  const distribution: Verdict[] = ['PARTIAL', 'COMPILE_ERROR', 'WRONG_ANSWER', 'INTERNAL_ERROR', 'ACCEPTED', 'RUNTIME_ERROR', 'ACCEPTED'];

  for (const [index, userId] of members.entries()) {
    const profile = (index + courseNumber * 3) % 10;
    const enrolledAt = publishedAt + ((index % 9) + 1) * day * 0.3;
    const activityUntil = archived ? Date.parse(assessment.closesAt) : now - 30 * 60_000;
    const at = (progress: number) => Math.floor(enrolledAt + (activityUntil - enrolledAt) * progress);
    add(`enrollments/${enrollmentKey(userId, courseId)}`, { courseId, userId, createdAt: tick(enrolledAt) });
    if (profile === 9) continue;
    const progress: CourseProgress = {};
    for (const { id } of reading.slice(0, profile % 3 + 1)) progress[id] = { completedAt: tick(at(0.22)) };
    if (profile < 8) {
      const score = stageQuiz(add, { userId, courseId, quiz, at: at(0.45), passed: profile % 4 !== 2 });
      progress[quiz.id] = { bestQuizScore: score, ...(score >= quiz.data.passingScore ? { completedAt: tick(at(0.45)) } : {}) };
    }
    for (const [lessonIndex, { id, data }] of coding.slice(0, profile < 3 ? 2 : 1).entries()) {
      const first = distribution[(index + courseNumber + lessonIndex) % distribution.length];
      const sequence: Verdict[] = profile < 6 && first !== 'ACCEPTED' && first !== 'INTERNAL_ERROR' ? [first, 'ACCEPTED'] : [first];
      for (const [attempt, verdict] of sequence.entries()) {
        const moment = at(0.35 + lessonIndex * 0.14 + attempt * 0.16);
        const { score } = stageSubmission(add, { scope: `${userId}/${id}/${attempt}`, userId, courseId, lessonId: id, lesson: data,
          verdict, at: moment, variant: index + courseNumber + attempt });
        const previous = progress[id] ?? {};
        if (verdict !== 'INTERNAL_ERROR') progress[id] = { ...previous, bestCodingScore: Math.max(previous.bestCodingScore ?? 0, score),
          ...(verdict === 'ACCEPTED' && !previous.completedAt ? { completedAt: tick(moment) } : {}) };
      }
    }
    add(`course_progress/${enrollmentKey(userId, courseId)}`, { courseId, userId, lessons: progress });
    const active = courseNumber === 0 && index === 0;
    if (active || profile < 5) {
      const startedAt = active ? now - 3 * 60_000 : at(0.82);
      stageAssessment(add, { userId, courseId, assessmentId, assessment, at: startedAt, variant: index + courseNumber, active });
    }
  }
}
