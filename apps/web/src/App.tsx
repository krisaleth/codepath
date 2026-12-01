import React from 'react';
import { BrowserRouter, Routes, Route, Navigate, Outlet } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import { Footer } from './components/layout/Footer';
import { Navbar } from './components/layout/Navbar';
import { DashboardSkeleton, Skeleton } from './components/common/Skeleton';
import { HomePage } from './pages/HomePage';
import { LoginPage } from './pages/LoginPage';
import { ForgotPasswordPage } from './pages/ForgotPasswordPage';
import { RegisterPage } from './pages/RegisterPage';
import { ProfilePage } from './pages/ProfilePage';
import { InstructorDashboard } from './pages/instructor/InstructorDashboard';
import { CourseEditorPage } from './pages/instructor/CourseEditorPage';
import { AssessmentsPage } from './pages/instructor/AssessmentsPage';
import { CourseInsights } from './pages/instructor/CourseInsights';
import { AdminLayout } from './pages/admin/AdminLayout';
import { AdminOverview } from './pages/admin/AdminOverview';
import { AdminCourses, AdminCourseReview } from './pages/admin/AdminCourses';
import { AdminUsers } from './pages/admin/AdminUsers';
import { AdminCatalog } from './pages/admin/AdminCatalog';
import { AdminFailedSubmissions } from './pages/admin/AdminFailedSubmissions';
import { CourseCatalog } from './pages/learning/CourseCatalog';
import { LearnerDashboard } from './pages/learning/LearnerDashboard';
import { LearningCourse } from './pages/learning/LearningCourse';
import { LearningLessonPage } from './pages/learning/LearningLessonPage';
import { LearningAssessmentAttempt, LearningAssessments } from './pages/learning/LearningAssessments';
import type { UserRole } from './types/auth';

function SessionSkeleton() {
  return <div className="mx-auto max-w-7xl space-y-5 px-4 py-6 sm:px-6 lg:py-8">
    <Skeleton className="h-9 w-52 max-w-full" />
    <DashboardSkeleton label="Đang kiểm tra phiên đăng nhập" />
  </div>;
}

function RoleAccess({ role }: { role: UserRole }) {
  const { user, isLoading } = useAuth();
  if (isLoading) return <SessionSkeleton />;
  if (!user) return <Navigate to="/login" replace />;
  if (user.role !== role) return <Navigate to="/" replace />;
  return <Outlet />;
}

function MyLearningAccess() {
  const { user, isLoading } = useAuth();
  if (!isLoading && !user) return <Navigate to="/login" state={{ returnTo: '/learning' }} replace />;
  if (user?.role === 'ADMIN') return <Navigate to="/admin" replace />;
  return <LearnerDashboard />;
}

export const App: React.FC = () => {
  return (
    <BrowserRouter>
      <AuthProvider>
        <div className="group/app flex min-h-screen flex-col bg-gray-50 has-[.video-lesson-page]:h-dvh has-[.video-lesson-page]:min-h-dvh">
          <Navbar />
          <main className="flex-1 has-[.video-lesson-page]:min-h-0 has-[>.fill-page]:flex has-[>.fill-page]:flex-col">
            <Routes>
              <Route path="/" element={<HomePage />} />
              <Route path="/login" element={<LoginPage />} />
              <Route path="/forgot-password" element={<ForgotPasswordPage />} />
              <Route path="/register" element={<RegisterPage />} />
              <Route path="/profile" element={<ProfilePage />} />
              <Route path="/courses" element={<CourseCatalog />} />
              <Route path="/courses/:courseId" element={<LearningCourse />} />
              <Route path="/courses/:courseId/lessons/:lessonId" element={<LearningLessonPage />} />
              <Route path="/courses/:courseId/assessments" element={<LearningAssessments />} />
              <Route path="/courses/:courseId/assessments/:assessmentId/attempts/:attemptId" element={<LearningAssessmentAttempt />} />
              <Route path="/learning" element={<MyLearningAccess />} />
              <Route element={<RoleAccess role="INSTRUCTOR" />}>
                <Route path="/instructor" element={<InstructorDashboard />} />
                <Route path="/instructor/courses/:courseId" element={<CourseEditorPage />} />
                <Route path="/instructor/courses/:courseId/assessments" element={<AssessmentsPage />} />
                <Route path="/instructor/courses/:courseId/insights" element={<CourseInsights />} />
              </Route>
              <Route element={<RoleAccess role="ADMIN" />}>
                <Route path="/admin" element={<AdminLayout />}>
                  <Route index element={<AdminOverview />} />
                  <Route path="courses" element={<AdminCourses />} />
                  <Route path="courses/:courseId" element={<AdminCourseReview />} />
                  <Route path="users" element={<AdminUsers />} />
                  <Route path="catalog" element={<AdminCatalog />} />
                  <Route path="submissions" element={<AdminFailedSubmissions />} />
                </Route>
              </Route>
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </main>
          <Footer />
        </div>
      </AuthProvider>
    </BrowserRouter>
  );
};
