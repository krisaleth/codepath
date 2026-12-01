import { useState } from 'react';
import { DetailSkeleton, RowsSkeleton } from '../../components/common/Skeleton';
import type { FormEvent } from 'react';
import { ArrowLeft, ArrowRight } from 'lucide-react';
import { Link, useParams } from 'react-router-dom';
import { CourseStatus, ErrorNotice, inputClass, panelClass, primaryButton, secondaryButton } from '../instructor/course-fields';
import { courseStatusLabels, difficultyLabels, lessonTypeLabels } from '../instructor/instructor-api';
import { languageName } from '../../api/code';
import type { CourseSummary, Lesson } from '../instructor/instructor-api';
import { LessonPreview } from '../instructor/LessonEditor';
import { adminApi, adminError, useAdminData } from './admin-api';
import type { AdminCourse, AdminCourseDetail, Page } from './admin-api';
import { PageActions } from './AdminLayout';

const dateTime = new Intl.DateTimeFormat('vi-VN', { dateStyle: 'short', timeStyle: 'short' });

export function AdminCourses() {
  const [status, setStatus] = useState<CourseSummary['status']>('PENDING_REVIEW');
  const [cursors, setCursors] = useState<string[]>([]);
  const params = new URLSearchParams({ status });
  if (cursors.length) params.set('after', cursors[cursors.length - 1]);
  const { data, error, refresh } = useAdminData<Page<AdminCourse>>(`/courses?${params}`);
  return <section className="space-y-5">
    <header className="flex flex-wrap items-end justify-between gap-3">
      <h1 className="text-3xl font-bold tracking-tight">Kiểm duyệt khóa học</h1>
      <label className="min-w-48 text-sm font-medium">Trạng thái
        <select className={inputClass} value={status} onChange={(event) => {
          setStatus(event.target.value as CourseSummary['status']);
          setCursors([]);
        }}>
          {Object.entries(courseStatusLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
      </label>
    </header>
    {error && <div className="space-y-2"><ErrorNotice message={error} /><button className={secondaryButton} onClick={refresh}>Tải lại</button></div>}
    {!data && !error && <RowsSkeleton label="Đang tải khóa học" count={4} />}
    {data && <>
      <ul className={`${panelClass} divide-y divide-gray-100`}>
        {data.items.length === 0 && <li className="text-sm text-gray-600">Chưa có khóa học ở trạng thái này.</li>}
        {data.items.map((course) => <li key={course.id} className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0">
          <div className="min-w-0">
            <h2 className="break-words font-semibold">{course.title}</h2>
            <p className="mt-1 text-sm text-gray-600">{course.ownerName}{course.submittedAt ? ` · Gửi lúc ${dateTime.format(new Date(course.submittedAt))}` : ''}</p>
          </div>
          <Link className={secondaryButton} to={`/admin/courses/${course.id}`}>Xem nội dung <ArrowRight size={15} aria-hidden="true" /></Link>
        </li>)}
      </ul>
      <PageActions page={cursors.length} next={data.next} onBack={() => setCursors(cursors.slice(0, -1))}
        onNext={(cursor) => setCursors([...cursors, cursor])} />
    </>}
  </section>;
}

function FullLesson({ lesson, courseId }: { lesson: Lesson; courseId: string }) {
  return <div className="space-y-4">
    <LessonPreview lesson={lesson} courseId={courseId} />
    {lesson.type === 'QUIZ' && <div className="space-y-3 border-t border-gray-200 pt-4">
      {lesson.questions.map((question, index) => <div key={index} className="space-y-1 text-sm">
        <p className="font-medium">Đáp án đúng cho câu {index + 1}</p>
        <p>{question.choices.filter((choice) => choice.isCorrect).map((choice) => choice.text).join(' · ')}</p>
        {question.explanation && <p className="whitespace-pre-wrap text-gray-600">{question.explanation}</p>}
      </div>)}
    </div>}
    {lesson.type === 'CODING' && <>
      {lesson.hint && <p className="whitespace-pre-wrap text-sm">Gợi ý · {lesson.hint}</p>}
      <p className="text-sm text-gray-600">Giới hạn {lesson.timeLimitMs} ms · {lesson.memoryLimitMb} MB</p>
      {lesson.languages.map((language) => <details key={language.language} className="rounded-lg border border-gray-200 p-3">
        <summary className="cursor-pointer text-sm font-medium">{languageName(language.language, language.name)}</summary>
        <p className="mt-3 text-sm font-medium">Mã khởi tạo</p>
        <pre className="overflow-x-auto rounded-lg bg-gray-100 p-3 text-xs">{language.starterCode}</pre>
        <p className="mt-3 text-sm font-medium">Lời giải tham chiếu</p>
        <pre className="overflow-x-auto rounded-lg bg-gray-100 p-3 text-xs">{language.referenceSolution}</pre>
      </details>)}
      {lesson.testCases.map((test, index) => <details key={index} className="rounded-lg border border-gray-200 p-3">
        <summary className="cursor-pointer text-sm font-medium">Test {index + 1} · {test.isHidden ? 'Ẩn' : 'Công khai'} · Trọng số {test.weight}</summary>
        <p className="mt-3 text-sm">Đầu vào</p>
        <pre className="overflow-x-auto rounded-lg bg-gray-100 p-3 text-xs">{test.input}</pre>
        <p className="mt-3 text-sm">Đầu ra mong đợi</p>
        <pre className="overflow-x-auto rounded-lg bg-gray-100 p-3 text-xs">{test.expectedOutput}</pre>
      </details>)}
    </>}
  </div>;
}

export function AdminCourseReview() {
  const { courseId } = useParams();
  const path = `/courses/${courseId}`;
  const { data: course, error, refresh } = useAdminData<AdminCourseDetail>(path);
  const [problem, setProblem] = useState('');
  const [notice, setNotice] = useState('');
  const [reason, setReason] = useState('');
  const [rejecting, setRejecting] = useState(false);
  const [busy, setBusy] = useState(false);
  const [lesson, setLesson] = useState<Lesson | null>(null);

  async function openLesson(id: string) {
    setBusy(true);
    setProblem('');
    setLesson(null);
    try {
      setLesson(await adminApi<Lesson>(`${path}/lessons/${id}`));
    } catch (cause) {
      setProblem(adminError(cause));
    } finally {
      setBusy(false);
    }
  }

  async function change(action: 'APPROVE' | 'REJECT' | 'ARCHIVE') {
    if (!course) return;
    if (action === 'ARCHIVE' && !window.confirm('Lưu trữ khóa học này?')) return;
    setBusy(true);
    setProblem('');
    setNotice('');
    try {
      if (action === 'ARCHIVE') await adminApi(`${path}/archive`, 'POST');
      else await adminApi(`${path}/review`, 'POST', { decision: action, submittedAt: course.submittedAt, reason });
      setNotice(action === 'APPROVE' ? 'Đã duyệt và xuất bản khóa học.' : action === 'REJECT' ? 'Đã từ chối khóa học.' : 'Đã lưu trữ khóa học.');
      setRejecting(false);
      setReason('');
      refresh();
    } catch (cause) {
      setProblem(adminError(cause));
    } finally {
      setBusy(false);
    }
  }

  function reject(event: FormEvent) {
    event.preventDefault();
    void change('REJECT');
  }

  return <section className="space-y-5">
    <Link to="/admin/courses" className="inline-flex items-center gap-2 text-sm font-semibold text-brand-700 hover:underline">
      <ArrowLeft size={16} aria-hidden="true" /> Danh sách khóa học
    </Link>
    {(error || problem) && <div className="space-y-2">
      <ErrorNotice message={error || problem} />
      <button className={secondaryButton} disabled={busy} onClick={() => { setProblem(''); refresh(); }}>Tải lại khóa học</button>
    </div>}
    {notice && <p role="status" className="rounded-lg bg-emerald-50 px-4 py-3 text-sm text-emerald-800">{notice}</p>}
    {!course && !error && <>
      <DetailSkeleton label="Đang tải khóa học" />
      <RowsSkeleton label="Đang tải đề cương" />
    </>}
    {course && <>
      <div className="space-y-2">
        <CourseStatus status={course.status} />
        <h1 className="break-words text-3xl font-bold tracking-tight">{course.title}</h1>
        <p className="text-sm text-gray-600">Giảng viên · {course.ownerName} · {difficultyLabels[course.difficulty]}</p>
        <p className="whitespace-pre-wrap break-words text-sm text-gray-800">{course.description}</p>
        {course.rejectionReason && <p className="whitespace-pre-wrap break-words text-sm text-red-700">Lý do từ chối · {course.rejectionReason}</p>}
      </div>
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="min-w-0 space-y-4">
          <section className={panelClass}>
            <h2 className="mb-3 text-lg font-semibold">Đề cương</h2>
            {!course.sections.length && <p className="text-sm text-gray-600">Khóa học chưa có chương nào.</p>}
            {course.sections.map((section) => <div key={section.id} className="border-b border-gray-100 py-3 last:border-0 last:pb-0">
              <h3 className="break-words text-sm font-semibold">{section.title}</h3>
              <ul className="mt-2 space-y-2">
                {section.lessons.map((item) => <li key={item.id}>
                  <button type="button" disabled={busy} className="break-words text-left text-sm font-medium text-brand-700 hover:underline"
                    onClick={() => void openLesson(item.id)}>{item.title}</button>
                  <span className="text-xs text-gray-600"> · {lessonTypeLabels[item.type]}{item.isPreview ? ' · Xem thử' : ''}</span>
                </li>)}
              </ul>
            </div>)}
          </section>
          {lesson && <section className={panelClass}>
            <h2 className="mb-4 break-words text-lg font-semibold">{lesson.title}</h2>
            <FullLesson lesson={lesson} courseId={course.id} />
          </section>}
        </div>
        {course.status === 'PENDING_REVIEW' && <section className={`${panelClass} space-y-3`}>
          <h2 className="font-semibold">Quyết định duyệt</h2>
          {course.reviewIssues.length > 0 && <ul className="list-disc space-y-1 pl-5 text-sm text-red-700">
            {course.reviewIssues.map((issue) => <li key={issue}>{issue}</li>)}
          </ul>}
          {!rejecting && <div className="flex flex-wrap gap-2">
            <button className={primaryButton} disabled={busy || Boolean(course.reviewIssues.length) || !course.submittedAt}
              onClick={() => void change('APPROVE')}>Duyệt và xuất bản</button>
            <button className={secondaryButton} disabled={busy} onClick={() => setRejecting(true)}>Từ chối</button>
          </div>}
          {rejecting && <form className="space-y-3" onSubmit={reject}>
            <label className="block text-sm font-medium">Lý do từ chối
              <textarea required minLength={10} maxLength={1000} rows={4} className={inputClass} value={reason}
                onChange={(event) => setReason(event.target.value)} />
            </label>
            <div className="flex flex-wrap gap-2">
              <button className={primaryButton} disabled={busy || !course.submittedAt}>Xác nhận từ chối</button>
              <button type="button" className={secondaryButton} disabled={busy} onClick={() => setRejecting(false)}>Hủy</button>
            </div>
          </form>}
        </section>}
        {course.status === 'PUBLISHED' && <section className={`${panelClass} space-y-3`}>
          <h2 className="font-semibold">Lưu trữ khóa học</h2>
          <button className={secondaryButton} disabled={busy} onClick={() => void change('ARCHIVE')}>Gỡ xuống và lưu trữ</button>
        </section>}
      </div>
    </>}
  </section>;
}
