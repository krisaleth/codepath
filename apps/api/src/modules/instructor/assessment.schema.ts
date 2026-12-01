import { z } from 'zod';
import { documentIdSchema } from './course.schema.js';

const score = z.number().finite().max(Number.MAX_SAFE_INTEGER);
const date = z.iso.datetime({ offset: true });
const itemSource = z.object({
  lessonId: documentIdSchema,
  questionIndex: z.number().int().nonnegative().optional(),
  fingerprint: z.string().regex(/^[a-f0-9]{64}$/),
});

export const assessmentInputSchema = z.object({
  title: z.string().trim().min(1, 'Vui lòng nhập tiêu đề.').max(160),
  description: z.string().trim().max(10000),
  durationMinutes: z.number().int().positive(),
  attemptLimit: z.number().int().positive(),
  totalScore: score.positive(),
  passingScore: score.nonnegative(),
  opensAt: date,
  closesAt: date,
  shuffleQuestions: z.boolean(),
  shuffleChoices: z.boolean(),
  answerVisibility: z.enum(['AFTER_ATTEMPTS', 'AFTER_GRADED']),
  items: z.array(z.union([
    z.object({ id: documentIdSchema, points: score.positive() }),
    itemSource.extend({ points: score.positive() }),
  ])).min(1, 'Bài đánh giá cần ít nhất một câu hỏi hoặc bài tập.').max(100, 'Một bài đánh giá hỗ trợ tối đa 100 mục.'),
}).refine((input) => input.passingScore <= input.totalScore, {
  path: ['passingScore'], message: 'Điểm đạt không được vượt thang điểm.',
}).refine((input) => Date.parse(input.closesAt) > Date.parse(input.opensAt), {
  path: ['closesAt'], message: 'Ngày đóng phải sau ngày mở.',
});

export const extendAssessmentSchema = z.object({ closesAt: date });
export type AssessmentInput = z.infer<typeof assessmentInputSchema>;
