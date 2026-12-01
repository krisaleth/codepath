import { useLayoutEffect, useRef, useState } from 'react';
import type { VideoHTMLAttributes } from 'react';
import Hls from 'hls.js';
import LessonVideoPlayer from './LessonVideoPlayer';

const hlsType = 'application/vnd.apple.mpegurl';

export default function LessonVideoHls({ src, title, lockSeeking, startAt, mediaProps, fitContainer, onPlayRequest, onPlaybackError }: {
  src: string;
  title: string;
  lockSeeking: boolean;
  startAt: number;
  mediaProps: VideoHTMLAttributes<HTMLVideoElement>;
  fitContainer?: boolean;
  onPlayRequest: () => void;
  onPlaybackError: () => void;
}) {
  const media = useRef<HTMLVideoElement>(null);
  const initialTime = useRef(startAt);
  const reportError = useRef(onPlaybackError);
  reportError.current = onPlaybackError;
  const [nativeHls] = useState(() => !Hls.isSupported() && Boolean(document.createElement('video').canPlayType(hlsType)));

  useLayoutEffect(() => {
    const video = media.current;
    if (nativeHls || !video) return;
    if (!Hls.isSupported()) {
      reportError.current();
      return;
    }

    const hls = new Hls({ startPosition: initialTime.current, maxBufferLength: 15, maxMaxBufferLength: 20, backBufferLength: 30 });
    const load = () => hls.loadSource(src);
    hls.on(Hls.Events.ERROR, (_event, data) => {
      if (data.fatal) {
        hls.stopLoad();
        reportError.current();
      }
    });
    hls.attachMedia(video);
    video.addEventListener('play', load, { once: true });
    return () => {
      video.removeEventListener('play', load);
      hls.destroy();
    };
  }, [nativeHls, src]);

  const nativeSource = nativeHls ? src : undefined;
  return lockSeeking
    ? <LessonVideoPlayer title={title} src={nativeSource} mediaProps={mediaProps} mediaRef={media} fitContainer={fitContainer} onPlayRequest={onPlayRequest} />
    : <video {...mediaProps} ref={media} src={nativeSource} preload="none" controls playsInline />;
}
