import { useId, useRef, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { ArrowDownWideNarrow, ArrowLeft, ArrowRight, BookOpen, ChartNoAxesColumnIncreasing, ChevronDown,
  Code2, Compass, Folders, Layers3, LibraryBig, Search, SearchX, SlidersHorizontal, UserRound, Users, X } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { Link, useSearchParams } from 'react-router-dom';
import { languageName } from '../../api/code';
import { Skeleton, SkeletonRegion } from '../../components/common/Skeleton';
import { ErrorNotice, primaryButton, secondaryButton } from '../instructor/course-fields';
import { difficultyLabels } from '../instructor/instructor-api';
import type { LanguageOption } from '../instructor/instructor-api';
import { useLearningData } from './learning-api';
import type { CatalogCourse, CatalogFilters, CatalogPage } from './learning-api';

// Devicon v2.17.0. License in public/language-icons.
const languageStyles = new Map([
  ['python3', { file: 'python.svg', band: 'border-sky-100 bg-gradient-to-br from-sky-100/80 to-blue-50/40' }],
  ['javascript', { file: 'javascript.svg', band: 'border-amber-100 bg-gradient-to-br from-amber-100/80 to-yellow-50/40' }],
  ['cpp17', { file: 'cpp.svg', band: 'border-indigo-100 bg-gradient-to-br from-violet-100/80 to-indigo-50/40' }],
]);

const difficultyStyles = {
  BEGINNER: 'text-emerald-800', INTERMEDIATE: 'text-amber-800', ADVANCED: 'text-violet-800',
} satisfies Record<keyof typeof difficultyLabels, string>;

function LanguageIcon({ language, size = 16 }: { language: string; size?: number }) {
  const style = languageStyles.get(language);
  return style ? <img src={`${import.meta.env.BASE_URL}language-icons/${style.file}`} alt="" width={size} height={size} className="shrink-0" />
    : <Code2 size={size} className="shrink-0" aria-hidden="true" />;
}

function CatalogSelect({ label, icon: Icon, value, onChange, children }: {
  label: string; icon: LucideIcon; value: string; onChange: (value: string) => void; children: ReactNode;
}) {
  const id = useId();
  return <div className="min-w-0 space-y-1.5 text-sm font-medium text-slate-700">
    <label htmlFor={id} className="flex items-center gap-1.5"><Icon size={15} aria-hidden="true" className="shrink-0 text-slate-500" />{label}</label>
    <span className="relative block">
      <select id={id} value={value} onChange={(event) => onChange(event.target.value)}
        className="h-10 w-full min-w-0 appearance-none truncate rounded-lg border border-slate-200 bg-white py-2 pl-3 pr-8 text-sm text-slate-800 focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-100">
        {children}
      </select>
      <ChevronDown size={15} aria-hidden="true" className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-500" />
    </span>
  </div>;
}

const courseGridClass = 'grid min-w-0 gap-4 sm:grid-cols-2 xl:grid-cols-3';

function CourseCardsSkeleton() {
  return <SkeletonRegion label="Đang tải danh sách khóa học">
    <div className={courseGridClass}>
      {[0, 1, 2].map((index) => <div key={index} className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="flex min-h-[4.75rem] items-center gap-2.5 border-b border-slate-100 bg-slate-50 px-4 py-3">
          <Skeleton className="size-10 shrink-0 rounded-xl" />
          <Skeleton className="h-3 w-20 max-w-[35%]" />
          <Skeleton className="ml-auto h-6 w-16 rounded-full" />
        </div>
        <div className="space-y-3 p-4">
          <Skeleton className="h-5 w-3/4" />
          <Skeleton className="h-3 w-1/3" />
          <div className="space-y-2 py-1">
            <Skeleton className="h-3 w-full" />
            <Skeleton className="h-3 w-4/5" />
          </div>
          <div className="space-y-3 border-t border-slate-100 pt-3">
            <Skeleton className="h-3 w-2/3" />
            <Skeleton className="h-9 w-full rounded-lg" />
          </div>
        </div>
      </div>)}
    </div>
  </SkeletonRegion>;
}

function CourseCard({ course, category, languages }: { course: CatalogCourse; category?: string; languages: Map<string, LanguageOption> }) {
  const singleLanguage = course.languages.length === 1 ? course.languages[0] : undefined;
  const band = (singleLanguage && languageStyles.get(singleLanguage)?.band) || 'border-indigo-100 bg-gradient-to-br from-indigo-100/80 to-slate-50';
  const languageTitle = singleLanguage ? languageName(singleLanguage, languages.get(singleLanguage)?.name) : undefined;
  return <li className="flex min-w-0 flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm transition-shadow hover:shadow-md focus-within:border-brand-500">
    <div className={`flex min-h-[4.75rem] flex-wrap items-center justify-between gap-2 border-b px-4 py-3 ${band}`}>
      <div className="flex min-w-0 flex-1 items-center gap-2.5">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-white text-brand-700 shadow-sm">
          {singleLanguage ? <LanguageIcon language={singleLanguage} size={24} /> : <LibraryBig size={21} aria-hidden="true" />}
        </span>
        {(category || singleLanguage) && <div className="min-w-0 text-xs leading-snug text-slate-700">
          {category && <p className="break-words font-semibold">{category}</p>}
          {languageTitle && languageTitle !== category && <p className={category ? 'mt-0.5 text-slate-600' : 'font-semibold'}>{languageTitle}</p>}
        </div>}
      </div>
      <span className={`inline-flex shrink-0 items-center gap-1 rounded-full bg-white px-2 py-1 text-xs font-semibold ${difficultyStyles[course.difficulty]}`}>
        <ChartNoAxesColumnIncreasing size={13} aria-hidden="true" />{difficultyLabels[course.difficulty]}
      </span>
    </div>
    <div className="flex flex-1 flex-col gap-3 p-4">
      <div className="space-y-1.5">
        <h3 className="break-words text-lg font-bold leading-snug tracking-tight text-slate-900">{course.title}</h3>
        <p className="flex items-center gap-1.5 break-words text-xs text-slate-600"><UserRound size={14} aria-hidden="true" className="shrink-0" />{course.ownerName}</p>
      </div>
      {course.description && <p className="line-clamp-3 break-words text-sm leading-relaxed text-slate-700">{course.description}</p>}
      {course.languages.length > 1 && <ul aria-label="Ngôn ngữ của khóa học" className="flex flex-wrap gap-1.5">
        {course.languages.map((language) => <li key={language} className="inline-flex items-center gap-1.5 rounded-md bg-slate-100 px-2 py-1 text-xs text-slate-700">
          <LanguageIcon language={language} size={14} />{languageName(language, languages.get(language)?.name)}
        </li>)}
      </ul>}
      <div className="mt-auto space-y-3 border-t border-slate-100 pt-3">
        <div className="flex flex-wrap gap-x-3 gap-y-2 text-xs text-slate-600">
          <span className="inline-flex items-center gap-1.5"><BookOpen size={14} aria-hidden="true" className="text-brand-600" />{course.lessonCount} mục học</span>
          {course.codingCount > 0 && <span className="inline-flex items-center gap-1.5"><Code2 size={14} aria-hidden="true" className="text-brand-600" />{course.codingCount} bài code</span>}
          <span className="inline-flex items-center gap-1.5"><Users size={14} aria-hidden="true" className="text-brand-600" />{course.enrollmentCount} lượt đăng ký</span>
        </div>
        <Link to={`/courses/${course.id}`} aria-label={`Xem khóa học ${course.title}`}
          className="flex items-center justify-between gap-2 rounded-lg bg-brand-50 px-3 py-2 text-sm font-semibold text-brand-700 transition-colors hover:bg-brand-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-500">
          Xem khóa học <ArrowRight size={16} aria-hidden="true" />
        </Link>
      </div>
    </div>
  </li>;
}

const languageButton = 'inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:border-brand-500 aria-pressed:border-brand-500 aria-pressed:bg-brand-50 aria-pressed:text-brand-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-500';

export function CourseCatalog() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [input, setInput] = useState('');
  const [q, setQ] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [difficulty, setDifficulty] = useState('');
  const [sort, setSort] = useState('newest');
  const [page, setPage] = useState(1);
  const results = useRef<HTMLElement>(null);
  const requestedLanguage = searchParams.get('language') ?? '';
  const language = /^[a-z][a-z0-9-]{0,31}$/.test(requestedLanguage) ? requestedLanguage : '';
  const params = new URLSearchParams({ sort, page: String(page) });
  Object.entries({ q, categoryId, difficulty, language }).forEach(([key, value]) => { if (value) params.set(key, value); });
  const { data, error, refresh } = useLearningData<CatalogPage>(`/courses?${params}`);
  const filters = useLearningData<CatalogFilters>('/courses/filters');
  const loadingFilters = !filters.data && !filters.error;
  const filtered = Boolean(q || categoryId || difficulty || language);
  const categories = filters.data?.categories ?? [];
  const languages = new Map(filters.data?.languages.map((option) => [option.id, option]));

  function search(event: FormEvent) {
    event.preventDefault();
    setQ(input.trim());
    setPage(1);
  }

  function selectLanguage(value: string) {
    const next = new URLSearchParams(searchParams);
    if (value) next.set('language', value);
    else next.delete('language');
    setSearchParams(next, { replace: true });
    setPage(1);
  }

  function clearFilters() {
    setInput('');
    setQ('');
    setCategoryId('');
    setDifficulty('');
    selectLanguage('');
  }

  function changePage(value: number) {
    setPage(value);
    results.current?.scrollIntoView({ block: 'start' });
  }

  return <div className="mx-auto max-w-[86rem] space-y-5 px-4 py-5 sm:px-6 sm:py-7 lg:space-y-6">
    <header className="relative isolate overflow-hidden rounded-2xl bg-gradient-to-br from-brand-900 via-indigo-800 to-brand-600 px-5 py-6 text-white sm:px-8 sm:py-8">
      <div aria-hidden="true" className="pointer-events-none absolute -right-20 -top-36 -z-10 hidden h-[30rem] w-[30rem] rounded-full border border-white/15 bg-white/5 sm:block" />
      <div aria-hidden="true" className="pointer-events-none absolute right-12 top-1/2 -z-10 hidden -translate-y-1/2 -rotate-6 rounded-3xl border border-white/20 bg-white/10 p-6 text-indigo-100/90 lg:block xl:right-24">
        <LibraryBig size={62} strokeWidth={1.35} />
      </div>
      <div className="max-w-2xl space-y-4">
        <h1 className="flex items-center gap-2.5 text-2xl font-bold tracking-tight sm:text-4xl">
          <Compass size={27} aria-hidden="true" className="shrink-0 text-indigo-200" /> Khám phá khóa học
        </h1>
        <form role="search" aria-label="Tìm khóa học" className="flex flex-wrap gap-2" onSubmit={search}>
          <label className="relative min-w-0 flex-1">
            <span className="sr-only">Tìm theo tên khóa học</span>
            <Search size={18} aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
            <input type="search" maxLength={160} placeholder="Nhập tên khóa học…" value={input} onChange={(event) => setInput(event.target.value)}
              className="h-11 w-full min-w-0 rounded-lg border border-white bg-white pl-10 pr-2 text-sm text-slate-900 placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-300" />
          </label>
          <button type="submit" className="h-11 shrink-0 rounded-lg border border-white/40 bg-white/15 px-3 text-sm font-semibold hover:bg-white/25 focus-visible:outline focus-visible:outline-2 focus-visible:outline-white sm:px-4">Tìm kiếm</button>
        </form>
      </div>
    </header>
    <div className="grid min-w-0 items-start gap-4 lg:grid-cols-[14.75rem_minmax(0,1fr)] lg:gap-5">
      <aside aria-labelledby="catalog-filters" className="min-w-0 space-y-4 rounded-2xl border border-slate-200 bg-white p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="catalog-filters" className="flex items-center gap-2 text-sm font-semibold text-slate-900">
            <SlidersHorizontal size={17} aria-hidden="true" className="text-brand-600" /> Bộ lọc
          </h2>
          {filtered && <button type="button" onClick={clearFilters}
            className="inline-flex items-center gap-1 rounded-md px-1 py-1 text-xs font-semibold text-brand-700 hover:bg-brand-50">
            <X size={13} aria-hidden="true" /> Xóa bộ lọc
          </button>}
        </div>
        <div className="grid min-w-0 grid-cols-2 gap-3 lg:grid-cols-1">
          {loadingFilters ? <SkeletonRegion label="Đang tải danh mục" className="space-y-1.5">
            <span className="flex items-center gap-1.5 text-sm font-medium text-slate-700"><Folders size={15} aria-hidden="true" className="text-slate-500" />Danh mục</span>
            <Skeleton className="h-10 w-full rounded-lg" />
          </SkeletonRegion> : <CatalogSelect label="Danh mục" icon={Folders} value={categoryId} onChange={(value) => { setCategoryId(value); setPage(1); }}>
            <option value="">Tất cả danh mục</option>
            {categories.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
          </CatalogSelect>}
          <CatalogSelect label="Độ khó" icon={ChartNoAxesColumnIncreasing} value={difficulty} onChange={(value) => { setDifficulty(value); setPage(1); }}>
            <option value="">Tất cả độ khó</option>
            {Object.entries(difficultyLabels).map(([id, name]) => <option key={id} value={id}>{name}</option>)}
          </CatalogSelect>
        </div>
        <div className="space-y-2 border-t border-slate-100 pt-3">
          <p id="catalog-language" className="flex items-center gap-1.5 text-sm font-medium text-slate-700"><Code2 size={16} aria-hidden="true" className="text-slate-500" /> Ngôn ngữ</p>
          <div role="group" aria-labelledby="catalog-language" className="flex flex-wrap gap-1.5">
            <button type="button" onClick={() => selectLanguage('')} aria-pressed={!language} className={languageButton}>
              <Layers3 size={14} aria-hidden="true" /> Tất cả
            </button>
            {loadingFilters && <Skeleton className="h-9 w-16 rounded-lg" />}
            {filters.data?.languages.map(({ id, name }) => <button type="button" key={id} onClick={() => selectLanguage(id)}
              aria-pressed={language === id} className={languageButton}><LanguageIcon language={id} size={14} /> {name}</button>)}
          </div>
        </div>
      </aside>
      <section ref={results} aria-labelledby="catalog-results" className="min-w-0 scroll-mt-28 space-y-4">
        <header className="flex flex-wrap items-end justify-between gap-2">
          <h2 id="catalog-results" className="pb-1.5 text-lg font-bold tracking-tight text-slate-900" aria-live="polite">
            {data ? `${data.total.toLocaleString('vi-VN')} khóa học` : 'Danh sách khóa học'}
          </h2>
          <div className="min-w-[9rem]">
            <CatalogSelect label="Sắp xếp" icon={ArrowDownWideNarrow} value={sort} onChange={(value) => { setSort(value); setPage(1); }}>
              <option value="newest">Mới nhất</option>
              <option value="popular">Phổ biến nhất</option>
            </CatalogSelect>
          </div>
        </header>
        {(error || filters.error) && <div className="space-y-2 rounded-xl border border-slate-200 bg-white p-4">
          <ErrorNotice message={error || filters.error} />
          <button type="button" className={secondaryButton} onClick={() => { refresh(); filters.refresh(); }}>Tải lại</button>
        </div>}
        {!data && !error && <CourseCardsSkeleton />}
        {data && (data.items.length > 0
          ? <ul className={courseGridClass}>
              {data.items.map((course) => <CourseCard key={course.id} course={course} languages={languages} category={categories.find(({ id }) => id === course.categoryId)?.name} />)}
            </ul>
          : <div className="space-y-3 rounded-2xl border border-dashed border-slate-300 bg-white px-4 py-10 text-center">
              <SearchX size={30} aria-hidden="true" className="mx-auto text-brand-600" />
              <p className="text-sm font-semibold text-slate-800">{filtered ? 'Không tìm thấy khóa học phù hợp.' : 'Chưa có khóa học được xuất bản.'}</p>
              {filtered && <button type="button" className={primaryButton} onClick={clearFilters}>Hiện tất cả khóa học</button>}
            </div>)}
        {data && (page > 1 || data.hasNext) && <nav aria-label="Phân trang khóa học" className="flex flex-wrap items-center justify-center gap-2 pt-1 sm:gap-3">
          <button type="button" className={secondaryButton} disabled={page === 1} onClick={() => changePage(page - 1)}>
            <ArrowLeft size={15} aria-hidden="true" /> Trang trước
          </button>
          <span className="px-1 text-xs font-medium text-slate-600 sm:text-sm">Trang {data.page}</span>
          <button type="button" className={secondaryButton} disabled={!data.hasNext} onClick={() => changePage(page + 1)}>
            Trang sau <ArrowRight size={15} aria-hidden="true" />
          </button>
        </nav>}
      </section>
    </div>
  </div>;
}
