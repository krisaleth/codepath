import React from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { Code2, LogOut, User as UserIcon } from 'lucide-react';

export const Navbar: React.FC = () => {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

  return (
    <header className="bg-white border-b border-gray-200 sticky top-0 z-50">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex justify-between h-16 items-center">
          {/* Logo & Brand */}
          <Link to="/" className="flex items-center gap-2 text-brand-600 font-bold text-xl tracking-tight">
            <div className="w-10 h-10 rounded-lg bg-brand-500 text-white flex items-center justify-center shadow-sm">
              <Code2 className="w-6 h-6" />
            </div>
            <span>CodePath</span>
          </Link>

          {/* Navigation Links & User Controls */}
          <div className="flex items-center gap-4">
            {user ? (
              <div className="flex items-center gap-3">
                <div className="flex items-center gap-2 text-sm text-gray-700 bg-gray-50 border border-gray-200 py-1.5 px-3 rounded-full">
                  <UserIcon className="w-4 h-4 text-brand-600" />
                  <span className="font-medium hidden sm:inline">{user.displayName}</span>
                  <span className="text-xs uppercase font-bold px-2 py-0.5 rounded-full bg-brand-100 text-brand-700">
                    {user.role}
                  </span>
                </div>
                {/* Logout action (UC-02 5, AC-41) */}
                <button
                  onClick={handleLogout}
                  className="flex items-center gap-1.5 text-sm text-gray-600 hover:text-red-600 transition-colors py-1.5 px-3 rounded-md hover:bg-red-50"
                  title="Đăng xuất"
                >
                  <LogOut className="w-4 h-4" />
                  <span className="hidden sm:inline">Đăng xuất</span>
                </button>
              </div>
            ) : (
              <div className="flex items-center gap-3">
                <Link
                  to="/login"
                  className="text-sm font-medium text-gray-700 hover:text-brand-600 transition-colors px-3 py-2 rounded-md"
                >
                  Đăng nhập
                </Link>
                <Link
                  to="/register"
                  className="text-sm font-medium bg-brand-600 hover:bg-brand-700 text-white px-4 py-2 rounded-md shadow-sm transition-colors"
                >
                  Đăng ký
                </Link>
              </div>
            )}
          </div>
        </div>
      </div>
    </header>
  );
};
