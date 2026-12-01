import { apiErrorMessage, apiFetch } from '../../api/client';
import type { VideoAsset } from '../../components/common/LessonVideo';

export const difficultyLabels = {
  BEGINNER: 'Cơ bản',
  INTERMEDIATE: 'Trung cấp',
  ADVANCED: 'Nâng cao',
};
export const courseStatusLabels = {
  DRAFT: 'Bản nháp',
  PENDING_REVIEW: 'Chờ duyệt',
  REJECTED: 'Bị từ chối',
  PUBLISHED: 'Đã xuất bản',
  ARCHIVED: 'Đã lưu trữ',
};
export const lessonTypeLabels = { TEXT: 'Văn bản', VIDEO: 'Video', CODING: 'Bài tập code', QUIZ: 'Trắc nghiệm' };

export interface CourseInput {
  title: string;
  description: string;
  categoryId: string;
  difficulty: keyof typeof difficultyLabels;
}

export interface CourseSummary extends CourseInput {
  id: string;
  status: keyof typeof courseStatusLabels;
  updatedAt: string;
  submittedAt: string | null;
  rejectionReason: string | null;
}

export type InstructorCourseSummary = CourseSummary & { lessonCount: number; enrollmentCount: number };

export interface LessonSummary {
  id: string;
  title: string;
  type: keyof typeof lessonTypeLabels;
  isPreview: boolean;
}

export interface Section {
  id: string;
  title: string;
  lessons: LessonSummary[];
}

export interface CourseDetail extends CourseSummary {
  sections: Section[];
  reviewIssues: string[];
}

export interface Question {
  prompt: string;
  mode: 'SINGLE' | 'MULTIPLE';
  choices: { text: string; isCorrect: boolean }[];
  explanation: string;
}

export interface LanguageCode {
  language: string;
  name?: string;
  editorLanguage?: string;
  starterCode: string;
  referenceSolution: string;
}

export interface TestCase {
  input: string;
  expectedOutput: string;
  weight: number;
  isHidden: boolean;
}

export type LessonInput = { title: string; isPreview: boolean } & (
  | { type: 'TEXT'; markdown: string; html?: string }
  | { type: 'VIDEO'; videoUrl?: string; videoAsset?: VideoAsset }
  | { type: 'CODING'; problem: string; hint: string; languages: LanguageCode[]; testCases: TestCase[]; timeLimitMs: number; memoryLimitMb: number }
  | { type: 'QUIZ'; passingScore: number; questions: Question[]; assessmentOnly?: boolean }
);
export type Lesson = LessonInput & { id: string; sectionId: string };
export type Category = { id: string; name: string };
export type LanguageOption = { id: string; name: string; enabled: boolean; editorLanguage: string; minimumMemoryMb: number };

export async function instructorApi<T>(path: string, method = 'GET', body?: unknown): Promise<T> {
  const response = await apiFetch<{ data: T }>(`/instructor${path}`, {
    method,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return response.data;
}

export const instructorError = apiErrorMessage;
