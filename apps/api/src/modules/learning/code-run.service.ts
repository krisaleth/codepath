import { z } from 'zod';
import { db } from '../../db/firestore.js';
import { AppError } from '../../errors/AppError.js';
import type { UserResponse } from '../../types/auth.types.js';
import { languageIdSchema } from '../catalog/catalog.config.js';
import { runtimeForLanguage } from '../catalog/catalog.service.js';
import { codeSource, outputsMatch, runCode, standardInput } from '../sandbox/code-sandbox.js';
import { learningAccess, learningLesson, requireEnrollment } from './learning-access.js';

export const codeRunInput = z.object({
  language: languageIdSchema,
  revision: z.string().regex(/^\d+:\d+$/).max(30),
  code: codeSource.refine((value) => Boolean(value.trim()), 'Hãy nhập mã để chạy.'),
  stdin: standardInput.optional(),
  exampleIndex: z.number().int().nonnegative().optional(),
}).strict().refine(({ stdin, exampleIndex }) => stdin === undefined || exampleIndex === undefined,
  'Chọn một ví dụ hoặc nhập dữ liệu đầu vào.');

export async function runLessonCode(user: UserResponse, courseId: string, lessonId: string, input: z.infer<typeof codeRunInput>) {
  const lesson = await db.runTransaction(async (transaction) => {
    const access = await learningAccess(transaction, courseId, user);
    requireEnrollment(access);
    const { data, revision } = await learningLesson(transaction, access, lessonId);
    if (revision !== input.revision) {
      throw new AppError(409, 'CODING_LESSON_UPDATED', 'Bài tập vừa thay đổi. Hãy tải lại nội dung bài.');
    }
    return data;
  }, { readOnly: true });
  if (lesson.type !== 'CODING' || !lesson.languages.some(({ language }) => language === input.language)) {
    throw new AppError(422, 'LANGUAGE_NOT_AVAILABLE', 'Bài học này chưa bật ngôn ngữ đã chọn.');
  }

  const example = input.exampleIndex === undefined ? undefined
    : lesson.testCases.filter(({ isHidden }) => isHidden === false)[input.exampleIndex];
  if (input.exampleIndex !== undefined && !example) {
    throw new AppError(422, 'EXAMPLE_NOT_FOUND', 'Ví dụ công khai đã thay đổi hoặc không tồn tại.');
  }
  const runtime = await runtimeForLanguage(input.language);
  const execution = await runCode(runtime, input.code, example?.input ?? input.stdin ?? '', lesson);
  return example ? { ...execution, passed: execution.resultType === 'OK' && outputsMatch(execution.stdout, example.expectedOutput) }
    : execution;
}
