import { ArrowUpRight, Code2 } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';

const courseLinks = [
  { label: 'Python', to: '/courses?language=python3' },
  { label: 'JavaScript', to: '/courses?language=javascript' },
  { label: 'C++17', to: '/courses?language=cpp17' },
] as const;
const guestLinks = [
  { label: 'Đăng nhập', to: '/login' },
  { label: 'Tạo tài khoản', to: '/register' },
  { label: 'Quên mật khẩu', to: '/forgot-password' },
] as const;
const roleLinks = {
  LEARNER: { label: 'Khóa học của tôi', to: '/learning' },
  INSTRUCTOR: { label: 'Bảng điều khiển giảng viên', to: '/instructor' },
  ADMIN: { label: 'Danh mục và ngôn ngữ', to: '/admin/catalog' },
} as const;
const focusClass = 'rounded-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-indigo-200';

function FooterLinks({ title, id, links, reloadDocument }: {
  title: string; id: string; links: readonly { label: string; to: string }[]; reloadDocument?: boolean;
}) {
  return <section className="min-w-0" aria-labelledby={id}>
    <h2 id={id} className="mb-2 text-sm font-semibold text-white">{title}</h2>
    <ul>
      {links.map(({ to, label }) => <li key={to}>
        <Link to={to} reloadDocument={reloadDocument}
          className={`inline-flex min-h-9 items-center py-1 text-sm leading-snug text-slate-300 underline-offset-4 hover:text-white hover:underline ${focusClass}`}>{label}</Link>
      </li>)}
    </ul>
  </section>;
}

export function Footer() {
  const { user, isLoading } = useAuth();
  const accountLinks = user ? [{ label: 'Hồ sơ của tôi', to: '/profile' }, roleLinks[user.role]] : guestLinks;

  return <footer className="shrink-0 border-t border-indigo-200/20 bg-[#11152f] text-slate-300 group-has-[.video-lesson-page]/app:hidden">
    <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
      <div className="grid gap-6 py-6 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)] sm:py-8 lg:gap-16">
        <div className="flex min-w-0 flex-col items-start gap-3">
          <Link to="/" className={`inline-flex items-center gap-3 text-xl font-bold tracking-tight text-white ${focusClass}`}>
            <span className="grid size-10 shrink-0 place-items-center rounded-xl border border-indigo-300/35 bg-indigo-400/15 text-indigo-200">
              <Code2 size={20} aria-hidden="true" />
            </span>
            CodePath
          </Link>
          <Link to="/courses" reloadDocument
            className={`inline-flex min-h-9 items-center gap-2 text-sm font-medium text-indigo-200 underline-offset-4 hover:text-white hover:underline ${focusClass}`}>
            Xem tất cả khóa học <ArrowUpRight size={15} aria-hidden="true" />
          </Link>
        </div>
        <nav aria-label="Điều hướng chân trang" className="grid min-w-0 grid-cols-2 gap-4 sm:gap-6">
          <FooterLinks title="Học theo ngôn ngữ" id="footer-courses" links={courseLinks} reloadDocument />
          {!isLoading && <FooterLinks title="Tài khoản" id="footer-account" links={accountLinks} />}
        </nav>
      </div>
      <p className="border-t border-white/10 py-3 text-xs text-slate-400">© {new Date().getFullYear()} CodePath</p>
    </div>
  </footer>;
}
