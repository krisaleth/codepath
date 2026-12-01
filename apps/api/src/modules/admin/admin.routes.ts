import { json, Router } from 'express';
import { z } from 'zod';
import { AppError } from '../../errors/AppError.js';
import { requireAuth } from '../../middlewares/auth.js';
import { sendData, sendResponse } from '../../middlewares/sendData.js';
import { languageIdSchema, registerLanguageSchema } from '../catalog/catalog.config.js';
import { listCategories } from '../catalog/catalog.service.js';
import { documentIdSchema } from '../instructor/course.schema.js';
import { courseStatuses } from '../instructor/course.service.js';
import { deleteCategory, getAdminLanguages, registerLanguage, saveCategory, setLanguageEnabled } from './admin-catalog.service.js';
import { archiveCourse, getAdminCourse, getAdminLesson, listAdminCourses, reviewCourse } from './admin-courses.service.js';
import { getAdminStats, listFailedSubmissions } from './admin-stats.service.js';
import { listUsers, setUserActivity } from './admin-users.service.js';
import { rejudge, submissionKey } from '../grading/rejudge.js';

export const adminRouter: Router = Router();

adminRouter.use(requireAuth, (req, res, next) => {
  res.set('Cache-Control', 'no-store');
  if (req.user?.role !== 'ADMIN') {
    next(new AppError(403, 'ADMIN_REQUIRED', 'Chức năng chỉ dành cho quản trị viên.'));
    return;
  }
  next();
}, json({ limit: '16kb' }));

const documentKey = z.string().min(1).max(1500).regex(/^[^/]+$/);
const userFilters = z.object({
  role: z.enum(['LEARNER', 'INSTRUCTOR', 'ADMIN']).optional(),
  active: z.enum(['true', 'false']).transform((value) => value === 'true').optional(),
  q: z.string().trim().max(200).optional(),
  after: documentKey.optional(),
});
const courseFilters = z.object({
  status: z.enum(courseStatuses).default('PENDING_REVIEW'),
  after: documentIdSchema.optional(),
});
const statusInput = z.object({ isActive: z.boolean() });
const categoryInput = z.object({ name: z.string().trim().min(1, 'Vui lòng nhập tên danh mục.').max(100) });
const languageInput = z.object({ enabled: z.boolean() });
const reviewInput = z.discriminatedUnion('decision', [
  z.object({ decision: z.literal('APPROVE'), submittedAt: z.iso.datetime() }),
  z.object({
    decision: z.literal('REJECT'), submittedAt: z.iso.datetime(),
    reason: z.string().trim().min(10, 'Lý do từ chối cần ít nhất 10 ký tự.').max(1000),
  }),
]);

adminRouter.get('/stats', sendData(() => getAdminStats()));
adminRouter.get('/submissions/internal-errors', sendData((req) =>
  listFailedSubmissions(documentKey.optional().parse(req.query.after))));
adminRouter.post('/submissions/:submissionId/rejudge', sendResponse((req) =>
  rejudge(req.user!, submissionKey.parse(req.params.submissionId)), 202));
adminRouter.get('/users', sendData((req) => listUsers(userFilters.parse(req.query))));
adminRouter.patch('/users/:userId/status', sendData((req, actor) =>
  setUserActivity(actor, documentKey.parse(req.params.userId), statusInput.parse(req.body).isActive)));

adminRouter.get('/courses', sendData((req) => {
  const filters = courseFilters.parse(req.query);
  return listAdminCourses(filters.status, filters.after);
}));
adminRouter.get('/courses/:courseId', sendData((req) => getAdminCourse(documentIdSchema.parse(req.params.courseId))));
adminRouter.get('/courses/:courseId/lessons/:lessonId', sendData((req) =>
  getAdminLesson(documentIdSchema.parse(req.params.courseId), documentIdSchema.parse(req.params.lessonId))));
adminRouter.post('/courses/:courseId/review', sendData((req, actor) =>
  reviewCourse(actor, documentIdSchema.parse(req.params.courseId), reviewInput.parse(req.body))));
adminRouter.post('/courses/:courseId/archive', sendData((req, actor) =>
  archiveCourse(actor, documentIdSchema.parse(req.params.courseId))));

adminRouter.get('/categories', sendData(() => listCategories()));
adminRouter.post('/categories', sendData((req, actor) => saveCategory(actor, categoryInput.parse(req.body).name), 201));
adminRouter.put('/categories/:categoryId', sendData((req, actor) =>
  saveCategory(actor, categoryInput.parse(req.body).name, documentKey.parse(req.params.categoryId))));
adminRouter.delete('/categories/:categoryId', sendData((req, actor) =>
  deleteCategory(actor, documentKey.parse(req.params.categoryId)), 204));

adminRouter.get('/languages', sendData(() => getAdminLanguages()));
adminRouter.post('/languages', sendData((req, actor) => registerLanguage(actor, registerLanguageSchema.parse(req.body)), 201));
adminRouter.patch('/languages/:languageId', sendData((req, actor) =>
  setLanguageEnabled(actor, languageIdSchema.parse(req.params.languageId), languageInput.parse(req.body).enabled)));
