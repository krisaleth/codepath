import type { ReactNode } from 'react';

export function Skeleton({ className }: { className: string }) {
  return <span aria-hidden="true" className={`block rounded-md bg-[var(--skeleton-fill,#e2e8f0)] motion-safe:animate-pulse ${className}`} />;
}

export function SkeletonRegion({ label, className, children }: {
  label: string;
  className?: string;
  children: ReactNode;
}) {
  return <div className={className}>
    <span className="sr-only" role="status">{label}</span>
    {children}
  </div>;
}

export function RowsSkeleton({ label, count = 3, className = '' }: { label: string; count?: number; className?: string }) {
  return <SkeletonRegion label={label} className={`divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-200 bg-white ${className}`}>
    {Array.from({ length: count }, (_, index) => <div key={index} className="flex items-center justify-between gap-4 px-4 py-3">
      <div className="min-w-0 flex-1 space-y-2">
        <Skeleton className="h-4 w-3/4 max-w-72" />
        <Skeleton className="h-3 w-1/2 max-w-40" />
      </div>
      <Skeleton className="h-7 w-16 shrink-0 sm:w-24" />
    </div>)}
  </SkeletonRegion>;
}

export function DashboardSkeleton({ label, className, metricsClassName = 'grid-cols-2 lg:grid-cols-4' }: {
  label: string;
  className?: string;
  metricsClassName?: string;
}) {
  return <SkeletonRegion label={label} className={className}>
    <div className={`mb-4 grid gap-3 ${metricsClassName}`}>
      {[0, 1, 2, 3].map((index) => <div key={index} className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4">
        <div className="flex items-center gap-2">
          <Skeleton className="size-8 shrink-0 rounded-xl" />
          <Skeleton className="h-3 w-1/2" />
        </div>
        <Skeleton className="h-6 w-10" />
        <Skeleton className="h-3 w-2/3" />
      </div>)}
    </div>
    <div className="grid min-w-0 items-start gap-4 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
      <div className="min-h-44 space-y-4 rounded-2xl border border-slate-200 bg-white p-4">
        <Skeleton className="h-5 w-2/5" />
        <Skeleton className="h-16 w-full" />
        <Skeleton className="h-3 w-2/3" />
      </div>
      <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-4">
        <Skeleton className="h-5 w-1/2" />
        <Skeleton className="h-9 w-full" />
        <Skeleton className="h-9 w-full" />
      </div>
    </div>
  </SkeletonRegion>;
}

export function DetailSkeleton({ label, className = '' }: { label: string; className?: string }) {
  return <SkeletonRegion label={label} className={`space-y-4 rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 ${className}`}>
    <Skeleton className="h-7 w-2/5" />
    <div className="space-y-2">
      <Skeleton className="h-3 w-3/4" />
      <Skeleton className="h-3 w-full" />
      <Skeleton className="h-3 w-2/3" />
    </div>
    <Skeleton className="h-9 w-28" />
  </SkeletonRegion>;
}

export function EditorSkeleton({ height }: { height: number | string }) {
  return <div className="w-full overflow-hidden rounded-lg bg-[#1e1e1e] px-4 py-3 [--skeleton-fill:#3a3c41]" style={{ height }}>
    <SkeletonRegion label="Đang tải trình soạn mã" className="space-y-2.5">
      {['w-2/5', 'w-1/2', 'w-1/3', 'w-3/5', 'w-1/4'].map((width) => <div key={width} className="flex items-center gap-3">
        <Skeleton className="h-3 w-3" />
        <Skeleton className={`h-3 ${width}`} />
      </div>)}
    </SkeletonRegion>
  </div>;
}

export function TextEditorSkeleton() {
  return <SkeletonRegion label="Đang tải trình soạn thảo" className="overflow-hidden rounded-lg border border-slate-200 bg-white">
    <div className="flex items-center gap-2 border-b border-slate-200 bg-slate-50 p-2">
      {[0, 1, 2, 3, 4].map((index) => <Skeleton key={index} className="size-7" />)}
    </div>
    <div className="min-h-64 space-y-3 p-4">
      <Skeleton className="h-5 w-2/5" />
      <Skeleton className="h-3 w-full" />
      <Skeleton className="h-3 w-3/4" />
    </div>
  </SkeletonRegion>;
}
