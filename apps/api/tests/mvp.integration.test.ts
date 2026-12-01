import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { setTimeout as wait } from 'node:timers/promises';
import request from 'supertest';
import { app, clearFirestore, db } from './setup.js';
import type { UserRole } from '../src/types/auth.types.js';

const { Timestamp } = await import('../src/db/firestore.js');
const { generateAccessToken } = await import('../src/modules/auth/token.utils.js');
const { recoverAssessments } = await import('../src/modules/learning/assessment-attempts.js');
const { startGradingWorker } = await import('../src/modules/grading/grading-worker.js');
const { closeRateLimitStore } = await import('../src/middlewares/rateLimiter.js');
const withGrading = Boolean(process.env.CODEPATH_TEST_REDIS_URL && process.env.SANDBOX_TEST_GATEWAY === 'true');

const question = { prompt: 'Hai cộng hai bằng bao nhiêu?', mode: 'SINGLE',
  choices: [{ text: '4', isCorrect: true }, { text: '5', isCorrect: false }], explanation: 'Hai cộng hai bằng bốn.' };
const solutions = {
  python3: 'print(int(input()) * 2)',
  javascript: 'console.log(Number(require("node:fs").readFileSync(0,"utf8")) * 2)',
  cpp17: '#include <iostream>\nint main(){int x;std::cin>>x;std::cout<<x*2;}',
};
const coding = {
  type: 'CODING', title: 'Nhân đôi', isPreview: true, problem: 'Nhân đôi số đã nhập.', hint: '', timeLimitMs: 1500, memoryLimitMb: 256,
  languages: Object.entries(solutions).map(([language, referenceSolution]) => ({ language, referenceSolution, starterCode: '' })),
  testCases: [{ input: '4', expectedOutput: '8', weight: 1, isHidden: false }, { input: '971', expectedOutput: '1942', weight: 1, isHidden: true }],
};

async function account(role: UserRole) {
  const id = randomUUID();
  await db.collection('users').doc(id).create({ id, role, isActive: true, email: `${id}@example.test`,
    displayName: role, createdAt: Timestamp.now(), updatedAt: Timestamp.now() });
  return { id, bearer: `Bearer ${generateAccessToken({ role, userId: id })}` };
}

const customLanguage = { id: 'ruby-course', name: 'Ruby thực hành', runtime: 'ruby' };
const rubySolution = 'puts Integer(gets) * 2';

async function setupCourse(addCode: boolean, useCustomLanguage = false) {
  const [teacher, admin, learner, outsider] = await Promise.all([account('INSTRUCTOR'), account('ADMIN'), account('LEARNER'), account('INSTRUCTOR')]);
  const root = '/api/v1/instructor/courses';
  const course = (await request(app).post(root).set('Authorization', teacher.bearer)
    .send({ title: 'Đồ án MVP', description: 'Khóa kiểm thử.', difficulty: 'BEGINNER', categoryId: 'programming' }).expect(201)).body.data;
  const author = `${root}/${course.id}`;
  const learn = `/api/v1/learning/courses/${course.id}`;
  const quiz = { type: 'QUIZ', title: 'Câu hỏi', isPreview: false, assessmentOnly: true, passingScore: 70, questions: [question] };
  const section = (await request(app).post(`${author}/sections`).set('Authorization', teacher.bearer)
    .send({ title: 'Chương', firstLesson: quiz }).expect(201)).body.data.sections[0];
  let codeId: string | undefined;
  if (addCode) {
    if (useCustomLanguage) {
      const languages = '/api/v1/admin/languages';
      await request(app).post(languages).set('Authorization', teacher.bearer).send(customLanguage).expect(403);
      await request(app).post(languages).set('Authorization', admin.bearer).send({ ...customLanguage, runtime: 'arbitrary' }).expect(400);
      await request(app).post(languages).set('Authorization', admin.bearer).send(customLanguage).expect(201);
      await request(app).post(languages).set('Authorization', admin.bearer).send(customLanguage).expect(409);
    }
    const lesson = useCustomLanguage
      ? { ...coding, languages: [...coding.languages, { language: customLanguage.id, starterCode: '', referenceSolution: rubySolution }] }
      : coding;
    const check = await request(app).post(`${author}/reference-check`).set('Authorization', teacher.bearer).send(lesson).expect(200);
    const total = lesson.languages.length * lesson.testCases.length;
    assert.deepEqual(check.body.data, { passed: true, checked: total, total });
    const added = await request(app).post(`${author}/sections/${section.id}/lessons`).set('Authorization', teacher.bearer).send(lesson).expect(201);
    codeId = added.body.data.sections[0].lessons[1].id;
  }
  const sources = (await request(app).get(`${author}/assessments/sources`).set('Authorization', teacher.bearer).expect(200)).body.data;
  const created = await request(app).post(`${author}/assessments`).set('Authorization', teacher.bearer).send({
    title: 'Kiểm tra giữa kỳ', description: '', durationMinutes: 5, attemptLimit: 1, totalScore: 10, passingScore: 7,
    opensAt: new Date(Date.now() - 60_000).toISOString(), closesAt: new Date(Date.now() + 3_600_000).toISOString(),
    shuffleQuestions: true, shuffleChoices: true, answerVisibility: 'AFTER_ATTEMPTS',
    items: sources.map(({ lessonId, questionIndex, fingerprint }: { lessonId: string; questionIndex?: number; fingerprint: string }) =>
      ({ lessonId, questionIndex, fingerprint, points: 1 })),
  }).expect(201);
  const assessmentId = created.body.data.id;
  const submitted = await request(app).post(`${author}/submit`).set('Authorization', teacher.bearer).expect(200);
  await request(app).post(`/api/v1/admin/courses/${course.id}/review`).set('Authorization', admin.bearer)
    .send({ decision: 'APPROVE', submittedAt: submitted.body.data.submittedAt }).expect(200);
  await request(app).put(`${learn}/enrollment`).set('Authorization', learner.bearer).expect(200);
  await request(app).get(`/api/v1/courses/${course.id}/lessons/${section.lessons[0].id}`)
    .set('Authorization', learner.bearer).expect(404);
  return { teacher, admin, learner, outsider, author, learn, courseId: course.id as string, assessmentId: assessmentId as string, codeId };
}

after(async () => {
  closeRateLimitStore();
  await clearFirestore();
  for (const name of ['courses', 'enrollments', 'course_progress', 'assessment_attempts', 'assessment_attempt_state', 'submissions', 'programming_languages']) {
    await db.recursiveDelete(db.collection(name));
  }
});

test('assessment resumes one timed attempt, keeps answers private, and submits a saved draft after expiry', async () => {
  const { teacher, learner, outsider, author, learn, assessmentId } = await setupCourse(false);
  const list = await request(app).get(`${learn}/assessments`).set('Authorization', learner.bearer).expect(200);
  assert.equal(list.body.data[0].attemptsUsed, 0);
  const base = `${learn}/assessments/${assessmentId}`;
  const [started, resumed] = await Promise.all([0, 1].map(() => request(app).post(`${base}/start`).set('Authorization', learner.bearer).expect(200)));
  const attempt = started.body.data;
  assert.equal(attempt.attemptId, resumed.body.data.attemptId);
  const path = `${base}/attempts/${attempt.attemptId}`;
  const [item] = attempt.items;
  assert.equal(item.correctChoices, undefined);
  await request(app).get(path).set('Authorization', outsider.bearer).expect(404);
  await request(app).post(`${path}/tab-leave`).set('Authorization', learner.bearer).expect(200);
  await request(app).put(`${path}/answers/${item.id}`).set('Authorization', learner.bearer)
    .send({ kind: 'QUIZ', choices: [item.choices.indexOf('4')] }).expect(200);
  const ref = db.collection('assessment_attempts').doc(attempt.attemptId);
  assert.equal((await ref.get()).get('tabLeaves'), 1);
  await ref.update({ dueAt: Date.now() - 20_000, autoSubmitAt: Timestamp.fromMillis(Date.now() - 1000) });
  await request(app).put(`${path}/answers/${item.id}`).set('Authorization', learner.bearer).send({ kind: 'QUIZ', choices: [0] }).expect(409);
  await recoverAssessments();
  const finished = (await request(app).get(path).set('Authorization', learner.bearer).expect(200)).body.data;
  assert.equal(finished.status, 'GRADED');
  assert.equal(finished.score, 10);
  assert.deepEqual(finished.items[0].correctChoices, [item.choices.indexOf('4')]);
  const history = await request(app).get(`${base}/attempts`).set('Authorization', learner.bearer).expect(200);
  assert.equal(history.body.data.items[0].attemptId, attempt.attemptId);
  assert.equal(history.body.data.items[0].score, 10);
  const api = await request(app).get('/api/docs').expect(200);
  assert.equal(api.body.openapi, '3.1.0');
  assert.ok(api.body.paths['/api/v1/learning/courses/{courseId}/assessments/{assessmentId}/attempts/{attemptId}/submit']);
  await request(app).post(`${base}/start`).set('Authorization', learner.bearer).expect(409);
  await request(app).get(`${author}/insights`).set('Authorization', outsider.bearer).expect(403);
  const stats = await request(app).get(`${author}/insights`).set('Authorization', teacher.bearer).expect(200);
  assert.equal(stats.body.data.assessments[0].average, 10);
  const members = await request(app).get(`${author}/learners`).set('Authorization', teacher.bearer).expect(200);
  assert.equal(members.body.data.items[0].id, learner.id);
});

test('multi-language assessment uses the grading queue, keeps lesson progress separate and supports audited rejudge', { skip: !withGrading }, async () => {
  const stop = startGradingWorker();
  assert.ok(stop);
  try {
    const { teacher, admin, learner, outsider, author, learn, courseId, assessmentId, codeId } = await setupCourse(true, true);
    const preview = await request(app).get(`/api/v1/courses/${courseId}/lessons/${codeId}`).set('Authorization', learner.bearer).expect(200);
    const custom = preview.body.data.languages.find(({ language }: { language: string }) => language === customLanguage.id);
    assert.deepEqual(custom, { language: customLanguage.id, name: customLanguage.name, editorLanguage: 'ruby', starterCode: '' });
    const catalog = await request(app).get('/api/v1/courses').query({ language: customLanguage.id }).expect(200);
    assert.ok(catalog.body.data.items.some(({ id }: { id: string }) => id === courseId));
    await request(app).patch(`/api/v1/admin/languages/${customLanguage.id}`).set('Authorization', admin.bearer).send({ enabled: false }).expect(200);
    const run = await request(app).post(`${learn}/lessons/${codeId}/run`).set('Authorization', learner.bearer)
      .send({ language: customLanguage.id, code: rubySolution, revision: preview.body.data.revision, exampleIndex: 0 }).expect(200);
    assert.equal(run.body.data.passed, true);
    assert.ok(run.body.data.memoryUsedKb > 0);

    const base = `${learn}/assessments/${assessmentId}`;
    const attempt = (await request(app).post(`${base}/start`).set('Authorization', learner.bearer).expect(200)).body.data;
    const path = `${base}/attempts/${attempt.attemptId}`;
    const item = attempt.items.find(({ kind }: { kind: string }) => kind === 'CODING');
    assert.equal(item.testCases, undefined);
    assert.ok(item.languages.every(({ referenceSolution }: { referenceSolution?: string }) => referenceSolution === undefined));
    const quiz = attempt.items.find(({ kind }: { kind: string }) => kind === 'QUIZ');
    await request(app).put(`${path}/answers/${quiz.id}`).set('Authorization', learner.bearer)
      .send({ kind: 'QUIZ', choices: [quiz.choices.indexOf('4')] }).expect(200);
    await request(app).put(`${path}/answers/${item.id}`).set('Authorization', learner.bearer)
      .send({ kind: 'CODING', language: customLanguage.id, code: rubySolution }).expect(200);
    const submitted = await request(app).post(`${path}/submit`).set('Authorization', learner.bearer).expect(200);
    assert.ok(['SUBMITTED', 'GRADED'].includes(submitted.body.data.status));
    const finished = await until(async () => {
      const { body } = await request(app).get(path).set('Authorization', learner.bearer).expect(200);
      return body.data.status === 'GRADED' ? body.data : undefined;
    });
    assert.equal(finished.score, 10);
    assert.equal(finished.items.find(({ id }: { id: string }) => id === item.id).grade.verdict, 'ACCEPTED');
    const history = await request(app).get(`${learn}/lessons/${codeId}/submissions`).set('Authorization', learner.bearer).expect(200);
    assert.equal(history.body.data.total, 0);
    const course = await request(app).get(`/api/v1/courses/${courseId}`).set('Authorization', learner.bearer).expect(200);
    assert.equal(course.body.data.progress.solvedExercises, 0);

    const lessonSubmissionId = randomUUID();
    const key = `${learner.id}_${lessonSubmissionId}`;
    const deadline = Timestamp.fromMillis(Date.now() - 1000);
    const submissionRef = db.collection('submissions').doc(key);
    await submissionRef.create({ id: lessonSubmissionId, userId: learner.id, courseId, lessonId: codeId, language: 'javascript',
      code: solutions.javascript, revision: preview.body.data.revision, createdAt: deadline, finishedAt: deadline,
      status: 'COMPLETED', verdict: 'INTERNAL_ERROR', queueAttempt: 0, score: null, maxScore: 2 });
    await submissionRef.collection('grading_snapshot').doc('tests').create({ testCases: coding.testCases, timeLimitMs: 1500, memoryLimitMb: 256 });
    await request(app).post(`${author}/submissions/${key}/rejudge`).set('Authorization', outsider.bearer).expect(403);
    await request(app).post(`${author}/submissions/${key}/rejudge`).set('Authorization', teacher.bearer).expect(202);
    await until(async () => (await submissionRef.get()).get('verdict') === 'ACCEPTED');
    assert.equal((await submissionRef.collection('grading_runs').doc('0').get()).get('requestedBy'), teacher.id);
    await request(app).post(`/api/v1/admin/submissions/${key}/rejudge`).set('Authorization', admin.bearer).expect(409);
  } finally { await stop(); }
});

test('twenty simultaneous submissions reach a final grade', { skip: !withGrading || process.env.CODEPATH_LOAD_TEST !== 'true' }, async () => {
  const stop = startGradingWorker();
  assert.ok(stop);
  try {
    const { learn, courseId, codeId } = await setupCourse(true);
    const learners = await Promise.all(Array.from({ length: 20 }, () => account('LEARNER')));
    for (const { bearer } of learners) await request(app).put(`${learn}/enrollment`).set('Authorization', bearer).expect(200);
    const lesson = await request(app).get(`/api/v1/courses/${courseId}/lessons/${codeId}`).expect(200);
    const revision = lesson.body.data.revision;
    const ids = learners.map(() => randomUUID());
    const submittedAt = Date.now();
    const responseTimes = await Promise.all(learners.map(async ({ bearer }, index) => {
      await request(app).post(`${learn}/lessons/${codeId}/submissions`).set('Authorization', bearer)
        .send({ submissionId: ids[index], language: 'python3', code: solutions.python3, revision }).expect(202);
      return Date.now() - submittedAt;
    }));
    const refs = learners.map(({ id }, index) => db.collection('submissions').doc(`${id}_${ids[index]}`));
    const run = await until(async () => {
      const rows = await db.getAll(...refs);
      return rows.every((row) => row.get('status') === 'COMPLETED') ? rows : undefined;
    }, 95_000);
    assert.equal(run.filter((row) => row.get('verdict') === 'ACCEPTED').length, 20);
    const durations = run.map((row) => (row.get('finishedAt') as ReturnType<typeof Timestamp.now>).toMillis() - submittedAt).sort((a, b) => a - b);
    console.info('20 simultaneous submissions', { maxResponseMs: Math.max(...responseTimes), p95CompleteMs: durations[18], maxCompleteMs: durations[19] });

    // Isolate the normal-load target with one submission containing ten short test cases.
    await db.collection('courses').doc(courseId).collection('lessons').doc(codeId!).update({
      testCases: Array.from({ length: 10 }, (_, input) => ({ input: String(input), expectedOutput: String(input * 2),
        weight: 1, isHidden: input > 0 })),
      timeLimitMs: 1000,
    });
    const smallLesson = await request(app).get(`/api/v1/courses/${courseId}/lessons/${codeId}`).expect(200);
    const smallId = randomUUID();
    const smallRef = db.collection('submissions').doc(`${learners[0].id}_${smallId}`);
    const start = Date.now();
    await request(app).post(`${learn}/lessons/${codeId}/submissions`).set('Authorization', learners[0].bearer)
      .send({ submissionId: smallId, language: 'python3', code: solutions.python3, revision: smallLesson.body.data.revision }).expect(202);
    const posted = Date.now() - start;
    const small = await until(async () => {
      const snapshot = await smallRef.get();
      return snapshot.get('status') === 'COMPLETED' ? snapshot : undefined;
    });
    assert.equal(small.get('verdict'), 'ACCEPTED');
    console.info('One submission with ten short tests', { responseMs: posted, completeMs: small.get('finishedAt').toMillis() - start });
  } finally { await stop(); }
});

async function until<T>(read: () => Promise<T>, timeout = 45_000) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    const result = await read();
    if (result) return result;
    await wait(300);
  }
  assert.fail('Expected state did not arrive before the deadline');
}
