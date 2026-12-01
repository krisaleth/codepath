import { useState } from 'react';
import { BookOpen } from 'lucide-react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { apiErrorMessage } from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import { ErrorNotice, primaryButton, secondaryButton } from '../instructor/course-fields';
import { learningApi } from './learning-api';
import type { CourseDetail } from './learning-api';

export function CourseRegistration({ course, allowCancel = false, onChange }: {
  course: CourseDetail; allowCancel?: boolean; onChange: () => void;
}) {
  const { user } = useAuth();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function changeRegistration(register: boolean) {
    if (!register && !window.confirm(course.status === 'ARCHIVED'
      ? 'Khóa học đã lưu trữ. Nếu hủy đăng ký, bạn sẽ mất quyền truy cập và không thể đăng ký lại. Tiếp tục?'
      : 'Hủy đăng ký khóa học? Tiến độ vẫn được lưu để khôi phục khi bạn đăng ký lại.')) return;
    setBusy(true);
    setError('');
    try {
      await learningApi(`/learning/courses/${course.id}/enrollment`, register ? 'PUT' : 'DELETE');
      if (!register && course.status === 'ARCHIVED') navigate('/learning', { replace: true });
      else onChange();
    } catch (cause) {
      setError(apiErrorMessage(cause));
    } finally {
      setBusy(false);
    }
  }

  if (!user) return <Link to="/login" state={{ returnTo: pathname }} className={primaryButton}>Đăng nhập để đăng ký</Link>;
  return <>
    {course.canEnroll && <button type="button" className={primaryButton} disabled={busy} onClick={() => void changeRegistration(true)}>
      <BookOpen size={16} aria-hidden="true" />{busy ? 'Đang đăng ký…' : 'Đăng ký khóa học'}
    </button>}
    {allowCancel && course.enrolled && <button type="button" className={secondaryButton} disabled={busy} onClick={() => void changeRegistration(false)}>
      {busy ? 'Đang hủy đăng ký…' : 'Hủy đăng ký'}
    </button>}
    {error && <div className="w-full"><ErrorNotice message={error} /></div>}
  </>;
}
