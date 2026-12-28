import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Bookmark,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Grid3X3,
  Heart,
  Layers,
  MessageCircle,
  Send,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { computeCoverCropRect, defaultVideoSettings, frameIntersectsSlide } from '@shared/cropMath';
import {
  buildCombinedCssFilter,
  FONT_PRESETS,
  getFrameBorderRadiusCss,
} from '@shared/filters';
import {
  ASPECT_DIMENSIONS,
  type CanvasFrame,
  type MediaAsset,
  type Project,
  type TextOverlay,
} from '@shared/types';

type PreviewTab = 'post' | 'profile';

interface PreviewVideoProps {
  src: string;
  poster?: string;
  isActiveSlide: boolean;
  muted: boolean;
  volume: number;
  speed: number;
  trimStart: number;
  trimEnd: number;
  cycleDuration: number;
  slideEpoch: number;
  style: React.CSSProperties;
}

function PreviewVideo({
  src,
  poster,
  isActiveSlide,
  muted,
  volume,
  speed,
  trimStart,
  trimEnd,
  cycleDuration,
  slideEpoch,
  style,
}: PreviewVideoProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const safeSpeed = Number.isFinite(speed) ? Math.max(0.5, Math.min(2, speed)) : 1;
  const safeVolume = Number.isFinite(volume) ? Math.max(0, Math.min(1, volume)) : 1;
  const safeStart = Math.max(0, trimStart);
  const safeEnd = Math.max(safeStart + 0.1, trimEnd);
  const clipDuration = Math.max(0.1, (safeEnd - safeStart) / safeSpeed);

  useEffect(() => {
    const el = videoRef.current;
    if (!el) return;
    el.muted = muted;
    el.volume = safeVolume;
    el.playbackRate = safeSpeed;
  }, [muted, safeVolume, safeSpeed]);

  useEffect(() => {
    const el = videoRef.current;
    if (!el) return;

    if (!isActiveSlide) {
      el.pause();
      return;
    }

    const seekAndPlay = () => {
      el.playbackRate = safeSpeed;
      el.volume = safeVolume;
      try {
        el.currentTime = safeStart;
      } catch {
        // Ignore if not yet seekable
      }
      void el.play().catch(() => {
        el.muted = true;
        void el.play().catch(() => undefined);
      });
    };

    const onLoaded = () => seekAndPlay();
    if (el.readyState >= 1) {
      seekAndPlay();
    } else {
      el.addEventListener('loadedmetadata', onLoaded, { once: true });
    }

    const handleTimeUpdate = () => {
      if (el.currentTime >= safeEnd - 0.04) {
        el.currentTime = safeStart;
        if (el.paused) {
          void el.play().catch(() => undefined);
        }
      }
    };

    let syncTimer: number | null = null;
    if (cycleDuration > clipDuration + 0.05) {
      syncTimer = window.setInterval(() => {
        if (el.currentTime >= safeEnd - 0.05 || el.ended) {
          el.currentTime = safeStart;
          void el.play().catch(() => undefined);
        }
      }, 100);
    }

    el.addEventListener('timeupdate', handleTimeUpdate);
    return () => {
      el.removeEventListener('loadedmetadata', onLoaded);
      el.removeEventListener('timeupdate', handleTimeUpdate);
      if (syncTimer !== null) window.clearInterval(syncTimer);
    };
  }, [isActiveSlide, safeStart, safeEnd, safeSpeed, safeVolume, clipDuration, cycleDuration, slideEpoch]);

  return (
    <video
      ref={videoRef}
      src={src}
      poster={poster}
      playsInline
      muted={muted}
      preload="auto"
      draggable={false}
      style={style}
      className="pointer-events-none select-none"
    />
  );
}

interface SlideViewportProps {
  project: Project;
  slideIndex: number;
  mediaMap: Record<string, MediaAsset>;
  slideW: number;
  slideH: number;
  isActiveSlide: boolean;
  globalMuted: boolean;
  slideEpoch: number;
  staticOnly?: boolean;
}

function SlideViewport({
  project,
  slideIndex,
  mediaMap,
  slideW,
  slideH,
  isActiveSlide,
  globalMuted,
  slideEpoch,
  staticOnly = false,
}: SlideViewportProps) {
  const frames = useMemo(
    () =>
      project.frames
        .filter((f) => f.mediaId && mediaMap[f.mediaId] && frameIntersectsSlide(f, slideIndex))
        .sort((a, b) => a.zIndex - b.zIndex),
    [project.frames, mediaMap, slideIndex],
  );

  const overlays = useMemo(
    () =>
      (project.textOverlays ?? [])
        .filter((t) => t.text.trim() && t.x < slideIndex + 1 && t.x + t.width > slideIndex)
        .sort((a, b) => a.zIndex - b.zIndex),
    [project.textOverlays, slideIndex],
  );

  const longestClipDuration = useMemo(() => {
    let max = 0;
    for (const frame of frames) {
      const asset = frame.mediaId ? mediaMap[frame.mediaId] : undefined;
      if (asset?.type !== 'video') continue;
      const v = frame.video ?? defaultVideoSettings(asset.duration);
      const speed = v.speed ?? 1;
      const dur = Math.max(0.1, (v.trimEnd - v.trimStart) / speed);
      if (dur > max) max = dur;
    }
    return max;
  }, [frames, mediaMap]);

  const stripGradient = project.backgroundGradient
    ? `linear-gradient(${project.backgroundGradient.angle}deg, ${project.backgroundGradient.from}, ${project.backgroundGradient.to})`
    : null;

  return (
    <div
      className="relative h-full w-full shrink-0 overflow-hidden"
      style={{ backgroundColor: project.backgroundColor }}
    >
      {stripGradient && slideW > 0 && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute top-0 bottom-0"
          style={{
            left: `${-slideIndex * slideW}px`,
            width: `${project.slideCount * slideW}px`,
            background: stripGradient,
          }}
        />
      )}

      {project.backgroundGrain && (
        <div
          aria-hidden="true"
          className="studio-grain-overlay pointer-events-none absolute inset-0 z-0"
        />
      )}

      {slideW > 0 &&
        slideH > 0 &&
        frames.map((frame: CanvasFrame) => {
          const asset = frame.mediaId ? mediaMap[frame.mediaId] : undefined;
          if (!asset) return null;

          const frameLeft = (frame.x - slideIndex) * slideW;
          const frameTop = frame.y * slideH;
          const frameW = frame.width * slideW;
          const frameH = frame.height * slideH;
          const scaledRadius = (frame.borderRadius / 1080) * slideW;
          const rawBorderPx = ((frame.borderWidth ?? 0) / 1080) * slideW;
          const borderPx = Math.min(rawBorderPx, Math.min(frameW, frameH) / 4);
          const innerW = Math.max(1, frameW - borderPx * 2);
          const innerH = Math.max(1, frameH - borderPx * 2);

          const outerRadiusCss = getFrameBorderRadiusCss(frame.shape, scaledRadius, frameW, frameH);
          const innerRadiusCss = getFrameBorderRadiusCss(
            frame.shape,
            Math.max(0, scaledRadius - borderPx),
            innerW,
            innerH,
          );

          const cropRect = computeCoverCropRect(
            innerW,
            innerH,
            asset.width,
            asset.height,
            frame.crop,
          );
          const combinedFilter = buildCombinedCssFilter(frame.filter, frame.adjustments);
          const mediaStyle: React.CSSProperties = {
            position: 'absolute',
            left: `${-cropRect.cropX}px`,
            top: `${-cropRect.cropY}px`,
            width: `${cropRect.scaledW}px`,
            height: `${cropRect.scaledH}px`,
            maxWidth: 'none',
            maxHeight: 'none',
            filter: combinedFilter !== 'none' ? combinedFilter : undefined,
            transform: frame.flipX ? 'scaleX(-1)' : undefined,
          };

          const videoSettings =
            asset.type === 'video' ? frame.video ?? defaultVideoSettings(asset.duration) : null;

          return (
            <div
              key={`${slideIndex}-${frame.id}`}
              className="absolute box-border overflow-hidden"
              style={{
                left: `${frameLeft}px`,
                top: `${frameTop}px`,
                width: `${frameW}px`,
                height: `${frameH}px`,
                borderRadius: outerRadiusCss,
                padding: borderPx > 0 ? `${borderPx}px` : undefined,
                backgroundColor: borderPx > 0 ? frame.borderColor || '#ffffff' : undefined,
                opacity: frame.opacity ?? 1,
                boxShadow: frame.shadow ? '0 16px 38px rgba(0, 0, 0, 0.36)' : undefined,
                transform: frame.rotation ? `rotate(${frame.rotation}deg)` : undefined,
                transformOrigin: 'center center',
                zIndex: frame.zIndex,
              }}
            >
              <div
                className="relative h-full w-full overflow-hidden"
                style={{ borderRadius: innerRadiusCss }}
              >
                {asset.type === 'video' && videoSettings && !staticOnly ? (
                  <PreviewVideo
                    src={asset.url}
                    poster={asset.thumbnailUrl}
                    isActiveSlide={isActiveSlide}
                    muted={globalMuted || videoSettings.muted}
                    volume={videoSettings.volume ?? 1}
                    speed={videoSettings.speed ?? 1}
                    trimStart={videoSettings.trimStart}
                    trimEnd={videoSettings.trimEnd}
                    cycleDuration={longestClipDuration}
                    slideEpoch={slideEpoch}
                    style={mediaStyle}
                  />
                ) : (
                  <img
                    src={asset.type === 'video' ? asset.thumbnailUrl || asset.url : asset.url}
                    alt=""
                    draggable={false}
                    style={mediaStyle}
                    className="pointer-events-none select-none"
                  />
                )}
              </div>
            </div>
          );
        })}

      {slideW > 0 &&
        slideH > 0 &&
        overlays.map((overlay: TextOverlay) => {
          const left = (overlay.x - slideIndex) * slideW;
          const top = overlay.y * slideH;
          const width = overlay.width * slideW;
          const scale = slideW / 1080;
          const fontSize = overlay.fontSize * scale;
          const hasPill = Boolean(overlay.backgroundColor);

          return (
            <div
              key={`${slideIndex}-${overlay.id}`}
              className="pointer-events-none absolute whitespace-pre-wrap break-words"
              style={{
                left: `${left}px`,
                top: `${top}px`,
                width: `${width}px`,
                fontFamily: FONT_PRESETS[overlay.fontFamily]?.cssFamily ?? FONT_PRESETS.sans.cssFamily,
                fontSize: `${fontSize}px`,
                fontWeight: overlay.fontWeight === 'bold' ? 700 : 400,
                lineHeight: 1.24,
                color: overlay.color || '#ffffff',
                textAlign: overlay.align,
                backgroundColor: overlay.backgroundColor || undefined,
                padding: hasPill
                  ? `${fontSize * 0.24}px ${fontSize * 0.44}px`
                  : `${fontSize * 0.12}px`,
                borderRadius: hasPill ? `${fontSize * 0.3}px` : undefined,
                transform: overlay.rotation ? `rotate(${overlay.rotation}deg)` : undefined,
                transformOrigin: 'center center',
                zIndex: overlay.zIndex,
              }}
            >
              {overlay.text}
            </div>
          );
        })}
    </div>
  );
}

function ProfileGridTile({
  project,
  mediaMap,
  isNew,
}: {
  project: Project;
  mediaMap: Record<string, MediaAsset>;
  isNew: boolean;
}) {
  const tileRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 120, height: 160 });

  useEffect(() => {
    const el = tileRef.current;
    if (!el) return;
    const update = () => {
      const rect = el.getBoundingClientRect();
      setSize({ width: rect.width, height: rect.height });
    };
    update();
    const obs = new ResizeObserver(update);
    obs.observe(el);
    return () => obs.disconnect();
  }, []);

  return (
    <div
      ref={tileRef}
      className="relative overflow-hidden bg-zinc-900"
      style={{ aspectRatio: '3 / 4' }}
    >
      <SlideViewport
        project={project}
        slideIndex={0}
        mediaMap={mediaMap}
        slideW={size.width}
        slideH={size.height}
        isActiveSlide={false}
        globalMuted
        slideEpoch={0}
        staticOnly
      />

      {project.slideCount > 1 && (
        <Layers className="pointer-events-none absolute top-1.5 right-1.5 h-3.5 w-3.5 text-white drop-shadow" />
      )}

      {isNew && (
        <span className="pointer-events-none absolute bottom-1.5 left-1.5 rounded bg-sky-500 px-1.5 py-0.5 text-[9px] font-semibold tracking-wide text-white uppercase shadow">
          New
        </span>
      )}
    </div>
  );
}

interface InstagramPreviewModalProps {
  open: boolean;
  project: Project;
  projects: Project[];
  mediaMap: Record<string, MediaAsset>;
  onUpdateCaption: (caption: string) => void;
  onClose: () => void;
}

export function InstagramPreviewModal({
  open,
  project,
  projects,
  mediaMap,
  onUpdateCaption,
  onClose,
}: InstagramPreviewModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const viewportRef = useRef<HTMLDivElement>(null);
  const [tab, setTab] = useState<PreviewTab>('post');
  const [currentSlide, setCurrentSlide] = useState(0);
  const [slideEpoch, setSlideEpoch] = useState(0);
  const [globalMuted, setGlobalMuted] = useState(true);
  const [viewportSize, setViewportSize] = useState({ width: 0, height: 0 });
  const [dragOffsetPx, setDragOffsetPx] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const [copiedCaption, setCopiedCaption] = useState(false);

  const swipeStartRef = useRef<{ x: number; pointerId: number } | null>(null);
  const pressOutsideRef = useRef(false);

  const slideDims = ASPECT_DIMENSIONS[project.aspectRatio];
  const cssAspectRatio = `${slideDims.width} / ${slideDims.height}`;
  const slideAspectNumeric = slideDims.width / slideDims.height;
  const maxSlide = Math.max(0, project.slideCount - 1);
  const captionValue = project.caption ?? '';

  const activeSlideHasVideo = useMemo(
    () =>
      project.frames.some((frame) => {
        if (!frame.mediaId || !frameIntersectsSlide(frame, currentSlide)) return false;
        return mediaMap[frame.mediaId]?.type === 'video';
      }),
    [project.frames, mediaMap, currentSlide],
  );

  const orderedGridProjects = useMemo(() => {
    const others = projects.filter((p) => p.id !== project.id);
    return [project, ...others].slice(0, 9);
  }, [project, projects]);

  const placeholderCount = useMemo(() => {
    const target = orderedGridProjects.length <= 6 ? 6 : 9;
    return Math.max(0, target - orderedGridProjects.length);
  }, [orderedGridProjects.length]);

  const goToSlide = useCallback(
    (index: number) => {
      const clamped = Math.max(0, Math.min(maxSlide, index));
      setCurrentSlide(clamped);
      setSlideEpoch((e) => e + 1);
    },
    [maxSlide],
  );

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open) {
      setTab('post');
      setCurrentSlide(0);
      setSlideEpoch((e) => e + 1);
      setDragOffsetPx(0);
      setIsDragging(false);
      setCopiedCaption(false);
      if (!dialog.open) {
        dialog.showModal();
      }
    } else if (dialog.open) {
      dialog.close();
    }
  }, [open]);

  // Safari fallback for closedby="any" light dismiss
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog || 'closedBy' in HTMLDialogElement.prototype) return;

    const isOutside = (e: PointerEvent) => {
      const r = dialog.getBoundingClientRect();
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    };

    const onDown = (e: PointerEvent) => {
      pressOutsideRef.current = isOutside(e);
    };
    const onUp = (e: PointerEvent) => {
      if (pressOutsideRef.current && isOutside(e)) {
        dialog.close();
      }
      pressOutsideRef.current = false;
    };

    dialog.addEventListener('pointerdown', onDown);
    dialog.addEventListener('pointerup', onUp);
    return () => {
      dialog.removeEventListener('pointerdown', onDown);
      dialog.removeEventListener('pointerup', onUp);
    };
  }, []);

  useEffect(() => {
    if (!open || tab !== 'post') return;
    const el = viewportRef.current;
    if (!el) return;

    const update = () => {
      const rect = el.getBoundingClientRect();
      setViewportSize({ width: rect.width, height: rect.height });
    };
    update();

    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => observer.disconnect();
  }, [open, tab, project.aspectRatio]);

  useEffect(() => {
    if (!open || tab !== 'post') return;
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target;
      if (target instanceof HTMLElement && (target.tagName === 'TEXTAREA' || target.tagName === 'INPUT')) {
        return;
      }
      if (event.key === 'ArrowLeft') {
        event.preventDefault();
        goToSlide(currentSlide - 1);
      } else if (event.key === 'ArrowRight') {
        event.preventDefault();
        goToSlide(currentSlide + 1);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, tab, currentSlide, goToSlide]);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    swipeStartRef.current = { x: e.clientX, pointerId: e.pointerId };
    setIsDragging(true);
    setDragOffsetPx(0);
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!swipeStartRef.current || swipeStartRef.current.pointerId !== e.pointerId) return;
    let delta = e.clientX - swipeStartRef.current.x;
    if ((currentSlide === 0 && delta > 0) || (currentSlide === maxSlide && delta < 0)) {
      delta *= 0.28;
    }
    setDragOffsetPx(delta);
  };

  const finishSwipe = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!swipeStartRef.current || swipeStartRef.current.pointerId !== e.pointerId) return;
    const delta = e.clientX - swipeStartRef.current.x;
    const threshold = Math.max(48, viewportSize.width * 0.16);
    if (delta <= -threshold && currentSlide < maxSlide) {
      goToSlide(currentSlide + 1);
    } else if (delta >= threshold && currentSlide > 0) {
      goToSlide(currentSlide - 1);
    }
    swipeStartRef.current = null;
    setIsDragging(false);
    setDragOffsetPx(0);
  };

  const handleCopyCaption = async () => {
    if (!captionValue) return;
    try {
      await navigator.clipboard.writeText(captionValue);
    } catch {
      const textarea = document.createElement('textarea');
      textarea.value = captionValue;
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
    }
    setCopiedCaption(true);
    window.setTimeout(() => setCopiedCaption(false), 1800);
  };

  const dialogMaxWidth =
    tab === 'profile'
      ? '460px'
      : `min(430px, calc((100dvh - 300px) * ${slideAspectNumeric} + 24px))`;

  return (
    <dialog
      ref={dialogRef}
      {...({ closedby: 'any' } as Record<string, string>)}
      aria-labelledby="preview-modal-title"
      onClose={onClose}
      className="m-auto w-full overscroll-contain bg-transparent p-3 text-zinc-100 outline-none backdrop:overflow-hidden backdrop:bg-black/80 backdrop:backdrop-blur-md backdrop:[overscroll-behavior:contain]"
      style={{ maxWidth: dialogMaxWidth, minWidth: tab === 'post' ? '340px' : undefined }}
    >
      <div className="flex max-h-[calc(100dvh-1.5rem)] flex-col overflow-hidden rounded-2xl border border-zinc-800/90 bg-[#0d0d10] shadow-2xl shadow-black/80">
        {/* Header with Post / Profile Grid tabs */}
        <div className="flex shrink-0 items-center justify-between gap-2 border-b border-zinc-800/70 px-3.5 py-2.5">
          <div className="flex items-center gap-2.5">
            <div className="h-7 w-7 shrink-0 rounded-full bg-gradient-to-tr from-amber-400 via-rose-500 to-fuchsia-600 p-[1.5px]">
              <div className="flex h-full w-full items-center justify-center rounded-full bg-zinc-950 text-[10px] font-bold text-white">
                Y
              </div>
            </div>
            <h1 id="preview-modal-title" className="text-xs font-semibold text-white">
              yourhandle
            </h1>
          </div>

          <div
            role="tablist"
            aria-label="Preview mode"
            className="flex items-center rounded-lg border border-zinc-800 bg-zinc-950 p-0.5"
          >
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'post'}
              onClick={() => setTab('post')}
              className={`rounded-md px-2.5 py-1 text-[11px] font-medium transition ${
                tab === 'post'
                  ? 'bg-zinc-800 text-white shadow-sm'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              Post
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'profile'}
              onClick={() => setTab('profile')}
              className={`rounded-md px-2.5 py-1 text-[11px] font-medium transition ${
                tab === 'profile'
                  ? 'bg-zinc-800 text-white shadow-sm'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              Profile Grid
            </button>
          </div>

          <button
            type="button"
            aria-label="Close preview"
            onClick={() => dialogRef.current?.close()}
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-zinc-400 transition hover:bg-white/10 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="min-h-0 flex-1 overflow-y-auto">
          {tab === 'post' ? (
            <>
              <div
                ref={viewportRef}
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={finishSwipe}
                onPointerCancel={finishSwipe}
                className="relative w-full cursor-grab touch-pan-y select-none overflow-hidden bg-black active:cursor-grabbing"
                style={{ aspectRatio: cssAspectRatio }}
              >
                <div
                  className={`flex h-full w-full ${
                    isDragging ? '' : 'transition-transform duration-300 ease-out'
                  }`}
                  style={{
                    transform: `translate3d(${-currentSlide * 100}%, 0, 0) translate3d(${dragOffsetPx}px, 0, 0)`,
                  }}
                >
                  {Array.from({ length: project.slideCount }, (_, idx) => (
                    <SlideViewport
                      key={idx}
                      project={project}
                      slideIndex={idx}
                      mediaMap={mediaMap}
                      slideW={viewportSize.width}
                      slideH={viewportSize.height}
                      isActiveSlide={open && tab === 'post' && idx === currentSlide}
                      globalMuted={globalMuted}
                      slideEpoch={slideEpoch}
                    />
                  ))}
                </div>

                <div className="pointer-events-none absolute top-3 right-3 rounded-full bg-black/65 px-2.5 py-1 text-[11px] font-medium text-white backdrop-blur-sm tabular-nums">
                  {currentSlide + 1} / {project.slideCount}
                </div>

                {currentSlide > 0 && (
                  <button
                    type="button"
                    aria-label="Previous slide"
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={() => goToSlide(currentSlide - 1)}
                    className="absolute top-1/2 left-2.5 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full bg-black/55 text-white backdrop-blur-sm transition hover:bg-black/80"
                  >
                    <ChevronLeft className="h-4.5 w-4.5" />
                  </button>
                )}
                {currentSlide < maxSlide && (
                  <button
                    type="button"
                    aria-label="Next slide"
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={() => goToSlide(currentSlide + 1)}
                    className="absolute top-1/2 right-2.5 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full bg-black/55 text-white backdrop-blur-sm transition hover:bg-black/80"
                  >
                    <ChevronRight className="h-4.5 w-4.5" />
                  </button>
                )}

                {activeSlideHasVideo && (
                  <button
                    type="button"
                    aria-label={globalMuted ? 'Unmute video preview' : 'Mute video preview'}
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={() => setGlobalMuted((m) => !m)}
                    className="absolute right-3 bottom-3 flex h-7 w-7 items-center justify-center rounded-full bg-black/65 text-white backdrop-blur-sm transition hover:bg-black/85"
                  >
                    {globalMuted ? (
                      <VolumeX className="h-3.5 w-3.5" />
                    ) : (
                      <Volume2 className="h-3.5 w-3.5" />
                    )}
                  </button>
                )}
              </div>

              <div className="flex flex-col gap-3 px-3.5 py-3">
                <div className="relative flex items-center justify-between">
                  <div className="flex items-center gap-3.5 text-zinc-200">
                    <Heart className="h-5 w-5" />
                    <MessageCircle className="h-5 w-5" />
                    <Send className="h-5 w-5" />
                  </div>

                  {project.slideCount > 1 && (
                    <div
                      className="absolute left-1/2 flex -translate-x-1/2 items-center gap-1.5"
                      role="tablist"
                      aria-label="Slides"
                    >
                      {Array.from({ length: project.slideCount }, (_, idx) => {
                        const active = idx === currentSlide;
                        return (
                          <button
                            key={idx}
                            type="button"
                            role="tab"
                            aria-selected={active}
                            aria-label={`Go to slide ${idx + 1}`}
                            onClick={() => goToSlide(idx)}
                            className={`h-1.5 w-1.5 rounded-full transition-all ${
                              active ? 'bg-sky-400' : 'bg-zinc-600 hover:bg-zinc-400'
                            }`}
                          />
                        );
                      })}
                    </div>
                  )}

                  <Bookmark className="h-5 w-5 text-zinc-200" />
                </div>

                {/* Caption & Hashtags composer */}
                <div className="flex flex-col gap-1.5 rounded-xl border border-zinc-800/80 bg-zinc-950/60 p-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <label
                      htmlFor="ig-caption-input"
                      className="text-[11px] font-medium text-zinc-300"
                    >
                      Caption &amp; Hashtags
                    </label>
                    <div className="flex items-center gap-2">
                      <span className="text-[10px] text-zinc-500 tabular-nums">
                        {captionValue.length} / 2200
                      </span>
                      <button
                        type="button"
                        disabled={!captionValue}
                        onClick={() => void handleCopyCaption()}
                        className="inline-flex items-center gap-1 rounded-md border border-zinc-700/80 bg-zinc-900 px-2 py-0.5 text-[10px] font-medium text-zinc-200 transition hover:bg-zinc-800 disabled:cursor-not-allowed disabled:opacity-40"
                      >
                        {copiedCaption ? (
                          <>
                            <Check className="h-2.5 w-2.5 text-emerald-400" />
                            Copied
                          </>
                        ) : (
                          <>
                            <Copy className="h-2.5 w-2.5" />
                            Copy
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                  <textarea
                    id="ig-caption-input"
                    value={captionValue}
                    maxLength={2200}
                    rows={3}
                    onChange={(e) => onUpdateCaption(e.target.value)}
                    placeholder="Write a caption and hashtags for this post..."
                    className="w-full resize-none rounded-lg border border-zinc-800 bg-zinc-900/70 px-2.5 py-2 text-xs leading-relaxed text-zinc-100 placeholder-zinc-500 outline-none focus:border-zinc-600"
                  />
                </div>
              </div>
            </>
          ) : (
            /* Profile Grid Preview */
            <div className="flex flex-col">
              {/* Profile header */}
              <div className="flex items-center gap-4 px-5 py-4">
                <div className="h-16 w-16 shrink-0 rounded-full bg-gradient-to-tr from-amber-400 via-rose-500 to-fuchsia-600 p-[2px]">
                  <div className="flex h-full w-full items-center justify-center rounded-full bg-zinc-950 text-lg font-bold text-white">
                    Y
                  </div>
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold text-white">yourhandle</p>
                  <div className="mt-2 flex items-center gap-5 text-center">
                    <div>
                      <p className="text-xs font-semibold text-white tabular-nums">
                        {projects.length}
                      </p>
                      <p className="text-[10px] text-zinc-500">posts</p>
                    </div>
                    <div>
                      <p className="text-xs font-semibold text-white">2.4K</p>
                      <p className="text-[10px] text-zinc-500">followers</p>
                    </div>
                    <div>
                      <p className="text-xs font-semibold text-white">312</p>
                      <p className="text-[10px] text-zinc-500">following</p>
                    </div>
                  </div>
                </div>
              </div>

              {/* Posts tab bar */}
              <div className="flex items-center justify-center border-t border-zinc-800/80 py-2">
                <div className="inline-flex items-center gap-1.5 border-b border-white pb-1 text-[11px] font-medium text-white">
                  <Grid3X3 className="h-3.5 w-3.5" />
                  Posts
                </div>
              </div>

              {/* 3-column 3:4 profile grid */}
              <div className="grid grid-cols-3 gap-[2px] bg-black p-[2px]">
                {orderedGridProjects.map((item) => (
                  <ProfileGridTile
                    key={item.id}
                    project={item}
                    mediaMap={mediaMap}
                    isNew={item.id === project.id}
                  />
                ))}
                {Array.from({ length: placeholderCount }, (_, idx) => (
                  <div
                    key={`ph-${idx}`}
                    className="bg-zinc-900/70"
                    style={{ aspectRatio: '3 / 4' }}
                  />
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </dialog>
  );
}
