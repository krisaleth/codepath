import type { LearningProgress } from './learning-api';

export function ProgressMeter({ progress }: { progress: LearningProgress }) {
  return <div className="space-y-2">
    <div className="flex items-center justify-between gap-3 text-sm">
      <span className="text-gray-700">{progress.completed}/{progress.total} mục đã hoàn thành</span>
      <span className="font-semibold text-brand-700">{progress.percent}%</span>
    </div>
    <div role="progressbar" aria-label="Tiến độ khóa học" aria-valuemin={0} aria-valuemax={100} aria-valuenow={progress.percent}
      className="h-2 overflow-hidden rounded-full bg-brand-100">
      <div className="h-full rounded-full bg-brand-600 transition-[width]" style={{ width: `${progress.percent}%` }} />
    </div>
  </div>;
}
