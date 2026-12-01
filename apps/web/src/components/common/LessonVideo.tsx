import { lazy, Suspense, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { VideoHTMLAttributes } from 'react';
import { ExternalLink } from 'lucide-react';
import { apiFetch } from '../../api/client';
import { containedVideo, VideoSkeleton } from './VideoFrame';

export type VideoAsset = { id: string; name: string };

type PlaybackTracking = { startAt?: number; onPlayback?: (video: HTMLVideoElement, flush: boolean) => void };
type VideoOptions = PlaybackTracking & { lockSeeking?: boolean; fitContainer?: boolean };
type PlaybackSource = { url: string; expiresAt: number; contentType: string };

const LessonVideoPlayer = lazy(() => import('./LessonVideoPlayer'));
const LessonVideoHls = lazy(() => import('./LessonVideoHls'));

function PrivateVideo({ endpoint, title, startAt = 0, onPlayback, lockSeeking = false, fitContainer = false }: VideoOptions & { endpoint: string; title: string }) {
  const [playback, setPlayback] = useState<PlaybackSource>();
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [original, setOriginal] = useState(false);
  const player = useRef<HTMLVideoElement | null>(null);
  const resumeAt = useRef(startAt);
  const acceptedTime = useRef(startAt);
  const audio = useRef({ muted: false, volume: 1 });
  const recordPlayback = useRef(onPlayback);
  recordPlayback.current = onPlayback;

  useEffect(() => {
    const controller = new AbortController();
    const url = original ? `${endpoint}${endpoint.includes('?') ? '&' : '?'}format=original` : endpoint;
    void apiFetch<{ data: PlaybackSource }>(url, { signal: controller.signal })
      .then(({ data }) => { if (!controller.signal.aborted) setPlayback(data); })
      .catch(() => { if (!controller.signal.aborted) setError(true); });
    return () => controller.abort();
  }, [endpoint, attempt, original]);

  useLayoutEffect(() => {
    const flush = () => {
      const video = player.current;
      if (video && (!lockSeeking || !video.seeking)) recordPlayback.current?.(video, true);
    };
    window.addEventListener('pagehide', flush);
    return () => {
      window.removeEventListener('pagehide', flush);
      flush();
    };
  }, [lockSeeking]);

  function reportPlayback(video: HTMLVideoElement, flush: boolean) {
    if (player.current !== video) return;
    if (lockSeeking) {
      if (video.seeking) return;
      acceptedTime.current = video.currentTime;
    }
    recordPlayback.current?.(video, flush);
  }

  function reload() {
    const video = player.current;
    if (video) {
      reportPlayback(video, true);
      resumeAt.current = lockSeeking ? acceptedTime.current : video.currentTime;
      player.current = null;
    }
    setPlayback(undefined);
    setError(false);
    setAttempt((value) => value + 1);
  }

  function onPlayRequest() {
    const video = player.current;
    // Permit the player's replay from zero once the previous playback has finished.
    if (video && acceptedTime.current >= video.duration) acceptedTime.current = 0;
  }

  function onPlaybackError() {
    if (playback && Date.now() >= playback.expiresAt - 5000) reload();
    else if (playback?.contentType === 'application/vnd.apple.mpegurl' && !original) {
      setOriginal(true);
      reload();
    }
    else setError(true);
  }

  const mediaProps: VideoHTMLAttributes<HTMLVideoElement> = {
    'aria-label': title,
    className: 'block max-h-[32rem] w-full object-contain',
    disablePictureInPicture: lockSeeking,
    disableRemotePlayback: lockSeeking,
    onLoadedMetadata(event) {
      const video = event.currentTarget;
      player.current = video;
      acceptedTime.current = Number.isFinite(video.duration) ? Math.min(resumeAt.current, video.duration) : resumeAt.current;
      if (acceptedTime.current > 0) video.currentTime = acceptedTime.current;
      if (lockSeeking) {
        video.volume = audio.current.volume;
        video.muted = audio.current.muted;
      }
    },
    onSeeking(event) {
      if (!lockSeeking) return;
      const video = event.currentTarget;
      if (Number.isFinite(video.duration)) acceptedTime.current = Math.min(acceptedTime.current, video.duration);
      if (Math.abs(video.currentTime - acceptedTime.current) >= 0.001) video.currentTime = acceptedTime.current;
    },
    onVolumeChange(event) {
      const video = event.currentTarget;
      if (lockSeeking && player.current === video) audio.current = { muted: video.muted, volume: video.volume };
    },
    onTimeUpdate: (event) => reportPlayback(event.currentTarget, false),
    onPause: (event) => reportPlayback(event.currentTarget, true),
    onEnded: (event) => reportPlayback(event.currentTarget, true),
    onError: onPlaybackError,
  };

  return <div className={fitContainer ? `${containedVideo} justify-center gap-1` : 'space-y-2'}>
    {playback && <Suspense fallback={<VideoSkeleton fitContainer={fitContainer} />}>
      {playback.contentType === 'application/vnd.apple.mpegurl'
        ? <LessonVideoHls src={playback.url} title={title} lockSeeking={lockSeeking} startAt={resumeAt.current}
            mediaProps={mediaProps} fitContainer={fitContainer} onPlayRequest={onPlayRequest} onPlaybackError={onPlaybackError} />
        : lockSeeking
          ? <LessonVideoPlayer title={title} src={playback.url} mediaProps={mediaProps} fitContainer={fitContainer} onPlayRequest={onPlayRequest} />
          : <video {...mediaProps} src={playback.url} preload="none" controls playsInline />}
    </Suspense>}
    {!playback && !error && <VideoSkeleton fitContainer={fitContainer} />}
    {error && <div className="flex shrink-0 flex-wrap items-center gap-2 text-sm text-gray-600">
      <p role="alert">Không phát được video.</p>
      <button type="button" className="font-semibold text-brand-700 underline" onClick={reload}>Tải lại video</button>
    </div>}
  </div>;
}

export function LessonVideo({ courseId, lessonId, videoAsset, videoUrl, startAt, onPlayback, lockSeeking, fitContainer }: VideoOptions & {
  courseId: string; lessonId?: string; videoAsset?: VideoAsset; videoUrl?: string;
}) {
  if (videoAsset) {
    const endpoint = `/courses/${courseId}/lesson-videos/${videoAsset.id}/playback${lessonId ? `?lessonId=${encodeURIComponent(lessonId)}` : ''}`;
    return <PrivateVideo key={endpoint} endpoint={endpoint} title={videoAsset.name} startAt={startAt} onPlayback={onPlayback}
      lockSeeking={lockSeeking} fitContainer={fitContainer} />;
  }
  if (!videoUrl || !/^https?:\/\//i.test(videoUrl)) return <p className="text-sm text-gray-600">Chưa có tệp video.</p>;

  return <a href={videoUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-2 rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50">
    Mở video <ExternalLink size={16} aria-hidden="true" />
  </a>;
}
