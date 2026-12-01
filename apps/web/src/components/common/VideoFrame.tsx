import { Skeleton, SkeletonRegion } from './Skeleton';

export const containedVideo = 'mx-auto flex min-h-0 w-full max-w-4xl flex-1 flex-col';

export function videoFrame(fitContainer?: boolean) {
  return `flex w-full flex-col overflow-hidden rounded-lg bg-black ${fitContainer ? 'max-h-full' : ''}`;
}

export function videoPicture(fitContainer?: boolean) {
  return `block aspect-video min-h-0 w-full object-contain ${fitContainer ? 'flex-auto' : 'max-h-[32rem]'}`;
}

export function videoControls(fitContainer?: boolean) {
  return `shrink-0 border-t border-white/10 bg-gray-900 px-2 pb-1 pt-2 text-white sm:px-3 ${fitContainer ? 'max-[359px]:px-1' : ''}`;
}

export const videoControlsRow = 'mt-1 flex min-h-11 flex-wrap items-center gap-x-1 sm:gap-x-2';
export const videoProgressTrack = 'block h-1.5 w-full overflow-hidden rounded-full bg-gray-700';

export function VideoSkeleton({ fitContainer }: { fitContainer?: boolean }) {
  return <SkeletonRegion label="Đang tải video" className={`${videoFrame(fitContainer)} min-h-0 [--skeleton-fill:#334155]`}>
    <div className={`${videoPicture(fitContainer)} relative`}>
      <div className="absolute inset-0 grid place-items-center"><Skeleton className="size-10 rounded-full" /></div>
    </div>
    <div className={videoControls(fitContainer)}>
      <div className={videoProgressTrack}><Skeleton className="h-full w-full" /></div>
      <div className={videoControlsRow}>
        <div className="grid size-11 shrink-0 place-items-center"><Skeleton className="size-5" /></div>
        <Skeleton className="mr-auto h-4 w-14" />
        <div className="grid size-11 shrink-0 place-items-center"><Skeleton className="size-5" /></div>
        <Skeleton className={`h-1 w-12 rounded-full sm:w-20 ${fitContainer ? 'max-[359px]:w-8' : ''}`} />
        <div className="grid size-11 shrink-0 place-items-center"><Skeleton className="size-5" /></div>
      </div>
    </div>
  </SkeletonRegion>;
}
