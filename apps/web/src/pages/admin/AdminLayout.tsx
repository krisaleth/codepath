import { BookOpen, LayoutDashboard, ListChecks, Settings2, ShieldCheck, Users } from 'lucide-react';
import { NavLink, Outlet } from 'react-router-dom';
import { secondaryButton } from '../instructor/course-fields';

const sections = [
  { path: '/admin', label: 'Tổng quan', icon: LayoutDashboard },
  { path: '/admin/courses', label: 'Khóa học', icon: BookOpen },
  { path: '/admin/users', label: 'Người dùng', icon: Users },
  { path: '/admin/submissions', label: 'Bài nộp lỗi hệ thống', icon: ListChecks },
  { path: '/admin/catalog', label: 'Danh mục & ngôn ngữ', icon: Settings2 },
] as const;

export function AdminLayout() {
  return <div className="fill-page flex-1 bg-slate-50">
    <div className="mx-auto grid max-w-[90rem] gap-5 px-4 py-5 sm:px-6 lg:grid-cols-[14rem_minmax(0,1fr)] lg:gap-7 lg:px-8 lg:py-7">
      <aside className="min-w-0 self-start rounded-2xl border border-slate-200 bg-white p-2 shadow-sm lg:sticky lg:top-24 lg:p-3">
        <p className="mb-3 hidden items-center gap-2.5 px-2 py-1 text-sm font-semibold text-slate-950 lg:flex">
          <span aria-hidden="true" className="grid size-8 place-items-center rounded-lg bg-indigo-600 text-white"><ShieldCheck size={17} /></span>
          Quản trị
        </p>
        <nav aria-label="Quản trị" className="flex gap-1 overflow-x-auto lg:flex-col lg:overflow-visible">
          {sections.map(({ path, label, icon: Icon }) => <NavLink key={path} to={path} end={path === '/admin'}
            className="navigation-link flex shrink-0 items-center gap-2 px-3 py-2.5 text-sm">
            <Icon size={16} className="shrink-0" aria-hidden="true" />{label}
          </NavLink>)}
        </nav>
      </aside>
      <div className="min-w-0"><Outlet /></div>
    </div>
  </div>;
}

export function PageActions({ page, next, onBack, onNext }: {
  page: number; next: string | null; onBack: () => void; onNext: (cursor: string) => void;
}) {
  if (!page && !next) return null;
  return <div className="flex items-center gap-2">
    <button type="button" className={secondaryButton} disabled={!page} onClick={onBack}>Trang trước</button>
    <span className="text-sm text-gray-600">Trang {page + 1}</span>
    <button type="button" className={secondaryButton} disabled={!next} onClick={() => { if (next) onNext(next); }}>Trang sau</button>
  </div>;
}
