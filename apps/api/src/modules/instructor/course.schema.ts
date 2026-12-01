import { z } from 'zod';
import { languageIdSchema, sandboxLimits } from '../catalog/catalog.config.js';
import { hasLessonHtml, sanitizeLessonHtml } from './lesson-html.js';

export const documentIdSchema = z.uuid();
export const courseVideoCollection = 'lesson_videos';
export const videoAssetSchema = z.object({ id: documentIdSchema, name: z.string().trim().min(1).max(200) });
const title = z.string().trim().min(1, 'Vui lòng nhập tiêu đề.').max(160);
const bytes = (limit: number) => z.string().refine(
  (value) => Buffer.byteLength(value, 'utf8') <= limit,
  `Nội dung vượt quá ${limit} byte.`,
);

export const courseInputSchema = z.object({
  title,
  description: z.string().trim().min(1, 'Vui lòng nhập mô tả.').max(10_000),
  categoryId: z.string().trim().min(1, 'Vui lòng chọn danh mục.').max(200).regex(/^[^/]+$/),
  difficulty: z.enum(['BEGINNER', 'INTERMEDIATE', 'ADVANCED']),
});

export const sectionInputSchema = z.object({ title });
export const orderInputSchema = z.object({ ids: z.array(documentIdSchema) });

const lessonFields = { title, isPreview: z.boolean() };
const question = z.object({
  prompt: z.string().trim().min(1, 'Vui lòng nhập câu hỏi.').max(4_000),
  mode: z.enum(['SINGLE', 'MULTIPLE']),
  choices: z.array(z.object({
    text: z.string().trim().min(1, 'Vui lòng nhập nội dung đáp án.').max(2_000),
    isCorrect: z.boolean(),
  })).min(2, 'Mỗi câu hỏi cần ít nhất hai đáp án.'),
  explanation: z.string().trim().max(4_000),
}).refine(({ choices, mode }) => {
  const correct = choices.filter((choice) => choice.isCorrect).length;
  return mode === 'SINGLE' ? correct === 1 : correct >= 1;
}, { path: ['choices'], message: 'Hãy chọn đúng số đáp án cho loại câu hỏi.' });

const language = z.object({
  language: languageIdSchema,
  starterCode: bytes(sandboxLimits.maxCodeBytes),
  referenceSolution: bytes(sandboxLimits.maxCodeBytes),
});

export const lessonInputSchema = z.discriminatedUnion('type', [
  z.object({
    ...lessonFields,
    type: z.literal('TEXT'),
    markdown: bytes(65_536).default(''),
    html: bytes(192 * 1024).transform(sanitizeLessonHtml).optional(),
  }).refine(({ markdown, html }) => html === undefined ? Boolean(markdown.trim()) : hasLessonHtml(html),
    'Vui lòng nhập nội dung bài học.'),
  z.object({
    ...lessonFields,
    type: z.literal('VIDEO'),
    videoAsset: videoAssetSchema,
    videoUrl: z.literal('', { error: 'Chỉ hỗ trợ video tải lên.' }).optional(),
  }),
  z.object({
    ...lessonFields,
    type: z.literal('CODING'),
    problem: bytes(65_536).refine((content) => content.trim().length > 0, 'Vui lòng nhập đề bài.'),
    hint: bytes(16_384),
    timeLimitMs: z.number().int().min(1).max(sandboxLimits.maxTimeLimitMs),
    memoryLimitMb: z.number().int().min(1).max(sandboxLimits.maxMemoryMb),
    languages: z.array(language).min(1, 'Chọn ít nhất một ngôn ngữ.').refine(
      (items) => new Set(items.map((item) => item.language)).size === items.length,
      'Mỗi ngôn ngữ chỉ được chọn một lần.',
    ),
    testCases: z.array(z.object({
      input: bytes(65_536),
      expectedOutput: bytes(65_536),
      weight: z.number().positive().max(Number.MAX_SAFE_INTEGER),
      isHidden: z.boolean(),
    })),
  }),
  z.object({
    ...lessonFields,
    type: z.literal('QUIZ'),
    assessmentOnly: z.boolean().optional(),
    passingScore: z.number().min(0).max(100),
    questions: z.array(question),
  }).refine(({ assessmentOnly, isPreview }) => !assessmentOnly || !isPreview, 'Câu hỏi dành riêng cho bài đánh giá không thể xem thử.'),
]).refine(
  (input) => Buffer.byteLength(JSON.stringify(input), 'utf8') <= 512 * 1024,
  'Nội dung mục học vượt quá 512 KiB.',
);

export type CourseInput = z.infer<typeof courseInputSchema>;
export type LessonInput = z.infer<typeof lessonInputSchema>;
export type StoredLesson = Exclude<LessonInput, { type: 'VIDEO' }>
  | (Pick<Extract<LessonInput, { type: 'VIDEO' }>, 'type' | 'title' | 'isPreview'>
      & { videoAsset?: z.infer<typeof videoAssetSchema>; videoUrl?: string });
