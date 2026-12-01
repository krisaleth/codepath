import { useEffect } from 'react';
import { DetailSkeleton, RowsSkeleton } from '../../components/common/Skeleton';
import { ArrowLeft, CheckCircle2, LockKeyhole, Play } from 'lucide-react';
import { Link, useParams } from 'react-router-dom';
import { ErrorNotice, panelClass, primaryButton, secondaryButton } from '../instructor/course-fields';
import { difficultyLabels, lessonTypeLabels } from '../instructor/instructor-api';
import { ProgressMeter } from './ProgressMeter';
import { CourseRegistration } from './CourseRegistration';
import { formatScore, lessonRouteState, useLearningData } from './learning-api';
import type { CourseDetail } from './learning-api';

export function LearningCourse() {
  const { courseId = '' } = useParams();
  const coursePath = `/courses/${courseId}`;
  const { data: course, error, refresh } = useLearningData<CourseDetail>(coursePath);

  useEffect(() => { window.scrollTo(0, 0); }, [courseId]);

  const progress = course?.progress;
  const available = course?.sections.flatMap(({ lessons }) => lessons.filter(({ accessible }) => accessible)) ?? [];
  const start = available.find(({ id }) => !progress?.completedLessonIds.includes(id)) ?? available[0];

  return <div className="mx-auto max-w-6xl space-y-5 px-4 py-8 sm:px-6">
    <Link to="/courses" className="inline-flex items-center gap-2 text-sm font-semibold text-brand-700 hover:underline">
      <ArrowLeft size={16} aria-hidden="true" /> Tất cả khóa học
    </Link>
    {error && <ErrorNotice message={error} />}
    {!course && !error && <>
      <DetailSkeleton label="Đang tải thông tin khóa học" />
      <RowsSkeleton label="Đang tải mục lục khóa học" count={4} />
    </>}
    {course && <>
      <header className={`${panelClass} space-y-4`}>
        <div className="flex flex-wrap items-center gap-2 text-xs font-medium">
          <span className="rounded-full bg-brand-50 px-2.5 py-1 text-brand-800">{difficultyLabels[course.difficulty]}</span>
          {course.status === 'ARCHIVED' && <span className="rounded-full bg-gray-100 px-2.5 py-1">Đã lưu trữ</span>}
        </div>
        <div className="space-y-2">
          <h1 className="break-words text-3xl font-bold tracking-tight">{course.title}</h1>
          <p className="text-sm text-gray-600">Giảng viên · {course.ownerName}</p>
          {course.ownerBio && <p className="whitespace-pre-wrap break-words text-sm text-gray-600">{course.ownerBio}</p>}
          <p className="whitespace-pre-wrap break-words text-sm leading-relaxed text-gray-800">{course.description}</p>
          <p className="text-xs text-gray-600">{course.lessonCount} mục học · {course.codingCount} bài code · {course.enrollmentCount} lượt đăng ký</p>
        </div>
        {progress && course.enrolled && <ProgressMeter progress={progress} />}
        <div className="flex flex-wrap gap-2">
          {course.enrolled && start && <Link to={`${coursePath}/lessons/${start.id}`} className={primaryButton}
            state={lessonRouteState(start.type, course.canLearn)}>
            <Play size={16} aria-hidden="true" />{progress?.completed ? 'Tiếp tục học' : 'Bắt đầu học'}
          </Link>}
          {course.canLearn && <Link to={`${coursePath}/assessments`} className={secondaryButton}>Bài đánh giá</Link>}
          <CourseRegistration course={course} allowCancel onChange={refresh} />
        </div>
      </header>
      <section className={panelClass} aria-labelledby="course-outline">
        <h2 id="course-outline" className="mb-3 text-lg font-semibold">Mục lục khóa học</h2>
        {!course.sections.length && <p className="text-sm text-gray-600">Khóa học chưa có chương nào.</p>}
        {course.sections.map((section) => <div key={section.id} className="space-y-2 border-b border-gray-100 py-3 last:border-0">
          <h3 className="break-words text-sm font-semibold">{section.title}</h3>
          <ul className="space-y-1">
            {section.lessons.map((item) => {
              const done = progress?.completedLessonIds.includes(item.id);
              const score = progress?.quizBestScores[item.id];
              const label = <>
                {done ? <CheckCircle2 size={15} className="shrink-0 text-emerald-700" aria-label="Đã hoàn thành" />
                  : item.accessible ? <Play size={15} className="shrink-0 text-brand-600" aria-hidden="true" />
                    : <LockKeyhole size={15} className="shrink-0 text-gray-500" aria-label="Cần đăng ký" />}
                <span className="min-w-0">
                  <span className="block break-words text-sm font-medium">{item.title}</span>
                  <span className="text-xs text-gray-600">
                    {lessonTypeLabels[item.type]}{item.isPreview ? ' · Xem thử' : ''}{score !== undefined ? ` · ${formatScore(score)}%` : ''}
                  </span>
                </span>
              </>;
              return <li key={item.id}>
                {item.accessible ? <Link to={`${coursePath}/lessons/${item.id}`} state={lessonRouteState(item.type, course.canLearn)}
                  className="flex items-start gap-2.5 rounded-lg p-2 hover:bg-gray-50">{label}</Link>
                  : <div className="flex items-start gap-2.5 p-2 text-gray-700">{label}</div>}
              </li>;
            })}
          </ul>
        </div>)}
      </section>
    </>}
  </div>;
}
