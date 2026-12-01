import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { Code2, AlertCircle, Eye, EyeOff } from 'lucide-react';

type PasswordPress = { pointerId: number } | { key: string };
const failedLoginEmailKey = 'codepath:failed-login-email';
const invalidCredentialsMessage = 'Email hoặc mật khẩu không chính xác.';

export const LoginPage: React.FC = () => {
  const { login } = useAuth();
  const navigate = useNavigate();
  const { state } = useLocation();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [passwordVisible, setPasswordVisible] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const passwordPress = useRef<PasswordPress | null>(null);
  const passwordInput = useRef<HTMLInputElement>(null);

  const hidePassword = useCallback(() => {
    passwordPress.current = null;
    setPasswordVisible(false);
  }, []);

  useEffect(() => {
    const hideWhenHidden = () => { if (document.hidden) hidePassword(); };
    window.addEventListener('blur', hidePassword);
    document.addEventListener('visibilitychange', hideWhenHidden);
    return () => {
      window.removeEventListener('blur', hidePassword);
      document.removeEventListener('visibilitychange', hideWhenHidden);
    };
  }, [hidePassword]);

  useEffect(() => {
    let attemptedEmail: string | null;
    try {
      attemptedEmail = window.sessionStorage.getItem(failedLoginEmailKey);
      window.sessionStorage.removeItem(failedLoginEmailKey);
    } catch {
      return;
    }
    if (attemptedEmail === null) return;
    setEmail(attemptedEmail);
    setError(invalidCredentialsMessage);
    passwordInput.current?.focus();
  }, []);

  function releasePointer(event: React.PointerEvent<HTMLButtonElement>) {
    const press = passwordPress.current;
    if (press && 'pointerId' in press && press.pointerId === event.pointerId) hidePassword();
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    hidePassword();
    setError(null);
    setIsSubmitting(true);

    try {
      await login(email, password);
      const next = typeof state?.returnTo === 'string' &&
        /^\/(?:learning|courses\/[a-f\d-]+(?:\/lessons\/[a-f\d-]+)?)$/i.test(state.returnTo) ? state.returnTo : '/';
      navigate(next);
    } catch (err: unknown) {
      const errorObj = err as { code?: string; message?: string };
      // Generic error message for security (UC-02 2a)
      if (errorObj.code === 'INVALID_CREDENTIALS') {
        setPassword('');
        try {
          window.sessionStorage.setItem(failedLoginEmailKey, email);
        } catch {
          setError(invalidCredentialsMessage);
          passwordInput.current?.focus();
          return;
        }
        window.location.reload();
      } else if (errorObj.code === 'ACCOUNT_DISABLED') {
        setError('Tài khoản đã bị vô hiệu hóa. Vui lòng liên hệ quản trị viên.');
      } else {
        setError(errorObj.message || 'Đăng nhập thất bại. Vui lòng thử lại.');
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fill-page flex flex-1 items-center justify-center px-4 py-12 sm:px-6 lg:px-8">
      <div className="w-full max-w-md space-y-8 bg-white p-8 sm:p-10 rounded-2xl shadow-sm border border-gray-100">
        <div className="text-center">
          <div className="mx-auto w-12 h-12 bg-brand-50 rounded-xl flex items-center justify-center text-brand-600 mb-3">
            <Code2 className="w-7 h-7" />
          </div>
          <h2 className="text-2xl sm:text-3xl font-extrabold text-gray-900 tracking-tight">
            Đăng nhập vào CodePath
          </h2>
          <p className="mt-2 text-sm text-gray-600">
            Chưa có tài khoản?{' '}
            <Link to="/register" className="font-medium text-brand-600 hover:text-brand-500">
              Đăng ký miễn phí
            </Link>
          </p>
        </div>

        {state?.passwordChanged && !error && (
          <p role="status" className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800">Đã đổi mật khẩu. Hãy đăng nhập lại.</p>
        )}
        {error && (
          <div role="alert" className="rounded-lg bg-red-50 p-4 border border-red-200 flex items-start gap-3 text-red-700 text-sm">
            <AlertCircle className="w-5 h-5 flex-shrink-0 mt-0.5 text-red-500" aria-hidden="true" />
            <span>{error}</span>
          </div>
        )}

        <form className="mt-8 space-y-5" onSubmit={handleSubmit}>
          <div>
            <label htmlFor="login-email" className="block text-sm font-medium text-gray-700">Email</label>
            <input
              id="login-email"
              type="email"
              autoComplete="username"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="example@codepath.vn"
              className="mt-1 block w-full px-3.5 py-2.5 bg-white border border-gray-300 rounded-lg shadow-sm placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-brand-500 focus:border-brand-500 sm:text-sm"
            />
          </div>

          <div>
            <label htmlFor="login-password" className="block text-sm font-medium text-gray-700">Mật khẩu</label>
            <div className="relative mt-1">
              <input
                id="login-password"
                ref={passwordInput}
                type={passwordVisible ? 'text' : 'password'}
                autoComplete="current-password"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="block w-full pl-3.5 pr-12 py-2.5 bg-white border border-gray-300 rounded-lg shadow-sm placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-brand-500 focus:border-brand-500 sm:text-sm [&::-ms-reveal]:hidden"
              />
              <button
                type="button"
                aria-label="Giữ để hiện mật khẩu"
                aria-controls="login-password"
                title="Giữ để hiện mật khẩu"
                disabled={isSubmitting}
                className="absolute inset-y-1 right-1 flex w-10 touch-none select-none items-center justify-center rounded-md text-gray-600 hover:bg-gray-100 hover:text-gray-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-500 disabled:opacity-50"
                onPointerDown={(event) => {
                  if (!event.isPrimary || event.button !== 0 || passwordPress.current) return;
                  event.preventDefault();
                  event.currentTarget.setPointerCapture(event.pointerId);
                  passwordPress.current = { pointerId: event.pointerId };
                  setPasswordVisible(true);
                }}
                onPointerUp={releasePointer}
                onPointerCancel={releasePointer}
                onLostPointerCapture={releasePointer}
                onKeyDown={(event) => {
                  if (event.key !== ' ' && event.key !== 'Enter') return;
                  event.preventDefault();
                  if (passwordPress.current || event.repeat) return;
                  passwordPress.current = { key: event.key };
                  setPasswordVisible(true);
                }}
                onKeyUp={(event) => {
                  const press = passwordPress.current;
                  if (press && 'key' in press && press.key === event.key) hidePassword();
                }}
                onBlur={hidePassword}
                onContextMenu={(event) => {
                  if (passwordPress.current && 'pointerId' in passwordPress.current) event.preventDefault();
                }}
              >
                {passwordVisible ? <EyeOff size={19} aria-hidden="true" /> : <Eye size={19} aria-hidden="true" />}
              </button>
            </div>
          </div>

          <button
            type="submit"
            disabled={isSubmitting}
            className="w-full flex justify-center py-2.5 px-4 border border-transparent rounded-lg shadow-sm text-sm font-medium text-white bg-brand-600 hover:bg-brand-700 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-brand-500 disabled:opacity-50 transition-colors"
          >
            {isSubmitting ? 'Đang xác thực...' : 'Đăng nhập'}
          </button>

          <div className="text-right">
            <Link to="/forgot-password" className="rounded-sm text-sm font-medium text-brand-600 hover:text-brand-500 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500">
              Quên mật khẩu?
            </Link>
          </div>
        </form>
      </div>
    </div>
  );
};
