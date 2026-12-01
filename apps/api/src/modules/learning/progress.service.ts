import { db, Timestamp } from '../../db/firestore.js';
import { AppError } from '../../errors/AppError.js';
import type { UserResponse } from '../../types/auth.types.js';
import type { AssessmentDocument } from '../instructor/assessment.service.js';
import { courseProgress, enrollmentKey, learningAccess, learningLesson, requireEnrollment, summarizeProgress } from './learning-access.js';
import type { CourseProgress } from './learning-access.js';

const attempts = db.collection('quiz_attempts');

export async function completeLesson(user: UserResponse, courseId: string, lessonId: string) {
  return db.runTransaction(async (transaction) => {
    const access = await learningAccess(transaction, courseId, user);
    requireEnrollment(access);
    const { data } = await learningLesson(transaction, access, lessonId);
    if (data.type !== 'TEXT' && data.type !== 'VIDEO') {
      throw new AppError(422, 'LESSON_NOT_MARKABLE', 'Chỉ bài văn bản và video liên kết được xác nhận thủ công.');
    }
    const ref = courseProgress.doc(enrollmentKey(user.id, courseId));
    const progress = (await transaction.get(ref)).get('lessons') as CourseProgress | undefined ?? {};
    if (data.type === 'VIDEO' && data.videoAsset && !progress[lessonId]?.completedAt) {
      throw new AppError(422, 'VIDEO_WATCH_REQUIRED', 'Hãy xem ít nhất 90% video để hoàn thành bài học.');
    }
    if (!progress[lessonId]?.completedAt) {
      progress[lessonId] = { ...progress[lessonId], completedAt: Timestamp.now() };
      transaction.set(ref, { courseId, userId: user.id, lessons: progress });
    }
    return summarizeProgress(access.course, progress);
  });
}

type QuizInput = { attemptId: string; revision: string; answers: number[][] };
type QuizResult = {
  score: number;
  passed: boolean;
  correctCount: number;
  questions: { correct: boolean; correctChoiceIndices: number[]; explanation: string }[];
};

export async function submitQuiz(user: UserResponse, courseId: string, lessonId: string, input: QuizInput) {
  return db.runTransaction(async (transaction) => {
    const access = await learningAccess(transaction, courseId, user);
    requireEnrollment(access);
    const { data, revision } = await learningLesson(transaction, access, lessonId);
    if (data.type !== 'QUIZ' || data.questions.length === 0) {
      throw new AppError(422, 'QUIZ_UNAVAILABLE', 'Mục học này chưa có câu hỏi trắc nghiệm.');
    }
    // Legacy assessments may still reference practice quizzes. Include timezone offsets in the query window.
    const nowMs = Date.now();
    const upcoming = await transaction.get(access.ref.collection('assessments')
      .where('closesAt', '>', new Date(nowMs - 86_400_000).toISOString()).select('closesAt', 'items'));
    if (upcoming.docs.some((document) => {
      const assessment = document.data() as AssessmentDocument;
      return Date.parse(assessment.closesAt) > nowMs && assessment.items.some((item) => item.kind === 'QUIZ' && item.lessonId === lessonId);
    })) {
      throw new AppError(409, 'QUIZ_RESERVED_FOR_ASSESSMENT', 'Mục trắc nghiệm này sẽ mở lại sau khi bài đánh giá liên quan kết thúc.');
    }

    const progressRef = courseProgress.doc(enrollmentKey(user.id, courseId));
    const progress = (await transaction.get(progressRef)).get('lessons') as CourseProgress | undefined ?? {};
    const attemptRef = attempts.doc(`${user.id}_${input.attemptId}`);
    const previous = await transaction.get(attemptRef);
    // Firestore does not support directly nested arrays in documents.
    const selections = input.answers.map((choices) => ({ choices }));
    if (previous.exists) {
      if (previous.get('courseId') !== courseId || previous.get('lessonId') !== lessonId ||
          previous.get('revision') !== input.revision || JSON.stringify(previous.get('selections')) !== JSON.stringify(selections)) {
        throw new AppError(409, 'QUIZ_ATTEMPT_CONFLICT', 'Lượt nộp này đã được sử dụng.');
      }
      return { ...(previous.get('result') as QuizResult), progress: summarizeProgress(access.course, progress) };
    }
    if (input.revision !== revision) {
      throw new AppError(409, 'QUIZ_UPDATED', 'Bộ câu hỏi vừa thay đổi. Hãy tải lại trước khi nộp.');
    }
    if (input.answers.length !== data.questions.length) {
      throw new AppError(400, 'INVALID_QUIZ_ANSWERS', 'Số câu trả lời không khớp với bộ câu hỏi.');
    }

    const questions = data.questions.map(({ choices, mode, explanation }, index) => {
      const selected = input.answers[index];
      if ((mode === 'SINGLE' && selected.length > 1) || selected.some((choice) => choice >= choices.length)) {
        throw new AppError(400, 'INVALID_QUIZ_ANSWERS', 'Có lựa chọn không hợp lệ.');
      }
      const correctChoiceIndices = choices.flatMap((choice, choiceIndex) => choice.isCorrect ? [choiceIndex] : []);
      const correct = selected.length === correctChoiceIndices.length && selected.every((choice) => choices[choice].isCorrect);
      return { correct, correctChoiceIndices, explanation };
    });
    const correctCount = questions.filter(({ correct }) => correct).length;
    const score = correctCount * 100 / questions.length;
    const passed = score >= data.passingScore;
    const result: QuizResult = { score, passed, correctCount, questions };
    const now = Timestamp.now();
    const existing = progress[lessonId] ?? {};
    progress[lessonId] = { ...existing, bestQuizScore: Math.max(existing.bestQuizScore ?? 0, score) };
    if (passed && !existing.completedAt) progress[lessonId].completedAt = now;

    transaction.create(attemptRef, { userId: user.id, courseId, lessonId, revision, selections, result, createdAt: now });
    transaction.set(progressRef, { userId: user.id, courseId, lessons: progress });
    return { ...result, progress: summarizeProgress(access.course, progress) };
  });
}
