import { json, Router } from 'express';
import type { Request } from 'express';
import { z } from 'zod';
import { env } from '../../config/env.js';
import { AppError } from '../../errors/AppError.js';
import { requireAuth } from '../../middlewares/auth.js';
import { courseCatalogRateLimiter, pythonRunRateLimiter, quizAttemptRateLimiter, submissionRateLimiter, videoProgressRateLimiter } from '../../middlewares/rateLimiter.js';
import { sendData, sendResponse } from '../../middlewares/sendData.js';
import { languageIdSchema } from '../catalog/catalog.config.js';
import { documentIdSchema } from '../instructor/course.schema.js';
import { readLessonImage } from '../instructor/lesson-images.js';
import { getVideoPlayback, redirectLessonVideo, sendLessonHls } from '../instructor/lesson-videos.js';
import { getCourseForLearning, getLessonForLearning, listCatalogFilters, listMyCourses, listPublishedCourses } from './course-catalog.service.js';
import { setEnrollment } from './enrollment.service.js';
import { completeLesson, submitQuiz } from './progress.service.js';
import { saveVideoProgress, videoProgressInput } from './video-progress.js';
import { codeRunInput, runLessonCode } from './code-run.service.js';
import { getSubmission, listSubmissions, submissionFilters, submissionInput, submitCode } from '../grading/submissions.js';
import { answerInput, getAssessmentAttempt, listAssessmentAttempts, listLearningAssessments, recordAssessmentTab, saveAssessmentAnswer,
  startAssessment, submitAssessment } from './assessment-attempts.js';

export const publicCourseRouter: Router = Router();
export const learningRouter: Router = Router();

const catalogFilters = z.object({
  q: z.string().trim().max(160).optional(),
  categoryId: z.string().trim().max(200).optional(),
  difficulty: z.enum(['BEGINNER', 'INTERMEDIATE', 'ADVANCED']).optional(),
  language: languageIdSchema.optional(),
  sort: z.enum(['newest', 'popular']).default('newest'),
  page: z.coerce.number().int().min(1).default(1),
});

const quizInput = z.object({
  attemptId: documentIdSchema,
  revision: z.string().regex(/^\d+:\d+$/).max(30),
  answers: z.array(z.array(z.number().int().nonnegative()).refine(
    (choices) => new Set(choices).size === choices.length,
    'Một đáp án chỉ được chọn một lần.',
  )),
});

publicCourseRouter.get(['/', '/filters'], courseCatalogRateLimiter);
publicCourseRouter.use((req, res, next) => {
  res.set('Cache-Control', 'no-store');
  if (req.get('Authorization') === undefined) next();
  else void requireAuth(req, res, next);
});
publicCourseRouter.get('/', sendResponse((req) => listPublishedCourses(catalogFilters.parse(req.query))));
publicCourseRouter.get('/filters', sendResponse(() => listCatalogFilters()));
publicCourseRouter.get('/:courseId', sendResponse((req) =>
  getCourseForLearning(documentIdSchema.parse(req.params.courseId), req.user)));
publicCourseRouter.get('/:courseId/lessons/:lessonId', sendResponse((req) =>
  getLessonForLearning(documentIdSchema.parse(req.params.courseId), documentIdSchema.parse(req.params.lessonId), req.user)));
const lessonImageId = z.string().regex(/^[a-f0-9]{64}$/);
publicCourseRouter.get('/:courseId/lesson-images/:assetId', async (req, res, next) => {
  try {
    const image = await readLessonImage(documentIdSchema.parse(req.params.courseId), lessonImageId.parse(req.params.assetId),
      documentIdSchema.optional().parse(req.query.lessonId), req.user);
    res.type('image/webp').send(image);
  } catch (error) {
    next(error);
  }
});
publicCourseRouter.get('/:courseId/lesson-videos/:assetId/playback', sendResponse((req) => {
  const origin = req.get('Origin') ?? URL.parse(req.get('Referer') ?? '')?.origin ?? env.CORS_ORIGIN;
  return getVideoPlayback(documentIdSchema.parse(req.params.courseId), documentIdSchema.parse(req.params.assetId),
    documentIdSchema.optional().parse(req.query.lessonId), req.user, req.query.format === 'original', origin);
}));
publicCourseRouter.get('/:courseId/lesson-videos/:assetId/hls.m3u8', async (req, res, next) => {
  try {
    await sendLessonHls(req, res, documentIdSchema.parse(req.params.courseId), documentIdSchema.parse(req.params.assetId));
  } catch (error) {
    next(error);
  }
});
publicCourseRouter.get('/:courseId/lesson-videos/:assetId/stream', async (req, res, next) => {
  try {
    await redirectLessonVideo(req, res, documentIdSchema.parse(req.params.courseId), documentIdSchema.parse(req.params.assetId));
  } catch (error) {
    next(error);
  }
});

learningRouter.use(requireAuth, (req, res, next) => {
  res.set('Cache-Control', 'no-store');
  if (req.user?.role === 'ADMIN') {
    return next(new AppError(403, 'LEARNER_REQUIRED', 'Tài khoản quản trị dùng để kiểm duyệt nội dung.'));
  }
  next();
}, json({ limit: '600kb' }));

learningRouter.get('/courses', sendData((_, userId) => listMyCourses(userId)));
learningRouter.put('/courses/:courseId/enrollment', sendResponse((req) =>
  setEnrollment(req.user!, documentIdSchema.parse(req.params.courseId), true)));
learningRouter.delete('/courses/:courseId/enrollment', sendResponse((req) =>
  setEnrollment(req.user!, documentIdSchema.parse(req.params.courseId), false)));
learningRouter.put('/courses/:courseId/lessons/:lessonId/completion', sendResponse((req) =>
  completeLesson(req.user!, documentIdSchema.parse(req.params.courseId), documentIdSchema.parse(req.params.lessonId))));
learningRouter.put('/courses/:courseId/lessons/:lessonId/video-progress', videoProgressRateLimiter, sendResponse((req) =>
  saveVideoProgress(req.user!, documentIdSchema.parse(req.params.courseId), documentIdSchema.parse(req.params.lessonId),
    videoProgressInput.parse(req.body))));
learningRouter.post('/courses/:courseId/lessons/:lessonId/quiz-attempts', quizAttemptRateLimiter, sendResponse((req) =>
  submitQuiz(req.user!, documentIdSchema.parse(req.params.courseId), documentIdSchema.parse(req.params.lessonId), quizInput.parse(req.body))));
learningRouter.post('/courses/:courseId/lessons/:lessonId/run', pythonRunRateLimiter, sendResponse((req) =>
  runLessonCode(req.user!, documentIdSchema.parse(req.params.courseId), documentIdSchema.parse(req.params.lessonId), codeRunInput.parse(req.body))));

const submissionsPath = '/courses/:courseId/lessons/:lessonId/submissions';
learningRouter.post(submissionsPath, submissionRateLimiter, sendResponse((req) =>
  submitCode(req.user!, documentIdSchema.parse(req.params.courseId), documentIdSchema.parse(req.params.lessonId), submissionInput.parse(req.body)), 202));
learningRouter.get(submissionsPath, sendData((req, userId) =>
  listSubmissions(userId, documentIdSchema.parse(req.params.courseId), documentIdSchema.parse(req.params.lessonId), submissionFilters.parse(req.query))));
learningRouter.get(`${submissionsPath}/:submissionId`, sendData((req, userId) =>
  getSubmission(userId, documentIdSchema.parse(req.params.courseId), documentIdSchema.parse(req.params.lessonId),
    documentIdSchema.parse(req.params.submissionId))));

function assessmentParams(req: Request) {
  return [req.user!, documentIdSchema.parse(req.params.courseId), documentIdSchema.parse(req.params.assessmentId)] as const;
}

function attemptParams(req: Request) {
  return [...assessmentParams(req), documentIdSchema.parse(req.params.attemptId)] as const;
}

const assessmentsPath = '/courses/:courseId/assessments';
const attemptPath = `${assessmentsPath}/:assessmentId/attempts/:attemptId`;
learningRouter.get(assessmentsPath, sendResponse((req) => listLearningAssessments(req.user!, documentIdSchema.parse(req.params.courseId))));
learningRouter.get(`${assessmentsPath}/:assessmentId/attempts`, sendResponse((req) => listAssessmentAttempts(...assessmentParams(req),
  documentIdSchema.optional().parse(req.query.after))));
learningRouter.post(`${assessmentsPath}/:assessmentId/start`, sendResponse((req) => startAssessment(...assessmentParams(req))));
learningRouter.get(attemptPath, sendResponse((req) => getAssessmentAttempt(...attemptParams(req))));
learningRouter.put(`${attemptPath}/answers/:itemId`, sendResponse((req) => saveAssessmentAnswer(...attemptParams(req),
  documentIdSchema.parse(req.params.itemId), answerInput.parse(req.body))));
learningRouter.post(`${attemptPath}/submit`, sendResponse((req) => submitAssessment(...attemptParams(req))));
learningRouter.post(`${attemptPath}/tab-leave`, sendResponse((req) => recordAssessmentTab(...attemptParams(req))));
