import { useEffect, useRef, useState } from 'react';
import { DashboardSkeleton } from '../../components/common/Skeleton';
import type { FormEvent } from 'react';
import { ArrowRight, BarChart3, BookOpen, CheckCircle2, ClipboardList, FileText, GraduationCap, Pencil, Plus, Search, SlidersHorizontal, Users } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { useLearningData } from '../learning/learning-api';
import { courseStatusLabels, difficultyLabels, instructorApi, instructorError } from './instructor-api';
import type { Category, CourseDetail, CourseInput, CourseSummary, InstructorCourseSummary } from './instructor-api';
import { CourseFields, CourseStatus, ErrorNotice, inputClass, panelClass, primaryButton, secondaryButton } from './course-fields';

type Status = CourseSummary['status'];
const reviewStatuses = ['DRAFT', 'PENDING_REVIEW', 'REJECTED'] as const;
const updatedDate = new Intl.DateTimeFormat('vi-VN', { dateStyle: 'medium' });
const number = new Intl.NumberFormat('vi-VN');

function searchText(value: string) {
  return value.trim().toLowerCase().normalize('NFD').replace(/\p{Diacritic}/gu, '').replace(/đ/g, 'd');
}

function CourseRow({ course, category }: { course: InstructorCourseSummary; category?: string }) {
  const href = `/instructor/courses/${course.id}`;
  const locked = course.status === 'PENDING_REVIEW' || course.status === 'ARCHIVED';
  return <li className="min-w-0 space-y-3 rounded-xl border border-slate-200 bg-white p-4">
    <div className="flex flex-wrap items-start justify-between gap-2">
      <div className="min-w-0 space-y-1">
        <h3 className="break-words text-base font-semibold text-slate-900"><Link className="hover:text-brand-700 hover:underline" to={href}>{course.title}</Link></h3>
        <p className="break-words text-xs text-slate-600">{category && `${category} · `}{difficultyLabels[course.difficulty]}</p>
      </div>
      <CourseStatus status={course.status} />
    </div>
    {course.description && <p className="line-clamp-2 break-words text-sm text-slate-700">{course.description}</p>}
    {course.rejectionReason && <p className="break-words rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">
      <span className="font-semibold">Lý do từ chối · </span>{course.rejectionReason}
    </p>}
    <div className="flex flex-wrap gap-x-4 gap-y-1.5 text-xs text-slate-600">
      <span className="inline-flex items-center gap-1.5"><BookOpen size={14} aria-hidden="true" className="text-brand-600" />{number.format(course.lessonCount)} mục học</span>
      <span className="inline-flex items-center gap-1.5"><Users size={14} aria-hidden="true" className="text-brand-600" />{number.format(course.enrollmentCount)} lượt đăng ký</span>
      <time dateTime={course.updatedAt}>Cập nhật {updatedDate.format(new Date(course.updatedAt))}</time>
    </div>
    <div className="flex flex-wrap gap-x-4 gap-y-2 border-t border-slate-100 pt-3 text-sm">
      <Link to={href} className="inline-flex items-center gap-1.5 font-semibold text-brand-700 hover:underline">
        {locked ? <BookOpen size={15} aria-hidden="true" /> : <Pencil size={15} aria-hidden="true" />}
        {locked ? 'Xem đề cương' : 'Chỉnh sửa'}
      </Link>
      <Link to={`${href}/assessments`} className="inline-flex items-center gap-1.5 font-medium text-slate-700 hover:text-brand-700 hover:underline">
        <ClipboardList size={15} aria-hidden="true" /> Bài đánh giá
      </Link>
      <Link to={`${href}/insights`} className="inline-flex items-center gap-1.5 font-medium text-slate-700 hover:text-brand-700 hover:underline">
        <BarChart3 size={15} aria-hidden="true" /> Thống kê
      </Link>
    </div>
  </li>;
}

function InstructorOverview({ courses, categories }: { courses: InstructorCourseSummary[]; categories: Category[] }) {
  const [status, setStatus] = useState<Status | ''>('');
  const [query, setQuery] = useState('');
  const list = useRef<HTMLElement>(null);
  const counts: Record<Status, number> = { DRAFT: 0, PENDING_REVIEW: 0, REJECTED: 0, PUBLISHED: 0, ARCHIVED: 0 };
  let lessonCount = 0;
  let enrollmentCount = 0;
  for (const course of courses) {
    counts[course.status]++;
    lessonCount += course.lessonCount;
    enrollmentCount += course.enrollmentCount;
  }
  const metrics = [
    { label: 'Tổng số khóa học', value: courses.length, Icon: GraduationCap, color: 'bg-indigo-50 text-indigo-700' },
    { label: 'Đã xuất bản', value: counts.PUBLISHED, Icon: CheckCircle2, color: 'bg-emerald-50 text-emerald-700' },
    { label: 'Mục học', value: lessonCount, Icon: BookOpen, color: 'bg-sky-50 text-sky-700' },
    { label: 'Lượt đăng ký', value: enrollmentCount, Icon: Users, color: 'bg-violet-50 text-violet-700' },
  ];
  const resume = courses.find((course) => course.status === 'DRAFT' || course.status === 'REJECTED');
  const term = searchText(query);
  const filtered = courses.filter((course) => (!status || course.status === status) && searchText(course.title).includes(term));
  const categoryNames = new Map(categories.map(({ id, name }) => [id, name]));

  function filterStatus(value: Status) {
    setStatus(status === value ? '' : value);
    setQuery('');
    list.current?.scrollIntoView({ block: 'start' });
  }

  return <>
    <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      {metrics.map(({ label, value, Icon, color }) => <div key={label} className="flex min-w-0 items-center gap-2.5 rounded-xl border border-slate-200 bg-white p-3 sm:gap-3 sm:p-4">
        <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-lg ${color}`}><Icon size={19} aria-hidden="true" /></span>
        <div className="min-w-0 space-y-1">
          <dt className="text-xs font-medium text-slate-600 sm:text-sm">{label}</dt>
          <dd className="text-xl font-bold leading-none tabular-nums text-slate-900">{number.format(value)}</dd>
        </div>
      </div>)}
    </dl>
    <div className="grid min-w-0 items-start gap-4 lg:grid-cols-[minmax(0,1.9fr)_minmax(17rem,1fr)]">
      <aside className="min-w-0 space-y-4 lg:col-start-2 lg:row-start-1">
        {resume && <section className="space-y-3 rounded-2xl bg-gradient-to-br from-brand-900 to-indigo-700 p-5 text-white" aria-labelledby="resume-course">
          <h2 id="resume-course" className="flex items-center gap-2 text-sm font-semibold text-indigo-100"><Pencil size={16} aria-hidden="true" /> Tiếp tục soạn</h2>
          <p className="break-words text-xl font-semibold tracking-tight">{resume.title}</p>
          <Link to={`/instructor/courses/${resume.id}`} className="inline-flex items-center gap-2 rounded-lg bg-white px-3 py-2 text-sm font-semibold text-brand-700 hover:bg-indigo-50">
            Chỉnh sửa khóa học <ArrowRight size={15} aria-hidden="true" />
          </Link>
        </section>}
        <section className={`${panelClass} space-y-3`} aria-labelledby="review-status">
          <h2 id="review-status" className="flex items-center gap-2 text-base font-semibold text-slate-900">
            <ClipboardList size={18} aria-hidden="true" className="text-brand-600" /> Cần theo dõi
          </h2>
          <div className="divide-y divide-slate-100">
            {reviewStatuses.map((value) => <button key={value} type="button" onClick={() => filterStatus(value)} aria-pressed={status === value}
              className="flex w-full items-center justify-between gap-2 px-1.5 py-2.5 text-left hover:bg-slate-50 aria-pressed:bg-brand-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-500">
              <CourseStatus status={value} />
              <span className="font-semibold tabular-nums text-slate-900">{number.format(counts[value])}</span>
            </button>)}
          </div>
        </section>
      </aside>
      <section ref={list} className={`${panelClass} min-w-0 space-y-4 scroll-mt-40 sm:scroll-mt-24 lg:col-start-1 lg:row-start-1`} aria-labelledby="instructor-courses">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="instructor-courses" className="text-lg font-semibold text-slate-900">Khóa học của tôi</h2>
          <p aria-live="polite" className="text-sm text-slate-600">{number.format(filtered.length)} khóa học</p>
        </div>
        {courses.length > 0 && <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_10rem]">
          <label className="relative min-w-0">
            <span className="sr-only">Tìm khóa học của tôi</span>
            <Search size={17} aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
            <input type="search" placeholder="Tìm khóa học của tôi…" value={query} onChange={(event) => setQuery(event.target.value)}
              className={`${inputClass} !mt-0 pl-9`} />
          </label>
          <label className="relative min-w-0">
            <SlidersHorizontal size={16} aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
            <select aria-label="Trạng thái" value={status} onChange={(event) => setStatus(event.target.value as Status | '')} className={`${inputClass} !mt-0 pl-9`}>
              <option value="">Mọi trạng thái</option>
              {Object.entries(courseStatusLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </label>
        </div>}
        {filtered.length > 0
          ? <ul className="space-y-3">{filtered.map((course) => <CourseRow key={course.id} course={course} category={categoryNames.get(course.categoryId)} />)}</ul>
          : <div className="space-y-2 rounded-xl border border-dashed border-slate-300 py-8 text-center text-sm text-slate-700">
            <FileText size={24} aria-hidden="true" className="mx-auto text-brand-600" />
            <p>{courses.length ? 'Không có khóa học phù hợp.' : 'Bạn chưa có khóa học nào.'}</p>
            {courses.length > 0 && <button type="button" className="font-semibold text-brand-700 hover:underline" onClick={() => { setQuery(''); setStatus(''); }}>
              Xóa bộ lọc
            </button>}
          </div>}
      </section>
    </div>
  </>;
}

export function InstructorDashboard() {
  const navigate = useNavigate();
  const owned = useLearningData<InstructorCourseSummary[]>('/instructor/courses');
  const catalog = useLearningData<Category[]>('/instructor/categories');
  const categories = catalog.data ?? [];
  const formTitle = useRef<HTMLHeadingElement>(null);
  const createButton = useRef<HTMLButtonElement>(null);
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [draft, setDraft] = useState<CourseInput>({ title: '', description: '', categoryId: '', difficulty: 'BEGINNER' });

  useEffect(() => { if (editing) formTitle.current?.focus(); }, [editing]);

  function openForm() {
    setDraft((current) => categories.some(({ id }) => id === current.categoryId)
      ? current : { ...current, categoryId: categories[0]?.id ?? '' });
    setError('');
    setEditing(true);
  }

  async function createCourse(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const course = await instructorApi<CourseDetail>('/courses', 'POST', draft);
      navigate(`/instructor/courses/${course.id}`);
    } catch (cause) {
      setError(instructorError(cause));
    } finally {
      setBusy(false);
    }
  }

  return <div className="mx-auto max-w-7xl space-y-5 px-4 py-6 sm:px-6 lg:py-8">
    <header className="flex flex-wrap items-center justify-between gap-3">
      <h1 className="flex items-center gap-2.5 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
        <GraduationCap size={27} aria-hidden="true" className="shrink-0 text-brand-600" /> Bảng điều khiển giảng viên
      </h1>
      <button ref={createButton} type="button" className={primaryButton} disabled={!owned.data || !catalog.data || editing} onClick={openForm}>
        <Plus size={17} aria-hidden="true" /> Tạo khóa học
      </button>
    </header>
    {(owned.error || catalog.error) && <div className={`${panelClass} space-y-3`}>
      <ErrorNotice message={owned.error || catalog.error} />
      <button type="button" className={secondaryButton} onClick={() => { if (owned.error) owned.refresh(); if (catalog.error) catalog.refresh(); }}>Tải lại</button>
    </div>}
    {editing && <form onSubmit={createCourse} className={`${panelClass} space-y-4`} aria-labelledby="create-course">
      <h2 id="create-course" ref={formTitle} tabIndex={-1} className="text-lg font-semibold">Khóa học mới</h2>
      {error && <ErrorNotice message={error} />}
      {!categories.length && <p className="text-sm text-slate-600">Cần có ít nhất một danh mục để tạo khóa học.</p>}
      <fieldset disabled={busy}>
        <CourseFields value={draft} categories={categories} onChange={setDraft} />
        <div className="mt-4 flex flex-wrap gap-2">
          <button className={primaryButton} type="submit" disabled={!categories.length}>{busy ? 'Đang lưu…' : 'Tạo bản nháp'}</button>
          <button className={secondaryButton} type="button" onClick={() => {
            setEditing(false);
            requestAnimationFrame(() => createButton.current?.focus());
          }}>Hủy</button>
        </div>
      </fieldset>
    </form>}
    {!owned.data && !owned.error && <DashboardSkeleton label="Đang tải khóa học của giảng viên" />}
    {owned.data && <InstructorOverview courses={owned.data} categories={categories} />}
  </div>;
}
