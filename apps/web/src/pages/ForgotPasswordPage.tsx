import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { apiErrorMessage, apiFetch } from '../api/client';
import { useAuth } from '../context/AuthContext';
import type { EmailOtpChallenge } from '../types/auth';

const labelClass = 'block text-sm font-medium text-gray-700';
const inputClass = 'mt-1 block w-full rounded-lg border border-gray-300 bg-white px-3.5 py-2.5 shadow-sm focus:outline-none focus:ring-2 focus:ring-brand-500';
const linkClass = 'text-sm font-medium text-brand-600 hover:text-brand-500 disabled:text-gray-500';

export function ForgotPasswordPage() {
  const { resetPassword } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [challenge, setChallenge] = useState<EmailOtpChallenge | null>(null);
  const [otp, setOtp] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [resendAt, setResendAt] = useState(0);
  const [resendSeconds, setResendSeconds] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!resendAt) return;
    const interval = window.setInterval(() => {
      const remaining = Math.max(0, Math.ceil((resendAt - Date.now()) / 1000));
      setResendSeconds(remaining);
      if (!remaining) window.clearInterval(interval);
    }, 1000);
    return () => window.clearInterval(interval);
  }, [resendAt]);

  async function requestCode() {
    setBusy(true);
    setError('');
    try {
      const { data } = await apiFetch<{ data: EmailOtpChallenge }>('/auth/password/reset/request', {
        method: 'POST', body: JSON.stringify({ email }),
      });
      setChallenge(data);
      setOtp('');
      setResendSeconds(data.resendAfterSeconds);
      setResendAt(Date.now() + data.resendAfterSeconds * 1000);
    } catch (cause) {
      setError(apiErrorMessage(cause));
    } finally {
      setBusy(false);
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!challenge) {
      await requestCode();
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('Hai mật khẩu chưa khớp.');
      return;
    }

    setBusy(true);
    setError('');
    try {
      await resetPassword(email, challenge.id, otp, newPassword);
      navigate('/login', { replace: true, state: { passwordChanged: true } });
    } catch (cause) {
      setError(apiErrorMessage(cause));
    } finally {
      setBusy(false);
    }
  }

  function editEmail() {
    setChallenge(null);
    setOtp('');
    setNewPassword('');
    setConfirmPassword('');
    setResendAt(0);
    setResendSeconds(0);
    setError('');
  }

  return (
    <div className="fill-page flex flex-1 items-center justify-center px-4 py-12">
      <div className="w-full max-w-md space-y-5 rounded-2xl border border-gray-100 bg-white p-8 shadow-sm sm:p-10">
        <h1 className="text-2xl font-extrabold tracking-tight text-gray-900">Đặt lại mật khẩu</h1>
        {challenge && (
          <p role="status" className="break-words text-sm text-gray-600">
            Nếu <strong>{email.trim()}</strong> thuộc một tài khoản đang hoạt động, bạn sẽ nhận được mã 6 chữ số.
            {' '}Mã có hiệu lực trong {challenge.expiresInSeconds / 60} phút. Hãy kiểm tra cả thư rác.
          </p>
        )}
        {error && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</p>}
        <form onSubmit={submit} className="space-y-5">
          <fieldset disabled={busy} className="space-y-4">
            {challenge ? <>
              <label className={labelClass}>
                Mã xác nhận
                <input className={inputClass} type="text" inputMode="numeric" autoComplete="one-time-code" required
                  pattern="[0-9]{6}" maxLength={6} autoFocus value={otp} onChange={(event) => setOtp(event.target.value.replace(/\D/g, ''))} />
              </label>
              <div>
                <label htmlFor="new-password" className={labelClass}>Mật khẩu mới</label>
                <input id="new-password" className={inputClass} type="password" autoComplete="new-password" required minLength={8} maxLength={256}
                  aria-describedby="new-password-hint" value={newPassword} onChange={(event) => setNewPassword(event.target.value)} />
                <span id="new-password-hint" className="mt-1 block text-xs font-normal text-gray-600">Ít nhất 8 ký tự</span>
              </div>
              <label className={labelClass}>
                Nhập lại mật khẩu mới
                <input className={inputClass} type="password" autoComplete="new-password" required minLength={8} maxLength={256}
                  value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} />
              </label>
            </> : (
              <label className={labelClass}>
                Email tài khoản
                <input className={inputClass} type="email" autoComplete="username" required value={email} onChange={(event) => setEmail(event.target.value)} />
              </label>
            )}
          </fieldset>
          <button type="submit" disabled={busy}
            className="w-full rounded-lg bg-brand-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-brand-700 focus:outline-none focus:ring-2 focus:ring-brand-500 focus:ring-offset-2 disabled:opacity-50">
            {busy ? 'Đang xử lý…' : challenge ? 'Đặt mật khẩu mới' : 'Gửi mã xác nhận'}
          </button>
          {challenge && <div className="flex flex-wrap justify-between gap-3">
            <button type="button" className={linkClass} disabled={busy || resendSeconds > 0} onClick={() => void requestCode()}>
              {resendSeconds > 0 ? `Gửi lại sau ${resendSeconds} giây` : 'Gửi lại mã'}
            </button>
            <button type="button" className={linkClass} disabled={busy} onClick={editEmail}>Đổi email</button>
          </div>}
        </form>
        <Link to="/login" className={linkClass}>Quay lại đăng nhập</Link>
      </div>
    </div>
  );
}
