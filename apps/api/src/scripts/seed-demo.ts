import { createHash, randomBytes } from 'node:crypto';
import { env } from '../config/env.js';
import { db, Timestamp } from '../db/firestore.js';
import { hashPassword } from '../modules/auth/passwords.js';
import type { BuiltinLanguageId } from '../modules/catalog/catalog.config.js';
import { runtimeForLanguage } from '../modules/catalog/catalog.service.js';
import type { CodingLesson } from '../modules/instructor/reference-proof.js';
import { codingReference, referenceCheckCollection } from '../modules/instructor/reference-proof.js';
import type { CourseDocument } from '../modules/instructor/course.service.js';
import { outputsMatch, runCode } from '../modules/sandbox/code-sandbox.js';
import type { UserRole } from '../types/auth.types.js';

if (!env.FIRESTORE_EMULATOR_HOST || (env.FIREBASE_PROJECT_ID !== 'codepath-local' && !env.FIREBASE_PROJECT_ID.startsWith('demo-'))) {
  throw new Error('Chỉ tạo dữ liệu demo trong Firestore Emulator của dự án codepath-local hoặc demo-*');
}

function stableId(name: string) {
  const hash = createHash('sha256').update(`codepath-demo-v1/${name}`).digest('hex');
  return `${hash.slice(0, 8)}-${hash.slice(8, 12)}-4${hash.slice(13, 16)}-8${hash.slice(17, 20)}-${hash.slice(20, 32)}`;
}

const accounts: [string, string, UserRole][] = [
  ['admin', 'Quản trị demo', 'ADMIN'], ['teacher1', 'Giảng viên An', 'INSTRUCTOR'], ['teacher2', 'Giảng viên Bình', 'INSTRUCTOR'],
  ['learner1', 'Học viên Linh', 'LEARNER'], ['learner2', 'Học viên Minh', 'LEARNER'], ['learner3', 'Học viên Mai', 'LEARNER'],
];

const exerciseSpecs: { title: string; factor: number; languages: BuiltinLanguageId[] }[] = [
  { title: 'Nhân đôi số nguyên', factor: 2, languages: ['python3', 'javascript', 'cpp17'] },
  { title: 'Tính ba lần số nguyên', factor: 3, languages: ['javascript'] },
  { title: 'Tính bốn lần số nguyên', factor: 4, languages: ['cpp17'] },
  { title: 'Đổi số phút sang số giây', factor: 60, languages: ['python3'] },
  { title: 'Đổi tuần sang ngày', factor: 7, languages: ['javascript', 'cpp17'] },
];

function exercise(spec: typeof exerciseSpecs[number]): CodingLesson {
  const { title, factor, languages } = spec;
  const solutions = {
    python3: `print(int(input()) * ${factor})`,
    javascript: `const n = Number(require('node:fs').readFileSync(0, 'utf8'));\nconsole.log(n * ${factor});`,
    cpp17: `#include <iostream>\nint main(){long long n;std::cin>>n;std::cout<<n*${factor};}`,
  };
  return { type: 'CODING', title, isPreview: true, problem: `Đọc một số nguyên và in kết quả nhân số đó với ${factor}.`,
    hint: 'Đọc từ stdin và in một số duy nhất.', timeLimitMs: 1500, memoryLimitMb: 256,
    languages: languages.map((language) => ({ language, referenceSolution: solutions[language], starterCode: '' })),
    testCases: [{ input: '4', expectedOutput: String(4 * factor), weight: 1, isHidden: false },
      { input: '-3', expectedOutput: String(-3 * factor), weight: 2, isHidden: true }],
  };
}

async function seed() {
  const marker = db.collection('demo_setup').doc('v1');
  if ((await marker.get()).exists) {
    console.log('Dữ liệu CodePath demo v1 đã tồn tại.');
    return;
  }
  const lessons = exerciseSpecs.map(exercise);
  const proofs = lessons.map((lesson) => codingReference(lesson)!);
  for (const [index, lesson] of lessons.entries()) {
    for (const { language, referenceSolution } of proofs[index].solutions) {
      const runtime = await runtimeForLanguage(language);
      for (const test of lesson.testCases) {
        const result = await runCode(runtime, referenceSolution, test.input, lesson);
        if (result.resultType !== 'OK' || !outputsMatch(result.stdout, test.expectedOutput)) {
          throw new Error(`Không xác minh được lời giải demo cho ${language} ở bài ${index + 1}`);
        }
      }
    }
  }
  const supplied = process.env.CODEPATH_DEMO_PASSWORD;
  if (supplied !== undefined && supplied.length < 12) throw new Error('CODEPATH_DEMO_PASSWORD cần ít nhất 12 ký tự.');
  const password = supplied ?? randomBytes(18).toString('base64url');
  const passwordHash = await hashPassword(password);
  const now = Timestamp.now();
  const batch = db.batch();
  for (const [name, displayName, role] of accounts) {
    const id = stableId(name);
    const email = `${name}@codepath.example`;
    batch.create(db.collection('users').doc(id), { id, email, normalizedEmail: email, displayName, role,
      passwordHash, isActive: true, sessionVersion: 0, createdAt: now, updatedAt: now });
    batch.create(db.collection('emails').doc(email), { userId: id, createdAt: now });
  }
  const courses = db.collection('courses');
  const published = courses.doc(stableId('published'));
  const sectionId = stableId('published-section');
  const quizId = stableId('published-quiz');
  const bankId = stableId('published-assessment-bank');
  const codingIds = lessons.map((_, index) => stableId(`published-code-${index}`));
  const question = { prompt: 'Kết quả của 4 × 2 là bao nhiêu?', mode: 'SINGLE',
    choices: [{ text: '8', isCorrect: true }, { text: '6', isCorrect: false }], explanation: 'Nhân 4 với 2 cho kết quả 8.' };
  batch.create(published.collection('lessons').doc(quizId), { type: 'QUIZ', title: 'Ôn tập', isPreview: false,
    questions: [question], passingScore: 70, sectionId });
  const assessmentQuestion = { prompt: 'Nếu đầu vào là 0, kết quả của phép nhân đôi là bao nhiêu?', mode: 'SINGLE',
    choices: [{ text: '1', isCorrect: false }, { text: '0', isCorrect: true }], explanation: '0 nhân với 2 vẫn bằng 0.' };
  batch.create(published.collection('lessons').doc(bankId), { type: 'QUIZ', title: 'Ngân hàng câu hỏi giữa kỳ',
    assessmentOnly: true, isPreview: false, questions: [assessmentQuestion], passingScore: 70, sectionId });
  for (const [index, lesson] of lessons.entries()) {
    batch.create(published.collection('lessons').doc(codingIds[index]), { ...lesson, sectionId });
    batch.set(published.collection(referenceCheckCollection).doc(proofs[index].fingerprint), { verifiedAt: now });
  }
  const courseBase = { categoryId: 'programming', difficulty: 'BEGINNER', rejectionReason: null,
    description: 'Khóa học mẫu CodePath để trình diễn luồng học và chấm bài.',
    createdAt: now, updatedAt: now, submittedAt: null, hasEverEnrolled: false, enrollmentCount: 0 } as const;
  const live: CourseDocument = { ...courseBase, title: 'Thực hành lập trình cơ bản', ownerId: stableId('teacher1'), status: 'PUBLISHED',
    submittedAt: now, publishedAt: now, hasEverEnrolled: true, enrollmentCount: 2,
    sections: [{ id: sectionId, title: 'Nhập môn', lessons: [
      ...lessons.map((lesson, index) => ({ id: codingIds[index], type: lesson.type, title: lesson.title,
        isPreview: lesson.isPreview, reviewIssues: [], languageIds: lesson.languages.map(({ language }) => language) })),
      { id: quizId, type: 'QUIZ', title: 'Ôn tập', isPreview: false, reviewIssues: [] },
      { id: bankId, type: 'QUIZ', title: 'Ngân hàng câu hỏi giữa kỳ', assessmentOnly: true, isPreview: false, reviewIssues: [] },
    ] }] };
  batch.create(published, live);
  batch.create(published.collection('assessments').doc(stableId('assessment')), {
    title: 'Kiểm tra giữa kỳ demo', description: 'Trắc nghiệm và một bài tập code.', totalScore: 10, passingScore: 7,
    durationMinutes: 15, attemptLimit: 2, opensAt: new Date(now.toMillis() - 86_400_000).toISOString(),
    closesAt: new Date(now.toMillis() + 365 * 86_400_000).toISOString(),
    shuffleQuestions: true, shuffleChoices: true, answerVisibility: 'AFTER_ATTEMPTS',
    items: [
      { id: stableId('exam-quiz'), kind: 'QUIZ', points: 3, lessonId: bankId, lessonTitle: 'Ngân hàng câu hỏi giữa kỳ', questionIndex: 0, content: assessmentQuestion },
      { id: stableId('exam-code'), kind: 'CODING', points: 7, lessonId: codingIds[0], lessonTitle: lessons[0].title, content: lessons[0] },
    ],
  });
  for (const name of ['learner1', 'learner2']) {
    const userId = stableId(name);
    batch.create(db.collection('enrollments').doc(`${userId}_${published.id}`), { courseId: published.id, userId, createdAt: now });
  }
  for (const [i, status] of (['DRAFT', 'PENDING_REVIEW', 'ARCHIVED'] as const).entries()) {
    const course = courses.doc(stableId(status));
    const section = stableId(`${status}-section`);
    const lesson = stableId(`${status}-lesson`);
    const title = ['Khóa nháp demo', 'Khóa chờ duyệt demo', 'Khóa lưu trữ demo'][i];
    batch.create(course, { ...courseBase, title, status, ownerId: stableId('teacher2'),
      submittedAt: status === 'DRAFT' ? null : now,
      sections: [{ id: section, title: 'Bắt đầu', lessons: [{ id: lesson, title: 'Giới thiệu', type: 'TEXT', isPreview: true, reviewIssues: [] }] }] });
    batch.create(course.collection('lessons').doc(lesson), { type: 'TEXT', title: 'Giới thiệu', markdown: `# ${title}`, isPreview: true, sectionId: section });
  }
  batch.create(marker, { createdAt: now });
  await batch.commit();
  console.log('Đã tạo 6 tài khoản, 4 khóa học, 5 bài code và bài đánh giá demo trên Firestore Emulator.');
  console.log('Email demo', accounts.map(([name]) => `${name}@codepath.example`).join(', '));
  if (!supplied) console.log(`Mật khẩu demo ${password}`);
}

try { await seed(); } finally { await db.terminate(); }
