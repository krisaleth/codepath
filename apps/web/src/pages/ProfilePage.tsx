import { useRef, useState } from 'react';
import { Skeleton, SkeletonRegion } from '../components/common/Skeleton';
import type { FormEvent } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { apiErrorMessage } from '../api/client';
import { useAuth } from '../context/AuthContext';
import type { User } from '../types/auth';
import { UserAvatar } from '../components/common/UserAvatar';
import { ErrorNotice, inputClass, panelClass, primaryButton, secondaryButton } from './instructor/course-fields';

const avatarTypes = ['image/jpeg', 'image/png', 'image/webp'];

function avatarType(file: File) {
  if (avatarTypes.includes(file.type)) return file.type;
  if (file.type) return undefined;
  if (/\.jpe?g$/i.test(file.name)) return 'image/jpeg';
  if (/\.png$/i.test(file.name)) return 'image/png';
  if (/\.webp$/i.test(file.name)) return 'image/webp';
}

function ProfileForms({ user }: { user: User }) {
  const { avatarSrc, updateAvatar, updateProfile, changePassword } = useAuth();
  const navigate = useNavigate();
  const photoInput = useRef<HTMLInputElement>(null);
  const [profile, setProfile] = useState({ displayName: user.displayName, bio: user.bio ?? '' });
  const [passwords, setPasswords] = useState({ currentPassword: '', newPassword: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  async function saveAvatar(file?: File) {
    setError('');
    setNotice('');
    const type = file && avatarType(file);
    if (file && (!type || !file.size || file.size > 5 * 1024 * 1024)) {
      setError('Chọn ảnh JPG, PNG hoặc WebP có kích thước tối đa 5 MiB.');
      return;
    }
    setBusy(true);
    try {
      await updateAvatar(file && type ? { file, type } : undefined);
      setNotice(file ? 'Đã cập nhật ảnh đại diện.' : 'Đã chuyển về ảnh ẩn danh.');
    } catch (cause) {
      setError(apiErrorMessage(cause));
    } finally {
      setBusy(false);
    }
  }

  async function save(event: FormEvent, change: boolean) {
    event.preventDefault();
    setBusy(true);
    setNotice('');
    setError('');
    try {
      if (change) {
        await changePassword(passwords.currentPassword, passwords.newPassword);
        navigate('/login', { replace: true, state: { passwordChanged: true } });
      } else {
        await updateProfile(profile);
        setNotice('Đã lưu hồ sơ.');
      }
    } catch (cause) {
      setError(apiErrorMessage(cause));
    } finally {
      setBusy(false);
    }
  }

  return <div className="mx-auto max-w-4xl space-y-5 px-4 py-8 sm:px-6">
    <h1 className="text-3xl font-bold tracking-tight">Hồ sơ của tôi</h1>
    {error && <ErrorNotice message={error} />}
    {notice && <p role="status" className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800">{notice}</p>}
    <div className="grid items-start gap-4 sm:grid-cols-2">
      <form className={panelClass} onSubmit={(event) => void save(event, false)}>
        <h2 className="mb-3 text-lg font-semibold">Thông tin cá nhân</h2>
        <fieldset disabled={busy} className="space-y-3">
          <div className="flex flex-wrap items-center gap-3">
            <UserAvatar src={avatarSrc} className="h-16 w-16" />
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <button type="button" className={secondaryButton} onClick={() => photoInput.current?.click()}>
                  Tải ảnh đại diện
                </button>
                {(user.avatarId || user.avatarUrl) && <button type="button" className="text-sm font-medium text-red-700 hover:underline"
                  onClick={() => void saveAvatar()}>Xóa ảnh</button>}
              </div>
              <p className="text-xs text-gray-600">JPG, PNG hoặc WebP · tối đa 5 MiB</p>
            </div>
            <input type="file" hidden ref={photoInput} aria-label="Tệp ảnh đại diện" accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp"
              onChange={(event) => {
                const file = event.currentTarget.files?.[0];
                event.currentTarget.value = '';
                if (file) void saveAvatar(file);
              }} />
          </div>
          <p className="break-words text-sm text-gray-600">{user.email}</p>
          <label className="block text-sm font-medium">Tên hiển thị
            <input required minLength={2} maxLength={100} className={inputClass} value={profile.displayName}
              onChange={(event) => setProfile({ ...profile, displayName: event.target.value })} />
          </label>
          <label className="block text-sm font-medium">Giới thiệu
            <textarea rows={3} maxLength={1000} className={inputClass} value={profile.bio}
              onChange={(event) => setProfile({ ...profile, bio: event.target.value })} />
          </label>
          <button className={primaryButton}>Lưu hồ sơ</button>
        </fieldset>
      </form>
      <form className={panelClass} onSubmit={(event) => void save(event, true)}>
        <h2 className="mb-3 text-lg font-semibold">Đổi mật khẩu</h2>
        <fieldset disabled={busy} className="space-y-3">
          <label className="block text-sm font-medium">Mật khẩu hiện tại
            <input type="password" required autoComplete="current-password" className={inputClass} value={passwords.currentPassword}
              onChange={(event) => setPasswords({ ...passwords, currentPassword: event.target.value })} />
          </label>
          <label className="block text-sm font-medium">Mật khẩu mới
            <input type="password" required minLength={8} maxLength={256} autoComplete="new-password" className={inputClass} value={passwords.newPassword}
              onChange={(event) => setPasswords({ ...passwords, newPassword: event.target.value })} />
          </label>
          <button className={primaryButton}>Đổi mật khẩu</button>
        </fieldset>
      </form>
    </div>
  </div>;
}

export function ProfilePage() {
  const { user, isLoading } = useAuth();
  if (isLoading) return <SkeletonRegion label="Đang tải hồ sơ" className="mx-auto max-w-4xl space-y-5 px-4 py-8 sm:px-6">
    <h1 className="text-3xl font-bold tracking-tight">Hồ sơ của tôi</h1>
    <div className="grid items-start gap-4 sm:grid-cols-2">
      <div className={`${panelClass} space-y-4`}>
        <Skeleton className="h-5 w-36" />
        <div className="flex items-center gap-3">
          <Skeleton className="size-16 shrink-0 rounded-full" />
          <Skeleton className="h-9 w-28" />
        </div>
        <Skeleton className="h-9 w-full" />
        <Skeleton className="h-20 w-full" />
        <Skeleton className="h-9 w-24" />
      </div>
      <div className={`${panelClass} space-y-4`}>
        <Skeleton className="h-5 w-32" />
        <Skeleton className="h-9 w-full" />
        <Skeleton className="h-9 w-full" />
        <Skeleton className="h-9 w-28" />
      </div>
    </div>
  </SkeletonRegion>;
  return user ? <ProfileForms key={user.id} user={user} /> : <Navigate to="/login" replace />;
}
