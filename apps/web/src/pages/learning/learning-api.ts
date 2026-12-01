import { useEffect, useState } from 'react';
import { apiErrorMessage, apiFetch } from '../../api/client';
import type { VideoAsset } from '../../components/common/LessonVideo';
import { useAuth } from '../../context/AuthContext';
import type { Category, CourseSummary, LanguageCode, LanguageOption, LessonSummary } from '../instructor/instructor-api';

export type CatalogCourse = {
  id: string; title: string; description: string; ownerName: string; categoryId: string;
  difficulty: CourseSummary['difficulty']; publishedAt: string; lessonCount: number; codingCount: number;
  enrollmentCount: number; languages: LanguageCode['language'][];
};
export type CatalogPage = { items: CatalogCourse[]; page: number; total: number; hasNext: boolean };
export type CatalogFilters = { categories: Category[]; languages: LanguageOption[] };
export type LearningProgress = {
  completed: number; total: number; percent: number; solvedExercises: number;
  completedLessonIds: string[]; quizBestScores: Record<string, number>;
  codingBestScores: Record<string, number>;
};
export type CourseDetail = CatalogCourse & {
  status: CourseSummary['status']; ownerBio: string; enrolled: boolean; canEnroll: boolean; canLearn: boolean;
  progress: LearningProgress | null;
  sections: { id: string; title: string; lessons: (LessonSummary & { accessible: boolean })[] }[];
};
export type AssessmentScore = { id: string; title: string; bestScore: number; totalScore: number };
export type MyCourse = CatalogCourse & {
  status: CourseSummary['status']; progress: LearningProgress; assessments?: AssessmentScore[];
  nextLesson: Pick<LessonSummary, 'id' | 'title' | 'type'> | null;
};
export type VideoProgress = { percent: number; positionMs: number };
export type LearningLesson = { id: string; title: string; isPreview: boolean } & (
  | { type: 'TEXT'; markdown: string; html?: string }
  | { type: 'VIDEO'; videoUrl?: string; videoAsset?: VideoAsset; revision: string; videoProgress?: VideoProgress | null; watchToken?: string }
  | { type: 'QUIZ'; passingScore: number; revision: string; questions: { prompt: string; mode: 'SINGLE' | 'MULTIPLE'; choices: string[] }[] }
  | { type: 'CODING'; revision: string; problem: string; hint: string; timeLimitMs: number; memoryLimitMb: number;
      languages: Omit<LanguageCode, 'referenceSolution'>[]; examples: { input: string; expectedOutput: string }[] }
);
export type QuizResult = {
  score: number; passed: boolean; correctCount: number; progress: LearningProgress;
  questions: { correct: boolean; correctChoiceIndices: number[]; explanation: string }[];
};

export function lessonRouteState(type?: LearningLesson['type'], canLearn = true) {
  return { codingWorkspace: type === 'CODING' && canLearn, videoLesson: type === 'VIDEO', quizLesson: type === 'QUIZ' };
}

export async function learningApi<T>(path: string, method = 'GET', body?: unknown): Promise<T> {
  const response = await apiFetch<{ data: T }>(path, { method, body: body === undefined ? undefined : JSON.stringify(body) });
  return response.data;
}

export function useLearningData<T>(path: string | null) {
  const { user, isLoading } = useAuth();
  const [state, setState] = useState<{ key: string; data: T | null; error: string } | null>(null);
  const [version, setVersion] = useState(0);
  const userId = user?.id;
  const requestPath = isLoading ? null : path;
  const key = JSON.stringify([requestPath, userId, version]);
  useEffect(() => {
    let active = true;
    if (requestPath) {
      learningApi<T>(requestPath).then((data) => {
        if (active) setState({ key, data, error: '' });
      }).catch((error: unknown) => {
        if (active) setState({ key, data: null, error: apiErrorMessage(error) });
      });
    }
    return () => { active = false; };
  }, [requestPath, key]);
  const current = state?.key === key ? state : { data: null, error: '' };
  return { data: current.data, error: current.error, refresh: () => setVersion((value) => value + 1) };
}

export const formatScore = (score: number) => score.toLocaleString('vi-VN', { maximumFractionDigits: 2 });
