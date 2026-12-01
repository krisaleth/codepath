import { db, Timestamp } from '../../db/firestore.js';
import { AppError } from '../../errors/AppError.js';
import { runtimeForLanguage } from '../catalog/catalog.service.js';
import { outputsMatch, runCode } from '../sandbox/code-sandbox.js';
import type { LessonInput } from './course.schema.js';
import { courses, readOwnedCourse, requireEditable } from './course.service.js';
import { codingReference, referenceCheckCollection } from './reference-proof.js';

export async function checkReference(ownerId: string, courseId: string, lesson: LessonInput) {
  const course = courses.doc(courseId);
  requireEditable(readOwnedCourse(await course.get(), ownerId));
  const reference = lesson.type === 'CODING' ? codingReference(lesson) : undefined;
  if (!reference || lesson.type !== 'CODING') {
    throw new AppError(422, 'INVALID_REFERENCE_CHECK',
      'Hãy nhập lời giải cho mỗi ngôn ngữ và thêm ít nhất một ca kiểm thử ẩn.');
  }

  const deadline = Date.now() + 45_000;
  let checked = 0;
  const total = lesson.testCases.length * reference.solutions.length;
  for (const { language, referenceSolution } of reference.solutions) {
    const runtime = await runtimeForLanguage(language);
    for (const [index, test] of lesson.testCases.entries()) {
      const execution = await runCode(runtime, referenceSolution, test.input, lesson, deadline - Date.now());
      checked++;
      const resultType = execution.resultType === 'OK' && !outputsMatch(execution.stdout, test.expectedOutput)
        ? 'WRONG_ANSWER' : execution.resultType;
      if (resultType !== 'OK') {
        return { passed: false, checked, total, failure: { testNumber: index + 1, resultType,
          ...(reference.solutions.length > 1 ? { language } : {}) } };
      }
    }
  }

  await db.runTransaction(async (transaction) => {
    requireEditable(readOwnedCourse(await transaction.get(course), ownerId));
    transaction.set(course.collection(referenceCheckCollection).doc(reference.fingerprint), { verifiedAt: Timestamp.now() });
  });
  return { passed: true, checked, total };
}
