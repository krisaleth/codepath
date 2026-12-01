import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import type { DocumentData } from 'firebase-admin/firestore';
import { z } from 'zod';
import { env } from '../config/env.js';
import { db } from '../db/firestore.js';
import { hashPassword } from '../modules/auth/passwords.js';
import { runtimeForLanguage } from '../modules/catalog/catalog.service.js';
import type { AssessmentDocument } from '../modules/instructor/assessment.service.js';
import type { CourseDocument } from '../modules/instructor/course.service.js';
import { lessonInputSchema } from '../modules/instructor/course.schema.js';
import { codingReference, referenceCheckCollection } from '../modules/instructor/reference-proof.js';
import { outputsMatch, runCode } from '../modules/sandbox/code-sandbox.js';
import type { UserDocument, UserRole } from '../types/auth.types.js';
import { assessmentItems, courseActivity, day, demoId, tick } from './demo/activity.js';
import type { SavedLesson } from './demo/activity.js';
import { courseCurriculum, demoCategories, demoCourses } from './demo/content.js';
import { practiceQuiz, practiceQuizzes } from './demo/practice-quizzes.js';

// Keep existing coding submissions and assessment snapshots linked to their original lesson IDs.
const coursesWithRetiredVideo = new Set(['python-basics', 'python-loops']);

const teachers = [
  ['Nguyễn Hà An', 'Giảng dạy Python và hướng dẫn dự án nhập môn.'],
  ['Trần Quang Huy', 'Phụ trách bài học JavaScript và kiểm tra dữ liệu ứng dụng web.'],
  ['Lê Thu Hà', 'Hướng dẫn C++ và thực hành thuật toán qua ví dụ.'],
  ['Phạm Minh Phương', 'Quan tâm đến thiết kế test case và chất lượng phần mềm.'],
  ['Vũ Hoàng Long', 'Hướng dẫn phân tích dữ liệu từ bài toán vận hành.'],
  ['Đỗ Thùy Linh', 'Phụ trách luyện tập phỏng vấn và phân tích lời giải.'],
];
const givenNames = ['Minh Anh', 'Bảo Châu', 'Quang Huy', 'Hà My', 'Gia Hân', 'Đức Minh', 'Thảo Vy', 'Thanh Phúc',
  'Hải Yến', 'Hoàng Nam', 'Khánh Ly', 'Ngọc Sơn'];
const familyNames = ['Nguyễn', 'Trần', 'Lê', 'Phạm'];
const learnerBios = ['Đang học lập trình để làm dự án đầu tay.', 'Tập giải bài theo tuần và ghi lại các lỗi thường gặp.',
  'Quan tâm đến phát triển web và tự động hóa.', 'Đang ôn thuật toán và rèn kỹ năng trình bày lời giải.'];

type SampleRole = Exclude<UserRole, 'ADMIN'>;
type SeedUser = { id: string; alias: string; displayName: string; bio: string; role: SampleRole; active: boolean };
const account = (alias: string, displayName: string, bio: string, role: SampleRole, active = true): SeedUser =>
  ({ alias, displayName, bio, role, active, id: demoId(`users/${alias}`) });
const instructors = teachers.map(([name, bio], index) => account(`instructor${String(index + 1).padStart(2, '0')}`, name, bio, 'INSTRUCTOR'));
const learners = familyNames.flatMap((family) => givenNames.map((name) => `${family} ${name}`)).map((name, index) =>
  account(`learner${String(index + 1).padStart(2, '0')}`, name, learnerBios[index % learnerBios.length], 'LEARNER', index < 45));
const users = [...instructors, ...learners];
const sampleEmail = (alias: string) => `${alias}@demo.codepath.example`;
const passwordInput = z.object({ password: z.string().min(20).max(256) });
const loginInput = z.object({ instructor: passwordInput, learner: passwordInput })
  .refine(({ instructor, learner }) => instructor.password !== learner.password, 'Hai tài khoản mẫu cần mật khẩu riêng.');

async function saveUsers(now: number, login: z.infer<typeof loginInput>) {
  const passwords = new Map([['instructor01', login.instructor.password], ['learner01', login.learner.password]]);
  const accounts: Array<{ user: UserDocument; userRef: ReturnType<typeof db.doc>; emailRef: ReturnType<typeof db.doc> }> = [];
  for (const [index, { id, alias, displayName, bio, role, active }] of users.entries()) {
    const email = sampleEmail(alias);
    const createdAt = tick(now - (160 - index) * day);
    const password = passwords.get(alias) ?? randomBytes(32).toString('base64url');
    accounts.push({ userRef: db.doc(`users/${id}`), emailRef: db.doc(`emails/${email}`),
      user: { id, email, normalizedEmail: email, role, displayName, bio, passwordHash: await hashPassword(password),
        isActive: active, createdAt, updatedAt: createdAt, sessionVersion: 0 } });
  }
  await db.runTransaction(async (transaction) => {
    const existing = await transaction.getAll(...accounts.flatMap(({ userRef, emailRef }) => [userRef, emailRef]));
    const byPath = new Map(existing.map((snapshot) => [snapshot.ref.path, snapshot]));
    for (const { user, userRef, emailRef } of accounts) {
      const userDoc = byPath.get(userRef.path)!;
      const emailDoc = byPath.get(emailRef.path)!;
      if (userDoc.exists || emailDoc.exists) {
        if (userDoc.get('normalizedEmail') !== user.email || emailDoc.get('userId') !== user.id) {
          throw new Error(`Email mẫu ${user.email} hoặc mã tài khoản đã thuộc bản ghi khác.`);
        }
        continue;
      }
      transaction.create(userRef, user);
      transaction.create(emailRef, { userId: user.id, createdAt: user.createdAt });
    }
  });
}

async function verifyExercises(curricula: ReturnType<typeof courseCurriculum>[]) {
  const checks = new Map<string, () => Promise<void>>();
  for (const section of curricula.flat()) {
    for (const lesson of section.lessons) {
      if (lesson.type !== 'CODING') continue;
      for (const { language, referenceSolution } of lesson.languages) {
        const key = JSON.stringify([language, referenceSolution, lesson.testCases]);
        if (checks.has(key)) continue;
        checks.set(key, async () => {
          const runtime = await runtimeForLanguage(language);
          for (const test of lesson.testCases) {
            const result = await runCode(runtime, referenceSolution, test.input, lesson);
            if (result.resultType !== 'OK' || !outputsMatch(result.stdout, test.expectedOutput)) {
              throw new Error(`Lời giải mẫu chưa đạt ở bài ${lesson.title} (${language}, ${result.resultType}).`);
            }
          }
        });
      }
    }
  }
  // The gateway handles two runs by default. Finish each batch before submitting the next pair.
  const jobs = Array.from(checks.values());
  console.log(`Đang xác minh ${jobs.length} lời giải riêng biệt trên sandbox.`);
  for (let index = 0; index < jobs.length; index += 2) await Promise.all(jobs.slice(index, index + 2).map((check) => check()));
}

async function seed(preview: boolean) {
  const marker = db.doc('demo_setup/campus_v1');
  const previous = await marker.get();
  if (previous.exists) {
    console.log('Bộ dữ liệu mô phỏng đã tồn tại.', previous.get('counts'));
    return;
  }
  const now = Date.now();
  const documents = new Map<string, DocumentData>();
  function add(path: string, data: DocumentData) {
    if (documents.has(path)) throw new Error(`Hai bản ghi mẫu trùng đường dẫn ${path}.`);
    documents.set(path, data);
  }
  const curricula = demoCourses.map((spec) => courseCurriculum(spec).map((section) => ({ ...section,
    lessons: section.lessons.map((lesson) => lessonInputSchema.parse(lesson)),
  })));
  const categoryId = (id: string) => `sample-${id}`;
  for (const [id, name] of Object.entries(demoCategories)) add(`categories/${categoryId(id)}`, { name });

  const activeLearners = learners.filter(({ active }) => active);
  let totalLessons = 0;
  let totalCoding = 0;
  let totalAssessments = 0;
  for (const [courseNumber, spec] of demoCourses.entries()) {
    const courseId = demoId(`course/${spec.key}`);
    const coursePath = `courses/${courseId}`;
    const status = spec.status ?? 'PUBLISHED';
    const archived = status === 'ARCHIVED';
    const hasPublished = status === 'PUBLISHED' || archived;
    const publishedAt = now - (18 + courseNumber * 2) * day;
    const createdAt = publishedAt - 25 * day;
    const owner = instructors[courseNumber % instructors.length];
    const saved: SavedLesson[] = [];
    const sections: CourseDocument['sections'] = curricula[courseNumber].map(({ title, lessons }, chapter) => {
      const sectionId = demoId(`${spec.key}/section/${chapter}`);
      return { id: sectionId, title, lessons: lessons.map((data, index) => {
        const slot = chapter === 0 && index === 1 && coursesWithRetiredVideo.has(spec.key) ? 2 : index;
        const id = demoId(`${spec.key}/section/${chapter}/lesson/${slot}`);
        const { type, title: lessonTitle, isPreview } = data;
        const summary = { id, title: lessonTitle, isPreview, type, reviewIssues: [] as string[],
          ...(type === 'CODING' ? { languageIds: data.languages.map(({ language }) => language) } : {}) };
        if (type === 'CODING') {
          const proof = codingReference(data)!;
          const path = `${coursePath}/${referenceCheckCollection}/${proof.fingerprint}`;
          if (status === 'DRAFT') summary.reviewIssues.push('Lời giải tham chiếu chưa được kiểm tra bằng sandbox.');
          else if (!documents.has(path)) add(path, { verifiedAt: tick(publishedAt - 3 * day) });
          totalCoding++;
        }
        add(`${coursePath}/lessons/${id}`, { ...data, sectionId });
        saved.push({ id, data });
        totalLessons++;
        return summary;
      }) };
    });
    const practice = practiceQuizzes.find(({ courseKey }) => courseKey === spec.key);
    if (practice) {
      const quiz = practiceQuiz(practice, sections[0].id);
      sections[0].lessons.push(quiz.summary);
      add(`${coursePath}/lessons/${quiz.id}`, quiz.document);
      totalLessons++;
    }
    const bank = {
      id: demoId(`${spec.key}/assessment-bank`),
      data: lessonInputSchema.parse({
        type: 'QUIZ', title: `Ngân hàng câu hỏi · ${spec.focus}`, assessmentOnly: true, isPreview: false, passingScore: 70,
        questions: [{
          prompt: 'Nếu hai cách cài đặt cùng cho kết quả đúng với ví dụ nhưng khác nhau khi dữ liệu rất lớn, tiêu chí nào nên được đối chiếu tiếp?',
          mode: 'SINGLE',
          choices: [{ text: 'Giới hạn thời gian và bộ nhớ của đề', isCorrect: true },
            { text: 'Độ dài tên biến', isCorrect: false }, { text: 'Thứ tự các dòng chú thích', isCorrect: false }],
          explanation: 'Khi đầu ra đều đúng, giới hạn thời gian và bộ nhớ quyết định lời giải có phù hợp với dữ liệu lớn hay không.',
        }],
      }),
    };
    if (hasPublished) {
      sections[0].lessons.push({ id: bank.id, title: bank.data.title, type: 'QUIZ', assessmentOnly: true, isPreview: false, reviewIssues: [] });
      add(`${coursePath}/lessons/${bank.id}`, { ...bank.data, sectionId: sections[0].id });
      totalLessons++;
    }
    const memberCount = status === 'PUBLISHED' ? 26 - courseNumber : archived ? 9 : 0;
    // Seven is coprime with the 45 active learner slots, so rosters do not repeat IDs within a course.
    const members = Array.from({ length: memberCount }, (_, i) => activeLearners[(courseNumber * 7 + i * 7) % activeLearners.length].id);
    const reviewAt = hasPublished ? publishedAt - day : now - (courseNumber % 5 + 1) * day;
    const course: CourseDocument = {
      title: spec.title, description: spec.summary, categoryId: categoryId(spec.category), difficulty: spec.difficulty, ownerId: owner.id, status, sections,
      rejectionReason: status === 'REJECTED' ? 'Cần bổ sung phần hướng dẫn làm bài và ví dụ cho dữ liệu biên trước khi gửi lại.' : null,
      hasEverEnrolled: hasPublished, enrollmentCount: members.length, createdAt: tick(createdAt),
      updatedAt: tick(hasPublished ? publishedAt : reviewAt), submittedAt: status === 'DRAFT' ? null : tick(reviewAt),
      ...(hasPublished ? { publishedAt: tick(publishedAt) } : {}),
    };
    add(coursePath, course);
    if (!hasPublished) continue;

    const coding = saved.find(({ data }) => data.type === 'CODING')!;
    if (bank.data.type !== 'QUIZ' || coding.data.type !== 'CODING') throw new Error(`Thiếu mục đánh giá trong ${spec.key}`);
    const assessmentId = demoId(`${spec.key}/assessment`);
    const assessment: AssessmentDocument = {
      title: `Bài đánh giá · ${spec.focus}`, description: 'Một câu trắc nghiệm và một bài thực hành code.', durationMinutes: 40,
      attemptLimit: 3, totalScore: 10, passingScore: 7, opensAt: new Date(publishedAt + 2 * day).toISOString(),
      closesAt: new Date(now + (archived ? -10 : 60 + courseNumber) * day).toISOString(), shuffleQuestions: true,
      shuffleChoices: true, answerVisibility: 'AFTER_ATTEMPTS', items: assessmentItems({ id: bank.id, data: bank.data },
        { id: coding.id, data: coding.data }, `${spec.key}/assessment`),
    };
    add(`${coursePath}/assessments/${assessmentId}`, assessment);
    totalAssessments++;
    if (courseNumber < 3) {
      const upcomingId = demoId(`${spec.key}/upcoming`);
      add(`${coursePath}/assessments/${upcomingId}`, { ...assessment, title: `Bài kiểm tra cuối khóa · ${spec.focus}`,
        opensAt: new Date(now + 3 * day).toISOString(), closesAt: new Date(now + 12 * day).toISOString(),
        items: assessment.items.map((item) => ({ ...item, id: demoId(`${upcomingId}/${item.id}`) })) });
      totalAssessments++;
    }
    courseActivity(add, { courseId, lessons: saved, members, courseNumber, publishedAt, now, archived, assessmentId, assessment });
  }

  const count = (collection: string) => [...documents.keys()].filter((path) => path.startsWith(`${collection}/`) && path.split('/').length === 2).length;
  const counts = { users: users.length, instructors: instructors.length, learners: learners.length, courses: demoCourses.length,
    publishedCourses: demoCourses.filter(({ status }) => !status).length, lessons: totalLessons, coding: totalCoding,
    enrollments: count('enrollments'), submissions: count('submissions'), assessments: totalAssessments,
    assessmentAttempts: count('assessment_attempts'), quizAttempts: count('quiz_attempts') };
  if (preview) {
    console.log('Dữ liệu sẽ thêm vào dự án hiện tại.', counts);
    return;
  }
  const login = loginInput.parse(JSON.parse(readFileSync(0, 'utf8')));
  await verifyExercises(curricula);
  await saveUsers(now, login);

  const writer = db.bulkWriter();
  const writes = [...documents].map(([path, data]) => writer.create(db.doc(path), data).catch((error: { code?: number }) => {
    // Fixed document IDs make a retry after an interruption safe for earlier writes and user edits.
    if (error.code !== 6) throw error;
  }));
  const [results] = await Promise.all([Promise.allSettled(writes), writer.close()]);
  const failed = results.find((result) => result.status === 'rejected');
  if (failed) throw failed.reason;
  await marker.set({ createdAt: tick(now), counts });
  console.log('Đã tạo bộ dữ liệu mô phỏng CodePath.', counts);
}

try {
  const { values } = parseArgs({ options: {
    project: { type: 'string' }, 'allow-cloud': { type: 'boolean' }, preview: { type: 'boolean' },
  } });
  if (!values.project || values.project !== env.FIREBASE_PROJECT_ID) {
    throw new Error('Tham số --project phải trùng với FIREBASE_PROJECT_ID của API đang chạy.');
  }
  if (!env.FIRESTORE_EMULATOR_HOST && !values['allow-cloud']) {
    throw new Error('Thêm --allow-cloud để đưa dữ liệu mẫu vào Cloud Firestore của dự án đã chỉ định.');
  }
  console.log(`Dự án Firestore ${values.project} (${env.FIRESTORE_EMULATOR_HOST ? 'Emulator' : 'Cloud'}).`);
  await seed(values.preview ?? false);
} finally { await db.terminate(); }
