import type { Ref, VideoHTMLAttributes } from 'react';
import { Container, FullscreenButton, MuteButton, PlayButton, Time, VolumeSlider } from '@videojs/react';
import { Video, VideoPlayer, usePlayer } from '@videojs/react/video';
import { Maximize, Minimize, Pause, Play, RotateCcw, Volume2, VolumeX } from 'lucide-react';
import { videoControls, videoControlsRow, videoFrame, videoPicture, videoProgressTrack } from './VideoFrame';

const focusClass = 'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-300';
const buttonClass = `inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-md hover:bg-white/15 disabled:opacity-50 ${focusClass}`;

function PlaybackProgress() {
  const percent = usePlayer(({ currentTime, duration }) => duration > 0
    ? Math.max(0, Math.min(100, Math.round(currentTime / duration * 100))) : 0);

  return <progress aria-label="Tiến độ phát video" value={percent} max={100}
    className={`${videoProgressTrack} appearance-none [&::-moz-progress-bar]:bg-indigo-300 [&::-webkit-progress-bar]:bg-gray-700 [&::-webkit-progress-value]:bg-indigo-300`} />;
}

export default function LessonVideoPlayer({ title, src, mediaProps, mediaRef, fitContainer, onPlayRequest }: {
  title: string;
  src?: string;
  mediaProps: VideoHTMLAttributes<HTMLVideoElement>;
  mediaRef?: Ref<HTMLVideoElement>;
  fitContainer?: boolean;
  onPlayRequest: () => void;
}) {
  return <VideoPlayer title={title}>
    <Container className={`${videoFrame(fitContainer)} [&:fullscreen]:max-h-none [&:fullscreen]:rounded-none [&:fullscreen>video]:min-h-0 [&:fullscreen>video]:max-h-none [&:fullscreen>video]:flex-1`}>
      <Video {...mediaProps} ref={mediaRef} src={src} preload="none" playsInline fallback={null}
        className={videoPicture(fitContainer)} />
      <div role="group" aria-label="Điều khiển video" className={videoControls(fitContainer)}>
        <PlaybackProgress />
        <div className={videoControlsRow}>
          <PlayButton className={buttonClass} onClickCapture={onPlayRequest}
            label={({ ended, paused }) => ended ? 'Phát lại' : paused ? 'Phát' : 'Tạm dừng'}
            render={(props, { ended, paused }) => {
              const Icon = ended ? RotateCcw : paused ? Play : Pause;
              return <button {...props}><Icon size={19} aria-hidden="true" /></button>;
            }} />
          <span className="mr-auto whitespace-nowrap text-sm tabular-nums text-gray-200">
            <Time.Value type="current" /> <span className="text-gray-400">/</span> <Time.Value type="duration" />
          </span>
          <MuteButton className={buttonClass} label={({ muted }) => muted ? 'Bật tiếng' : 'Tắt tiếng'}
            render={(props, { muted }) => {
              const Icon = muted ? VolumeX : Volume2;
              return <button {...props}><Icon size={19} aria-hidden="true" /></button>;
            }} />
          <VolumeSlider.Root label="Âm lượng" thumbAlignment="edge"
            className={`relative flex h-11 w-12 cursor-pointer touch-none items-center rounded-md sm:w-20 data-[hidden]:hidden ${fitContainer ? 'max-[359px]:w-8' : ''} ${focusClass}`}>
            <VolumeSlider.Track className="relative h-1 w-full rounded-full bg-gray-600">
              <VolumeSlider.Fill className="absolute inset-y-0 left-0 w-[var(--media-slider-fill)] rounded-full bg-gray-200" />
            </VolumeSlider.Track>
            <VolumeSlider.Thumb className="absolute left-[var(--media-slider-fill)] h-3 w-3 -translate-x-1/2 rounded-full bg-white" />
          </VolumeSlider.Root>
          <FullscreenButton className={`${buttonClass} data-[hidden]:hidden`}
            label={({ fullscreen }) => fullscreen ? 'Thoát toàn màn hình' : 'Toàn màn hình'}
            render={(props, { fullscreen }) => {
              const Icon = fullscreen ? Minimize : Maximize;
              return <button {...props}><Icon size={19} aria-hidden="true" /></button>;
            }} />
        </div>
      </div>
    </Container>
  </VideoPlayer>;
}
