import { useEffect, useRef, useState } from 'react';
import { DetailSkeleton, Skeleton } from '../../components/common/Skeleton';
import { containedVideo, VideoSkeleton } from '../../components/common/VideoFrame';
import { ArrowLeft, ArrowRight, CheckCircle2, ClipboardList } from 'lucide-react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { apiErrorMessage } from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import { ErrorNotice, panelClass, primaryButton, secondaryButton } from '../instructor/course-fields';
import { CodingWorkspaceSkeleton } from './CodingWorkspace';
import { CourseRegistration } from './CourseRegistration';
import { LessonContent } from './LessonContent';
import { QuizWorkspaceSkeleton } from './QuizWorkspace';
import { learningApi, lessonRouteState, useLearningData } from './learning-api';
import type { CourseDetail, LearningLesson, LearningProgress } from './learning-api';

const videoPage = 'video-lesson-page mx-auto flex h-full min-h-0 max-w-5xl flex-col gap-2 px-3 py-3 sm:px-6 [@media(max-height:520px)]:gap-1 [@media(max-height:520px)]:py-1';
const videoArticle = 'flex min-h-0 min-w-0 flex-1 flex-col gap-2 rounded-2xl border border-gray-200 bg-white p-3 sm:px-4 [@media(max-height:520px)]:gap-1 [@media(max-height:520px)]:py-1.5';
const videoNavigation = 'pt-2 [@media(max-height:520px)]:pt-1';
const quizHeader = 'space-y-2 rounded-2xl bg-gradient-to-br from-brand-900 via-indigo-800 to-indigo-700 p-4 text-white sm:p-6';

function ReadingCompletion({ busy, onComplete }: { busy: boolean; onComplete: () => void }) {
  const end = useRef<HTMLDivElement>(null);
  const [reachedEnd, setReachedEnd] = useState(false);
  useEffect(() => {
    if (!end.current) return;
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) {
        setReachedEnd(true);
        observer.disconnect();
      }
    });
    observer.observe(end.current);
    return () => observer.disconnect();
  }, []);
  return <div ref={end} className="space-y-2">
    {!reachedEnd && <p className="text-sm text-gray-600">Cuộn đến cuối bài để xác nhận đã đọc.</p>}
    <button type="button" className={primaryButton} disabled={busy || !reachedEnd} onClick={onComplete}>
      <CheckCircle2 size={16} aria-hidden="true" />Tôi đã đọc xong
    </button>
  </div>;
}

export function LearningLessonPage() {
  const { courseId = '', lessonId = '' } = useParams();
  const location = useLocation();
  const { user, isLoading } = useAuth();
  const coursePath = `/courses/${courseId}`;
  const courseData = useLearningData<CourseDetail>(coursePath);
  const content = useLearningData<LearningLesson>(`${coursePath}/lessons/${lessonId}`);
  const course = courseData.data;
  const lesson = content.data;
  const codingWorkspace = course?.canLearn && lesson?.type === 'CODING' && lesson.languages.length > 0;
  const quizWorkspace = lesson?.type === 'QUIZ';
  const fittedVideo = lesson?.type === 'VIDEO' && Boolean(lesson.videoAsset);
  const [saving, setSaving] = useState(false);
  const [actionError, setActionError] = useState<{ lessonId: string; message: string }>();
  const [changedProgress, setChangedProgress] = useState<{ uid?: string; courseId: string; progress: LearningProgress }>();

  useEffect(() => { window.scrollTo(0, 0); }, [courseId, lessonId]);

  const progress = changedProgress?.courseId === courseId && changedProgress.uid === user?.id
    ? changedProgress.progress : course?.progress;
  const completed = progress?.completedLessonIds.includes(lessonId);
  const chapter = course?.sections.find(({ lessons }) => lessons.some(({ id }) => id === lessonId));
  const lessonSummary = chapter?.lessons.find(({ id }) => id === lessonId);
  const available = course?.sections.flatMap(({ lessons }) => lessons.filter(({ accessible }) => accessible)) ?? [];
  const index = available.findIndex(({ id }) => id === lessonId);
  const prior = index > 0 ? available[index - 1] : undefined;
  const next = index >= 0 ? available[index + 1] : undefined;
  const error = courseData.error || content.error || (actionError?.lessonId === lessonId ? actionError.message : '');
  const lessonLoading = (!course || !lesson) && !error;
  const expectedCoding = lesson
    ? lesson.type === 'CODING' && lesson.languages.length > 0
    : lessonSummary ? lessonSummary.type === 'CODING' : location.state?.codingWorkspace === true;
  const showCodingSkeleton = lessonLoading && expectedCoding && (course?.canLearn ?? Boolean(user || isLoading));
  const expectedVideo = lesson ? fittedVideo : lessonSummary ? lessonSummary.type === 'VIDEO' : location.state?.videoLesson === true;
  const showVideoSkeleton = lessonLoading && expectedVideo;
  const expectedType = lesson?.type ?? lessonSummary?.type;
  const showQuizSkeleton = lessonLoading && (expectedType ? expectedType === 'QUIZ' : location.state?.quizLesson === true);

  function updateProgress(value: LearningProgress) {
    setChangedProgress({ uid: user?.id, courseId, progress: value });
  }

  async function markComplete() {
    setSaving(true);
    setActionError(undefined);
    try {
      updateProgress(await learningApi<LearningProgress>(`/learning${coursePath}/lessons/${lessonId}/completion`, 'PUT'));
    } catch (cause) {
      setActionError({ lessonId, message: apiErrorMessage(cause) });
    } finally {
      setSaving(false);
    }
  }

  return <div className={fittedVideo || showVideoSkeleton
    ? videoPage
    : codingWorkspace || showCodingSkeleton
    ? 'mx-auto max-w-[96rem] space-y-3 px-3 py-5 sm:px-6'
    : quizWorkspace || showQuizSkeleton ? 'mx-auto max-w-6xl space-y-4 px-3 py-5 sm:px-6 sm:py-6'
    : 'mx-auto max-w-5xl space-y-5 px-4 py-8 sm:px-6'}>
    <Link to={coursePath} className="inline-flex shrink-0 items-center gap-2 self-start text-sm font-semibold text-brand-700 hover:underline">
      <ArrowLeft size={16} aria-hidden="true" /> Về mục lục
    </Link>
    {error && <ErrorNotice message={error} />}
    {showCodingSkeleton && <div className="min-w-0 space-y-3">
      <div className="space-y-2">
        <Skeleton className="h-5 w-48 max-w-full" />
        <Skeleton className="h-8 w-64 max-w-full" />
      </div>
      <CodingWorkspaceSkeleton />
    </div>}
    {showVideoSkeleton && <div className={videoArticle}>
      <div className="shrink-0 space-y-0.5">
        <Skeleton className="h-4 w-48 max-w-full" />
        <Skeleton className="h-7 w-56 max-w-full sm:h-7 [@media(max-height:520px)]:h-6" />
      </div>
      <div className={`${containedVideo} gap-1.5`}>
        <div className={`${containedVideo} justify-center`}><VideoSkeleton fitContainer /></div>
        {(course?.canLearn ?? Boolean(user)) && !completed && <Skeleton className="h-4 w-64 max-w-full shrink-0" />}
      </div>
      {(prior || next) && <div className={`flex shrink-0 justify-between gap-2 border-t border-gray-200 ${videoNavigation}`}>
        {prior && <Skeleton className="h-[2.375rem] w-24 rounded-lg" />}
        {next && <Skeleton className="ml-auto h-[2.375rem] w-28 rounded-lg" />}
      </div>}
    </div>}
    {showQuizSkeleton && <div className="space-y-4">
      <div className={`${quizHeader} [--skeleton-fill:#ffffff45]`}>
        <Skeleton className="h-5 w-28" /><Skeleton className="h-5 w-64 max-w-full" /><Skeleton className="h-9 w-3/4" />
      </div>
      <QuizWorkspaceSkeleton />
    </div>}
    {lessonLoading && !showCodingSkeleton && !showVideoSkeleton && !showQuizSkeleton && <DetailSkeleton label="Đang tải mục học" className="min-h-56" />}
    {course && (lesson || content.error) && <article className={fittedVideo
      ? videoArticle
      : codingWorkspace ? 'min-w-0 space-y-3' : quizWorkspace ? 'min-w-0 space-y-4' : `${panelClass} min-w-0 space-y-5`}>
      <header className={quizWorkspace ? quizHeader : fittedVideo ? 'min-w-0 shrink-0 space-y-0.5' : 'space-y-2'}>
        {quizWorkspace && <span className="inline-flex items-center gap-1.5 rounded-lg bg-white/15 px-2.5 py-1 text-xs font-semibold">
          <ClipboardList size={15} aria-hidden="true" /> Trắc nghiệm
        </span>}
        <p className={`${fittedVideo ? 'truncate text-xs' : 'break-words text-sm'} font-medium ${quizWorkspace ? 'text-indigo-100' : 'text-gray-600'}`}>{course.title}{chapter ? ` · ${chapter.title}` : ''}</p>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h1 className={`min-w-0 break-words font-bold tracking-tight ${fittedVideo ? 'line-clamp-2 text-lg sm:text-xl [@media(max-height:520px)]:text-base' : codingWorkspace ? 'text-2xl' : 'text-3xl'}`}>{lesson?.title ?? 'Mục học'}</h1>
          {(codingWorkspace || fittedVideo) && completed && <p role="status" className="flex items-center gap-1.5 text-sm font-medium text-emerald-700">
            <CheckCircle2 size={16} aria-hidden="true" />Đã hoàn thành
          </p>}
        </div>
        {lesson?.isPreview && !course.canLearn && <p className={`text-sm font-medium ${quizWorkspace ? 'text-indigo-100' : 'text-brand-700'}`}>Xem thử</p>}
      </header>
      {lesson && <>
        <LessonContent lesson={lesson} canLearn={course.canLearn} courseId={courseId} completed={completed} fitVideo={fittedVideo} bestScore={progress?.quizBestScores[lesson.id]}
          bestCodingScore={progress?.codingBestScores?.[lesson.id]} onProgress={updateProgress} reload={content.refresh} />
        {course.canLearn && !fittedVideo && (lesson.type === 'TEXT' || lesson.type === 'VIDEO') && (
          completed ? <p role="status" className="flex items-center gap-2 text-sm font-medium text-emerald-700">
            <CheckCircle2 size={16} aria-hidden="true" />Đã hoàn thành
          </p> : lesson.type === 'TEXT' ? <ReadingCompletion key={lesson.id} busy={saving} onComplete={() => void markComplete()} />
            : !lesson.videoAsset && <button type="button" className={primaryButton} disabled={saving} onClick={() => void markComplete()}>
              <CheckCircle2 size={16} aria-hidden="true" />Tôi đã xem xong
            </button>
        )}
        {!course.canLearn && lesson.type === 'QUIZ' && course.status === 'PUBLISHED' && !course.enrolled
          && (course.canEnroll || !user) && <p className="text-sm text-gray-600">Đăng ký khóa học để nộp bài trắc nghiệm.</p>}
      </>}
      {(course.canEnroll || !user) && <div className="flex shrink-0 flex-wrap gap-2">
        <CourseRegistration course={course} onChange={() => {
          courseData.refresh();
          content.refresh();
        }} />
      </div>}
      {lesson && (prior || next) && <nav aria-label="Điều hướng mục học" className={`flex shrink-0 flex-wrap justify-between gap-2 border-t border-gray-200 ${fittedVideo ? videoNavigation : 'pt-4'}`}>
        {prior && <Link className={secondaryButton} to={`${coursePath}/lessons/${prior.id}`} state={lessonRouteState(prior.type, course.canLearn)}>
          <ArrowLeft size={15} aria-hidden="true" /> Mục trước
        </Link>}
        {next && <Link className={`${secondaryButton} ml-auto`} to={`${coursePath}/lessons/${next.id}`} state={lessonRouteState(next.type, course.canLearn)}>
          Mục tiếp theo <ArrowRight size={15} aria-hidden="true" />
        </Link>}
      </nav>}
    </article>}
  </div>;
}
