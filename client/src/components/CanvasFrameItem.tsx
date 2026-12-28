import { memo, useEffect, useMemo, useRef, useState } from 'react';
import type React from 'react';
import { ArrowLeftRight, Lock, Plus, VolumeX } from 'lucide-react';
import type { CanvasFrame, MediaAsset } from '@shared/types';
import { computeCoverCropRect, defaultVideoSettings } from '@shared/cropMath';
import { buildCombinedCssFilter, getFrameBorderRadiusCss } from '@shared/filters';
import type { ResizeHandle } from '../hooks/useCanvasInteractions';
import {
  VIDEO_PREVIEW_EVENT,
  VIDEO_STATE_EVENT,
  formatTimeShort,
  type VideoPreviewEventDetail,
  type VideoStateEventDetail,
} from './VideoControls';

export const FRAME_SWAP_MIME = 'application/x-seamless-frame';

function isLightHex(hex: string): boolean {
  const clean = hex.replace('#', '').trim();
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean;
  if (!/^[0-9a-fA-F]{6}$/.test(full)) return false;
  const r = parseInt(full.slice(0, 2), 16);
  const g = parseInt(full.slice(2, 4), 16);
  const b = parseInt(full.slice(4, 6), 16);
  return (r * 299 + g * 587 + b * 114) / 1000 > 145;
}

const RESIZE_HANDLES: Array<{
  handle: ResizeHandle;
  style: React.CSSProperties;
  cursor: string;
  knobClass: string;
}> = [
  {
    handle: 'nw',
    style: { left: 0, top: 0, transform: 'translate(-50%, -50%)' },
    cursor: 'nwse-resize',
    knobClass: 'h-2.5 w-2.5 rounded-full',
  },
  {
    handle: 'n',
    style: { left: '50%', top: 0, transform: 'translate(-50%, -50%)' },
    cursor: 'ns-resize',
    knobClass: 'h-1.5 w-4 rounded-full',
  },
  {
    handle: 'ne',
    style: { left: '100%', top: 0, transform: 'translate(-50%, -50%)' },
    cursor: 'nesw-resize',
    knobClass: 'h-2.5 w-2.5 rounded-full',
  },
  {
    handle: 'e',
    style: { left: '100%', top: '50%', transform: 'translate(-50%, -50%)' },
    cursor: 'ew-resize',
    knobClass: 'h-4 w-1.5 rounded-full',
  },
  {
    handle: 'se',
    style: { left: '100%', top: '100%', transform: 'translate(-50%, -50%)' },
    cursor: 'nwse-resize',
    knobClass: 'h-2.5 w-2.5 rounded-full',
  },
  {
    handle: 's',
    style: { left: '50%', top: '100%', transform: 'translate(-50%, -50%)' },
    cursor: 'ns-resize',
    knobClass: 'h-1.5 w-4 rounded-full',
  },
  {
    handle: 'sw',
    style: { left: 0, top: '100%', transform: 'translate(-50%, -50%)' },
    cursor: 'nesw-resize',
    knobClass: 'h-2.5 w-2.5 rounded-full',
  },
  {
    handle: 'w',
    style: { left: 0, top: '50%', transform: 'translate(-50%, -50%)' },
    cursor: 'ew-resize',
    knobClass: 'h-4 w-1.5 rounded-full',
  },
];

interface CanvasFrameItemProps {
  frame: CanvasFrame;
  media: MediaAsset | null;
  backgroundColor: string;
  displaySlideW: number;
  displaySlideH: number;
  isSelected: boolean;
  isCropping: boolean;
  dropMode: 'none' | 'media' | 'swap';
  isInteracting: boolean;
  activeRotationDeg: number | null;
  onStartDrag: (e: React.PointerEvent<HTMLElement>, frame: CanvasFrame) => void;
  onStartResize: (e: React.PointerEvent<HTMLElement>, frame: CanvasFrame, handle: ResizeHandle) => void;
  onStartRotate: (
    e: React.PointerEvent<HTMLElement>,
    frame: CanvasFrame,
    centerClientX: number,
    centerClientY: number,
  ) => void;
  onStartCropPan: (e: React.PointerEvent<HTMLElement>, frame: CanvasFrame) => void;
  onPointerMove: (e: React.PointerEvent<HTMLElement>) => void;
  onPointerUp: (e: React.PointerEvent<HTMLElement>) => void;
  onLostPointerCapture: (e: React.PointerEvent<HTMLElement>) => void;
  onDoubleClickFrame: (frame: CanvasFrame) => void;
  onUpdateFrame: (id: string, patch: Partial<CanvasFrame>, recordHistory?: boolean) => void;
  onCommitHistory: () => void;
  onFrameDragEnter: (e: React.DragEvent<HTMLDivElement>, frameId: string) => void;
  onFrameDragLeave: (e: React.DragEvent<HTMLDivElement>, frameId: string) => void;
  onFrameDrop: (e: React.DragEvent<HTMLDivElement>, frameId: string) => void;
  onContextMenuFrame: (e: React.MouseEvent<HTMLDivElement>, frameId: string) => void;
}

function CanvasFrameItemImpl({
  frame,
  media,
  backgroundColor,
  displaySlideW,
  displaySlideH,
  isSelected,
  isCropping,
  dropMode,
  isInteracting,
  activeRotationDeg,
  onStartDrag,
  onStartResize,
  onStartRotate,
  onStartCropPan,
  onPointerMove,
  onPointerUp,
  onLostPointerCapture,
  onDoubleClickFrame,
  onUpdateFrame,
  onCommitHistory,
  onFrameDragEnter,
  onFrameDragLeave,
  onFrameDrop,
  onContextMenuFrame,
}: CanvasFrameItemProps) {
  const frameRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const wheelCommitTimerRef = useRef<number | null>(null);
  const latestFrameRef = useRef(frame);
  latestFrameRef.current = frame;

  const [isPlaying, setIsPlaying] = useState(false);

  const scale = displaySlideW / 1080;
  const framePxW = Math.max(1, frame.width * displaySlideW);
  const framePxH = Math.max(1, frame.height * displaySlideH);
  const leftPx = frame.x * displaySlideW;
  const topPx = frame.y * displaySlideH;
  const scaledRadius = Math.max(0, frame.borderRadius * scale);
  const rawBorderW = Math.max(0, frame.borderWidth ?? 0);
  const clampedBorderExport = Math.min(
    rawBorderW,
    Math.floor(Math.min(frame.width * 1080, frame.height * (1080 * (displaySlideH / Math.max(1, displaySlideW)))) / 4),
  );
  const scaledBorder = clampedBorderExport * scale;
  const innerPxW = Math.max(1, framePxW - 2 * scaledBorder);
  const innerPxH = Math.max(1, framePxH - 2 * scaledBorder);
  const innerRadius = Math.max(0, scaledRadius - scaledBorder);
  const outerRadiusCss = getFrameBorderRadiusCss(frame.shape, scaledRadius, framePxW, framePxH);
  const innerRadiusCss = useMemo(() => {
    if (frame.shape === 'circle' || frame.shape === 'pill') {
      return getFrameBorderRadiusCss(frame.shape, innerRadius, innerPxW, innerPxH);
    }
    if (frame.shape === 'arch') {
      const archR = Math.max(0, Math.round(Math.min(framePxW / 2, framePxH * 0.55)) - scaledBorder);
      return `${archR}px ${archR}px 0px 0px`;
    }
    return `${innerRadius}px`;
  }, [frame.shape, framePxH, framePxW, innerPxH, innerPxW, innerRadius, scaledBorder]);
  const borderColor = frame.borderColor || '#ffffff';
  const rotation = frame.rotation ?? 0;
  const flipX = Boolean(frame.flipX);
  const isLocked = Boolean(frame.locked);
  const frameOpacity = Math.max(0.1, Math.min(1, frame.opacity ?? 1));
  const combinedFilterCss = useMemo(
    () => buildCombinedCssFilter(frame.filter, frame.adjustments),
    [frame.adjustments, frame.filter],
  );

  const lightCanvas = useMemo(() => isLightHex(backgroundColor), [backgroundColor]);
  const emptyIsOnLight = useMemo(
    () => (scaledBorder > 0 ? isLightHex(borderColor) : lightCanvas),
    [borderColor, lightCanvas, scaledBorder],
  );

  const cropRect = useMemo(() => {
    if (!media) return null;
    return computeCoverCropRect(innerPxW, innerPxH, media.width, media.height, frame.crop);
  }, [frame.crop, innerPxH, innerPxW, media]);

  const videoSettings = useMemo(() => {
    if (!media || media.type !== 'video') return null;
    const base = frame.video ?? defaultVideoSettings(media.duration);
    const maxDur = Math.max(0.5, media.duration ?? 5);
    const trimStart = Math.max(0, Math.min(base.trimStart, maxDur - 0.5));
    const trimEnd = Math.max(
      trimStart + 0.5,
      Math.min(base.trimEnd, Math.min(maxDur, trimStart + 60)),
    );
    const speed = Math.max(0.5, Math.min(2, base.speed ?? 1));
    const volume = Math.max(0, Math.min(1, base.volume ?? 1));
    const coverTime = Math.max(trimStart, Math.min(trimEnd, base.coverTime ?? trimStart));
    return {
      trimStart,
      trimEnd,
      muted: Boolean(base.muted),
      speed,
      volume,
      coverTime,
      duration: Math.max(0.5, (trimEnd - trimStart) / speed),
    };
  }, [frame.video, media]);

  const videoSettingsRef = useRef(videoSettings);
  videoSettingsRef.current = videoSettings;

  const emitVideoState = (playing: boolean, currentTime: number) => {
    window.dispatchEvent(
      new CustomEvent<VideoStateEventDetail>(VIDEO_STATE_EVENT, {
        detail: { frameId: frame.id, playing, currentTime },
      }),
    );
  };

  useEffect(() => {
    if (!isSelected && isPlaying) {
      const vid = videoRef.current;
      if (vid) {
        vid.pause();
        const cover = videoSettingsRef.current?.coverTime ?? 0;
        if (Number.isFinite(cover)) {
          try {
            vid.currentTime = cover;
          } catch {
            // Metadata may not be ready.
          }
        }
      }
      setIsPlaying(false);
    }
  }, [isPlaying, isSelected]);

  useEffect(() => {
    if (!videoSettings || isPlaying) return;
    const vid = videoRef.current;
    if (!vid || vid.readyState < 1) return;
    if (Math.abs(vid.currentTime - videoSettings.coverTime) > 0.04) {
      try {
        vid.currentTime = videoSettings.coverTime;
      } catch {
        // Ignore seek errors before metadata loads.
      }
    }
  }, [isPlaying, videoSettings?.coverTime]);

  useEffect(() => {
    if (!media || media.type !== 'video') return;

    const handlePreviewCommand = (e: Event) => {
      const detail = (e as CustomEvent<VideoPreviewEventDetail>).detail;
      if (!detail || detail.frameId !== frame.id) return;
      const vid = videoRef.current;
      const cfg = videoSettingsRef.current;
      if (!vid || !cfg) return;

      if (detail.action === 'seek') {
        const clamped = Math.max(0, Math.min(media.duration ?? cfg.trimEnd, detail.time));
        try {
          vid.currentTime = clamped;
        } catch {
          // Metadata may still be loading.
        }
        return;
      }

      if (detail.action === 'pause') {
        vid.pause();
        setIsPlaying(false);
        emitVideoState(false, vid.currentTime);
        return;
      }

      const shouldPlay =
        detail.action === 'play' || (detail.action === 'toggle-play' && vid.paused);

      if (shouldPlay) {
        if (vid.currentTime < cfg.trimStart || vid.currentTime >= cfg.trimEnd - 0.05) {
          vid.currentTime = cfg.trimStart;
        }
        vid.muted = cfg.muted;
        vid.playbackRate = cfg.speed;
        vid.volume = cfg.volume;
        const playPromise = vid.play();
        if (playPromise && typeof playPromise.then === 'function') {
          playPromise
            .then(() => {
              setIsPlaying(true);
              emitVideoState(true, vid.currentTime);
            })
            .catch(() => {
              vid.muted = true;
              vid
                .play()
                .then(() => {
                  setIsPlaying(true);
                  emitVideoState(true, vid.currentTime);
                })
                .catch(() => {
                  setIsPlaying(false);
                  emitVideoState(false, vid.currentTime);
                });
            });
        } else {
          setIsPlaying(true);
          emitVideoState(true, vid.currentTime);
        }
      } else {
        vid.pause();
        setIsPlaying(false);
        emitVideoState(false, vid.currentTime);
      }
    };

    window.addEventListener(VIDEO_PREVIEW_EVENT, handlePreviewCommand);
    return () => window.removeEventListener(VIDEO_PREVIEW_EVENT, handlePreviewCommand);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [frame.id, media?.id, media?.type, media?.duration]);

  useEffect(() => {
    if (!isPlaying || !media || media.type !== 'video') return;
    let rafId = 0;

    const tick = () => {
      const vid = videoRef.current;
      const cfg = videoSettingsRef.current;
      if (vid && cfg) {
        vid.muted = cfg.muted;
        if (Math.abs(vid.playbackRate - cfg.speed) > 0.01) {
          vid.playbackRate = cfg.speed;
        }
        if (Math.abs(vid.volume - cfg.volume) > 0.01) {
          vid.volume = cfg.volume;
        }
        if (vid.currentTime >= cfg.trimEnd - 0.02 || vid.ended) {
          vid.currentTime = cfg.trimStart;
          if (vid.paused) {
            void vid.play().catch(() => {});
          }
        } else if (vid.currentTime < cfg.trimStart - 0.05) {
          vid.currentTime = cfg.trimStart;
        }
        emitVideoState(true, vid.currentTime);
      }
      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isPlaying, media?.id, media?.type]);

  useEffect(() => {
    if (!isCropping || !isSelected || !media) return;
    const el = frameRef.current;
    if (!el) return;

    const handleWheel = (e: WheelEvent) => {
      e.preventDefault();
      e.stopPropagation();

      const current = latestFrameRef.current;
      const deltaFactor = -e.deltaY * 0.0025;
      const nextZoom = Math.max(1, Math.min(3, current.crop.zoom + deltaFactor));
      if (Math.abs(nextZoom - current.crop.zoom) < 0.001) return;

      onUpdateFrame(
        current.id,
        {
          crop: {
            ...current.crop,
            zoom: nextZoom,
          },
        },
        false,
      );

      if (wheelCommitTimerRef.current !== null) {
        window.clearTimeout(wheelCommitTimerRef.current);
      }
      wheelCommitTimerRef.current = window.setTimeout(() => {
        wheelCommitTimerRef.current = null;
        onCommitHistory();
      }, 250);
    };

    el.addEventListener('wheel', handleWheel, { passive: false });
    return () => {
      el.removeEventListener('wheel', handleWheel);
      if (wheelCommitTimerRef.current !== null) {
        window.clearTimeout(wheelCommitTimerRef.current);
        wheelCommitTimerRef.current = null;
      }
    };
  }, [isCropping, isSelected, media, onCommitHistory, onUpdateFrame]);

  const showHintText = framePxW >= 86 && framePxH >= 64;

  const mediaStyle: React.CSSProperties | undefined = cropRect
    ? {
        position: 'absolute',
        left: `${-cropRect.cropX}px`,
        top: `${-cropRect.cropY}px`,
        width: `${cropRect.scaledW}px`,
        height: `${cropRect.scaledH}px`,
        maxWidth: 'none',
        maxHeight: 'none',
        pointerEvents: 'none',
        userSelect: 'none',
        WebkitUserSelect: 'none',
        transform: flipX ? 'scaleX(-1)' : undefined,
        filter: combinedFilterCss !== 'none' ? combinedFilterCss : undefined,
      }
    : undefined;

  return (
    <div
      ref={frameRef}
      data-frame-id={frame.id}
      style={{
        left: `${leftPx}px`,
        top: `${topPx}px`,
        width: `${framePxW}px`,
        height: `${framePxH}px`,
        zIndex: isCropping && isSelected ? Math.max(frame.zIndex, 40) : frame.zIndex,
        transform: rotation ? `rotate(${rotation}deg)` : undefined,
        transformOrigin: 'center center',
        touchAction: 'none',
        userSelect: 'none',
        WebkitUserSelect: 'none',
      }}
      className={[
        'group absolute outline-none',
        isLocked
          ? 'cursor-default'
          : isCropping && isSelected && media
            ? isInteracting
              ? 'cursor-grabbing'
              : 'cursor-grab'
            : isInteracting
              ? 'cursor-grabbing'
              : 'cursor-pointer',
      ].join(' ')}
      onPointerDown={(e) => {
        if (isCropping && isSelected && media && !isLocked) {
          onStartCropPan(e, frame);
        } else {
          onStartDrag(e, frame);
        }
      }}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onLostPointerCapture={onLostPointerCapture}
      onDoubleClick={(e) => {
        e.stopPropagation();
        if (media && !isLocked) onDoubleClickFrame(frame);
      }}
      onContextMenu={(e) => {
        e.preventDefault();
        e.stopPropagation();
        onContextMenuFrame(e, frame.id);
      }}
      onDragOver={(e) => {
        e.preventDefault();
        e.stopPropagation();
        e.dataTransfer.dropEffect = e.dataTransfer.types.includes(FRAME_SWAP_MIME) ? 'move' : 'copy';
        onFrameDragEnter(e, frame.id);
      }}
      onDragEnter={(e) => {
        e.preventDefault();
        e.stopPropagation();
        onFrameDragEnter(e, frame.id);
      }}
      onDragLeave={(e) => {
        e.stopPropagation();
        onFrameDragLeave(e, frame.id);
      }}
      onDrop={(e) => onFrameDrop(e, frame.id)}
    >
      {/* Ghost uncropped overflow preview during inline crop mode */}
      {isCropping && isSelected && media && cropRect && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute overflow-visible"
          style={{
            left: `${scaledBorder}px`,
            top: `${scaledBorder}px`,
            width: `${innerPxW}px`,
            height: `${innerPxH}px`,
            opacity: 0.26,
          }}
        >
          {media.type === 'image' ? (
            <img src={media.url} alt="" draggable={false} style={mediaStyle} />
          ) : (
            <img src={media.thumbnailUrl} alt="" draggable={false} style={mediaStyle} />
          )}
        </div>
      )}

      {/* Outer bordered frame shell (matches FFmpeg border rect 1:1) */}
      <div
        className="relative h-full w-full overflow-hidden transition-[box-shadow,opacity] duration-150"
        style={{
          boxSizing: 'border-box',
          borderRadius: outerRadiusCss,
          border: scaledBorder > 0 ? `${scaledBorder}px solid ${borderColor}` : undefined,
          backgroundColor: scaledBorder > 0 ? borderColor : undefined,
          opacity: frameOpacity,
          boxShadow: frame.shadow ? '0 16px 38px rgba(0, 0, 0, 0.36)' : undefined,
        }}
      >
        <div
          className="relative h-full w-full overflow-hidden"
          style={{ borderRadius: innerRadiusCss }}
        >
          {media && cropRect ? (
            media.type === 'image' ? (
              <img
                src={media.url}
                alt={media.originalName}
                draggable={false}
                style={mediaStyle}
              />
            ) : (
              <>
                <video
                  ref={videoRef}
                  src={media.url}
                  poster={media.thumbnailUrl}
                  playsInline
                  preload="metadata"
                  muted={isPlaying ? (videoSettings?.muted ?? false) : true}
                  onLoadedMetadata={(e) => {
                    const vid = e.currentTarget;
                    const cover = videoSettingsRef.current?.coverTime ?? 0;
                    try {
                      vid.currentTime = cover;
                    } catch {
                      // Ignore.
                    }
                  }}
                  style={mediaStyle}
                />
                {videoSettings && (
                  <div className="pointer-events-none absolute right-2 bottom-2 flex items-center gap-1 rounded-full bg-black/70 px-1.5 py-0.5 text-[10px] font-medium tabular-nums text-white backdrop-blur-sm">
                    {isPlaying && <span className="h-1.5 w-1.5 rounded-full bg-sky-400" />}
                    {videoSettings.muted && <VolumeX className="h-2.5 w-2.5 text-zinc-300" />}
                    {Math.abs(videoSettings.speed - 1) > 0.01 && (
                      <span className="text-sky-300">{videoSettings.speed}×</span>
                    )}
                    <span>{formatTimeShort(videoSettings.duration)}</span>
                  </div>
                )}
              </>
            )
          ) : (
            <div
              className={[
                'flex h-full w-full flex-col items-center justify-center gap-1.5 border border-dashed transition-colors',
                emptyIsOnLight
                  ? 'border-black/25 bg-black/[0.03] text-black/45 group-hover:border-black/45 group-hover:text-black/70'
                  : 'border-white/25 bg-white/[0.04] text-white/45 group-hover:border-white/45 group-hover:text-white/75',
              ].join(' ')}
              style={{ borderRadius: innerRadiusCss }}
            >
              <Plus className="h-5 w-5 shrink-0 stroke-[1.75]" />
              {showHintText && (
                <span className="text-[11px] font-medium tracking-tight">Drop media</span>
              )}
            </div>
          )}

          {/* Rule-of-thirds overlay in inline crop mode */}
          {isCropping && isSelected && media && (
            <div className="pointer-events-none absolute inset-0" aria-hidden="true">
              <div className="absolute inset-y-0 left-1/3 w-px bg-white/40 shadow-[0_0_2px_rgba(0,0,0,0.45)]" />
              <div className="absolute inset-y-0 left-2/3 w-px bg-white/40 shadow-[0_0_2px_rgba(0,0,0,0.45)]" />
              <div className="absolute inset-x-0 top-1/3 h-px bg-white/40 shadow-[0_0_2px_rgba(0,0,0,0.45)]" />
              <div className="absolute inset-x-0 top-2/3 h-px bg-white/40 shadow-[0_0_2px_rgba(0,0,0,0.45)]" />
            </div>
          )}

          {/* Drop-over highlight overlay (media drop or swap) */}
          {dropMode !== 'none' && (
            <div
              className={[
                'pointer-events-none absolute inset-0 flex items-center justify-center ring-2 ring-inset',
                dropMode === 'swap'
                  ? 'bg-amber-500/20 ring-amber-400'
                  : 'bg-sky-500/20 ring-sky-400',
              ].join(' ')}
              style={{ borderRadius: innerRadiusCss }}
            >
              <span
                className={[
                  'rounded-full bg-zinc-950/85 px-2.5 py-1 text-[11px] font-medium shadow-lg backdrop-blur-sm',
                  dropMode === 'swap' ? 'text-amber-200' : 'text-sky-200',
                ].join(' ')}
              >
                {dropMode === 'swap' ? 'Swap media' : media ? 'Replace media' : 'Drop here'}
              </span>
            </div>
          )}
        </div>
      </div>

      {/* Crisp selection border */}
      {isSelected && (
        <div
          className="pointer-events-none absolute -inset-px"
          style={{
            borderRadius: frame.shape === 'rect' || !frame.shape ? `${scaledRadius + 1}px` : outerRadiusCss,
            boxShadow: isLocked
              ? '0 0 0 1.5px #fbbf24, 0 0 0 2.5px rgba(0,0,0,0.45)'
              : isCropping
                ? '0 0 0 1.5px #38bdf8, 0 0 0 3px rgba(0,0,0,0.45)'
                : '0 0 0 1.5px #ffffff, 0 0 0 2.5px rgba(0,0,0,0.5)',
          }}
        />
      )}

      {/* Hover border when not selected */}
      {!isSelected && dropMode === 'none' && (
        <div
          className="pointer-events-none absolute inset-0 opacity-0 transition-opacity duration-100 group-hover:opacity-100"
          style={{
            borderRadius: outerRadiusCss,
            boxShadow: lightCanvas
              ? 'inset 0 0 0 1px rgba(0, 0, 0, 0.35)'
              : 'inset 0 0 0 1px rgba(255, 255, 255, 0.4)',
          }}
        />
      )}

      {/* Locked badge when selected */}
      {isSelected && isLocked && (
        <div
          className="pointer-events-none absolute top-2 right-2 z-20 flex h-6 w-6 items-center justify-center rounded-md border border-amber-400/40 bg-zinc-950/85 text-amber-300 shadow-md backdrop-blur-sm"
          title="Frame is locked"
        >
          <Lock className="h-3 w-3" />
        </div>
      )}

      {/* Swap media drag handle (top-left of selected unlocked filled frame) */}
      {isSelected && !isCropping && !isLocked && media && (
        <div
          draggable
          role="button"
          tabIndex={-1}
          title="Drag onto another frame to swap media"
          aria-label="Drag to swap media"
          onPointerDown={(e) => e.stopPropagation()}
          onDoubleClick={(e) => e.stopPropagation()}
          onDragStart={(e) => {
            e.stopPropagation();
            e.dataTransfer.setData(FRAME_SWAP_MIME, frame.id);
            e.dataTransfer.setData('text/plain', frame.id);
            e.dataTransfer.effectAllowed = 'move';
          }}
          className="absolute top-2 left-2 z-20 flex h-6 w-6 cursor-grab items-center justify-center rounded-md border border-white/25 bg-zinc-950/80 text-zinc-100 shadow-md backdrop-blur-sm transition hover:scale-105 hover:bg-zinc-900 active:cursor-grabbing"
        >
          <ArrowLeftRight className="h-3 w-3" />
        </div>
      )}

      {/* Rotation handle protruding above top-center */}
      {isSelected && !isCropping && !isLocked && (
        <div
          className="absolute left-1/2 z-20 flex -translate-x-1/2 flex-col items-center"
          style={{ bottom: 'calc(100% + 1px)' }}
        >
          <div
            role="presentation"
            title="Drag to rotate (hold Alt to disable snapping)"
            style={{ cursor: activeRotationDeg !== null ? 'grabbing' : 'grab', touchAction: 'none' }}
            className="flex h-5 w-5 items-center justify-center"
            onPointerDown={(e) => {
              const rect = frameRef.current?.getBoundingClientRect();
              if (!rect) return;
              onStartRotate(e, frame, rect.left + rect.width / 2, rect.top + rect.height / 2);
            }}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onLostPointerCapture={onLostPointerCapture}
            onDoubleClick={(e) => {
              e.stopPropagation();
              onUpdateFrame(frame.id, { rotation: 0 }, true);
            }}
          >
            <span className="block h-3 w-3 rounded-full border border-black/60 bg-white shadow-sm transition-transform hover:scale-125" />
          </div>
          <div className="h-3.5 w-px bg-white/80 shadow-[0_0_2px_rgba(0,0,0,0.6)]" />
        </div>
      )}

      {/* Live rotation angle readout pill */}
      {activeRotationDeg !== null && (
        <div
          className="pointer-events-none absolute left-1/2 z-30 -translate-x-1/2 whitespace-nowrap rounded-full border border-white/20 bg-zinc-950/90 px-2 py-0.5 font-mono text-[10px] font-medium tabular-nums text-white shadow-lg backdrop-blur-sm"
          style={{ top: '-48px', transform: `translateX(-50%) rotate(${-rotation}deg)` }}
        >
          {activeRotationDeg}°
        </div>
      )}

      {/* Crop mode hint pill */}
      {isCropping && isSelected && media && (
        <div className="pointer-events-none absolute -top-8 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full border border-sky-400/35 bg-zinc-950/90 px-2.5 py-1 text-[10px] font-medium text-sky-200 shadow-lg backdrop-blur-sm">
          Drag to pan · Scroll to zoom · Enter to finish
        </div>
      )}

      {/* 8 Resize handles when selected, unlocked, and not cropping */}
      {isSelected &&
        !isCropping &&
        !isLocked &&
        RESIZE_HANDLES.map(({ handle, style, cursor, knobClass }) => (
          <div
            key={handle}
            role="presentation"
            data-resize-handle={handle}
            style={{ ...style, cursor, touchAction: 'none' }}
            className="absolute z-20 flex h-5 w-5 items-center justify-center"
            onPointerDown={(e) => onStartResize(e, frame, handle)}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onLostPointerCapture={onLostPointerCapture}
            onDoubleClick={(e) => e.stopPropagation()}
          >
            <span
              className={[
                knobClass,
                'block bg-white ring-1 ring-black/60 shadow-sm transition-transform hover:scale-125',
              ].join(' ')}
            />
          </div>
        ))}
    </div>
  );
}

export const CanvasFrameItem = memo(CanvasFrameItemImpl);
