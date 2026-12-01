import { useState } from 'react';
import { Skeleton, SkeletonRegion } from '../../components/common/Skeleton';
import { ArrowRight, BookOpen, CheckCircle2, Code2, Compass, GraduationCap, ListChecks, Play } from 'lucide-react';
import { Link } from 'react-router-dom';
import { ErrorNotice, panelClass, primaryButton, secondaryButton } from '../instructor/course-fields';
import { difficultyLabels, lessonTypeLabels } from '../instructor/instructor-api';
import { formatScore, lessonRouteState, useLearningData } from './learning-api';
import type { MyCourse } from './learning-api';
import { ProgressMeter } from './ProgressMeter';

const filters = [
  { id: 'all', label: 'Tất cả' }, { id: 'active', label: 'Đang học' }, { id: 'completed', label: 'Đã hoàn thành' },
] as const;
const summaryGrid = 'grid min-w-0 gap-4 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]';
const continueCard = 'min-w-0 space-y-4 rounded-2xl bg-gradient-to-br from-brand-900 via-indigo-800 to-indigo-700 p-5 text-white sm:p-6';
const progressCard = `${panelClass} flex flex-wrap items-center gap-4 sm:gap-5`;
const dashboardCard = `${panelClass} min-w-0 space-y-4`;
const courseRowClass = 'min-w-0 space-y-3 rounded-xl border border-slate-200 p-4';
const metrics = [
  { key: 'activeCourses', label: 'Khóa đang học', Icon: BookOpen, color: 'bg-indigo-50 text-indigo-700' },
  { key: 'coursesDone', label: 'Khóa đã hoàn thành', Icon: GraduationCap, color: 'bg-emerald-50 text-emerald-700' },
  { key: 'lessonsDone', label: 'Bài đã hoàn thành', Icon: ListChecks, color: 'bg-sky-50 text-sky-800' },
  { key: 'exercises', label: 'Bài code đã giải', Icon: Code2, color: 'bg-violet-50 text-violet-700' },
] as const;

function LearningMetrics({ values }: { values?: Record<typeof metrics[number]['key'], number> }) {
  return <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
    {metrics.map(({ key, label, Icon, color }) => <div key={key} className="flex min-w-0 items-center gap-2 rounded-xl border border-slate-200 bg-white p-3 sm:gap-3 sm:p-4">
      {values ? <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-lg ${color}`}><Icon size={19} aria-hidden="true" /></span>
        : <Skeleton className="size-9 shrink-0 rounded-lg" />}
      <div className="min-w-0 space-y-1">
        <dt className="text-xs font-medium text-slate-600 sm:text-sm">{label}</dt>
        <dd className="text-xl font-bold leading-none tabular-nums text-slate-900">
          {values ? values[key] : <Skeleton className="h-5 w-7 max-w-full" />}
        </dd>
      </div>
    </div>)}
  </dl>;
}

function LearnerDashboardSkeleton() {
  return <SkeletonRegion label="Đang tải tiến độ học">
    <div className="space-y-5">
      <div className={summaryGrid}>
        <div className={`${continueCard} [--skeleton-fill:#ffffff45]`}>
          <Skeleton className="h-5 w-28" />
          <div className="space-y-1"><Skeleton className="h-5 w-3/5" /><Skeleton className="h-8 w-3/4" /></div>
          <Skeleton className="h-10 w-32 rounded-lg" />
        </div>
        <div className={progressCard}>
          <div className="grid size-24 shrink-0 place-items-center rounded-full bg-slate-100">
            <div className="grid size-20 place-items-center rounded-full bg-white"><Skeleton className="h-7 w-11" /></div>
          </div>
          <div className="min-w-0 flex-1 space-y-1">
            <Skeleton className="h-6 w-28 max-w-full" />
            <Skeleton className="h-5 w-44 max-w-full" />
          </div>
        </div>
      </div>
      <LearningMetrics />
      <div className={`${summaryGrid} items-start`}>
        <div className={dashboardCard}>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <Skeleton className="h-7 w-36" />
            <div className="flex max-w-full gap-0.5 rounded-lg bg-slate-100 p-1">
              <Skeleton className="h-7 w-14" /><Skeleton className="h-7 w-[4.25rem]" /><Skeleton className="h-7 w-28" />
            </div>
          </div>
          <div className={courseRowClass}>
            <div className="space-y-1"><Skeleton className="h-6 w-3/5" /><Skeleton className="h-4 w-2/5" /></div>
            <div className="space-y-2">
              <div className="flex justify-between gap-3"><Skeleton className="h-5 w-2/3" /><Skeleton className="h-5 w-10" /></div>
              <Skeleton className="h-2 w-full rounded-full" />
            </div>
            <div className="flex flex-wrap justify-between gap-2"><Skeleton className="h-5 w-2/5" /><Skeleton className="ml-auto h-5 w-24" /></div>
          </div>
        </div>
        <div className={dashboardCard}>
          <Skeleton className="h-7 w-28" />
          <div className="space-y-2">
            <Skeleton className="h-5 w-3/5" />
            <div className="flex justify-between gap-3"><Skeleton className="h-5 w-1/2" /><Skeleton className="h-5 w-10" /></div>
          </div>
        </div>
      </div>
    </div>
  </SkeletonRegion>;
}

function isComplete({ progress }: MyCourse) {
  return progress.total > 0 && progress.completed === progress.total;
}

function courseLink(course: MyCourse) {
  return `/courses/${course.id}`;
}

function lessonLink(course: MyCourse) {
  return course.nextLesson ? `${courseLink(course)}/lessons/${course.nextLesson.id}` : courseLink(course);
}

function CourseRow({ course }: { course: MyCourse }) {
  return <li className={courseRowClass}>
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div className="min-w-0">
        <h3 className="break-words text-base font-semibold text-slate-900">
          <Link className="hover:text-brand-700 hover:underline" to={courseLink(course)}>{course.title}</Link>
        </h3>
        <p className="mt-1 text-xs text-slate-600">{difficultyLabels[course.difficulty]} · {course.ownerName}</p>
      </div>
      <div className="flex flex-wrap gap-1.5 text-xs font-medium">
        {isComplete(course) && <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-1 text-emerald-800">
          <CheckCircle2 size={14} aria-hidden="true" /> Hoàn thành
        </span>}
        {course.status === 'ARCHIVED' && <span className="rounded-full bg-slate-100 px-2 py-1 text-slate-700">Đã lưu trữ</span>}
      </div>
    </div>
    <ProgressMeter progress={course.progress} />
    <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
      {course.nextLesson && <span className="min-w-0 break-words text-slate-600">Bài tiếp theo · {course.nextLesson.title}</span>}
      <Link to={lessonLink(course)} state={lessonRouteState(course.nextLesson?.type)}
        className="ml-auto inline-flex items-center gap-1.5 font-semibold text-brand-700 hover:underline">
        {course.nextLesson ? course.progress.completed ? 'Tiếp tục học' : 'Bắt đầu học' : 'Mở mục lục'}<ArrowRight size={15} aria-hidden="true" />
      </Link>
    </div>
  </li>;
}

function DashboardContent({ courses }: { courses: MyCourse[] }) {
  const [filter, setFilter] = useState<typeof filters[number]['id']>('all');
  const totals = courses.reduce((sum, course) => ({
    coursesDone: sum.coursesDone + Number(isComplete(course)),
    lessons: sum.lessons + course.progress.total,
    lessonsDone: sum.lessonsDone + course.progress.completed,
    exercises: sum.exercises + course.progress.solvedExercises,
  }), { coursesDone: 0, lessons: 0, lessonsDone: 0, exercises: 0 });
  const percent = totals.lessons ? Math.floor(totals.lessonsDone * 100 / totals.lessons) : 0;
  const featured = courses.find((course) => course.nextLesson && course.progress.completed > 0) ?? courses.find((course) => course.nextLesson);
  const next = featured?.nextLesson;
  const results = courses.filter(({ assessments }) => Boolean(assessments?.length));
  const visibleCourses = filter === 'all' ? courses : courses.filter((course) => isComplete(course) === (filter === 'completed'));
  return <>
    <div className={summaryGrid}>
      <section className={continueCard} aria-labelledby="continue-learning">
        <h2 id="continue-learning" className="flex items-center gap-2 text-sm font-semibold text-indigo-100">
          <Play size={17} aria-hidden="true" /> Tiếp tục học
        </h2>
        {featured && next ? <>
          <div className="space-y-1">
            <p className="break-words text-sm text-indigo-100">{featured.title} · {lessonTypeLabels[next.type]}</p>
            <h3 className="break-words text-2xl font-semibold tracking-tight">{next.title}</h3>
          </div>
          <Link to={lessonLink(featured)} state={lessonRouteState(next.type)}
            className="inline-flex items-center gap-2 rounded-lg bg-white px-4 py-2.5 text-sm font-semibold text-brand-700 hover:bg-indigo-50">
            Mở bài học <ArrowRight size={16} aria-hidden="true" />
          </Link>
        </> : <p className="text-lg font-medium">{totals.lessons > 0 ? 'Bạn đã hoàn thành các bài học đã đăng ký.' : 'Các khóa bạn đăng ký chưa có bài học.'}</p>}
      </section>
      <section aria-labelledby="overall-learning-progress" className={progressCard}>
        <div role="progressbar" aria-label="Tổng tiến độ" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}
          className="grid h-24 w-24 shrink-0 place-items-center rounded-full"
          style={{ background: `conic-gradient(#4f46e5 ${percent}%, #e0e7ff 0)` }}>
          <span className="grid h-20 w-20 place-items-center rounded-full bg-white text-2xl font-bold tabular-nums text-brand-700">{percent}%</span>
        </div>
        <div className="min-w-0 flex-1 space-y-1">
          <h2 id="overall-learning-progress" className="text-base font-semibold text-slate-900">Tổng tiến độ</h2>
          <p className="text-sm text-slate-600">{totals.lessonsDone}/{totals.lessons} bài đã hoàn thành</p>
        </div>
      </section>
    </div>
    <LearningMetrics values={{ ...totals, activeCourses: courses.length - totals.coursesDone }} />
    <div className={`${summaryGrid} items-start`}>
      <section className={dashboardCard} aria-labelledby="enrolled-courses">
        <header className="flex flex-wrap items-center justify-between gap-3">
          <h2 id="enrolled-courses" className="text-lg font-semibold">Khóa học của bạn</h2>
          <div role="group" aria-label="Lọc khóa học theo tiến độ" className="flex flex-wrap gap-0.5 rounded-lg bg-slate-100 p-1">
            {filters.map(({ id, label }) => <button key={id} type="button" aria-pressed={filter === id} onClick={() => setFilter(id)}
              className="rounded-md px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:text-brand-700 aria-pressed:bg-white aria-pressed:text-brand-700 aria-pressed:shadow-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-500">
              {label}
            </button>)}
          </div>
        </header>
        {visibleCourses.length > 0 ? <ul className="space-y-3">{visibleCourses.map((course) => <CourseRow key={course.id} course={course} />)}</ul>
          : <p className="py-2 text-sm text-slate-600">Chưa có khóa học ở trạng thái này.</p>}
      </section>
      <section className={dashboardCard} aria-labelledby="learner-results">
        <h2 id="learner-results" className="text-lg font-semibold">Điểm đánh giá</h2>
        {results.length > 0 ? <ul className="divide-y divide-slate-100">
          {results.map((course) => <li className="space-y-2 py-3 first:pt-0 last:pb-0" key={course.id}>
            <Link to={`${courseLink(course)}/assessments`} className="block break-words text-sm font-semibold text-brand-700 hover:underline">{course.title}</Link>
            <dl className="space-y-2 text-sm text-slate-700">
              {course.assessments?.map(({ id, title, bestScore, totalScore }) => <div key={id} className="flex justify-between gap-3">
                <dt className="min-w-0 break-words">{title}</dt>
                <dd className="shrink-0 font-semibold tabular-nums text-slate-900">{formatScore(bestScore)}/{formatScore(totalScore)}</dd>
              </div>)}
            </dl>
          </li>)}
        </ul> : <p className="text-sm text-slate-600">Bạn chưa có điểm bài đánh giá.</p>}
      </section>
    </div>
  </>;
}

export function LearnerDashboard() {
  const { data, error, refresh } = useLearningData<MyCourse[]>('/learning/courses');
  return <div className="mx-auto max-w-7xl space-y-5 px-4 py-6 sm:px-6 lg:py-8">
    <header className="flex flex-wrap items-center justify-between gap-3">
      <h1 className="text-3xl font-bold tracking-tight text-slate-900">Đang học</h1>
      <Link to="/courses" className={secondaryButton}><Compass size={17} aria-hidden="true" />Tìm khóa học</Link>
    </header>
    {error && <div className={`${panelClass} space-y-3`}><ErrorNotice message={error} />
      <button type="button" className={secondaryButton} onClick={refresh}>Tải lại</button>
    </div>}
    {!data && !error && <LearnerDashboardSkeleton />}
    {data && (data.length > 0 ? <DashboardContent courses={data} /> : <section className={`${panelClass} space-y-3 text-center`}>
      <BookOpen size={30} aria-hidden="true" className="mx-auto text-brand-600" />
      <h2 className="text-lg font-semibold">Bạn chưa đăng ký khóa học nào.</h2>
      <Link to="/courses" className={primaryButton}>Khám phá khóa học <ArrowRight size={16} aria-hidden="true" /></Link>
    </section>)}
  </div>;
}
