import { useState } from 'react';
import { RowsSkeleton } from '../../components/common/Skeleton';
import { apiErrorMessage } from '../../api/client';
import { ErrorNotice, panelClass, secondaryButton } from '../instructor/course-fields';
import { adminApi, useAdminData } from './admin-api';
import type { Page } from './admin-api';
import { PageActions } from './AdminLayout';

type FailedSubmission = {
  id: string; lessonTitle: string | null; courseTitle: string | null; userName: string | null;
  createdAt: string | null; gradingDurationMs: number | null; canRejudge: boolean;
};

export function AdminFailedSubmissions() {
  const [cursors, setCursors] = useState<string[]>([]);
  const [busy, setBusy] = useState<string>();
  const [requestError, setRequestError] = useState('');
  const [notice, setNotice] = useState('');
  const query = new URLSearchParams();
  if (cursors.length) query.set('after', cursors[cursors.length - 1]);
  const { data, error, refresh } = useAdminData<Page<FailedSubmission>>(`/submissions/internal-errors?${query}`);

  async function retry(id: string) {
    setBusy(id);
    setRequestError('');
    setNotice('');
    try {
      await adminApi(`/submissions/${encodeURIComponent(id)}/rejudge`, 'POST');
      setNotice('Đã đưa bài nộp vào hàng đợi chấm lại.');
      refresh();
    } catch (cause) { setRequestError(apiErrorMessage(cause)); }
    finally { setBusy(undefined); }
  }
  return <section className="space-y-5">
    <h1 className="text-3xl font-bold tracking-tight">Bài nộp lỗi hệ thống</h1>
    {requestError && <ErrorNotice message={requestError} />}
    {notice && <p role="status" className="text-sm text-emerald-800">{notice}</p>}
    {error && <div className="space-y-2"><ErrorNotice message={error} /><button className={secondaryButton} onClick={refresh}>Tải lại</button></div>}
    {!data && !error && <RowsSkeleton label="Đang tải bài nộp" count={4} />}
    {data && <>
      <ul className={`${panelClass} divide-y divide-gray-100`}>
        {data.items.length === 0 && <li className="text-sm text-gray-600">Chưa ghi nhận bài nộp lỗi hệ thống.</li>}
        {data.items.map((item) => <li key={item.id} className="space-y-1 py-3 first:pt-0 last:pb-0">
          <h2 className="break-words text-sm font-semibold">{item.lessonTitle ?? 'Bài học không xác định'}</h2>
          <dl className="flex flex-wrap gap-x-5 gap-y-1 break-words text-sm text-gray-700">
            <div><dt className="inline font-medium">Khóa học</dt>{' '}<dd className="inline">{item.courseTitle ?? 'Không xác định'}</dd></div>
            <div><dt className="inline font-medium">Người dùng</dt>{' '}<dd className="inline">{item.userName ?? 'Không xác định'}</dd></div>
          </dl>
          {(item.createdAt || item.gradingDurationMs !== null) && <p className="text-sm text-gray-600">
            {item.createdAt && <time dateTime={item.createdAt}>{new Date(item.createdAt).toLocaleString('vi-VN')}</time>}
            {item.createdAt && item.gradingDurationMs !== null && ' · '}
            {item.gradingDurationMs !== null && `${item.gradingDurationMs} ms`}
          </p>}
          {item.canRejudge && <button type="button" className={secondaryButton} disabled={Boolean(busy)}
            onClick={() => void retry(item.id)}>{busy === item.id ? 'Đang gửi…' : 'Chấm lại'}</button>}
        </li>)}
      </ul>
      <PageActions page={cursors.length} next={data.next} onBack={() => setCursors(cursors.slice(0, -1))}
        onNext={(cursor) => setCursors([...cursors, cursor])} />
    </>}
  </section>;
}
