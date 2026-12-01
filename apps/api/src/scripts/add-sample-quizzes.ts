import { parseArgs } from 'node:util';
import { env } from '../config/env.js';
import { db, Timestamp } from '../db/firestore.js';
import { courses, readCourse } from '../modules/instructor/course.service.js';
import { demoId } from './demo/activity.js';
import { practiceQuiz, practiceQuizzes } from './demo/practice-quizzes.js';

try {
  const { values } = parseArgs({ options: { project: { type: 'string' }, 'allow-cloud': { type: 'boolean' }, apply: { type: 'boolean' } } });
  if (!values.project || values.project !== env.FIREBASE_PROJECT_ID) throw new Error('--project phải trùng với FIREBASE_PROJECT_ID.');
  if (!env.FIRESTORE_EMULATOR_HOST && !values['allow-cloud']) throw new Error('Cloud Firestore yêu cầu --allow-cloud.');

  for (const spec of practiceQuizzes) {
    const courseRef = courses.doc(demoId(`course/${spec.courseKey}`));
    const message = await db.runTransaction(async (transaction) => {
      const snapshot = await transaction.get(courseRef);
      if (!snapshot.exists) return `Không tìm thấy khóa mẫu ${spec.courseKey}.`;
      const course = readCourse(snapshot);
      const section = course.sections.find(({ id }) => id === demoId(`${spec.courseKey}/section/0`));
      if (!section || course.status !== 'PUBLISHED') return `Bỏ qua khóa ${course.title} vì chương mẫu không còn hoặc khóa chưa xuất bản.`;
      const quiz = practiceQuiz(spec, section.id);
      const lessonRef = courseRef.collection('lessons').doc(quiz.id);
      const saved = await transaction.get(lessonRef);
      const listed = course.sections.some(({ lessons }) => lessons.some(({ id }) => id === quiz.id));
      if (listed && saved.exists) return `Đã có ${quiz.id} trong ${course.title}.`;
      if (saved.exists && (saved.get('type') !== 'QUIZ' || saved.get('sectionId') !== section.id)) {
        throw new Error(`Mục học ${quiz.id} đã có nội dung khác.`);
      }
      if (values.apply) {
        if (!saved.exists) transaction.create(lessonRef, quiz.document);
        if (!listed) {
          const summary = saved.exists ? { ...quiz.summary, title: saved.get('title'), isPreview: saved.get('isPreview') } : quiz.summary;
          const sections = course.sections.map((item) => item.id === section.id ? { ...item, lessons: [...item.lessons, summary] } : item);
          transaction.update(courseRef, { sections, updatedAt: Timestamp.now() });
        }
      }
      return `${values.apply ? 'Đã thêm' : 'Sẽ thêm'} ${quiz.id} · ${spec.title} · ${course.title} / ${section.title}.`;
    }, values.apply ? undefined : { readOnly: true });
    console.log(message);
  }
} finally {
  await db.terminate();
}
