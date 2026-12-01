import { createHash } from 'node:crypto';
import type { DocumentReference, Transaction } from 'firebase-admin/firestore';
import type { LessonInput } from './course.schema.js';

export type CodingLesson = Extract<LessonInput, { type: 'CODING' }>;
export const referenceCheckCollection = 'reference_checks';

export function codingReference(lesson: CodingLesson) {
  if (!lesson.languages.length || lesson.languages.some(({ referenceSolution }) => !referenceSolution.trim())
      || !lesson.testCases.some(({ isHidden }) => isHidden)) return;
  // Existing Python-only courses keep their verification record after the runtime upgrade.
  const previousPython = lesson.languages.length === 1 && lesson.languages[0].language === 'python3';
  const solutions = [...lesson.languages].sort((first, second) => first.language.localeCompare(second.language));
  const fingerprint = createHash('sha256').update(JSON.stringify([
    previousPython ? 'python-sandbox-v1' : 'code-sandbox-v1',
    previousPython ? solutions[0].referenceSolution : solutions.map(({ language, referenceSolution }) => [language, referenceSolution]),
    lesson.timeLimitMs, lesson.memoryLimitMb,
    lesson.testCases.map(({ input, expectedOutput, weight, isHidden }) => [input, expectedOutput, weight, isHidden]),
  ])).digest('hex');
  return { solutions, fingerprint };
}

export async function checkStoredReference(transaction: Transaction, course: DocumentReference, lesson: LessonInput) {
  const reference = lesson.type === 'CODING' ? codingReference(lesson) : undefined;
  if (!reference) return false;
  return (await transaction.get(course.collection(referenceCheckCollection).doc(reference.fingerprint))).exists;
}
