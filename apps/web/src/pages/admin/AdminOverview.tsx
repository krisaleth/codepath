import { ArrowUpRight, BookOpen, CircleAlert, ClipboardList, CodeXml, RefreshCw, Users } from 'lucide-react';
import { DashboardSkeleton } from '../../components/common/Skeleton';
import type { LucideIcon } from 'lucide-react';
import { Link } from 'react-router-dom';
import { codeVerdicts } from '../../api/code';
import { ErrorNotice } from '../instructor/course-fields';
import { courseStatusLabels } from '../instructor/instructor-api';
import { AdminActivityChart } from './AdminActivityChart';
import { roleLabels, useAdminData } from './admin-api';
import type { AdminStats } from './admin-api';

const countFormat = new Intl.NumberFormat('vi-VN');
const snapshotFormat = new Intl.DateTimeFormat('vi-VN', {
  dateStyle: 'short', timeStyle: 'short', timeZone: 'Asia/Ho_Chi_Minh',
});
const panel = 'min-w-0 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6';
const sum = (rows: { count: number }[]) => rows.reduce((total, { count }) => total + count, 0);
const verdictLabels: Record<string, string> = {
  ...codeVerdicts, ACCEPTED: 'Đạt tất cả test case', PARTIAL: 'Đúng một phần', INTERNAL_ERROR: 'Lỗi hệ thống',
};
const verdictColors: Record<string, string> = {
  ACCEPTED: 'bg-emerald-500', PARTIAL: 'bg-sky-500', WRONG_ANSWER: 'bg-rose-500', INTERNAL_ERROR: 'bg-amber-500',
};
const courseColors = {
  DRAFT: 'bg-slate-400', PENDING_REVIEW: 'bg-amber-500', PUBLISHED: 'bg-indigo-500', REJECTED: 'bg-rose-500', ARCHIVED: 'bg-slate-500',
};
const roleColors = { LEARNER: 'bg-indigo-500', INSTRUCTOR: 'bg-teal-500', ADMIN: 'bg-violet-500' };

function MetricCard({ label, value, description, icon: Icon, color }: {
  label: string; value: number; description: string; icon: LucideIcon; color: string;
}) {
  return <div className={panel}>
    <dt className="flex items-center gap-2 text-sm font-semibold text-slate-600 sm:gap-3">
      <span className={`grid size-8 shrink-0 place-items-center rounded-xl sm:size-9 ${color}`}><Icon size={17} aria-hidden="true" /></span>
      {label}
    </dt>
    <dd className="mt-3 text-3xl font-bold tracking-tight text-slate-950 tabular-nums">{countFormat.format(value)}</dd>
    <dd className="mt-1 text-xs font-medium text-slate-500">{description}</dd>
  </div>;
}

type DistributionRow = { label: string; count: number; color: string };

function Distribution({ title, rows, description }: { title: string; rows: DistributionRow[]; description?: string }) {
  const total = sum(rows);
  return <section className={panel} aria-label={title}>
    <h2 className="text-base font-semibold text-slate-950">{title}</h2>
    {description && <p className="mt-1 text-sm text-slate-500">{description}</p>}
    <dl className="mt-4 grid gap-3">
      {rows.map(({ label, count, color }) => <div key={label} className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-2 gap-y-1.5 text-sm">
        <dt className="text-slate-600">{label}</dt>
        <dd className="text-right font-semibold text-slate-900 tabular-nums">{countFormat.format(count)}</dd>
        <dd aria-hidden="true" className="col-span-2 h-1.5 overflow-hidden rounded-full bg-slate-100">
          <div className={`h-full rounded-full ${color}`} style={{ width: `${total ? count * 100 / total : 0}%` }} />
        </dd>
      </div>)}
    </dl>
  </section>;
}

function ReviewLink({ to, title, count, icon: Icon, color }: {
  to: string; title: string; count: number; icon: LucideIcon; color: string;
}) {
  return <Link to={to} className="group flex items-center gap-3 rounded-xl border border-slate-200 p-3 transition-colors hover:border-indigo-200 hover:bg-indigo-50/50 focus-visible:outline focus-visible:outline-offset-2 focus-visible:outline-indigo-600">
    <span className={`grid size-9 shrink-0 place-items-center rounded-lg ${color}`}><Icon size={17} aria-hidden="true" /></span>
    <span className="min-w-0 flex-1 text-sm font-medium leading-5 text-slate-800">{title}</span>
    <span className="shrink-0 text-base font-bold text-slate-950 tabular-nums">{countFormat.format(count)}</span>
    <ArrowUpRight size={16} className="shrink-0 text-slate-400 group-hover:text-indigo-700" aria-hidden="true" />
  </Link>;
}

function GradingQueue({ data }: { data: AdminStats }) {
  const { averageGradingDurationMs, queue } = data;
  return <section className={panel} aria-labelledby="queue-title">
    <h2 id="queue-title" className="text-base font-semibold text-slate-950">Hàng đợi chấm</h2>
    <dl className="mt-4 grid grid-cols-2 gap-2">
      <div className="rounded-xl bg-slate-50 p-3">
        <dt className="text-xs font-medium text-slate-600">Đang chờ</dt>
        <dd className="mt-1 text-xl font-bold text-slate-950 tabular-nums">{countFormat.format(queue.queued)}</dd>
      </div>
      <div className="rounded-xl bg-slate-50 p-3">
        <dt className="text-xs font-medium text-slate-600">Đang chấm</dt>
        <dd className="mt-1 text-xl font-bold text-slate-950 tabular-nums">{countFormat.format(queue.running)}</dd>
      </div>
      <div className="col-span-2 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3 text-sm">
        <dt className="text-slate-600">Thời gian chấm trung bình</dt>
        <dd className="font-semibold text-slate-950 tabular-nums">{averageGradingDurationMs === null
          ? 'Chưa có số liệu' : `${countFormat.format(Math.round(averageGradingDurationMs))} ms`}</dd>
      </div>
    </dl>
  </section>;
}

function DashboardMetrics({ data }: { data: AdminStats }) {
  const published = data.coursesByStatus.find(({ value }) => value === 'PUBLISHED')?.count ?? 0;
  const pending = data.coursesByStatus.find(({ value }) => value === 'PENDING_REVIEW')?.count ?? 0;
  const errors = data.submissionsByVerdict.find(({ value }) => value === 'INTERNAL_ERROR')?.count ?? 0;
  const graded = sum(data.submissionsByVerdict);
  const recentEnrollments = data.activity.reduce((total, point) => total + point.enrollments, 0);
  return <>
    <dl aria-label="Chỉ số toàn hệ thống" className="grid gap-3 min-[360px]:grid-cols-2 xl:grid-cols-4">
      <MetricCard label="Người dùng" value={sum(data.usersByRole)} description={`${countFormat.format(data.activeUsers)} tài khoản hoạt động`}
        icon={Users} color="bg-indigo-50 text-indigo-700" />
      <MetricCard label="Khóa học" value={sum(data.coursesByStatus)} description={`${countFormat.format(published)} khóa đã xuất bản`}
        icon={BookOpen} color="bg-violet-50 text-violet-700" />
      <MetricCard label="Lượt đăng ký khóa học" value={data.enrollments} description={`${countFormat.format(recentEnrollments)} trong 30 ngày qua`}
        icon={ClipboardList} color="bg-teal-50 text-teal-700" />
      <MetricCard label="Bài nộp code" value={data.submissionCount} description={`${countFormat.format(graded)} bài đã có kết quả`}
        icon={CodeXml} color="bg-sky-50 text-sky-700" />
    </dl>
    <div className="grid items-start gap-4 md:grid-cols-[minmax(0,1.6fr)_minmax(15rem,1fr)] xl:grid-cols-[minmax(0,1.85fr)_minmax(18rem,1fr)]">
      <AdminActivityChart activity={data.activity} />
      <div className="grid min-w-0 gap-4">
        <section className={panel} aria-labelledby="triage-title">
          <h2 id="triage-title" className="text-base font-semibold text-slate-950">Cần xử lý</h2>
          <div className="mt-4 grid gap-2">
            <ReviewLink to="/admin/courses" title="Khóa học chờ duyệt" count={pending} icon={ClipboardList} color="bg-indigo-50 text-indigo-700" />
            <ReviewLink to="/admin/submissions" title="Bài nộp lỗi hệ thống" count={errors} icon={CircleAlert} color="bg-amber-50 text-amber-800" />
          </div>
        </section>
        <GradingQueue data={data} />
      </div>
    </div>
    <div className="grid items-start gap-4 md:grid-cols-[minmax(0,1.6fr)_minmax(15rem,1fr)] xl:grid-cols-[minmax(0,1.85fr)_minmax(18rem,1fr)]">
      <Distribution title="Kết quả chấm bài" description={`${countFormat.format(graded)} bài nộp đã có kết quả`}
        rows={data.submissionsByVerdict.map(({ value, count }) => ({
          label: verdictLabels[value] ?? value, count, color: verdictColors[value] ?? 'bg-slate-400',
        }))} />
      <div className="grid min-w-0 gap-4">
        <Distribution title="Khóa học theo trạng thái" rows={data.coursesByStatus.map(({ value, count }) => ({
          label: courseStatusLabels[value], count, color: courseColors[value],
        }))} />
        <Distribution title="Người dùng theo vai trò" rows={data.usersByRole.map(({ value, count }) => ({
          label: roleLabels[value], count, color: roleColors[value],
        }))} />
      </div>
    </div>
  </>;
}

export function AdminOverview() {
  const { data, error, loading, refresh } = useAdminData<AdminStats>('/stats', { keepData: true });
  return <section className="space-y-5">
    <header className="flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 className="text-3xl font-bold tracking-tight text-slate-950 sm:text-4xl">Tổng quan hệ thống</h1>
        {data && <p className="mt-1.5 text-sm text-slate-600">
          Cập nhật <time dateTime={data.updatedAt}>{snapshotFormat.format(new Date(data.updatedAt))}</time>
        </p>}
      </div>
      <button type="button" onClick={refresh} disabled={loading}
        className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm font-semibold text-slate-700 shadow-sm hover:bg-slate-100 focus-visible:outline focus-visible:outline-offset-2 focus-visible:outline-indigo-600 disabled:opacity-60">
        <RefreshCw size={15} aria-hidden="true" className={data && loading ? 'motion-safe:animate-spin' : undefined} />
        {data && loading ? 'Đang cập nhật…' : 'Cập nhật số liệu'}
      </button>
    </header>
    {error && <ErrorNotice message={error} />}
    {data ? <DashboardMetrics data={data} /> : loading && <DashboardSkeleton label="Đang tải số liệu hệ thống"
      metricsClassName="min-[360px]:grid-cols-2 xl:grid-cols-4" />}
  </section>;
}
