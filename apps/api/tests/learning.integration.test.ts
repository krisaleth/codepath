import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { setTimeout as wait } from 'node:timers/promises';
import request from 'supertest';
import { Timestamp } from 'firebase-admin/firestore';
import { app, db, clearFirestore } from './setup.js';
import type { UserRole } from '../src/types/auth.types.js';

const { generateAccessToken } = await import('../src/modules/auth/token.utils.js');
const { closeRateLimitStore } = await import('../src/middlewares/rateLimiter.js');
const coursesPath = '/api/v1/courses';
const instructorPath = '/api/v1/instructor/courses';
const learningPath = '/api/v1/learning/courses';
let owner: string;
let admin: string;
let anotherInstructor: string;
let learner: string;
let otherLearner: string;
let courseId: string;
let draftId: string;
let codingId: string;
let sectionId: string;
let textId: string;
let videoId: string;
let quizId: string;
let codingLessonId: string;

const text = { type: 'TEXT', title: 'Học thử', markdown: '# Xin chào', isPreview: true };
const video = { type: 'VIDEO', title: 'Video riêng', videoUrl: 'https://example.com/private-video', isPreview: false };
const quiz = {
  type: 'QUIZ', title: 'Ôn tập', passingScore: 70, isPreview: true,
  questions: [
    { mode: 'SINGLE', prompt: '2 + 2 bằng bao nhiêu?', choices: [
      { text: '4', isCorrect: true }, { text: '5', isCorrect: false },
    ], explanation: 'Kết quả là 4.' },
    { mode: 'MULTIPLE', prompt: 'Các số chẵn là số nào?', choices: [
      { text: '2', isCorrect: true }, { text: '3', isCorrect: false }, { text: '4', isCorrect: true },
    ], explanation: '2 và 4 đều chẵn.' },
  ],
};

async function account(role: UserRole) {
  const id = randomUUID();
  await db.collection('users').doc(id).create({
    id, role, isActive: true, email: `${id}@example.com`, displayName: role === 'INSTRUCTOR' ? 'Giảng viên thử' : role,
    createdAt: Timestamp.now(), updatedAt: Timestamp.now(),
  });
  return `Bearer ${generateAccessToken({ role, userId: id })}`;
}

async function createDraft(title: string, difficulty = 'BEGINNER') {
  const response = await request(app).post(instructorPath).set('Authorization', owner)
    .send({ title, description: 'Nội dung khóa học thử', categoryId: 'programming', difficulty }).expect(201);
  return response.body.data.id as string;
}

before(async () => {
  [owner, admin, learner, otherLearner, anotherInstructor] = await Promise.all([
    account('INSTRUCTOR'), account('ADMIN'), account('LEARNER'), account('LEARNER'), account('INSTRUCTOR'),
  ]);
  courseId = await createDraft('Nhập môn lập trình');
  draftId = await createDraft('Khóa bí mật');
  const path = `${instructorPath}/${courseId}`;
  const created = await request(app).post(`${path}/sections`).set('Authorization', owner)
    .send({ title: 'Chương đầu', firstLesson: text }).expect(201);
  sectionId = created.body.data.sections[0].id;
  textId = created.body.data.sections[0].lessons[0].id;
  const lessons = `${path}/sections/${sectionId}/lessons`;
  const courseRef = db.collection('courses').doc(courseId);
  const videoAsset = { id: randomUUID(), name: 'legacy-fixture.mp4' };
  await courseRef.collection('lesson_videos').doc(videoAsset.id).create({ name: videoAsset.name, contentType: 'video/mp4' });
  const addedVideo = await request(app).post(lessons).set('Authorization', owner)
    .send({ type: video.type, title: video.title, isPreview: video.isPreview, videoAsset }).expect(201);
  videoId = addedVideo.body.data.sections[0].lessons[1].id;
  // Preserve coverage of manual completion for older installations with a saved external link.
  await courseRef.collection('lessons').doc(videoId).set({ ...video, sectionId });
  const addedQuiz = await request(app).post(lessons).set('Authorization', owner).send(quiz).expect(201);
  quizId = addedQuiz.body.data.sections[0].lessons[2].id;
  const submitted = await request(app).post(`${path}/submit`).set('Authorization', owner).expect(200);
  await request(app).post(`/api/v1/admin/courses/${courseId}/review`).set('Authorization', admin)
    .send({ decision: 'APPROVE', submittedAt: submitted.body.data.submittedAt }).expect(200);

  codingId = await createDraft('Bài tập JavaScript', 'INTERMEDIATE');
  const coding = await request(app).post(`${instructorPath}/${codingId}/sections`).set('Authorization', owner)
    .send({ title: 'Ví dụ', firstLesson: {
      type: 'CODING', title: 'In văn bản', isPreview: true, problem: 'In lời chào', hint: '',
      timeLimitMs: 2000, memoryLimitMb: 256,
      languages: [{ language: 'javascript', starterCode: 'console.log()', referenceSolution: 'PRIVATE_SOLUTION' }],
      testCases: [
        { input: 'sample', expectedOutput: 'hello', weight: 1, isHidden: false },
        { input: 'PRIVATE_INPUT', expectedOutput: 'PRIVATE_OUTPUT', weight: 2, isHidden: true },
      ],
    } }).expect(201);
  const outline = coding.body.data.sections;
  codingLessonId = outline[0].lessons[0].id;
  // Represent an existing published coding lesson from before language metadata was added.
  delete outline[0].lessons[0].languageIds;
  await db.collection('courses').doc(codingId).update({ status: 'PUBLISHED', publishedAt: Timestamp.now(), sections: outline });
});

after(async () => {
  closeRateLimitStore();
  await clearFirestore();
  for (const collection of ['courses', 'enrollments', 'course_progress', 'quiz_attempts', 'submissions']) {
    await db.recursiveDelete(db.collection(collection));
  }
});

test('the public catalog filters published courses and returns only safe preview content', async () => {
  const catalog = await request(app).get(coursesPath).query({ q: 'nhap mon', categoryId: 'programming', difficulty: 'BEGINNER' }).expect(200);
  assert.deepEqual(catalog.body.data.items.map(({ id }: { id: string }) => id), [courseId]);
  const filtered = await request(app).get(coursesPath).query({ language: 'javascript' }).expect(200);
  assert.deepEqual(filtered.body.data.items.map(({ id }: { id: string }) => id), [codingId]);
  await request(app).get(`${coursesPath}/${draftId}`).expect(404);
  const detail = await request(app).get(`${coursesPath}/${courseId}`).expect(200);
  assert.equal(detail.body.data.ownerName, 'Giảng viên thử');
  assert.equal(detail.body.data.sections[0].lessons[1].accessible, false);
  assert.equal(detail.body.data.sections[0].lessons[1].videoUrl, undefined);
  await request(app).get(`${coursesPath}/${courseId}/lessons/${textId}`).expect(200);
  await request(app).get(`${coursesPath}/${courseId}/lessons/${videoId}`).expect(403);
  const publicQuiz = await request(app).get(`${coursesPath}/${courseId}/lessons/${quizId}`).expect(200);
  assert.deepEqual(publicQuiz.body.data.questions[0].choices, ['4', '5']);
  assert.equal(publicQuiz.body.data.questions[0].explanation, undefined);
  const code = await request(app).get(`${coursesPath}/${codingId}/lessons/${codingLessonId}`).expect(200);
  assert.deepEqual(code.body.data.examples, [{ input: 'sample', expectedOutput: 'hello' }]);
  assert.equal(code.body.data.languages[0].referenceSolution, undefined);
  assert.ok(!JSON.stringify(code.body).includes('PRIVATE_'));
});

test('enrollment is idempotent, applies role rules and opens private course material only for enrolled users', async () => {
  const path = `${learningPath}/${courseId}/enrollment`;
  await request(app).put(path).expect(401);
  await request(app).put(path).set('Authorization', owner).expect(403);
  await request(app).put(path).set('Authorization', admin).expect(403);
  await request(app).put(`${learningPath}/${draftId}/enrollment`).set('Authorization', learner).expect(404);
  await request(app).put(path).set('Authorization', anotherInstructor).expect(200);
  await request(app).delete(path).set('Authorization', anotherInstructor).expect(200);
  await Promise.all([0, 1].map(() => request(app).put(path).set('Authorization', learner).expect(200)));
  assert.equal((await db.collection('enrollments').where('courseId', '==', courseId).get()).size, 1);
  assert.equal((await db.collection('courses').doc(courseId).get()).get('enrollmentCount'), 1);
  const popular = await request(app).get(coursesPath).query({ sort: 'popular' }).expect(200);
  assert.equal(popular.body.data.items[0].id, courseId);
  await request(app).get(`${coursesPath}/${courseId}/lessons/${videoId}`).set('Authorization', learner).expect(200);
  await request(app).get(`${coursesPath}/${courseId}/lessons/${videoId}`).set('Authorization', otherLearner).expect(403);
  const mine = await request(app).get(learningPath).set('Authorization', learner).expect(200);
  assert.equal(mine.body.data[0].id, courseId);
  assert.deepEqual(mine.body.data[0].nextLesson, { id: textId, title: text.title, type: 'TEXT' });
  const someoneElse = await request(app).get(learningPath).set('Authorization', otherLearner).expect(200);
  assert.deepEqual(someoneElse.body.data, []);
});

test('lesson completion and quiz grading persist best results across retries and re-enrollment', async () => {
  const path = `${learningPath}/${courseId}/lessons`;
  const lecture = `${path}/${textId}/completion`;
  const quizPath = `${path}/${quizId}/quiz-attempts`;
  await request(app).put(lecture).set('Authorization', otherLearner).expect(403);
  const first = await request(app).put(lecture).set('Authorization', learner).expect(200);
  assert.equal(first.body.data.percent, 33);
  const repeat = await request(app).put(lecture).set('Authorization', learner).expect(200);
  assert.equal(repeat.body.data.completed, 1);
  const planned = await request(app).get(learningPath).set('Authorization', learner).expect(200);
  assert.deepEqual(planned.body.data[0].nextLesson, { id: videoId, title: video.title, type: 'VIDEO' });
  await request(app).put(`${path}/${quizId}/completion`).set('Authorization', learner).expect(422);
  const loaded = await request(app).get(`${coursesPath}/${courseId}/lessons/${quizId}`).set('Authorization', learner).expect(200);
  const revision = loaded.body.data.revision;
  const goodAttempt = { attemptId: randomUUID(), revision, answers: [[0], [0, 2]], score: 1 };
  await request(app).post(quizPath).set('Authorization', otherLearner).send(goodAttempt).expect(403);
  const legacyAssessment = db.collection('courses').doc(courseId).collection('assessments').doc(randomUUID());
  await legacyAssessment.set({ closesAt: new Date(Date.now() + 60_000).toISOString(), items: [{ kind: 'QUIZ', lessonId: quizId }] });
  const reserved = await request(app).post(quizPath).set('Authorization', learner).send(goodAttempt).expect(409);
  assert.equal(reserved.body.error.code, 'QUIZ_RESERVED_FOR_ASSESSMENT');
  await legacyAssessment.update({ closesAt: new Date(Date.now() - 60_000).toISOString() });
  const passed = await request(app).post(quizPath).set('Authorization', learner).send(goodAttempt).expect(200);
  assert.equal(passed.body.data.score, 100);
  assert.equal(passed.body.data.passed, true);
  assert.equal(passed.body.data.progress.percent, 66);
  assert.deepEqual(passed.body.data.questions[1].correctChoiceIndices, [0, 2]);
  await request(app).post(quizPath).set('Authorization', learner).send(goodAttempt).expect(200);
  assert.equal((await db.collection('quiz_attempts').get()).size, 1);
  await request(app).post(quizPath).set('Authorization', learner)
    .send({ ...goodAttempt, answers: [[0], [0]] }).expect(409);
  const lower = await request(app).post(quizPath).set('Authorization', learner)
    .send({ attemptId: randomUUID(), revision, answers: [[0], [0]] }).expect(200);
  assert.equal(lower.body.data.score, 50);
  assert.equal(lower.body.data.progress.quizBestScores[quizId], 100);
  assert.ok(lower.body.data.progress.completedLessonIds.includes(quizId));

  await request(app).put(`${instructorPath}/${courseId}/sections/${sectionId}/lessons/${quizId}`).set('Authorization', owner)
    .send({ ...quiz, title: 'Ôn tập cập nhật' }).expect(200);
  const stale = await request(app).post(quizPath).set('Authorization', learner)
    .send({ ...goodAttempt, attemptId: randomUUID() }).expect(409);
  assert.equal(stale.body.error.code, 'QUIZ_UPDATED');

  const enrollment = `${learningPath}/${courseId}/enrollment`;
  await request(app).delete(enrollment).set('Authorization', learner).expect(200);
  await request(app).get(`${coursesPath}/${courseId}/lessons/${videoId}`).set('Authorization', learner).expect(403);
  await request(app).put(enrollment).set('Authorization', learner).expect(200);
  await request(app).post(`${instructorPath}/${courseId}/sections/${sectionId}/lessons`).set('Authorization', owner)
    .send({ ...text, title: 'Bài mới', isPreview: false }).expect(201);
  const restored = await request(app).get(`${coursesPath}/${courseId}`).set('Authorization', learner).expect(200);
  assert.equal(restored.body.data.progress.percent, 50);
  assert.equal(restored.body.data.progress.quizBestScores[quizId], 100);
});

test('existing students can keep learning an archived course until they unenroll', async () => {
  await request(app).post(`/api/v1/admin/courses/${courseId}/archive`).set('Authorization', admin).expect(200);
  await request(app).get(`${coursesPath}/${courseId}`).expect(404);
  await request(app).get(`${coursesPath}/${courseId}/lessons/${videoId}`).set('Authorization', learner).expect(200);
  await request(app).put(`${learningPath}/${courseId}/lessons/${videoId}/completion`).set('Authorization', learner).expect(200);
  const mine = await request(app).get(learningPath).set('Authorization', learner).expect(200);
  assert.equal(mine.body.data[0].status, 'ARCHIVED');
  const enrollment = `${learningPath}/${courseId}/enrollment`;
  await request(app).delete(enrollment).set('Authorization', learner).expect(200);
  await request(app).put(enrollment).set('Authorization', learner).expect(404);
  await request(app).get(`${coursesPath}/${courseId}`).set('Authorization', learner).expect(404);
});

test('uploaded video progress is scoped to enrollment and bounded by server duration and elapsed time', async (t) => {
  const id = await createDraft('Theo dõi video');
  const assetId = randomUUID();
  await db.collection('courses').doc(id).collection('lesson_videos').doc(assetId).create({
    name: 'lesson.mp4', contentType: 'video/mp4', size: 1024, durationMs: 100_000,
  });
  const instructorCourse = `${instructorPath}/${id}`;
  const created = await request(app).post(`${instructorCourse}/sections`).set('Authorization', owner).send({
    title: 'Chương video',
    firstLesson: { type: 'VIDEO', title: 'Video tải lên', isPreview: false, videoAsset: { id: assetId, name: 'lesson.mp4' } },
  }).expect(201);
  const lessonId = created.body.data.sections[0].lessons[0].id;
  const submitted = await request(app).post(`${instructorCourse}/submit`).set('Authorization', owner).expect(200);
  await request(app).post(`/api/v1/admin/courses/${id}/review`).set('Authorization', admin)
    .send({ decision: 'APPROVE', submittedAt: submitted.body.data.submittedAt }).expect(200);
  await request(app).put(`${learningPath}/${id}/enrollment`).set('Authorization', learner).expect(200);
  const lesson = `${coursesPath}/${id}/lessons/${lessonId}`;
  const videoPath = `${learningPath}/${id}/lessons/${lessonId}`;
  await request(app).get(`${coursesPath}/${id}/lesson-videos/${assetId}/stream`).expect(404);
  await request(app).put(`${videoPath}/completion`).set('Authorization', learner).expect(422);
  const { videoWatchClock } = await import('../src/modules/learning/video-progress.js');
  let now = videoWatchClock.now();
  t.mock.method(videoWatchClock, 'now', () => now);
  const loaded = await request(app).get(lesson).set('Authorization', learner).expect(200);
  const { revision, watchToken } = loaded.body.data;
  assert.equal(loaded.body.data.videoProgress, null);
  const payload = { revision, watchToken, durationMs: 100_000, positionMs: 99_000, ranges: [{ startMs: 95_000, endMs: 99_000 }] };
  const report = (body: typeof payload, token = learner) => request(app).put(`${videoPath}/video-progress`).set('Authorization', token).send(body);
  await report(payload, otherLearner).expect(403);
  await report({ ...payload, revision: '0:0' }).expect(409);
  await report({ ...payload, positionMs: 110_000 }).expect(400);
  await report({ ...payload, durationMs: 1000, positionMs: 1000, ranges: [{ startMs: 0, endMs: 1000 }] }).expect(422);
  const immediate = await report({ ...payload, positionMs: 100_000, ranges: [{ startMs: 0, endMs: 100_000 }] }).expect(200);
  assert.equal(immediate.body.data.video.percent, 0);
  now += 4_000;
  const skipped = await report(payload).expect(200);
  assert.deepEqual(skipped.body.data.video, { percent: 4, positionMs: 99_000 });
  assert.deepEqual(skipped.body.data.progress.completedLessonIds, []);
  const replay = await report(payload).expect(200);
  assert.equal(replay.body.data.video.percent, 4);
  const reopened = await request(app).get(lesson).set('Authorization', learner).expect(200);
  assert.deepEqual(reopened.body.data.videoProgress, skipped.body.data.video);
  const continued = { ...payload, positionMs: 86_000, ranges: [{ startMs: 0, endMs: 86_000 }] };
  for (let interval = 0; interval < 5; interval++) {
    now += 15_000;
    const saved = await report(continued).expect(200);
    assert.deepEqual(saved.body.data.progress.completedLessonIds, []);
  }
  now += 15_000;
  const completed = await report(continued).expect(200);
  assert.equal(completed.body.data.video.percent, 90);
  assert.deepEqual(completed.body.data.progress.completedLessonIds, [lessonId]);
});

test('Python execution enforces ownership, verified reference content, enrollment, and public examples', async () => {
  const id = await createDraft('Thử chạy Python');
  const path = `${instructorPath}/${id}`;
  const checkPath = `${path}/reference-check`;
  const coding = {
    type: 'CODING', title: 'Nhân đôi', isPreview: true, problem: 'In hai lần giá trị đầu vào', hint: '',
    timeLimitMs: 2000, memoryLimitMb: 64,
    languages: [{ language: 'python3', starterCode: 'print()', referenceSolution: 'print(int(input()) * 2)' }],
    testCases: [
      { input: '4\n', expectedOutput: '8', weight: 1, isHidden: false },
      { input: '271\n', expectedOutput: '542', weight: 1, isHidden: true },
    ],
  };
  const created = await request(app).post(`${path}/sections`).set('Authorization', owner)
    .send({ title: 'Python', firstLesson: coding }).expect(201);
  const section = created.body.data.sections[0];
  const lessonId = section.lessons[0].id as string;
  const savePath = `${path}/sections/${section.id}/lessons/${lessonId}`;
  assert.ok(created.body.data.reviewIssues.length);
  await request(app).post(`${path}/submit`).set('Authorization', owner).expect(422);
  await request(app).post(checkPath).set('Authorization', anotherInstructor).send(coding).expect(403);
  await request(app).post(checkPath).set('Authorization', learner).send(coding).expect(403);

  if (process.env.SANDBOX_TEST_GATEWAY !== 'true') {
    await request(app).delete(path).set('Authorization', owner).expect(204);
    return;
  }

  const wrong = { ...coding, testCases: [coding.testCases[0], { ...coding.testCases[1], expectedOutput: '999' }] };
  const failed = await request(app).post(checkPath).set('Authorization', owner).send(wrong).expect(200);
  assert.deepEqual(failed.body.data, { passed: false, checked: 2, total: 2, failure: { testNumber: 2, resultType: 'WRONG_ANSWER' } });
  const checked = await request(app).post(checkPath).set('Authorization', owner).send(coding).expect(200);
  assert.deepEqual(checked.body.data, { passed: true, checked: 2, total: 2 });
  const edited = await request(app).put(savePath).set('Authorization', owner).send(wrong).expect(200);
  assert.ok(edited.body.data.reviewIssues.length);
  const saved = await request(app).put(savePath).set('Authorization', owner).send({ ...coding, title: 'Nhân đôi số nguyên' }).expect(200);
  assert.deepEqual(saved.body.data.reviewIssues, []);

  const submitted = await request(app).post(`${path}/submit`).set('Authorization', owner).expect(200);
  await request(app).post(`/api/v1/admin/courses/${id}/review`).set('Authorization', admin)
    .send({ decision: 'APPROVE', submittedAt: submitted.body.data.submittedAt }).expect(200);
  const publicLesson = await request(app).get(`${coursesPath}/${id}/lessons/${lessonId}`).expect(200);
  assert.deepEqual(publicLesson.body.data.examples, [{ input: '4\n', expectedOutput: '8' }]);
  assert.equal(publicLesson.body.data.languages[0].referenceSolution, undefined);

  const runPath = `${learningPath}/${id}/lessons/${lessonId}/run`;
  const run = { language: 'python3', revision: publicLesson.body.data.revision, code: 'print(int(input()) * 2)' };
  await request(app).post(runPath).send(run).expect(401);
  await request(app).post(runPath).set('Authorization', learner).send(run).expect(403);
  await request(app).put(`${learningPath}/${id}/enrollment`).set('Authorization', learner).expect(200);
  await request(app).post(runPath).set('Authorization', learner).send({ ...run, revision: '0:0' }).expect(409);
  const hiddenIndex = await request(app).post(runPath).set('Authorization', learner).send({ ...run, exampleIndex: 1 }).expect(422);
  assert.equal(hiddenIndex.body.error.code, 'EXAMPLE_NOT_FOUND');
  const sample = await request(app).post(runPath).set('Authorization', learner).send({ ...run, exampleIndex: 0 }).expect(200);
  assert.equal(sample.body.data.stdout, '8\n');
  assert.equal(sample.body.data.passed, true);
  const custom = await request(app).post(runPath).set('Authorization', learner).send({ ...run, stdin: '3\n' }).expect(200);
  assert.equal(custom.body.data.stdout, '6\n');
  assert.equal(custom.body.data.passed, undefined);
  const detail = await request(app).get(`${coursesPath}/${id}`).set('Authorization', learner).expect(200);
  assert.equal(detail.body.data.progress.solvedExercises, 0);
});

test('queued Python submissions keep tests private and update best score and completion atomically', {
  skip: !process.env.CODEPATH_TEST_REDIS_URL || process.env.SANDBOX_TEST_GATEWAY !== 'true',
}, async () => {
  const { recoverGrading, startGradingWorker } = await import('../src/modules/grading/grading-worker.js');
  const { snapshotRef, submissions } = await import('../src/modules/grading/submissions.js');
  const stop = startGradingWorker();
  assert.ok(stop);
  try {
    const id = await createDraft('Python có chấm điểm');
    const path = `${instructorPath}/${id}`;
    const ownerCode = 'print(int(input()) * 2)';
    const coding = {
      type: 'CODING', title: 'Gấp đôi', isPreview: true, problem: 'In gấp đôi đầu vào', hint: '',
      timeLimitMs: 1500, memoryLimitMb: 64,
      languages: [{ language: 'python3', starterCode: 'print()', referenceSolution: ownerCode }],
      testCases: [
        { input: '4', expectedOutput: '8', weight: 1, isHidden: false },
        { input: '271', expectedOutput: '542', weight: 2, isHidden: true },
      ],
    };
    await request(app).post(`${path}/reference-check`).set('Authorization', owner).send(coding).expect(200);
    const created = await request(app).post(`${path}/sections`).set('Authorization', owner)
      .send({ title: 'Bài đầu', firstLesson: coding }).expect(201);
    assert.deepEqual(created.body.data.reviewIssues, []);
    const lessonId = created.body.data.sections[0].lessons[0].id as string;
    const submitted = await request(app).post(`${path}/submit`).set('Authorization', owner).expect(200);
    await request(app).post(`/api/v1/admin/courses/${id}/review`).set('Authorization', admin)
      .send({ decision: 'APPROVE', submittedAt: submitted.body.data.submittedAt }).expect(200);

    const learnerToken = await account('LEARNER');
    const lessonPath = `${coursesPath}/${id}/lessons/${lessonId}`;
    const lesson = await request(app).get(lessonPath).expect(200);
    const submitPath = `${learningPath}/${id}/lessons/${lessonId}/submissions`;
    const wrong = { submissionId: randomUUID(), language: 'python3', code: 'print(8)', revision: lesson.body.data.revision };
    await request(app).post(submitPath).set('Authorization', learnerToken).send(wrong).expect(403);
    await request(app).put(`${learningPath}/${id}/enrollment`).set('Authorization', learnerToken).expect(200);
    const queued = await request(app).post(submitPath).set('Authorization', learnerToken).send(wrong).expect(202);
    assert.equal(queued.body.data.status, 'QUEUED');
    await request(app).post(submitPath).set('Authorization', learnerToken).send(wrong).expect(202);
    await request(app).get(`${submitPath}/${wrong.submissionId}`).set('Authorization', otherLearner).expect(404);

    async function finished(submissionId: string) {
      const deadline = Date.now() + 20_000;
      while (Date.now() < deadline) {
        const { body } = await request(app).get(`${submitPath}/${submissionId}`).set('Authorization', learnerToken).expect(200);
        if (body.data.status === 'COMPLETED') return body.data;
        await wait(200);
      }
      assert.fail('Submission did not complete');
    }

    const partial = await finished(wrong.submissionId);
    assert.equal(partial.verdict, 'PARTIAL');
    assert.equal(partial.score, 1);
    assert.equal(partial.maxScore, 3);
    assert.equal(partial.tests[0].stdout, '8\n');
    assert.deepEqual(partial.tests[1], { number: 2, passed: false, isHidden: true });
    assert.equal(partial.progress.codingBestScores[lessonId], 1);
    assert.equal(partial.progress.solvedExercises, 0);

    const correct = { ...wrong, submissionId: randomUUID(), code: ownerCode };
    await request(app).post(submitPath).set('Authorization', learnerToken).send(correct).expect(202);
    const accepted = await finished(correct.submissionId);
    assert.equal(accepted.verdict, 'ACCEPTED');
    assert.equal(accepted.score, 3);
    assert.equal(accepted.progress.codingBestScores[lessonId], 3);
    assert.equal(accepted.progress.solvedExercises, 1);
    assert.ok(accepted.progress.completedLessonIds.includes(lessonId));

    const page = await request(app).get(`${submitPath}?limit=1`).set('Authorization', learnerToken).expect(200);
    assert.equal(page.body.data.total, 2);
    assert.equal(page.body.data.items[0].id, correct.submissionId);
    assert.equal(page.body.data.items[0].code, undefined);
    const next = await request(app).get(`${submitPath}?limit=1&after=${page.body.data.nextCursor}`)
      .set('Authorization', learnerToken).expect(200);
    assert.equal(next.body.data.items[0].id, wrong.submissionId);

    const original = (await submissions.where('id', '==', correct.submissionId).get()).docs[0];
    const { userId, historyKey, createdAt, maxScore, revision, language } = original.data();
    const past = Timestamp.fromMillis(Date.now() - 1000);
    function overdue(status: 'QUEUED' | 'RUNNING', queueAttempt: number) {
      const submissionId = randomUUID();
      const ref = submissions.doc(`${userId}_${submissionId}`);
      return { ref, data: { id: submissionId, userId, courseId: id, lessonId, historyKey: historyKey.replace(correct.submissionId, submissionId),
        code: 'print(8)', maxScore, revision, language, createdAt, status, queueAttempt, recoverAt: past, verdict: null, score: null } };
    }
    const lost = overdue('QUEUED', 0);
    const stuck = overdue('RUNNING', 0);
    const exhausted = overdue('QUEUED', 3);
    const batch = db.batch();
    for (const { ref, data } of [lost, stuck, exhausted]) batch.create(ref, data);
    batch.create(snapshotRef(lost.ref), { testCases: coding.testCases, timeLimitMs: coding.timeLimitMs, memoryLimitMb: coding.memoryLimitMb });
    await batch.commit();
    await recoverGrading();
    const recovered = await finished(lost.data.id);
    assert.equal(recovered.verdict, 'PARTIAL');
    assert.equal(recovered.progress.codingBestScores[lessonId], 3);
    assert.equal(recovered.progress.solvedExercises, 1);
    assert.equal((await lost.ref.get()).get('queueAttempt'), 1);
    for (const failed of [stuck, exhausted]) {
      const failure = await finished(failed.data.id);
      assert.equal(failure.verdict, 'INTERNAL_ERROR');
      assert.equal(failure.score, null);
      assert.equal(failure.progress.solvedExercises, 1);
    }
  } finally {
    await stop();
  }
});
