import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { Code2, AlertCircle } from 'lucide-react';

export const RegisterPage: React.FC = () => {
  const { register } = useAuth();
  const navigate = useNavigate();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [role, setRole] = useState<'LEARNER' | 'INSTRUCTOR'>('LEARNER');
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    // Client-side pre-validations (NFR-01: password >= 8 chars)
    if (password.length < 8) {
      setError('Mật khẩu phải có tối thiểu 8 ký tự.');
      return;
    }

    setIsSubmitting(true);
    try {
      await register(email, password, displayName, role);
      navigate('/');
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

  return (
    <div className="min-h-[calc(100vh-4rem)] flex items-center justify-center py-12 px-4 sm:px-6 lg:px-8">
      <div className="w-full max-w-md space-y-8 bg-white p-8 sm:p-10 rounded-2xl shadow-sm border border-gray-100">
        <div className="text-center">
          <div className="mx-auto w-12 h-12 bg-brand-50 rounded-xl flex items-center justify-center text-brand-600 mb-3">
            <Code2 className="w-7 h-7" />
          </div>
          <h2 className="text-2xl sm:text-3xl font-extrabold text-gray-900 tracking-tight">
            Tạo tài khoản mới
          </h2>
          <p className="mt-2 text-sm text-gray-600">
            Đã có tài khoản?{' '}
            <Link to="/login" className="font-medium text-brand-600 hover:text-brand-500">
              Đăng nhập ngay
            </Link>
          </p>
        </div>

        {error && (
          <div className="rounded-lg bg-red-50 p-4 border border-red-200 flex items-start gap-3 text-red-700 text-sm">
            <AlertCircle className="w-5 h-5 flex-shrink-0 mt-0.5 text-red-500" />
            <span>{error}</span>
          </div>
        )}

        <form className="mt-8 space-y-5" onSubmit={handleSubmit}>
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
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Tối thiểu 8 ký tự"
              className="mt-1 block w-full px-3.5 py-2.5 bg-white border border-gray-300 rounded-lg shadow-sm placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-brand-500 focus:border-brand-500 sm:text-sm"
            />
            <p className="mt-1 text-xs text-gray-500">Mật khẩu tối thiểu 8 ký tự (NFR-01)</p>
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

          <button
            type="submit"
            disabled={isSubmitting}
            className="w-full flex justify-center py-2.5 px-4 border border-transparent rounded-lg shadow-sm text-sm font-medium text-white bg-brand-600 hover:bg-brand-700 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-brand-500 disabled:opacity-50 transition-colors"
          >
            {isSubmitting ? 'Đang đăng ký...' : 'Đăng ký tài khoản'}
          </button>
        </form>
      </div>
    </div>
  );
};
