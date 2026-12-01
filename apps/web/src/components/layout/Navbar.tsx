import { useEffect, useRef, useState } from 'react';
import { BookOpen, ChevronDown, Code2, GraduationCap, House, LogOut, Menu, NotebookPen, ShieldCheck, UserRound, X } from 'lucide-react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { Skeleton } from '../common/Skeleton';
import { UserAvatar } from '../common/UserAvatar';

const primaryLinks = [
  { to: '/', label: 'Trang chủ', Icon: House },
  { to: '/courses', label: 'Khóa học', Icon: BookOpen },
] as const;
const roleNames = { LEARNER: 'Học viên', INSTRUCTOR: 'Giảng viên', ADMIN: 'Quản trị' };
const focusClass = 'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600';

export function Navbar() {
  const { user, avatarSrc, isLoading, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const headerRef = useRef<HTMLElement>(null);
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const accountRef = useRef<HTMLDivElement>(null);
  const accountButtonRef = useRef<HTMLButtonElement>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const [logoutPending, setLogoutPending] = useState(false);
  const [logoutFailed, setLogoutFailed] = useState(false);
  const links = [
    ...primaryLinks,
    ...(user && user.role !== 'ADMIN' ? [{ to: '/learning', label: 'Đang học', Icon: GraduationCap }] : []),
    ...(user?.role === 'INSTRUCTOR' ? [{ to: '/instructor', label: 'Giảng viên', Icon: NotebookPen }] : []),
    ...(user?.role === 'ADMIN' ? [{ to: '/admin', label: 'Quản trị', Icon: ShieldCheck }] : []),
  ];

  useEffect(() => {
    closeMenu();
  }, [location.key]);

  useEffect(() => {
    if (!menuOpen && !accountOpen) return;

    function handleOutsidePress(event: PointerEvent) {
      if (!(event.target instanceof Node)) return;
      if (!headerRef.current?.contains(event.target)) setMenuOpen(false);
      if (!accountRef.current?.contains(event.target)) setAccountOpen(false);
    }

    document.addEventListener('pointerdown', handleOutsidePress);
    return () => document.removeEventListener('pointerdown', handleOutsidePress);
  }, [menuOpen, accountOpen]);

  function closeMenu() {
    setMenuOpen(false);
    setAccountOpen(false);
  }

  async function handleLogout() {
    setLogoutPending(true);
    setLogoutFailed(false);
    try {
      await logout();
      navigate('/login');
    } catch {
      setLogoutFailed(true);
    } finally {
      setLogoutPending(false);
    }
  }

  return <header ref={headerRef} className="sticky top-0 z-50 shrink-0 border-b border-slate-200 bg-white" onKeyDown={(event) => {
    if (event.key !== 'Escape') return;

    if (accountOpen && accountButtonRef.current?.getClientRects().length) {
      event.preventDefault();
      setAccountOpen(false);
      accountButtonRef.current.focus();
    } else if (menuOpen && menuButtonRef.current?.getClientRects().length) {
      event.preventDefault();
      closeMenu();
      menuButtonRef.current.focus();
    }
  }}>
    <div className="mx-auto max-w-7xl px-3 sm:px-6 lg:px-8">
      <div className="grid min-h-12 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2 md:min-h-16 md:grid-cols-[auto_minmax(0,1fr)_auto] md:gap-x-4">
        <Link to="/" onClick={closeMenu} className={`col-start-1 row-start-1 inline-flex w-fit min-w-0 items-center gap-1.5 rounded-lg py-2 text-lg font-bold tracking-tight text-slate-900 sm:gap-2 md:text-xl ${focusClass}`}>
          <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-brand-600 text-white md:h-9 md:w-9"><Code2 size={20} aria-hidden="true" /></span>
          <span className="truncate">CodePath</span>
        </Link>

        <button ref={menuButtonRef} type="button" aria-label={menuOpen ? 'Đóng menu' : 'Mở menu'} aria-expanded={menuOpen}
          aria-controls="main-navigation-menu" onClick={() => menuOpen ? closeMenu() : setMenuOpen(true)}
          className={`col-start-2 row-start-1 grid h-10 w-10 place-items-center rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50 aria-expanded:bg-brand-50 aria-expanded:text-brand-700 md:hidden ${focusClass}`}>
          {menuOpen ? <X size={21} aria-hidden="true" /> : <Menu size={21} aria-hidden="true" />}
        </button>

        <div id="main-navigation-menu" className={`absolute inset-x-0 top-full max-h-[calc(100dvh-3rem)] overflow-y-auto overscroll-contain border-b border-slate-200 bg-white px-3 shadow-lg sm:px-6 md:contents ${menuOpen ? 'block' : 'hidden'}`}>
          <nav aria-label="Điều hướng chính" className="flex min-w-0 flex-col gap-1 py-2 md:col-start-2 md:row-start-1 md:flex-row md:items-center md:justify-center md:gap-1.5 md:overflow-x-auto md:py-1">
            {links.map(({ to, label, Icon }) => <NavLink key={to} to={to} end={to === '/'} onClick={closeMenu}
              className="navigation-link inline-flex min-h-10 shrink-0 items-center gap-2 whitespace-nowrap px-3 text-sm md:min-h-9 md:gap-1.5">
              <Icon size={16} aria-hidden="true" className="shrink-0" />{label}
            </NavLink>)}
          </nav>

          <div className="flex min-w-0 flex-wrap items-center gap-2 border-t border-slate-100 py-3 md:col-start-3 md:row-start-1 md:flex-nowrap md:justify-end md:border-0 md:py-1.5">
            {isLoading ? <>
              <Skeleton className="h-9 w-[4.5rem] rounded-lg lg:w-28" />
              <Skeleton className="h-9 w-[4.5rem] rounded-lg" />
            </> : user ? <div ref={accountRef} className="relative w-full md:w-auto">
              <button ref={accountButtonRef} type="button" aria-label={`Tài khoản của ${user.displayName}`} aria-expanded={accountOpen}
                aria-controls="account-navigation-menu" onClick={() => setAccountOpen((open) => !open)}
                className={`group/account flex min-h-10 w-full items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-sm font-medium text-slate-700 hover:bg-slate-100 aria-expanded:border-brand-100 aria-expanded:bg-brand-50 aria-expanded:text-brand-700 md:w-auto md:rounded-full ${focusClass}`}>
                <UserAvatar src={avatarSrc} className="h-7 w-7 shrink-0 md:h-6 md:w-6" decorative />
                <span className="min-w-0 truncate md:hidden lg:block lg:max-w-32">{user.displayName}</span>
                <span className="hidden whitespace-nowrap rounded-full bg-brand-100 px-2 py-0.5 text-xs font-semibold text-brand-700 xl:inline">{roleNames[user.role]}</span>
                <ChevronDown size={16} aria-hidden="true" className="ml-auto shrink-0 group-aria-expanded/account:rotate-180" />
              </button>
              <div id="account-navigation-menu" hidden={!accountOpen}
                className="mt-2 rounded-xl border border-slate-200 bg-white p-1.5 md:absolute md:right-0 md:top-full md:w-56 md:shadow-lg">
                <NavLink to="/profile" onClick={closeMenu}
                  className="navigation-link flex min-h-10 items-center gap-2 px-2.5 text-sm">
                  <UserRound size={16} aria-hidden="true" className="shrink-0" />Thông tin cá nhân
                </NavLink>
                <button type="button" onClick={() => void handleLogout()} disabled={logoutPending}
                  className={`flex min-h-10 w-full items-center gap-2 rounded-lg px-2.5 text-left text-sm font-semibold text-red-700 hover:bg-red-50 disabled:opacity-60 ${focusClass}`}>
                  <LogOut size={16} aria-hidden="true" className="shrink-0" />{logoutPending ? 'Đang đăng xuất…' : 'Đăng xuất'}
                </button>
                {logoutFailed && <p role="alert" className="px-2.5 py-1 text-xs text-red-700">Chưa đăng xuất được. Vui lòng thử lại.</p>}
              </div>
            </div> : <>
              <NavLink to="/login" end onClick={closeMenu} className="navigation-link inline-flex min-h-9 shrink-0 items-center whitespace-nowrap px-2 text-sm sm:px-2.5">Đăng nhập</NavLink>
              <NavLink to="/register" end onClick={closeMenu} className={`inline-flex min-h-9 shrink-0 items-center whitespace-nowrap rounded-lg bg-brand-600 px-2.5 text-sm font-semibold text-white hover:bg-brand-700 aria-[current=page]:bg-brand-700 sm:px-3 ${focusClass}`}>Đăng ký</NavLink>
            </>}
          </div>
        </div>
      </div>
    </div>
  </header>;
}
