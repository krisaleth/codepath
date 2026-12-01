import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import type { EmailOtpChallenge } from '../types/auth';
import { Code2, AlertCircle } from 'lucide-react';

export const RegisterPage: React.FC = () => {
  const { requestRegistration, verifyRegistration } = useAuth();
  const navigate = useNavigate();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [role, setRole] = useState<'LEARNER' | 'INSTRUCTOR'>('LEARNER');
  const [challenge, setChallenge] = useState<EmailOtpChallenge | null>(null);
  const [otp, setOtp] = useState('');
  const [resendAt, setResendAt] = useState(0);
  const [resendSeconds, setResendSeconds] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (!resendAt) return;
    const timer = window.setInterval(() => {
      const seconds = Math.max(0, Math.ceil((resendAt - Date.now()) / 1000));
      setResendSeconds(seconds);
      if (!seconds) window.clearInterval(timer);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [resendAt]);

  const submitRegistration = async (resend: boolean) => {
    setError(null);
    if (password.length < 8) {
      setError('Mật khẩu phải có tối thiểu 8 ký tự.');
      return;
    }

    setIsSubmitting(true);
    try {
      const input = { email, password, displayName, role };
      if (challenge && !resend) {
        await verifyRegistration(input, challenge.id, otp);
        navigate('/');
      } else {
        const nextChallenge = await requestRegistration(input);
        setChallenge(nextChallenge);
        setOtp('');
        setResendAt(Date.now() + nextChallenge.resendAfterSeconds * 1000);
        setResendSeconds(nextChallenge.resendAfterSeconds);
      }
    } catch (err: unknown) {
      const errorObj = err as { code?: string; message?: string };
      if (errorObj.code === 'EMAIL_ALREADY_EXISTS') {
        setError('Email này đã được sử dụng. Vui lòng chọn email khác.');
      } else {
        setError(errorObj.message || 'Đăng ký thất bại. Vui lòng thử lại.');
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void submitRegistration(false);
  };

  return (
    <div className="fill-page flex flex-1 items-center justify-center px-4 py-12 sm:px-6 lg:px-8">
      <div className="w-full max-w-md space-y-8 bg-white p-8 sm:p-10 rounded-2xl shadow-sm border border-gray-100">
        <div className="text-center">
          <div className="mx-auto w-12 h-12 bg-brand-50 rounded-xl flex items-center justify-center text-brand-600 mb-3">
            <Code2 className="w-7 h-7" />
          </div>
          <h2 className="text-2xl sm:text-3xl font-extrabold text-gray-900 tracking-tight">
            {challenge ? 'Xác nhận email' : 'Tạo tài khoản mới'}
          </h2>
          <p className="mt-2 text-sm text-gray-600">
            Đã có tài khoản?{' '}
            <Link to="/login" className="font-medium text-brand-600 hover:text-brand-500">
              Đăng nhập ngay
            </Link>
          </p>
        </div>

        {error && (
          <div role="alert" className="rounded-lg bg-red-50 p-4 border border-red-200 flex items-start gap-3 text-red-700 text-sm">
            <AlertCircle className="w-5 h-5 flex-shrink-0 mt-0.5 text-red-500" />
            <span>{error}</span>
          </div>
        )}

        <form className="mt-8 space-y-5" onSubmit={handleSubmit}>
          {challenge ? (
            <div className="space-y-4">
              <p className="text-sm text-gray-600 break-words">
                Nhập mã 6 chữ số đã gửi tới <strong>{email}</strong>. Mã có hiệu lực trong {challenge.expiresInSeconds / 60} phút.
              </p>
              <div>
                <label htmlFor="registration-otp" className="block text-sm font-medium text-gray-700">Mã xác nhận</label>
                <input
                  id="registration-otp"
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  pattern="[0-9]{6}"
                  maxLength={6}
                  autoFocus
                  required
                  disabled={isSubmitting}
                  value={otp}
                  onChange={(e) => setOtp(e.target.value.replace(/\D/g, ''))}
                  className="mt-1 block w-full px-3.5 py-2.5 border border-gray-300 rounded-lg shadow-sm focus:outline-none focus:ring-2 focus:ring-brand-500"
                />
              </div>
            </div>
          ) : (
            <fieldset disabled={isSubmitting} className="space-y-5">
              <div>
                <label className="block text-sm font-medium text-gray-700">Họ và tên</label>
                <input
                  type="text"
                  required
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="Nguyễn Văn A"
                  className="mt-1 block w-full px-3.5 py-2.5 bg-white border border-gray-300 rounded-lg shadow-sm placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-brand-500 focus:border-brand-500 sm:text-sm"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700">Email</label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="example@codepath.vn"
                  className="mt-1 block w-full px-3.5 py-2.5 bg-white border border-gray-300 rounded-lg shadow-sm placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-brand-500 focus:border-brand-500 sm:text-sm"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700">Mật khẩu</label>
                <input
                  type="password"
                  required
                  minLength={8}
                  maxLength={256}
                  autoComplete="new-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Tối thiểu 8 ký tự"
                  className="mt-1 block w-full px-3.5 py-2.5 bg-white border border-gray-300 rounded-lg shadow-sm placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-brand-500 focus:border-brand-500 sm:text-sm"
                />
                <p className="mt-1 text-xs text-gray-500">Mật khẩu tối thiểu 8 ký tự</p>
              </div>

              {/* Role selection: LEARNER or INSTRUCTOR (AC-31) */}
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">Vai trò của bạn</label>
                <div className="grid grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => setRole('LEARNER')}
                    className={`py-2.5 px-3 text-sm font-medium rounded-lg border text-center transition-all ${
                      role === 'LEARNER'
                        ? 'border-brand-600 bg-brand-50 text-brand-700 ring-2 ring-brand-500'
                        : 'border-gray-200 text-gray-600 hover:bg-gray-50'
                    }`}
                  >
                    Người học
                  </button>
                  <button
                    type="button"
                    onClick={() => setRole('INSTRUCTOR')}
                    className={`py-2.5 px-3 text-sm font-medium rounded-lg border text-center transition-all ${
                      role === 'INSTRUCTOR'
                        ? 'border-brand-600 bg-brand-50 text-brand-700 ring-2 ring-brand-500'
                        : 'border-gray-200 text-gray-600 hover:bg-gray-50'
                    }`}
                  >
                    Giảng viên
                  </button>
                </div>
              </div>
            </fieldset>
          )}

          <button
            type="submit"
            disabled={isSubmitting}
            className="w-full flex justify-center py-2.5 px-4 border border-transparent rounded-lg shadow-sm text-sm font-medium text-white bg-brand-600 hover:bg-brand-700 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-brand-500 disabled:opacity-50 transition-colors"
          >
            {isSubmitting ? 'Đang xử lý…' : challenge ? 'Xác nhận và tạo tài khoản' : 'Gửi mã xác nhận'}
          </button>
          {challenge && (
            <div className="flex flex-wrap justify-between gap-3 text-sm">
              <button
                type="button"
                disabled={isSubmitting || resendSeconds > 0}
                onClick={() => void submitRegistration(true)}
                className="font-medium text-brand-600 disabled:text-gray-500"
              >
                {resendSeconds > 0 ? `Gửi lại sau ${resendSeconds} giây` : 'Gửi lại mã'}
              </button>
              <button
                type="button"
                disabled={isSubmitting}
                onClick={() => { setChallenge(null); setError(null); }}
                className="font-medium text-brand-600 disabled:text-gray-500"
              >
                Quay lại sửa thông tin
              </button>
            </div>
          )}
        </form>
      </div>
    </div>
  );
};
