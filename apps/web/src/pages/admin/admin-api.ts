import { useEffect, useState } from 'react';
import { apiErrorMessage, apiFetch } from '../../api/client';
import type { UserRole } from '../../types/auth';
import type { CourseDetail, CourseSummary } from '../instructor/instructor-api';

export const roleLabels = { ADMIN: 'Quản trị viên', INSTRUCTOR: 'Giảng viên', LEARNER: 'Người học' };
export type Page<T> = { items: T[]; next: string | null };
export type AdminCourse = CourseSummary & { ownerId: string; ownerName: string };
export type AdminCourseDetail = CourseDetail & { ownerId: string; ownerName: string };
export type AdminUser = { id: string; email: string; displayName: string; role: UserRole; isActive: boolean; createdAt: string | null };
export type AdminActivity = { date: string; submissions: number; enrollments: number };
export type AdminStats = {
  usersByRole: { value: UserRole; count: number }[];
  activeUsers: number;
  coursesByStatus: { value: CourseSummary['status']; count: number }[];
  enrollments: number;
  submissionCount: number;
  submissionsByVerdict: { value: string; count: number }[];
  queue: { queued: number; running: number };
  averageGradingDurationMs: number | null;
  activity: AdminActivity[];
  updatedAt: string;
};
export type AdminLanguages = {
  items: { id: string; name: string; enabled: boolean; runtimeName: string; source: 'judge0' | 'docker'; lessonsUsing: number }[];
  runtimes: { id: string; name: string; source: 'judge0' | 'docker'; minimumMemoryMb: number }[];
  judge0Status: 'disabled' | 'unavailable' | 'ready';
  limits: { maxCodeBytes: number; outputLimitBytes: number; defaultTimeLimitMs: number; maxTimeLimitMs: number; defaultMemoryMb: number; maxMemoryMb: number };
};

export async function adminApi<T>(path: string, method = 'GET', body?: unknown): Promise<T> {
  const response = await apiFetch<{ data: T }>(`/admin${path}`, {
    method,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return response.data;
}

export const adminError = apiErrorMessage;

export function useAdminData<T>(path: string, { keepData = false } = {}) {
  const [state, setState] = useState<{ data: T | null; error: string; loading: boolean }>({ data: null, error: '', loading: true });
  const [version, setVersion] = useState(0);
  useEffect(() => {
    let active = true;
    setState((current) => ({ data: keepData ? current.data : null, error: '', loading: true }));
    adminApi<T>(path).then((data) => {
      if (active) setState({ data, error: '', loading: false });
    }).catch((error: unknown) => {
      if (active) setState((current) => ({ data: current.data, error: adminError(error), loading: false }));
    });
    return () => { active = false; };
  }, [path, version, keepData]);
  return { ...state, refresh: () => setVersion((current) => current + 1) };
}
