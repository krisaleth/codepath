import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { createHmac, randomUUID } from 'node:crypto';
import request from 'supertest';
import { app, db, clearFirestore } from './setup.js';
import { FieldValue, Timestamp } from 'firebase-admin/firestore';
import type { UserRole } from '../src/types/auth.types.js';

const { generateAccessToken } = await import('../src/modules/auth/token.utils.js');
const { env } = await import('../src/config/env.js');
const base = '/api/v1/instructor';
const draft = { title: 'Nhập môn JavaScript', description: 'Viết chương trình đầu tiên.', categoryId: 'programming', difficulty: 'BEGINNER' };
const textLesson = { title: 'Chào thế giới', type: 'TEXT', isPreview: true, markdown: '# Xin chào' };
const quiz = {
  title: 'Ôn tập',
  type: 'QUIZ',
  isPreview: false,
  passingScore: 70,
  questions: [{
    prompt: 'Kết quả của 1 + 1 là bao nhiêu?',
    mode: 'SINGLE',
    choices: [{ text: '2', isCorrect: true }, { text: '3', isCorrect: false }],
    explanation: 'Tổng là 2.',
  }],
};
let owner: string;
let otherInstructor: string;
let learner: string;

async function createUser(role: UserRole) {
  const userId = randomUUID();
  const now = Timestamp.now();
  await db.collection('users').doc(userId).create({
    id: userId, role, displayName: role, email: `${userId}@example.com`, isActive: true, createdAt: now, updatedAt: now,
  });
  return `Bearer ${generateAccessToken({ userId, role })}`;
}

before(async () => {
  [owner, otherInstructor, learner] = await Promise.all([
    createUser('INSTRUCTOR'), createUser('INSTRUCTOR'), createUser('LEARNER'),
  ]);
});

after(async () => {
  await clearFirestore();
  await db.recursiveDelete(db.collection('courses'));
  await db.recursiveDelete(db.collection('assessment_attempts'));
});

async function createCourse() {
  const res = await request(app).post(`${base}/courses`).set('Authorization', owner).send(draft).expect(201);
  return `${base}/courses/${res.body.data.id as string}`;
}

test('video lessons require an upload from the same course and protect private playback', async () => {
  const path = await createCourse();
  const courseId = path.split('/').at(-1)!;
  const uploadPath = `${path}/lesson-videos`;
  await request(app).post(uploadPath).set('Authorization', otherInstructor)
    .set('X-Video-Name', 'sample.mp4').set('Content-Type', 'video/mp4').send(Buffer.alloc(16)).expect(403);
  await request(app).post(uploadPath).set('Authorization', owner)
    .set('X-Video-Name', 'sample.txt').set('Content-Type', 'text/plain').send('sample').expect(415);

  const assetId = randomUUID();
  const asset = { id: assetId, name: 'client-name.mp4' };
  const lesson = { type: 'VIDEO', title: 'Video từ máy', isPreview: false, videoAsset: asset };
  const sectionPath = `${path}/sections`;
  await request(app).post(sectionPath).set('Authorization', owner)
    .send({ title: 'Video', firstLesson: lesson }).expect(422);
  const courseRef = db.collection('courses').doc(courseId);
  await courseRef.collection('lesson_videos').doc(assetId).create({ name: 'saved-name.mp4', contentType: 'video/mp4' });
  await request(app).post(sectionPath).set('Authorization', owner)
    .send({ title: 'Video', firstLesson: { ...lesson, videoUrl: 'https://example.com/video' } }).expect(400);
  const linkOnly = { type: 'VIDEO', title: 'Video liên kết', isPreview: true, videoUrl: 'https://example.com/video' };
  await request(app).post(sectionPath).set('Authorization', owner)
    .send({ title: 'Video', firstLesson: linkOnly }).expect(400);
  const saved = await request(app).post(sectionPath).set('Authorization', owner)
    .send({ title: 'Video', firstLesson: lesson }).expect(201);
  const section = saved.body.data.sections[0];
  const lessonId = section.lessons[0].id;
  const publicPath = `/api/v1/courses/${courseId}`;
  const playback = `${publicPath}/lesson-videos/${assetId}/playback?lessonId=${lessonId}`;
  await courseRef.update({ status: 'PUBLISHED' });
  await request(app).get(playback).expect(403);
  const visible = await request(app).get(`${publicPath}/lessons/${lessonId}`).set('Authorization', owner).expect(200);
  assert.deepEqual(visible.body.data.videoAsset, { ...asset, name: 'saved-name.mp4' });
  assert.equal(visible.body.data.videoUrl, undefined);

  const chapterLessons = `${sectionPath}/${section.id}/lessons`;
  await request(app).post(chapterLessons).set('Authorization', owner).send(linkOnly).expect(400);
  await request(app).put(`${chapterLessons}/${lessonId}`).set('Authorization', owner).send(linkOnly).expect(400);
  await request(app).put(`${chapterLessons}/${lessonId}`).set('Authorization', owner)
    .send({ ...lesson, title: 'Video đã đổi tên', isPreview: true }).expect(200);
  const edited = await request(app).get(`${publicPath}/lessons/${lessonId}`).expect(200);
  assert.equal(edited.body.data.title, 'Video đã đổi tên');
  assert.deepEqual(edited.body.data.videoAsset, visible.body.data.videoAsset);

  if (!env.r2) {
    await request(app).get(playback).expect(503);
    return;
  }

  const issued = await request(app).get(playback).expect('Cache-Control', 'no-store').expect(200);
  const url = new URL(issued.body.data.url);
  assert.equal(url.origin, env.r2.endpoint);
  assert.equal(url.pathname, `/${env.r2.bucket}/lesson-videos/${courseId}/${assetId}`);
  assert.equal(url.searchParams.get('X-Amz-Expires'), '900');
  assert.equal(url.searchParams.get('X-Amz-SignedHeaders'), 'host');
  assert.match(url.searchParams.get('X-Amz-Signature') ?? '', /^[a-f0-9]{64}$/);
  assert.equal(issued.body.data.contentType, 'video/mp4');
  assert(issued.body.data.expiresAt > Date.now());

  const stream = `${publicPath}/lesson-videos/${assetId}/stream`;
  const legacyTicket = (expiresAt: number) => {
    const payload = `${expiresAt}.mp4.4096`;
    const signature = createHmac('sha256', env.JWT_ACCESS_SECRET)
      .update(`codepath-lesson-stream\0${courseId}\0${assetId}\0${payload}`).digest('hex');
    return `${payload}.${signature}`;
  };
  await request(app).get(stream).query({ ticket: legacyTicket(Date.now() - 1000) }).expect(404);
  const legacy = await request(app).get(stream).query({ ticket: legacyTicket(Date.now() + 60_000) })
    .set('Range', 'bytes=0-511').expect('Cache-Control', 'no-store').expect(307);
  const destination = new URL(legacy.headers.location);
  assert.equal(destination.origin, url.origin);
  assert.equal(destination.pathname, url.pathname);
  const remainingSeconds = Number(destination.searchParams.get('X-Amz-Expires'));
  assert(remainingSeconds > 0 && remainingSeconds <= 60);
  assert.equal(legacy.text, '');
});

test('rich text preserves formats and protects lesson images with the lesson permissions', async () => {
  const path = await createCourse();
  const courseId = path.split('/').at(-1)!;
  const publicPath = `/api/v1/courses/${courseId}`;
  const asset = `${publicPath}/lesson-images/${'a'.repeat(64)}`;
  await request(app).post(`${path}/lesson-images`).set('Authorization', otherInstructor)
    .set('Content-Type', 'image/png').send(Buffer.from('test-image')).expect(403);
  await request(app).post(`${path}/lesson-images`).set('Authorization', owner)
    .set('Content-Type', 'image/png').send(Buffer.alloc(5 * 1024 * 1024 + 1)).expect(413);
  const firstLesson = { title: 'Nội dung định dạng', type: 'TEXT', isPreview: false,
    html: `<h2>Tiêu đề</h2><p><strong><span style="font-size:24px;display:none">Nội dung</span></strong></p>` +
      `<table><tbody><tr><td>Ô bảng</td></tr></tbody></table><img src="${asset}" alt="Sơ đồ" onload="ignored">` +
      '<script>removed-script-content</script>' };
  const added = await request(app).post(`${path}/sections`).set('Authorization', owner)
    .send({ title: 'Định dạng', firstLesson }).expect(201);
  const { id: lessonId } = added.body.data.sections[0].lessons[0];
  const content = await request(app).get(`${path}/lessons/${lessonId}`).set('Authorization', owner).expect(200);
  assert.match(content.body.data.html, /<strong><span style="font-size:24px">Nội dung/);
  assert.match(content.body.data.html, /<table>/);
  assert.match(content.body.data.html, /alt="Sơ đồ"/);
  assert.doesNotMatch(content.body.data.html, /onload|script|display/);
  assert.equal(content.body.data.markdown, '');

  await db.collection('courses').doc(courseId).update({ status: 'PUBLISHED' });
  await request(app).get(`${publicPath}/lessons/${lessonId}`).expect(403);
  await request(app).get(`${asset}?lessonId=${lessonId}`).expect(403);
  await request(app).get(asset).expect(404);
  const forOwner = await request(app).get(`${publicPath}/lessons/${lessonId}`).set('Authorization', owner).expect(200);
  assert.equal(forOwner.body.data.html, content.body.data.html);
});

test('instructor routes enforce roles and isolate each owner’s courses and full lesson content', async () => {
  await request(app).get(`${base}/courses`).expect(401);
  await request(app).post(`${base}/courses`).set('Authorization', learner).send(draft).expect(403);
  const path = await createCourse();
  const course = await request(app).post(`${path}/sections`).set('Authorization', owner)
    .send({ title: 'Bắt đầu', firstLesson: quiz }).expect(201);
  const { sections } = course.body.data;
  const lessonPath = `${path}/lessons/${sections[0].lessons[0].id}`;

  const owned = await request(app).get(lessonPath).set('Authorization', owner).expect(200);
  assert.equal(owned.body.data.questions[0].choices[0].isCorrect, true);
  const list = await request(app).get(`${base}/courses`).set('Authorization', owner).expect(200);
  const summary = list.body.data.find(({ id }: { id: string }) => path.endsWith(`/${id}`));
  assert.equal(summary.lessonCount, 1);
  assert.equal(summary.enrollmentCount, 0);
  assert.equal(summary.sections, undefined);
  const other = await request(app).get(`${base}/courses`).set('Authorization', otherInstructor).expect(200);
  assert.deepEqual(other.body.data, []);
  await request(app).get(lessonPath).set('Authorization', otherInstructor).expect(403);
  await request(app).put(path).set('Authorization', otherInstructor).send(draft).expect(403);

  const courseRef = db.collection('courses').doc(summary.id);
  await courseRef.update({ status: 'PUBLISHED' });
  await request(app).put(`/api/v1/learning/courses/${summary.id}/enrollment`).set('Authorization', learner).expect(200);
  await courseRef.update({ enrollmentCount: FieldValue.delete() });
  const legacy = await request(app).get(`${base}/courses`).set('Authorization', owner).expect(200);
  assert.equal(legacy.body.data.find(({ id }: { id: string }) => id === summary.id).enrollmentCount, 1);
});

test('a course can be organized, sent for review and read after editing is locked', async () => {
  const path = await createCourse();
  const incomplete = await request(app).post(`${path}/submit`).set('Authorization', owner).expect(422);
  assert.equal(incomplete.body.error.code, 'COURSE_INCOMPLETE');

  const chapter = await request(app).post(`${path}/sections`).set('Authorization', owner)
    .send({ title: 'Kiến thức cơ bản', firstLesson: textLesson }).expect(201);
  const first = chapter.body.data.sections[0];
  const secondChapter = await request(app).post(`${path}/sections`).set('Authorization', owner)
    .send({ title: 'Thực hành', firstLesson: { ...textLesson, title: 'Hướng dẫn thực hành' } }).expect(201);
  const second = secondChapter.body.data.sections[1];
  const reordered = await request(app).put(`${path}/sections/order`).set('Authorization', owner)
    .send({ ids: [second.id, first.id] }).expect(200);
  assert.deepEqual(reordered.body.data.sections.map((section: { id: string }) => section.id), [second.id, first.id]);

  const updated = await request(app).post(`${path}/sections/${first.id}/lessons`).set('Authorization', owner).send(quiz).expect(201);
  const items = updated.body.data.sections[1].lessons;
  const lessonOrderPath = `${path}/sections/${first.id}/lessons/order`;
  await request(app).put(lessonOrderPath).set('Authorization', owner).send({ ids: [items[0].id] }).expect(409);
  const byLesson = await request(app).put(lessonOrderPath).set('Authorization', owner)
    .send({ ids: [items[1].id, items[0].id] }).expect(200);
  assert.equal(byLesson.body.data.sections[1].lessons[0].title, quiz.title);

  const submitted = await request(app).post(`${path}/submit`).set('Authorization', owner).expect(200);
  assert.equal(submitted.body.data.status, 'PENDING_REVIEW');
  await request(app).delete(`${path}/sections/${first.id}`).set('Authorization', owner).expect(409);
  await request(app).delete(path).set('Authorization', owner).expect(409);
  await request(app).get(`${path}/lessons/${items[0].id}`).set('Authorization', owner).expect(200);
});

test('submission rows resolve display names and lesson titles for the course owner', async () => {
  const path = await createCourse();
  const courseId = path.split('/').at(-1)!;
  const chapter = await request(app).post(`${path}/sections`).set('Authorization', owner)
    .send({ title: 'Kiểm tra', firstLesson: textLesson }).expect(201);
  const lessonId = chapter.body.data.sections[0].lessons[0].id;
  const { docs: [student] } = await db.collection('users').where('role', '==', 'LEARNER').limit(1).get();
  const resolved = db.collection('submissions').doc(randomUUID());
  const missing = db.collection('submissions').doc(randomUUID());
  const fields = { courseId, status: 'COMPLETED', verdict: 'INTERNAL_ERROR', queueAttempt: 1 };

  try {
    await Promise.all([
      resolved.create({ ...fields, lessonId, userId: student.id }),
      missing.create({ ...fields, lessonId: randomUUID(), userId: randomUUID() }),
    ]);
    await request(app).get(`${path}/submissions`).set('Authorization', otherInstructor).expect(403);
    const response = await request(app).get(`${path}/submissions`).set('Authorization', owner).expect(200);
    const rows = new Map<string, { lessonTitle: string | null; userName: string | null; canRejudge: boolean }>(
      response.body.data.items.map((row: { id: string }) => [row.id, row]),
    );
    assert.equal(rows.get(resolved.id)?.lessonTitle, textLesson.title);
    assert.equal(rows.get(resolved.id)?.userName, student.get('displayName'));
    assert.equal(rows.get(resolved.id)?.canRejudge, true);
    assert.equal(rows.get(missing.id)?.lessonTitle, null);
    assert.equal(rows.get(missing.id)?.userName, null);
  } finally {
    await Promise.all([resolved.delete(), missing.delete()]);
  }
});

test('quiz answers are validated and coding exercises require tested reference solutions before review', async () => {
  const path = await createCourse();
  const chapter = await request(app).post(`${path}/sections`).set('Authorization', owner).send({ title: 'Bài tập' }).expect(201);
  const sectionId = chapter.body.data.sections[0].id;
  const lessonsPath = `${path}/sections/${sectionId}/lessons`;
  await request(app).post(lessonsPath).set('Authorization', owner)
    .send({ ...quiz, questions: [{ ...quiz.questions[0], choices: quiz.questions[0].choices.map((choice) => ({ ...choice, isCorrect: true })) }] })
    .expect(400);
  const unverified = await request(app).post(lessonsPath).set('Authorization', owner).send({
    title: 'In lời chào', type: 'CODING', isPreview: false, problem: 'In Hello', hint: '',
    timeLimitMs: 2000, memoryLimitMb: 256,
    languages: [{ language: 'javascript', starterCode: '', referenceSolution: 'console.log("Hello")' }],
    testCases: [{ input: '', expectedOutput: 'Hello', weight: 1, isHidden: false }],
    referenceVerified: true,
  }).expect(201);
  assert.equal(unverified.body.data.reviewIssues.length, 2);
  const response = await request(app).post(`${path}/submit`).set('Authorization', owner).expect(422);
  assert.equal(response.body.error.details.length, 2);
});

test('published edits retain the review invariants and removing unused drafts cascades to lessons', async () => {
  const path = await createCourse();
  const chapter = await request(app).post(`${path}/sections`).set('Authorization', owner)
    .send({ title: 'Bắt đầu', firstLesson: textLesson }).expect(201);
  const courseRef = db.collection('courses').doc(chapter.body.data.id);
  const section = chapter.body.data.sections[0];
  await courseRef.update({ status: 'PUBLISHED' });
  await request(app).delete(`${path}/sections/${section.id}/lessons/${section.lessons[0].id}`)
    .set('Authorization', owner).expect(422);
  assert.equal((await courseRef.collection('lessons').doc(section.lessons[0].id).get()).exists, true);
  await request(app).post(`${path}/sections`).set('Authorization', owner)
    .send({ title: 'Chương tiếp', firstLesson: quiz }).expect(201);
  await courseRef.update({ status: 'REJECTED', hasEverEnrolled: true, rejectionReason: 'Cần sửa phần nội dung.' });
  const rejected = await request(app).get(path).set('Authorization', owner).expect(200);
  assert.equal(rejected.body.data.rejectionReason, 'Cần sửa phần nội dung.');
  await request(app).delete(path).set('Authorization', owner).expect(409);

  const draftPath = await createCourse();
  const appended = await request(app).post(`${draftPath}/sections`).set('Authorization', owner)
    .send({ title: 'Bản nháp', firstLesson: textLesson }).expect(201);
  await request(app).delete(draftPath).set('Authorization', owner).expect(204);
  assert.equal((await db.collection('courses').doc(appended.body.data.id).collection('lessons').get()).empty, true);
});

test('assessments copy quiz content, preserve snapshots and can only be extended after an attempt', async () => {
  const path = await createCourse();
  const chapter = await request(app).post(`${path}/sections`).set('Authorization', owner)
    .send({ title: 'Ôn tập', firstLesson: { ...quiz, isPreview: false, assessmentOnly: true } }).expect(201);
  const section = chapter.body.data.sections[0];
  const lesson = section.lessons[0];
  const assessmentPath = `${path}/assessments`;
  await request(app).put(`${path}/sections/${section.id}/lessons/${lesson.id}`).set('Authorization', owner).send(quiz).expect(422);
  await request(app).post(`${path}/sections/${section.id}/lessons`).set('Authorization', owner).send(quiz).expect(201);
  const available = await request(app).get(`${assessmentPath}/sources`).set('Authorization', owner).expect(200);
  assert.equal(available.body.data.length, 1);
  const source = available.body.data[0];
  assert.equal(source.title, quiz.questions[0].prompt);
  assert.equal(source.content, undefined);

  const input = {
    title: 'Kiểm tra cuối chương', description: '', durationMinutes: 30, attemptLimit: 1,
    totalScore: 10, passingScore: 7, opensAt: '2030-04-01T00:00:00Z', closesAt: '2030-04-02T00:00:00Z',
    shuffleQuestions: true, shuffleChoices: false, answerVisibility: 'AFTER_ATTEMPTS',
    items: [{ ...source, points: 10 }],
  };
  const created = await request(app).post(assessmentPath).set('Authorization', owner).send(input).expect(201);
  const assessmentId = created.body.data.id;
  const editPath = `${assessmentPath}/${assessmentId}`;
  await request(app).get(editPath).set('Authorization', otherInstructor).expect(403);
  await request(app).put(`${path}/sections/${section.id}/lessons/${lesson.id}`).set('Authorization', owner)
    .send({ ...quiz, isPreview: false, assessmentOnly: true, questions: [{ ...quiz.questions[0], prompt: 'Nội dung câu hỏi đã thay đổi' }] }).expect(200);
  await request(app).post(assessmentPath).set('Authorization', owner).send(input).expect(409);
  const saved = await request(app).get(editPath).set('Authorization', owner).expect(200);
  assert.equal(saved.body.data.items[0].title, quiz.questions[0].prompt);
  const saveExisting = { ...input, items: [{ id: saved.body.data.items[0].id, points: 10 }] };
  await request(app).put(editPath).set('Authorization', owner).send(saveExisting).expect(200);

  await db.collection('assessment_attempts').doc(randomUUID()).create({
    courseId: chapter.body.data.id, assessmentId,
  });
  await request(app).put(editPath).set('Authorization', owner).send(saveExisting).expect(409);
  const extended = await request(app).patch(`${editPath}/closing-date`).set('Authorization', owner)
    .send({ closesAt: '2030-04-03T00:00:00Z' }).expect(200);
  assert.equal(extended.body.data.locked, true);
  assert.equal(extended.body.data.closesAt, '2030-04-03T00:00:00Z');
});
