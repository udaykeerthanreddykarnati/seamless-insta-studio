import { useEffect, useState } from 'react';
import { Pause, Play, Volume2, VolumeX } from 'lucide-react';
import type { CanvasFrame, MediaAsset, VideoSettings } from '@shared/types';
import { defaultVideoSettings } from '@shared/cropMath';

export const VIDEO_PREVIEW_EVENT = 'seamless:video-preview';
export const VIDEO_STATE_EVENT = 'seamless:video-state';

export type VideoPreviewEventDetail =
  | { frameId: string; action: 'play' | 'pause' | 'toggle-play' }
  | { frameId: string; action: 'seek'; time: number };

export interface VideoStateEventDetail {
  frameId: string;
  playing: boolean;
  currentTime: number;
}

export function dispatchVideoPreview(detail: VideoPreviewEventDetail): void {
  window.dispatchEvent(new CustomEvent<VideoPreviewEventDetail>(VIDEO_PREVIEW_EVENT, { detail }));
}

export function formatTimeShort(seconds: number): string {
  const safe = Math.max(0, Number.isFinite(seconds) ? seconds : 0);
  const mins = Math.floor(safe / 60);
  const secs = Math.floor(safe % 60);
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

export function formatTimePrecise(seconds: number): string {
  const safe = Math.max(0, Number.isFinite(seconds) ? seconds : 0);
  return `${safe.toFixed(1)}s`;
}

const MIN_CLIP_DURATION = 0.5;
const MAX_CLIP_DURATION = 60;
const SPEED_OPTIONS = [1, 1.5, 2, 0.5];

interface VideoControlsProps {
  frame: CanvasFrame;
  media: MediaAsset;
  onUpdateFrame: (id: string, patch: Partial<CanvasFrame>, recordHistory?: boolean) => void;
  onCommitHistory: () => void;
}

export function VideoControls({
  frame,
  media,
  onUpdateFrame,
  onCommitHistory,
}: VideoControlsProps) {
  const rawDuration =
    Number.isFinite(media.duration) && (media.duration as number) > 0
      ? (media.duration as number)
      : 5;
  const maxDuration = Math.max(MIN_CLIP_DURATION, rawDuration);
  const settings: VideoSettings = frame.video ?? defaultVideoSettings(rawDuration);

  const speed = Math.max(0.5, Math.min(2, settings.speed ?? 1));
  const trimStart = Math.max(0, Math.min(settings.trimStart, maxDuration - MIN_CLIP_DURATION));
  const trimEnd = Math.max(
    trimStart + MIN_CLIP_DURATION,
    Math.min(settings.trimEnd, Math.min(maxDuration, trimStart + MAX_CLIP_DURATION)),
  );
  const clipDuration = Math.max(MIN_CLIP_DURATION, (trimEnd - trimStart) / speed);
  const coverTime = Math.max(trimStart, Math.min(trimEnd, settings.coverTime ?? trimStart));

  const [isPlaying, setIsPlaying] = useState(false);
  const [playheadTime, setPlayheadTime] = useState(coverTime);

  useEffect(() => {
    setIsPlaying(false);
    setPlayheadTime(coverTime);
    // Reset local playing UI when switching frames.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [frame.id]);

  useEffect(() => {
    const handleState = (e: Event) => {
      const detail = (e as CustomEvent<VideoStateEventDetail>).detail;
      if (!detail || detail.frameId !== frame.id) return;
      setIsPlaying(detail.playing);
      setPlayheadTime(detail.currentTime);
    };
    window.addEventListener(VIDEO_STATE_EVENT, handleState);
    return () => window.removeEventListener(VIDEO_STATE_EVENT, handleState);
  }, [frame.id]);

  const updateVideo = (patch: Partial<VideoSettings>, recordHistory = false) => {
    onUpdateFrame(
      frame.id,
      {
        video: {
          ...settings,
          trimStart,
          trimEnd,
          coverTime,
          ...patch,
        },
      },
      recordHistory,
    );
  };

  const handleTrimStartChange = (nextRaw: number) => {
    let nextStart = Math.max(0, Math.min(nextRaw, trimEnd - MIN_CLIP_DURATION));
    let nextEnd = trimEnd;
    if (nextEnd - nextStart > MAX_CLIP_DURATION) {
      nextEnd = nextStart + MAX_CLIP_DURATION;
    }
    const nextCover = Math.max(nextStart, Math.min(nextEnd, coverTime));
    updateVideo({ trimStart: nextStart, trimEnd: nextEnd, coverTime: nextCover }, false);
    dispatchVideoPreview({ frameId: frame.id, action: 'seek', time: nextStart });
  };

  const handleTrimEndChange = (nextRaw: number) => {
    let nextEnd = Math.max(trimStart + MIN_CLIP_DURATION, Math.min(nextRaw, maxDuration));
    let nextStart = trimStart;
    if (nextEnd - nextStart > MAX_CLIP_DURATION) {
      nextStart = nextEnd - MAX_CLIP_DURATION;
    }
    const nextCover = Math.max(nextStart, Math.min(nextEnd, coverTime));
    updateVideo({ trimStart: nextStart, trimEnd: nextEnd, coverTime: nextCover }, false);
    dispatchVideoPreview({ frameId: frame.id, action: 'seek', time: nextEnd });
  };

  const handleCoverChange = (nextRaw: number) => {
    const nextCover = Math.max(trimStart, Math.min(trimEnd, nextRaw));
    updateVideo({ coverTime: nextCover }, false);
    setPlayheadTime(nextCover);
    dispatchVideoPreview({ frameId: frame.id, action: 'pause' });
    dispatchVideoPreview({ frameId: frame.id, action: 'seek', time: nextCover });
  };

  const startPct = (trimStart / maxDuration) * 100;
  const endPct = (trimEnd / maxDuration) * 100;
  const markerPct = (Math.max(0, Math.min(maxDuration, isPlaying ? playheadTime : coverTime)) / maxDuration) * 100;

  const cycleSpeed = () => {
    const idx = SPEED_OPTIONS.findIndex((opt) => Math.abs(opt - speed) < 0.01);
    const nextSpeed = SPEED_OPTIONS[(idx + 1) % SPEED_OPTIONS.length];
    updateVideo({ speed: nextSpeed }, true);
  };

  return (
    <div className="flex shrink-0 items-center gap-1.5" role="group" aria-label="Video controls">
      <button
        type="button"
        onClick={() => dispatchVideoPreview({ frameId: frame.id, action: 'toggle-play' })}
        aria-pressed={isPlaying}
        aria-label={isPlaying ? 'Pause video preview' : 'Play video preview'}
        title={isPlaying ? 'Pause' : 'Play'}
        className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-white/10 bg-white/6 text-zinc-100 transition hover:bg-white/12 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white/60 aria-pressed:bg-white aria-pressed:text-zinc-950"
      >
        {isPlaying ? <Pause className="h-3.5 w-3.5 fill-current" /> : <Play className="h-3.5 w-3.5 fill-current translate-x-[0.5px]" />}
      </button>

      {/* Dual-handle trim bar */}
      <div className="flex items-center gap-1.5">
        <span className="text-[11px] font-medium text-zinc-400">Trim</span>
        <div className="relative flex h-6 w-24 shrink-0 select-none items-center">
          <div className="absolute inset-x-0 h-1.5 rounded-full bg-white/12" />
          <div
            className="absolute h-1.5 rounded-full bg-sky-400/80"
            style={{
              left: `${startPct}%`,
              width: `${Math.max(0, endPct - startPct)}%`,
            }}
          />
          <div
            className="pointer-events-none absolute top-1 bottom-1 w-0.5 rounded-full bg-white"
            style={{ left: `${markerPct}%` }}
          />
          <input
            type="range"
            min={0}
            max={maxDuration}
            step={0.1}
            value={trimStart}
            aria-label="Trim start time"
            aria-valuetext={formatTimePrecise(trimStart)}
            onChange={(e) => handleTrimStartChange(Number(e.target.value))}
            onPointerUp={onCommitHistory}
            onKeyUp={onCommitHistory}
            style={{ zIndex: trimStart > maxDuration * 0.65 ? 3 : 2 }}
            className="seamless-dual-range pointer-events-none absolute inset-0 w-full bg-transparent"
          />
          <input
            type="range"
            min={0}
            max={maxDuration}
            step={0.1}
            value={trimEnd}
            aria-label="Trim end time"
            aria-valuetext={formatTimePrecise(trimEnd)}
            onChange={(e) => handleTrimEndChange(Number(e.target.value))}
            onPointerUp={onCommitHistory}
            onKeyUp={onCommitHistory}
            style={{ zIndex: trimStart > maxDuration * 0.65 ? 2 : 3 }}
            className="seamless-dual-range pointer-events-none absolute inset-0 w-full bg-transparent"
          />
        </div>
        <span className="whitespace-nowrap font-mono text-[10px] tabular-nums text-zinc-300">
          {formatTimePrecise(trimStart)}–{formatTimePrecise(trimEnd)}
          <span className="ml-1 text-zinc-500">({formatTimePrecise(clipDuration)})</span>
        </span>
      </div>

      {/* Speed cycle pill */}
      <button
        type="button"
        onClick={cycleSpeed}
        title="Cycle playback speed (1× → 1.5× → 2× → 0.5×)"
        aria-label={`Playback speed ${speed}x. Click to cycle.`}
        className={[
          'flex h-7 shrink-0 items-center justify-center rounded-md border px-1.5 font-mono text-[10px] font-semibold tabular-nums transition',
          Math.abs(speed - 1) > 0.01
            ? 'border-sky-400/50 bg-sky-500/20 text-sky-200 hover:bg-sky-500/30'
            : 'border-white/10 bg-white/[0.06] text-zinc-300 hover:bg-white/12 hover:text-white',
        ].join(' ')}
      >
        {speed}×
      </button>

      {/* Cover frame scrubber */}
      <div className="flex shrink-0 items-center gap-1.5 border-l border-white/10 pl-1.5">
        <label htmlFor={`cover-scrub-${frame.id}`} className="text-[11px] font-medium text-zinc-400">
          Cover
        </label>
        <input
          id={`cover-scrub-${frame.id}`}
          type="range"
          min={trimStart}
          max={trimEnd}
          step={0.05}
          value={coverTime}
          aria-valuetext={formatTimePrecise(coverTime)}
          onChange={(e) => handleCoverChange(Number(e.target.value))}
          onPointerUp={onCommitHistory}
          onKeyUp={onCommitHistory}
          style={{ width: 48 }}
          className="shrink-0"
        />
        <span className="w-7 font-mono text-[10px] tabular-nums text-zinc-400">
          {formatTimePrecise(coverTime)}
        </span>
      </div>

      {/* Mute toggle */}
      <button
        type="button"
        onClick={() => updateVideo({ muted: !settings.muted }, true)}
        aria-pressed={settings.muted}
        aria-label={settings.muted ? 'Unmute video' : 'Mute video'}
        title={settings.muted ? 'Unmute' : 'Mute'}
        className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-white/10 bg-white/6 text-zinc-200 transition hover:bg-white/12 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white/60 aria-pressed:border-amber-400/40 aria-pressed:bg-amber-400/15 aria-pressed:text-amber-200"
      >
        {settings.muted ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
      </button>

      {/* Scoped thumb-only pointer rules for the overlapped native dual range inputs */}
      <style>{`
        .seamless-dual-range {
          -webkit-appearance: none;
          appearance: none;
          background: transparent !important;
          height: 100% !important;
          margin: 0;
        }
        .seamless-dual-range::-webkit-slider-runnable-track {
          background: transparent;
          height: 6px;
        }
        .seamless-dual-range::-moz-range-track {
          background: transparent;
          height: 6px;
        }
        .seamless-dual-range::-webkit-slider-thumb {
          pointer-events: auto;
          -webkit-appearance: none;
          appearance: none;
          width: 11px;
          height: 18px;
          margin-top: -6px;
          border-radius: 3px;
          background: #f4f4f5;
          border: 1.5px solid #0b0b0d;
          box-shadow: 0 1px 4px rgba(0, 0, 0, 0.65);
          cursor: ew-resize;
        }
        .seamless-dual-range::-moz-range-thumb {
          pointer-events: auto;
          width: 11px;
          height: 18px;
          border-radius: 3px;
          background: #f4f4f5;
          border: 1.5px solid #0b0b0d;
          box-shadow: 0 1px 4px rgba(0, 0, 0, 0.65);
          cursor: ew-resize;
        }
      `}</style>
    </div>
  );
}
