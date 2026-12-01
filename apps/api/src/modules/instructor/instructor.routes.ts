import { json, raw, Router } from 'express';
import type { Request } from 'express';
import { AppError } from '../../errors/AppError.js';
import { requireAuth } from '../../middlewares/auth.js';
import { lessonImageRateLimiter, lessonVideoRateLimiter, referenceCheckRateLimiter } from '../../middlewares/rateLimiter.js';
import { sendData, sendResponse } from '../../middlewares/sendData.js';
import { courseInputSchema, documentIdSchema, lessonInputSchema, orderInputSchema, sectionInputSchema, videoAssetSchema } from './course.schema.js';
import { assessmentInputSchema, extendAssessmentSchema } from './assessment.schema.js';
import * as assessments from './assessment.service.js';
import { listCategories, listLanguages } from '../catalog/catalog.service.js';
import * as courses from './course.service.js';
import { uploadedImageTypes } from '../../storage/uploaded-image.js';
import { uploadLessonImage } from './lesson-images.js';
import { uploadLessonVideo } from './lesson-videos.js';
import { checkReference } from './reference-check.service.js';
import { courseInsights, courseLearners, courseSubmissions } from './course-insights.js';
import { rejudge, submissionKey } from '../grading/rejudge.js';
import { z } from 'zod';

export const instructorRouter: Router = Router();

instructorRouter.use(requireAuth, (req, res, next) => {
  res.set('Cache-Control', 'no-store');
  if (req.user?.role !== 'INSTRUCTOR') {
    next(new AppError(403, 'INSTRUCTOR_REQUIRED', 'Chức năng chỉ dành cho giảng viên.'));
    return;
  }
  next();
}, json({ limit: '600kb' }));

function id(req: Request, name: string) {
  return documentIdSchema.parse(req.params[name]);
}

instructorRouter.get('/categories', sendData(() => listCategories()));
instructorRouter.get('/languages', sendData(() => listLanguages()));
instructorRouter.get('/courses', sendData((_, owner) => courses.listCourses(owner)));
instructorRouter.post('/courses', sendData((req, owner) =>
  courses.createCourse(owner, courseInputSchema.parse(req.body)), 201));
instructorRouter.get('/courses/:courseId', sendData((req, owner) =>
  courses.getCourse(owner, id(req, 'courseId'))));
const after = z.string().regex(/^[a-zA-Z0-9_-]{1,200}$/).optional();
instructorRouter.get('/courses/:courseId/insights', sendData((req, owner) => courseInsights(owner, id(req, 'courseId'))));
instructorRouter.get('/courses/:courseId/learners', sendData((req, owner) => courseLearners(owner, id(req, 'courseId'), after.parse(req.query.after))));
instructorRouter.get('/courses/:courseId/submissions', sendData((req, owner) => courseSubmissions(owner, id(req, 'courseId'), after.parse(req.query.after))));
instructorRouter.post('/courses/:courseId/submissions/:submissionId/rejudge', sendResponse((req) =>
  rejudge(req.user!, submissionKey.parse(req.params.submissionId), id(req, 'courseId')), 202));
instructorRouter.put('/courses/:courseId', sendData((req, owner) =>
  courses.updateCourse(owner, id(req, 'courseId'), courseInputSchema.parse(req.body))));
instructorRouter.delete('/courses/:courseId', sendData((req, owner) =>
  courses.deleteCourse(owner, id(req, 'courseId')), 204));
instructorRouter.post('/courses/:courseId/submit', sendData((req, owner) =>
  courses.submitCourse(owner, id(req, 'courseId'))));
instructorRouter.post('/courses/:courseId/reference-check', referenceCheckRateLimiter, sendData((req, owner) =>
  checkReference(owner, id(req, 'courseId'), lessonInputSchema.parse(req.body))));
instructorRouter.post('/courses/:courseId/lesson-images', lessonImageRateLimiter,
  raw({ type: uploadedImageTypes, limit: '5mb', inflate: false }),
  sendData((req, owner) => uploadLessonImage(owner, id(req, 'courseId'), req.body), 201));
instructorRouter.post('/courses/:courseId/lesson-videos', lessonVideoRateLimiter, sendData((req, owner) => {
  let name: string;
  try {
    name = videoAssetSchema.shape.name.parse(decodeURIComponent(req.get('X-Video-Name') ?? ''));
  } catch {
    throw new AppError(400, 'INVALID_VIDEO_NAME', 'Tên tệp video không hợp lệ.');
  }
  return uploadLessonVideo(req, owner, id(req, 'courseId'), name);
}, 201));

const createSectionSchema = sectionInputSchema.extend({ firstLesson: lessonInputSchema.optional() });
instructorRouter.post('/courses/:courseId/sections', sendData((req, owner) => {
  const section = createSectionSchema.parse(req.body);
  return courses.createSection(owner, id(req, 'courseId'), section.title, section.firstLesson);
}, 201));
instructorRouter.put('/courses/:courseId/sections/order', sendData((req, owner) =>
  courses.reorderSections(owner, id(req, 'courseId'), orderInputSchema.parse(req.body).ids)));
instructorRouter.put('/courses/:courseId/sections/:sectionId', sendData((req, owner) =>
  courses.updateSection(owner, id(req, 'courseId'), id(req, 'sectionId'), sectionInputSchema.parse(req.body).title)));
instructorRouter.delete('/courses/:courseId/sections/:sectionId', sendData((req, owner) =>
  courses.deleteSection(owner, id(req, 'courseId'), id(req, 'sectionId'))));

instructorRouter.get('/courses/:courseId/lessons/:lessonId', sendData((req, owner) =>
  courses.getLesson(owner, id(req, 'courseId'), id(req, 'lessonId'))));
const lessonPath = '/courses/:courseId/sections/:sectionId/lessons';
instructorRouter.post(lessonPath, sendData((req, owner) =>
  courses.saveLesson(owner, id(req, 'courseId'), id(req, 'sectionId'), lessonInputSchema.parse(req.body)), 201));
instructorRouter.put(`${lessonPath}/order`, sendData((req, owner) =>
  courses.reorderLessons(owner, id(req, 'courseId'), id(req, 'sectionId'), orderInputSchema.parse(req.body).ids)));
instructorRouter.put(`${lessonPath}/:lessonId`, sendData((req, owner) =>
  courses.saveLesson(owner, id(req, 'courseId'), id(req, 'sectionId'), lessonInputSchema.parse(req.body), id(req, 'lessonId'))));
instructorRouter.delete(`${lessonPath}/:lessonId`, sendData((req, owner) =>
  courses.deleteLesson(owner, id(req, 'courseId'), id(req, 'sectionId'), id(req, 'lessonId'))));

const assessmentPath = '/courses/:courseId/assessments';
instructorRouter.get(assessmentPath, sendData((req, owner) =>
  assessments.listAssessments(owner, id(req, 'courseId'))));
instructorRouter.get(`${assessmentPath}/sources`, sendData((req, owner) =>
  assessments.listAssessmentSources(owner, id(req, 'courseId'))));
instructorRouter.get(`${assessmentPath}/:assessmentId`, sendData((req, owner) =>
  assessments.getAssessment(owner, id(req, 'courseId'), id(req, 'assessmentId'))));
instructorRouter.post(assessmentPath, sendData((req, owner) =>
  assessments.saveAssessment(owner, id(req, 'courseId'), assessmentInputSchema.parse(req.body)), 201));
instructorRouter.put(`${assessmentPath}/:assessmentId`, sendData((req, owner) =>
  assessments.saveAssessment(owner, id(req, 'courseId'), assessmentInputSchema.parse(req.body), id(req, 'assessmentId'))));
instructorRouter.patch(`${assessmentPath}/:assessmentId/closing-date`, sendData((req, owner) =>
  assessments.extendAssessment(owner, id(req, 'courseId'), id(req, 'assessmentId'), extendAssessmentSchema.parse(req.body).closesAt)));
