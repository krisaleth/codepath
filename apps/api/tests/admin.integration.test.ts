import { before, after, test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import bcrypt from 'bcryptjs';
import request from 'supertest';
import { Timestamp } from 'firebase-admin/firestore';
import { app, db, clearFirestore } from './setup.js';
import type { UserRole } from '../src/types/auth.types.js';

const { generateAccessToken } = await import('../src/modules/auth/token.utils.js');
const api = '/api/v1/admin';
const instructorApi = '/api/v1/instructor/courses';
const password = 'Local-test-password!';
const textLesson = { title: 'Giới thiệu', type: 'TEXT', isPreview: false, markdown: 'Nội dung khóa học' };
let admin: Awaited<ReturnType<typeof makeUser>>;
let instructor: Awaited<ReturnType<typeof makeUser>>;
let learner: Awaited<ReturnType<typeof makeUser>>;

async function makeUser(role: UserRole, displayName: string) {
  const id = randomUUID();
  const email = `${id}@example.com`;
  const now = Timestamp.now();
  const passwordHash = await bcrypt.hash(password, 10);
  await db.collection('users').doc(id).create({
    id, role, displayName, email, normalizedEmail: email, passwordHash, isActive: true, createdAt: now, updatedAt: now,
  });
  await db.collection('emails').doc(email).create({ userId: id, createdAt: now });
  return { id, email, authorization: `Bearer ${generateAccessToken({ userId: id, role })}` };
}

before(async () => {
  [admin, instructor, learner] = await Promise.all([
    makeUser('ADMIN', 'Quản trị viên'), makeUser('INSTRUCTOR', 'Giảng viên'), makeUser('LEARNER', 'Nguyễn Văn An'),
  ]);
});

after(async () => {
  await clearFirestore();
  for (const collection of ['courses', 'categories', 'settings', 'enrollments', 'submissions']) {
    await db.recursiveDelete(db.collection(collection));
  }
});

async function createDraft(categoryId = 'programming') {
  const response = await request(app).post(instructorApi).set('Authorization', instructor.authorization)
    .send({ title: 'Nhập môn', description: 'Nội dung', categoryId, difficulty: 'BEGINNER' }).expect(201);
  return response.body.data.id as string;
}

function refreshCookie(response: { headers: Record<string, string | string[] | undefined> }) {
  const cookies = response.headers['set-cookie'];
  assert.ok(cookies);
  return (Array.isArray(cookies) ? cookies[0] : cookies).split(';')[0];
}

test('administration requires an active admin and protects the active operator', async () => {
  await request(app).get(`${api}/users`).expect(401);
  await request(app).get(`${api}/stats`).set('Authorization', learner.authorization).expect(403);
  await request(app).post(`${api}/categories`).set('Authorization', instructor.authorization).send({ name: 'Danh mục' }).expect(403);
  const self = await request(app).patch(`${api}/users/${admin.id}/status`).set('Authorization', admin.authorization)
    .send({ isActive: false }).expect(409);
  assert.equal(self.body.error.code, 'CANNOT_DISABLE_SELF');
});

test('user search supports Vietnamese names and account suspension permanently revokes old sessions', async () => {
  const users = await request(app).get(`${api}/users`).query({ role: 'LEARNER', active: 'true', q: 'nguyen' })
    .set('Authorization', admin.authorization).expect(200);
  assert.equal(users.body.data.items[0].id, learner.id);
  assert.equal(users.body.data.items[0].passwordHash, undefined);
  const login = await request(app).post('/api/v1/auth/login').send({ email: learner.email, password }).expect(200);
  const auth = `Bearer ${login.body.data.accessToken}`;
  const cookie = refreshCookie(login);
  const activity = `${api}/users/${learner.id}/status`;
  await request(app).patch(activity).set('Authorization', admin.authorization).send({ isActive: false }).expect(200);
  const disabled = await request(app).get('/api/v1/auth/me').set('Authorization', auth).expect(401);
  assert.equal(disabled.body.error.code, 'ACCOUNT_DISABLED');
  await request(app).patch(activity).set('Authorization', admin.authorization).send({ isActive: true }).expect(200);
  await request(app).get('/api/v1/auth/me').set('Authorization', auth).expect(401);
  await request(app).post('/api/v1/auth/refresh').set('Cookie', cookie).expect(401);
  await request(app).post('/api/v1/auth/login').send({ email: learner.email, password }).expect(200);
});

test('admin can inspect content, reject a review with a reason, approve the next review and archive without deleting enrollments', async () => {
  const courseId = await createDraft();
  const instructorPath = `${instructorApi}/${courseId}`;
  const adminPath = `${api}/courses/${courseId}`;
  const section = await request(app).post(`${instructorPath}/sections`).set('Authorization', instructor.authorization)
    .send({ title: 'Bắt đầu', firstLesson: textLesson }).expect(201);
  const lessonId = section.body.data.sections[0].lessons[0].id;
  const submitted = await request(app).post(`${instructorPath}/submit`).set('Authorization', instructor.authorization).expect(200);
  const firstTime = submitted.body.data.submittedAt;
  const queue = await request(app).get(`${api}/courses`).set('Authorization', admin.authorization).expect(200);
  assert.equal(queue.body.data.items.find((course: { id: string }) => course.id === courseId).ownerName, 'Giảng viên');
  const lesson = await request(app).get(`${adminPath}/lessons/${lessonId}`).set('Authorization', admin.authorization).expect(200);
  assert.equal(lesson.body.data.markdown, textLesson.markdown);
  await request(app).post(`${adminPath}/review`).set('Authorization', admin.authorization)
    .send({ decision: 'REJECT', submittedAt: firstTime, reason: 'Ngắn' }).expect(400);
  const reason = 'Cần làm rõ nội dung phần giới thiệu.';
  await request(app).post(`${adminPath}/review`).set('Authorization', admin.authorization)
    .send({ decision: 'REJECT', submittedAt: firstTime, reason }).expect(200);
  const rejected = await request(app).get(instructorPath).set('Authorization', instructor.authorization).expect(200);
  assert.equal(rejected.body.data.rejectionReason, reason);
  const resubmitted = await request(app).post(`${instructorPath}/submit`).set('Authorization', instructor.authorization).expect(200);
  await request(app).post(`${adminPath}/review`).set('Authorization', admin.authorization)
    .send({ decision: 'APPROVE', submittedAt: firstTime }).expect(409);
  const published = await request(app).post(`${adminPath}/review`).set('Authorization', admin.authorization)
    .send({ decision: 'APPROVE', submittedAt: resubmitted.body.data.submittedAt }).expect(200);
  assert.equal(published.body.data.status, 'PUBLISHED');
  const enrollment = db.collection('enrollments').doc(randomUUID());
  await enrollment.create({ courseId, userId: learner.id, createdAt: Timestamp.now() });
  const archived = await request(app).post(`${adminPath}/archive`).set('Authorization', admin.authorization).expect(200);
  assert.equal(archived.body.data.status, 'ARCHIVED');
  assert.equal((await enrollment.get()).exists, true);
  await request(app).put(instructorPath).set('Authorization', instructor.authorization)
    .send({ title: 'Đổi tên', description: 'Nội dung', categoryId: 'programming', difficulty: 'BEGINNER' }).expect(409);
});

test('categories are shared with the instructor catalog and language settings block new usage', async () => {
  const created = await request(app).post(`${api}/categories`).set('Authorization', admin.authorization)
    .send({ name: 'Khoa học dữ liệu' }).expect(201);
  const id = created.body.data.id;
  await request(app).put(`${api}/categories/${id}`).set('Authorization', admin.authorization)
    .send({ name: 'Phân tích dữ liệu' }).expect(200);
  const catalog = await request(app).get('/api/v1/instructor/categories').set('Authorization', instructor.authorization).expect(200);
  assert.equal(catalog.body.data.find((item: { id: string }) => item.id === id).name, 'Phân tích dữ liệu');
  const courseId = await createDraft(id);
  await request(app).delete(`${api}/categories/${id}`).set('Authorization', admin.authorization).expect(409);
  const spare = await request(app).post(`${api}/categories`).set('Authorization', admin.authorization)
    .send({ name: 'Đồ họa' }).expect(201);
  await request(app).delete(`${api}/categories/${spare.body.data.id}`).set('Authorization', admin.authorization).expect(204);

  const coursePath = `${instructorApi}/${courseId}`;
  const exercise = {
    title: 'In lời chào', type: 'CODING', isPreview: false, problem: 'In lời chào', hint: '',
    languages: [{ language: 'javascript', starterCode: '', referenceSolution: 'console.log("Hello")' }],
    timeLimitMs: 2000, memoryLimitMb: 256, testCases: [],
  };
  const previous = await request(app).post(`${coursePath}/sections`).set('Authorization', instructor.authorization)
    .send({ title: 'Bài tập cũ', firstLesson: exercise }).expect(201);
  const chapter = previous.body.data.sections[0];
  const languages = await request(app).get(`${api}/languages`).set('Authorization', admin.authorization).expect(200);
  assert.equal(languages.body.data.items.find((item: { id: string }) => item.id === 'javascript').lessonsUsing, 1);
  await request(app).patch(`${api}/languages/javascript`).set('Authorization', admin.authorization).send({ enabled: false }).expect(200);
  await request(app).post(`${coursePath}/sections`).set('Authorization', instructor.authorization)
    .send({ title: 'Bài tập mới', firstLesson: exercise }).expect(422);
  await request(app).put(`${coursePath}/sections/${chapter.id}/lessons/${chapter.lessons[0].id}`)
    .set('Authorization', instructor.authorization).send({ ...exercise, hint: 'Gợi ý mới' }).expect(200);
  await request(app).patch(`${api}/languages/javascript`).set('Authorization', admin.authorization).send({ enabled: true }).expect(200);
});

test('admin metrics reflect stored rows and grading durations', async () => {
  const submissions = db.collection('submissions');
  const recent = Timestamp.fromMillis(Date.now() - 86_400_000);
  await Promise.all([
    submissions.add({ status: 'FINISHED', verdict: 'ACCEPTED', gradingDurationMs: 300, createdAt: recent }),
    submissions.add({ status: 'FINISHED', verdict: 'INTERNAL_ERROR', gradingDurationMs: 500, createdAt: recent }),
    submissions.add({ status: 'QUEUED' }),
  ]);
  const stats = await request(app).get(`${api}/stats`).set('Authorization', admin.authorization).expect(200);
  assert.equal(stats.body.data.usersByRole.find((item: { value: string }) => item.value === 'ADMIN').count, 1);
  assert.equal(stats.body.data.enrollments, 1);
  assert.equal(stats.body.data.activeUsers, 3);
  assert.equal(stats.body.data.submissionCount, 3);
  assert.equal(stats.body.data.submissionsByVerdict.find((item: { value: string }) => item.value === 'INTERNAL_ERROR').count, 1);
  assert.equal(stats.body.data.queue.queued, 1);
  assert.equal(stats.body.data.averageGradingDurationMs, 400);
  const activity = stats.body.data.activity as { date: string; submissions: number; enrollments: number }[];
  const recentDate = new Date(recent.toMillis() + 7 * 3_600_000).toISOString().slice(0, 10);
  assert.equal(activity.length, 30);
  assert.equal(activity.find(({ date }) => date === recentDate)?.submissions, 2);
  assert.equal(activity.reduce((total, point) => total + point.submissions, 0), 2);
  assert.equal(activity.reduce((total, point) => total + point.enrollments, 0), 1);
  assert.ok(activity.some(({ submissions, enrollments }) => !submissions && !enrollments));
  assert.ok(Number.isFinite(Date.parse(stats.body.data.updatedAt)));
  const failed = await request(app).get(`${api}/submissions/internal-errors`).set('Authorization', admin.authorization).expect(200);
  assert.equal(failed.body.data.items.length, 1);
  assert.equal(failed.body.data.items[0].gradingDurationMs, 500);
  const { courseTitle, lessonTitle, userName } = failed.body.data.items[0];
  assert.deepEqual({ courseTitle, lessonTitle, userName }, { courseTitle: null, lessonTitle: null, userName: null });
});

test('failed submissions include names for the course, lesson and learner', async () => {
  const courseId = await createDraft();
  const section = await request(app).post(`${instructorApi}/${courseId}/sections`).set('Authorization', instructor.authorization)
    .send({ title: 'Bắt đầu', firstLesson: textLesson }).expect(201);
  const lessonId = section.body.data.sections[0].lessons[0].id;
  const submissions = db.collection('submissions');
  const row = { courseId, userId: learner.id, status: 'COMPLETED', verdict: 'INTERNAL_ERROR', queueAttempt: 0 };
  const [linked, missingLesson] = await Promise.all([
    submissions.add({ ...row, lessonId }),
    submissions.add({ ...row, lessonId: randomUUID() }),
  ]);
  const failed = await request(app).get(`${api}/submissions/internal-errors`).set('Authorization', admin.authorization).expect(200);
  const items = failed.body.data.items;
  const submission = items.find((item: { id: string }) => item.id === linked.id);
  const incomplete = items.find((item: { id: string }) => item.id === missingLesson.id);
  assert.equal(submission.courseTitle, 'Nhập môn');
  assert.equal(submission.lessonTitle, textLesson.title);
  assert.equal(submission.userName, 'Nguyễn Văn An');
  assert.equal(submission.canRejudge, true);
  assert.equal(incomplete.courseTitle, submission.courseTitle);
  assert.equal(incomplete.lessonTitle, null);
  assert.equal(incomplete.userName, submission.userName);
});

test('admin can change their own password and invalidate their previous sessions', async () => {
  const profile = await request(app).patch('/api/v1/auth/me').set('Authorization', admin.authorization)
    .send({ displayName: 'Quản trị CodePath', bio: 'Hồ sơ thử', avatarUrl: '', role: 'LEARNER' }).expect(200);
  assert.equal(profile.body.data.user.displayName, 'Quản trị CodePath');
  assert.equal(profile.body.data.user.role, 'ADMIN');
  const changed = 'New-local-test-password!';
  await request(app).post('/api/v1/auth/me/password').set('Authorization', admin.authorization)
    .send({ currentPassword: 'wrong', newPassword: changed }).expect(403);
  await request(app).post('/api/v1/auth/me/password').set('Authorization', admin.authorization)
    .send({ currentPassword: password, newPassword: changed }).expect(204);
  await request(app).get(`${api}/users`).set('Authorization', admin.authorization).expect(401);
  await request(app).post('/api/v1/auth/login').send({ email: admin.email, password: changed }).expect(200);
});

test('avatar routes require authentication, work for every role and preserve legacy photos during profile edits', async () => {
  const endpoint = '/api/v1/auth/me/avatar';
  await request(app).get(endpoint).expect(401);
  await request(app).put(endpoint).set('Content-Type', 'image/png').send(Buffer.alloc(12)).expect(401);
  for (const role of ['ADMIN', 'INSTRUCTOR', 'LEARNER'] as const) {
    const actor = await makeUser(role, 'Avatar fixture');
    await request(app).get(endpoint).set('Authorization', actor.authorization).expect(404);
    await request(app).put(endpoint).set('Authorization', actor.authorization)
      .set('Content-Type', 'text/plain').send('sample').expect(415);
    const profile = db.collection('users').doc(actor.id);
    await profile.update({ avatarUrl: 'https://example.com/previous.png' });
    const updated = await request(app).patch('/api/v1/auth/me').set('Authorization', actor.authorization)
      .send({ displayName: 'Đổi tên', bio: 'Giới thiệu', avatarUrl: 'https://example.com/unexpected.png' }).expect(200);
    assert.equal(updated.body.data.user.avatarUrl, 'https://example.com/previous.png');
    const removed = await request(app).delete(endpoint).set('Authorization', actor.authorization).expect(200);
    assert.equal(removed.body.data.user.avatarUrl, null);
    assert.equal(removed.body.data.user.avatarId, null);
  }
});
