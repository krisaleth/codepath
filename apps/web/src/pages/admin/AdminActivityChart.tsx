import { useState } from 'react';
import type { AdminActivity } from './admin-api';

const periods = [7, 14, 30] as const;
const series = [
  { key: 'submissions', label: 'Bài nộp', unit: 'bài nộp', color: 'bg-indigo-700', muted: 'bg-indigo-400' },
  { key: 'enrollments', label: 'Đăng ký khóa học', unit: 'lượt đăng ký', color: 'bg-teal-700', muted: 'bg-teal-500' },
] as const;
const numberFormat = new Intl.NumberFormat('vi-VN');

const dayLabel = (date: string) => `${date.slice(8)}/${date.slice(5, 7)}`;

export function AdminActivityChart({ activity }: { activity: AdminActivity[] }) {
  const [period, setPeriod] = useState<(typeof periods)[number]>(30);
  const [metric, setMetric] = useState<(typeof series)[number]['key']>('submissions');
  const [focusedDate, setFocusedDate] = useState<string>();
  const points = activity.slice(-period);
  const selected = series.find(({ key }) => key === metric)!;
  const focused = points.find(({ date }) => date === focusedDate);
  const total = points.reduce((sum, item) => sum + item[metric], 0);
  const interval = Math.max(1, Math.ceil(Math.max(0, ...points.map((item) => item[metric])) / 4));
  const ceiling = interval * 4;
  const step = period === 30 ? 5 : period === 14 ? 3 : 1;
  const columns = { gridTemplateColumns: `repeat(${points.length}, minmax(0, 1fr))` };

  return <section className="min-w-0 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6" aria-labelledby="activity-title">
    <div className="flex flex-wrap items-start justify-between gap-4">
      <div>
        <h2 id="activity-title" className="text-base font-semibold text-slate-950">Hoạt động học tập</h2>
        <p className="mt-1 text-sm text-slate-500">Theo ngày · Giờ Việt Nam</p>
      </div>
      <label className="flex items-center gap-2 text-sm font-medium text-slate-600">
        <span className="sr-only">Khoảng thời gian</span>
        <select className="max-w-full rounded-lg border border-slate-200 bg-white py-2 pl-3 pr-8 text-sm text-slate-800 shadow-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-200"
          value={period} onChange={(event) => {
            setPeriod(Number(event.target.value) as (typeof periods)[number]);
            setFocusedDate(undefined);
          }}>
          {periods.map((days) => <option key={days} value={days}>{days} ngày gần đây</option>)}
        </select>
      </label>
    </div>
    <div className="mb-6 mt-5 flex flex-wrap items-center justify-between gap-3">
      <div className="flex items-baseline gap-2">
        <span className="text-3xl font-bold tracking-tight text-slate-950 tabular-nums">{numberFormat.format(total)}</span>
        <span className="text-sm text-slate-600">{selected.unit}</span>
      </div>
      <div aria-label="Chỉ số hoạt động" role="group" className="inline-flex gap-1 rounded-lg bg-slate-100 p-1">
        {series.map(({ key, label }) => <button key={key} type="button" aria-pressed={metric === key}
          className={`rounded-md px-3 py-1.5 text-xs font-semibold outline-offset-2 focus-visible:outline focus-visible:outline-indigo-600 ${metric === key ? 'bg-white text-slate-950 shadow-sm' : 'text-slate-600 hover:text-slate-950'}`}
          onClick={() => { setMetric(key); setFocusedDate(undefined); }}>{label}</button>)}
      </div>
    </div>
    <div className="ml-9">
      <div className="relative h-44 sm:h-48">
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 flex flex-col justify-between">
          {[4, 3, 2, 1, 0].map((tick) => <div key={tick} className="relative border-t border-slate-100">
            <span className="absolute right-full mr-2 -translate-y-1/2 text-[10px] text-slate-500 tabular-nums">{numberFormat.format(tick * interval)}</span>
          </div>)}
        </div>
        <div className="relative grid h-full gap-0.5 sm:gap-1" style={columns} role="group" aria-label={`${selected.label} theo ngày`}>
          {points.map((point) => <button key={point.date} type="button"
            aria-label={`${dayLabel(point.date)} · ${numberFormat.format(point[metric])} ${selected.unit}`}
            title={`${dayLabel(point.date)} · ${numberFormat.format(point[metric])} ${selected.unit}`}
            className="flex min-w-0 items-end justify-center rounded-sm outline-offset-1 hover:bg-slate-50 focus-visible:outline focus-visible:outline-indigo-600"
            onFocus={() => setFocusedDate(point.date)} onMouseEnter={() => setFocusedDate(point.date)} onClick={() => setFocusedDate(point.date)}>
            <span className={`w-full max-w-8 rounded-t-sm transition-colors sm:rounded-t-md ${focusedDate === point.date ? selected.color : selected.muted}`}
              style={{ height: `${point[metric] * 100 / ceiling}%` }} />
          </button>)}
        </div>
      </div>
      <div aria-hidden="true" className="relative mt-2 grid h-4 text-[10px] text-slate-500 tabular-nums" style={columns}>
        {points.map((point, index) => <span key={point.date} className="relative">
          {(index === 0 || index === points.length - 1 || (index % step === 0 && index < points.length - step / 2))
            && <span className={`absolute whitespace-nowrap ${index === 0 ? 'left-0' : index === points.length - 1 ? 'right-0' : 'left-1/2 -translate-x-1/2'}`}>{dayLabel(point.date)}</span>}
        </span>)}
      </div>
    </div>
    <p className="mt-3 min-h-5 text-xs font-medium text-slate-600">
      {focused ? `${dayLabel(focused.date)} · ${numberFormat.format(focused[metric])} ${selected.unit}`
        : total === 0 ? 'Chưa có hoạt động trong khoảng thời gian này.' : `${dayLabel(points[0].date)} – ${dayLabel(points.at(-1)!.date)}`}
    </p>
  </section>;
}
