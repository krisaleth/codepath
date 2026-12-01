import { useEffect, useRef, useState } from 'react';
import { apiErrorMessage, apiFetch } from '../../api/client';
import { LessonVideo } from '../../components/common/LessonVideo';
import { containedVideo } from '../../components/common/VideoFrame';
import type { LearningLesson, LearningProgress, VideoProgress } from './learning-api';

type WatchedPayload = {
  revision: string; watchToken: string; durationMs: number; positionMs: number; ranges: { startMs: number; endMs: number }[];
};

export function WatchedLessonVideo({ lesson, courseId, completed, fitContainer, onProgress }: {
  lesson: Extract<LearningLesson, { type: 'VIDEO' }>; courseId: string; completed?: boolean; fitContainer?: boolean;
  onProgress: (progress: LearningProgress) => void;
}) {
  const [percent, setPercent] = useState(lesson.videoProgress?.percent ?? 0);
  const [error, setError] = useState('');
  const active = useRef(false);
  const latest = useRef<WatchedPayload>();
  const saving = useRef(false);
  const sent = useRef('');
  const lastAttempt = useRef(0);
  useEffect(() => {
    active.current = true;
    return () => { active.current = false; };
  }, []);

  function save() {
    if (!latest.current || saving.current) return;
    const body = JSON.stringify(latest.current);
    latest.current = undefined;
    if (body === sent.current) return;
    saving.current = true;
    sent.current = body;
    lastAttempt.current = Date.now();
    void apiFetch<{ data: { video: VideoProgress; progress: LearningProgress } }>(
      `/learning/courses/${courseId}/lessons/${lesson.id}/video-progress`,
      { method: 'PUT', body, keepalive: true },
    ).then(({ data }) => {
      if (!active.current) return;
      setError('');
      setPercent(data.video.percent);
      onProgress(data.progress);
    }).catch((cause: unknown) => {
      sent.current = '';
      if (active.current) setError(apiErrorMessage(cause));
    }).finally(() => {
      saving.current = false;
      save();
    });
  }

  function record(video: HTMLVideoElement, flush: boolean) {
    if (completed || !lesson.watchToken || (!flush && Date.now() - lastAttempt.current < 8000)) return;
    const duration = Number.isFinite(video.duration) ? video.duration : video.ended ? video.currentTime : 0;
    const durationMs = Math.round(duration * 1000);
    if (durationMs <= 0 || !video.played.length) return;
    const ranges: WatchedPayload['ranges'] = [];
    for (let index = 0; index < video.played.length; index++) {
      const startMs = Math.round(video.played.start(index) * 1000);
      const endMs = Math.min(durationMs, Math.round(video.played.end(index) * 1000));
      if (endMs > startMs) ranges.push({ startMs, endMs });
    }
    if (!ranges.length) return;
    if (ranges.length > 512) ranges.sort((a, b) => (b.endMs - b.startMs) - (a.endMs - a.startMs));
    const positionMs = Math.max(0, Math.min(durationMs, Math.round(video.currentTime * 1000)));
    latest.current = { revision: lesson.revision, watchToken: lesson.watchToken, durationMs, positionMs, ranges: ranges.slice(0, 512) };
    save();
  }

  return <div className={fitContainer ? `${containedVideo} gap-1.5` : 'space-y-2'}>
    <LessonVideo courseId={courseId} lessonId={lesson.id} {...lesson} lockSeeking fitContainer={fitContainer}
      startAt={(lesson.videoProgress?.positionMs ?? 0) / 1000} onPlayback={record} />
    {!completed && <p className={`${fitContainer ? 'text-xs' : 'text-sm'} shrink-0 text-gray-600`}>Đã xem {percent}% · Cần xem 90% để hoàn thành</p>}
    {error && <p role="alert" className="shrink-0 text-sm text-red-700">Lưu tiến độ video chưa thành công. {error}</p>}
  </div>;
}
