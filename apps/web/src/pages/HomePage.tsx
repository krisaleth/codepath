import React from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { CodeEditorStub } from '../components/common/CodeEditorStub';
import { CheckCircle2, Terminal, Layers } from 'lucide-react';

export const HomePage: React.FC = () => {
  const { user } = useAuth();

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-12">
      {/* Hero section */}
      <div className="text-center max-w-3xl mx-auto space-y-4">
        <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-brand-50 text-brand-700 border border-brand-200">
          <Terminal className="w-3.5 h-3.5" />
          <span>Interactive Coding Platform</span>
        </div>
        <h1 className="text-4xl sm:text-5xl font-black text-gray-900 tracking-tight">
          Học Lập Trình Thực Chiến Cùng <span className="text-brand-600">CodePath</span>
        </h1>
        <p className="text-lg text-gray-600">
          Nền tảng học lập trình tương tác trực tiếp trên trình duyệt với trình soạn thảo Monaco, chấm bài tự động và hệ thống phân quyền an toàn.
        </p>

        {user ? (
          <div className="p-6 bg-white rounded-xl shadow-sm border border-gray-200 max-w-lg mx-auto text-left space-y-2">
            <div className="flex items-center gap-2 text-green-600 font-semibold text-sm">
              <CheckCircle2 className="w-4 h-4" />
              <span>Đã đăng nhập thành công</span>
            </div>
            <p className="text-gray-800 font-medium">
              Xin chào, <span className="text-brand-600">{user.displayName}</span> ({user.email})
            </p>
            <div className="text-xs text-gray-500 flex gap-2 items-center">
              <span>Vai trò: <strong className="text-gray-700 uppercase">{user.role}</strong></span>
              <span>•</span>
              <span>ID: <code>{user.id}</code></span>
            </div>
          </div>
        ) : (
          <div className="flex justify-center gap-4 pt-2">
            <Link
              to="/register"
              className="px-6 py-3 rounded-lg bg-brand-600 hover:bg-brand-700 text-white font-medium shadow-sm transition-colors text-base"
            >
              Bắt đầu học ngay
            </Link>
            <Link
              to="/login"
              className="px-6 py-3 rounded-lg bg-white hover:bg-gray-50 text-gray-700 font-medium border border-gray-300 transition-colors text-base"
            >
              Đăng nhập
            </Link>
          </div>
        )}
      </div>

      {/* Code Editor Preview */}
      <div className="bg-white rounded-2xl shadow-sm border border-gray-200 p-6 sm:p-8 space-y-4">
        <div className="flex items-center justify-between border-b pb-4">
          <div className="flex items-center gap-2">
            <Layers className="w-5 h-5 text-brand-600" />
            <h3 className="font-bold text-gray-900">Monaco Code Editor Preview</h3>
          </div>
          <span className="text-xs bg-gray-100 text-gray-600 px-2.5 py-1 rounded font-mono">JavaScript</span>
        </div>
        <CodeEditorStub />
      </div>
    </div>
  );
};
