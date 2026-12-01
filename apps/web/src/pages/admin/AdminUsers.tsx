import { useState } from 'react';
import type { FormEvent } from 'react';
import { Search } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { Skeleton, SkeletonRegion } from '../../components/common/Skeleton';
import { ErrorNotice, inputClass, panelClass, primaryButton, secondaryButton } from '../instructor/course-fields';
import { adminApi, adminError, roleLabels, useAdminData } from './admin-api';
import type { AdminUser, Page } from './admin-api';
import { PageActions } from './AdminLayout';

export function AdminUsers() {
  const { user: actor } = useAuth();
  const [query, setQuery] = useState('');
  const [search, setSearch] = useState('');
  const [role, setRole] = useState('');
  const [activity, setActivity] = useState('');
  const [cursors, setCursors] = useState<string[]>([]);
  const [problem, setProblem] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const params = new URLSearchParams();
  if (search) params.set('q', search);
  if (role) params.set('role', role);
  if (activity) params.set('active', activity);
  if (cursors.length) params.set('after', cursors[cursors.length - 1]);
  const { data, error, refresh } = useAdminData<Page<AdminUser>>(`/users?${params}`);

  function submit(event: FormEvent) {
    event.preventDefault();
    setSearch(query.trim());
    setCursors([]);
  }

  async function toggle(user: AdminUser) {
    const action = user.isActive ? 'Vô hiệu hóa' : 'Kích hoạt lại';
    if (!window.confirm(`${action} tài khoản ${user.displayName}?`)) return;
    setProblem('');
    setNotice('');
    setBusy(true);
    try {
      await adminApi(`/users/${encodeURIComponent(user.id)}/status`, 'PATCH', { isActive: !user.isActive });
      setNotice(`Đã ${action.toLowerCase()} tài khoản ${user.displayName}.`);
      refresh();
    } catch (cause) {
      setProblem(adminError(cause));
    } finally {
      setBusy(false);
    }
  }

  return <section className="space-y-5">
    <h1 className="text-3xl font-bold tracking-tight">Người dùng</h1>
    <form className={`${panelClass} flex flex-wrap items-end gap-3`} onSubmit={submit}>
      <label className="min-w-48 grow text-sm font-medium">Tìm theo tên hoặc email
        <input type="search" maxLength={200} className={inputClass} value={query} onChange={(event) => setQuery(event.target.value)} />
      </label>
      <label className="min-w-32 text-sm font-medium">Vai trò
        <select className={inputClass} value={role} onChange={(event) => { setRole(event.target.value); setCursors([]); }}>
          <option value="">Tất cả</option>
          {Object.entries(roleLabels).map(([key, value]) => <option key={key} value={key}>{value}</option>)}
        </select>
      </label>
      <label className="min-w-36 text-sm font-medium">Trạng thái
        <select className={inputClass} value={activity} onChange={(event) => { setActivity(event.target.value); setCursors([]); }}>
          <option value="">Tất cả</option>
          <option value="true">Đang hoạt động</option>
          <option value="false">Đã vô hiệu hóa</option>
        </select>
      </label>
      <button className={primaryButton}><Search size={16} aria-hidden="true" /> Tìm kiếm</button>
    </form>
    {(error || problem) && <div className="space-y-2">
      <ErrorNotice message={error || problem} />
      {error && <button className={secondaryButton} onClick={refresh}>Tải lại</button>}
    </div>}
    {notice && <p role="status" className="rounded-lg bg-emerald-50 px-4 py-3 text-sm text-emerald-800">{notice}</p>}
    {!data && !error && <SkeletonRegion label="Đang tải người dùng" className="overflow-hidden rounded-2xl border border-gray-200 bg-white">
      <div className="grid grid-cols-[2fr_1fr_1fr_1fr] gap-3 border-b border-gray-200 bg-gray-50 px-4 py-3">
        {[0, 1, 2, 3].map((index) => <Skeleton key={index} className="h-4 w-3/4 max-w-24" />)}
      </div>
      <div className="divide-y divide-gray-100">
        {[0, 1, 2, 3].map((index) => <div key={index} className="grid grid-cols-[2fr_1fr_1fr_1fr] items-center gap-3 px-4 py-3">
          <div className="space-y-2"><Skeleton className="h-4 w-3/4 max-w-36" /><Skeleton className="h-3 w-full max-w-48" /></div>
          <Skeleton className="h-3 w-4/5 max-w-24" />
          <Skeleton className="h-3 w-4/5 max-w-24" />
          <Skeleton className="h-8 w-full max-w-28" />
        </div>)}
      </div>
    </SkeletonRegion>}
    {data && <>
      {data.items.length === 0 && <p className="text-sm text-gray-600">{data.next ? 'Trang này chưa có kết quả phù hợp.' : 'Không tìm thấy người dùng phù hợp.'}</p>}
      {data.items.length > 0 && <div className="overflow-x-auto rounded-2xl border border-gray-200 bg-white">
        <table className="w-full text-left text-sm">
          <thead className="border-b bg-gray-50 text-gray-700">
            <tr><th className="px-4 py-3">Tài khoản</th><th className="px-4 py-3">Vai trò</th><th className="px-4 py-3">Trạng thái</th><th className="px-4 py-3">Thao tác</th></tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {data.items.map((user) => <tr key={user.id}>
              <td className="px-4 py-3"><p className="font-semibold">{user.displayName}</p><p className="text-gray-600">{user.email}</p></td>
              <td className="whitespace-nowrap px-4 py-3">{roleLabels[user.role]}</td>
              <td className="whitespace-nowrap px-4 py-3">
                <span className={user.isActive ? 'font-medium text-emerald-700' : 'font-medium text-gray-600'}>
                  {user.isActive ? 'Đang hoạt động' : 'Đã vô hiệu hóa'}
                </span>
              </td>
              <td className="whitespace-nowrap px-4 py-3">
                {actor?.id === user.id ? <span className="text-gray-600">Tài khoản của bạn</span>
                  : <button className={secondaryButton} disabled={busy} onClick={() => void toggle(user)}>{user.isActive ? 'Vô hiệu hóa' : 'Kích hoạt lại'}</button>}
              </td>
            </tr>)}
          </tbody>
        </table>
      </div>}
      <PageActions page={cursors.length} next={data.next} onBack={() => setCursors(cursors.slice(0, -1))}
        onNext={(cursor) => setCursors([...cursors, cursor])} />
    </>}
  </section>;
}
