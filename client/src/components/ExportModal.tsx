import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  Clock,
  Copy,
  Download,
  ExternalLink,
  Film,
  FolderArchive,
  Layers,
  Loader2,
  Play,
  RefreshCw,
  Smartphone,
  X,
} from 'lucide-react';
import type {
  ExportJob,
  ExportMode,
  ImageExportFormat,
  Project,
  ReelEasing,
} from '@shared/types';
import { api } from '../api/client';
import { renderTextOverlaysToDataUrls } from '../utils/renderTextOverlays';

const REEL_SPEED_OPTIONS = [
  { value: 2, label: '2s' },
  { value: 3, label: '3s' },
  { value: 4.5, label: '4.5s' },
] as const;

const IMAGE_FORMAT_OPTIONS: Array<{ value: ImageExportFormat; label: string }> = [
  { value: 'jpg', label: 'JPG' },
  { value: 'png', label: 'PNG' },
];

const REEL_EASING_OPTIONS: Array<{ value: ReelEasing; label: string }> = [
  { value: 'smooth', label: 'Smooth' },
  { value: 'steady', label: 'Steady' },
];

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function formatRecentLabel(item: ExportJob): string {
  if (item.mode === 'reel') {
    const dur = item.slides?.[0]?.duration;
    return dur ? `Reel · ${dur.toFixed(1)}s` : 'Reel · MP4';
  }
  const fmt = item.imageFormat === 'png' ? ' PNG' : '';
  return `Carousel · ${item.slides.length || item.totalSlides}p${fmt}`;
}

interface ExportModalProps {
  open: boolean;
  project: Project;
  onClose: () => void;
}

export function ExportModal({ open, project, onClose }: ExportModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const pollTimerRef = useRef<number | null>(null);
  const pressOutsideRef = useRef(false);
  const activeRunIdRef = useRef(0);
  const projectRef = useRef<Project>(project);
  projectRef.current = project;

  const [mode, setMode] = useState<ExportMode>('carousel');
  const [imageFormat, setImageFormat] = useState<ImageExportFormat>('jpg');
  const [secondsPerSlide, setSecondsPerSlide] = useState<number>(3);
  const [reelEasing, setReelEasing] = useState<ReelEasing>('smooth');
  const [job, setJob] = useState<ExportJob | null>(null);
  const [recentExports, setRecentExports] = useState<ExportJob[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [isStarting, setIsStarting] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState(false);

  const stopPolling = useCallback(() => {
    if (pollTimerRef.current !== null) {
      window.clearTimeout(pollTimerRef.current);
      pollTimerRef.current = null;
    }
  }, []);

  const loadRecentExports = useCallback(async (projectId: string) => {
    try {
      const list = await api.listProjectExports(projectId);
      setRecentExports(list.filter((item) => item.status === 'done'));
    } catch {
      // Non-critical strip
    }
  }, []);

  const startExport = useCallback(
    async (
      targetMode: ExportMode,
      targetSpeed: number,
      targetFormat: ImageExportFormat,
      targetEasing: ReelEasing,
    ) => {
      stopPolling();
      const runId = ++activeRunIdRef.current;
      setIsStarting(true);
      setError(null);
      setJob(null);
      setCopiedUrl(false);

      const poll = async (exportId: string) => {
        if (runId !== activeRunIdRef.current) return;
        try {
          const nextJob = await api.getExport(exportId);
          if (runId !== activeRunIdRef.current) return;
          setJob(nextJob);

          if (nextJob.status === 'error') {
            setError(nextJob.error || 'Export failed during rendering.');
            return;
          }
          if (nextJob.status === 'done') {
            void loadRecentExports(projectRef.current.id);
            return;
          }
          pollTimerRef.current = window.setTimeout(() => {
            void poll(exportId);
          }, 600);
        } catch (err) {
          if (runId !== activeRunIdRef.current) return;
          setError(
            err instanceof Error ? err.message : 'Lost connection while checking export status.',
          );
        }
      };

      try {
        const renderedTextOverlays = await renderTextOverlaysToDataUrls(projectRef.current);
        if (runId !== activeRunIdRef.current) return;

        const created = await api.startExport(projectRef.current.id, {
          mode: targetMode,
          secondsPerSlide: targetSpeed,
          imageFormat: targetFormat,
          reelEasing: targetEasing,
          renderedTextOverlays,
        });
        if (runId !== activeRunIdRef.current) return;
        setIsStarting(false);
        setJob(created);

        if (created.status === 'error') {
          setError(created.error || 'Export failed to start.');
          return;
        }
        if (created.status === 'done') {
          void loadRecentExports(projectRef.current.id);
          return;
        }
        pollTimerRef.current = window.setTimeout(() => {
          void poll(created.id);
        }, 600);
      } catch (err) {
        if (runId !== activeRunIdRef.current) return;
        setIsStarting(false);
        setError(err instanceof Error ? err.message : 'Could not start export.');
      }
    },
    [loadRecentExports, stopPolling],
  );

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open) {
      if (!dialog.open) {
        dialog.showModal();
      }
      setMode('carousel');
      void loadRecentExports(project.id);
      void startExport('carousel', secondsPerSlide, imageFormat, reelEasing);
    } else {
      activeRunIdRef.current += 1;
      stopPolling();
      if (dialog.open) {
        dialog.close();
      }
    }

    return () => {
      stopPolling();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, project.id, loadRecentExports, startExport, stopPolling]);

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

  const handleModeChange = (nextMode: ExportMode) => {
    setMode(nextMode);
    void startExport(nextMode, secondsPerSlide, imageFormat, reelEasing);
  };

  const handleFormatChange = (nextFormat: ImageExportFormat) => {
    setImageFormat(nextFormat);
    if (mode === 'carousel') {
      void startExport('carousel', secondsPerSlide, nextFormat, reelEasing);
    }
  };

  const handleSpeedChange = (nextSpeed: number) => {
    setSecondsPerSlide(nextSpeed);
    if (mode === 'reel') {
      void startExport('reel', nextSpeed, imageFormat, reelEasing);
    }
  };

  const handleEasingChange = (nextEasing: ReelEasing) => {
    setReelEasing(nextEasing);
    if (mode === 'reel') {
      void startExport('reel', secondsPerSlide, imageFormat, nextEasing);
    }
  };

  const handleSelectRecent = (recent: ExportJob) => {
    activeRunIdRef.current += 1;
    stopPolling();
    setIsStarting(false);
    setError(null);
    setCopiedUrl(false);
    setJob(recent);
    setMode(recent.mode ?? 'carousel');
    if (recent.imageFormat) setImageFormat(recent.imageFormat);
    if (recent.reelEasing) setReelEasing(recent.reelEasing);
  };

  const handleCopyShareUrl = async () => {
    if (!job?.shareUrl) return;
    try {
      await navigator.clipboard.writeText(job.shareUrl);
      setCopiedUrl(true);
      window.setTimeout(() => setCopiedUrl(false), 2000);
    } catch {
      const input = document.createElement('input');
      input.value = job.shareUrl;
      document.body.appendChild(input);
      input.select();
      document.execCommand('copy');
      document.body.removeChild(input);
      setCopiedUrl(true);
      window.setTimeout(() => setCopiedUrl(false), 2000);
    }
  };

  const isRendering = isStarting || job?.status === 'queued' || job?.status === 'rendering';
  const progressPct = Math.max(0, Math.min(100, Math.round(job?.progress ?? 0)));
  const currentSlideDisplay = Math.max(1, job?.currentSlide || 1);
  const totalSlidesDisplay = job?.totalSlides || project.slideCount;
  const activeJobMode = job?.mode ?? mode;
  const reelSlide = job?.slides?.[0];
  const reelUrl = job?.reelUrl || reelSlide?.url;

  return (
    <dialog
      ref={dialogRef}
      {...({ closedby: 'any' } as Record<string, string>)}
      aria-labelledby="export-modal-title"
      onClose={onClose}
      className="m-auto w-full max-w-3xl overscroll-contain bg-transparent p-4 text-zinc-100 outline-none backdrop:overflow-hidden backdrop:bg-black/80 backdrop:backdrop-blur-md backdrop:[overscroll-behavior:contain]"
    >
      <div className="flex max-h-[calc(100dvh-2rem)] flex-col overflow-hidden rounded-2xl border border-zinc-800 bg-[#121216] shadow-2xl shadow-black/80">
        {/* Header */}
        <div className="flex shrink-0 flex-col gap-3 border-b border-zinc-800/80 px-5 py-4">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h1 id="export-modal-title" className="text-base font-semibold text-white">
                Export {mode === 'reel' ? 'Panning Reel' : 'Carousel'}
              </h1>
              <p className="mt-0.5 text-xs text-zinc-400">
                {project.name} · {project.slideCount}{' '}
                {project.slideCount === 1 ? 'slide' : 'slides'} · {project.aspectRatio}
              </p>
            </div>
            <button
              type="button"
              aria-label="Close export modal"
              onClick={() => dialogRef.current?.close()}
              className="flex h-8 w-8 items-center justify-center rounded-lg text-zinc-400 transition hover:bg-white/10 hover:text-white"
            >
              <X className="h-4.5 w-4.5" />
            </button>
          </div>

          {/* Mode switch + Format / Speed & Motion */}
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div
              role="group"
              aria-label="Export mode"
              className="inline-flex rounded-lg border border-zinc-800 bg-zinc-950/70 p-0.5"
            >
              <button
                type="button"
                aria-pressed={mode === 'carousel'}
                onClick={() => handleModeChange('carousel')}
                className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition ${
                  mode === 'carousel'
                    ? 'bg-zinc-200 text-zinc-950 shadow-sm'
                    : 'text-zinc-400 hover:text-zinc-100'
                }`}
              >
                <Layers className="h-3.5 w-3.5" />
                Carousel Slides
              </button>
              <button
                type="button"
                aria-pressed={mode === 'reel'}
                onClick={() => handleModeChange('reel')}
                className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition ${
                  mode === 'reel'
                    ? 'bg-zinc-200 text-zinc-950 shadow-sm'
                    : 'text-zinc-400 hover:text-zinc-100'
                }`}
              >
                <Film className="h-3.5 w-3.5" />
                Panning Reel MP4
              </button>
            </div>

            {mode === 'carousel' ? (
              <div className="flex items-center gap-2">
                <span className="text-[11px] text-zinc-400">Format</span>
                <div
                  role="group"
                  aria-label="Image export format"
                  className="inline-flex rounded-lg border border-zinc-800 bg-zinc-950/70 p-0.5"
                >
                  {IMAGE_FORMAT_OPTIONS.map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      aria-pressed={imageFormat === opt.value}
                      onClick={() => handleFormatChange(opt.value)}
                      className={`rounded-md px-2.5 py-1 text-[11px] font-medium transition ${
                        imageFormat === opt.value
                          ? 'bg-zinc-700 text-white'
                          : 'text-zinc-400 hover:text-zinc-200'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <div className="flex flex-wrap items-center gap-3">
                <div className="flex items-center gap-1.5">
                  <span className="text-[11px] text-zinc-400">Speed</span>
                  <div
                    role="group"
                    aria-label="Panning speed per slide"
                    className="inline-flex rounded-lg border border-zinc-800 bg-zinc-950/70 p-0.5"
                  >
                    {REEL_SPEED_OPTIONS.map((opt) => (
                      <button
                        key={opt.value}
                        type="button"
                        aria-pressed={secondsPerSlide === opt.value}
                        onClick={() => handleSpeedChange(opt.value)}
                        className={`rounded-md px-2 py-1 text-[11px] font-medium tabular-nums transition ${
                          secondsPerSlide === opt.value
                            ? 'bg-zinc-700 text-white'
                            : 'text-zinc-400 hover:text-zinc-200'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex items-center gap-1.5">
                  <span className="text-[11px] text-zinc-400">Motion</span>
                  <div
                    role="group"
                    aria-label="Reel panning motion"
                    className="inline-flex rounded-lg border border-zinc-800 bg-zinc-950/70 p-0.5"
                  >
                    {REEL_EASING_OPTIONS.map((opt) => (
                      <button
                        key={opt.value}
                        type="button"
                        aria-pressed={reelEasing === opt.value}
                        onClick={() => handleEasingChange(opt.value)}
                        className={`rounded-md px-2 py-1 text-[11px] font-medium transition ${
                          reelEasing === opt.value
                            ? 'bg-zinc-700 text-white'
                            : 'text-zinc-400 hover:text-zinc-200'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Recent Exports quick-switcher */}
          {recentExports.length > 0 && (
            <div className="flex items-center gap-2 overflow-x-auto pt-0.5">
              <span className="inline-flex shrink-0 items-center gap-1 text-[10px] font-medium tracking-wider text-zinc-500 uppercase">
                <Clock className="h-3 w-3" />
                Recent
              </span>
              <div className="flex items-center gap-1.5">
                {recentExports.slice(0, 6).map((item) => {
                  const selected = job?.id === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => handleSelectRecent(item)}
                      className={`shrink-0 rounded-full border px-2.5 py-0.5 text-[10px] font-medium tabular-nums transition ${
                        selected
                          ? 'border-white/40 bg-white/15 text-white'
                          : 'border-zinc-800 bg-zinc-900/70 text-zinc-400 hover:border-zinc-700 hover:text-zinc-200'
                      }`}
                    >
                      {formatRecentLabel(item)}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Body */}
        <div className="min-h-0 flex-1 overflow-y-auto p-5">
          {isRendering && (
            <div className="flex flex-col items-center justify-center py-12 text-center">
              <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-white/[0.06] text-white">
                <Loader2 className="h-6 w-6 animate-spin" />
              </div>
              <p className="text-sm font-medium text-white">
                {mode === 'reel'
                  ? 'Rendering smooth panning reel...'
                  : `Rendering slide ${currentSlideDisplay} of ${totalSlidesDisplay}...`}
              </p>
              <p className="mt-1 text-xs text-zinc-400">
                {mode === 'reel'
                  ? 'Animating continuous strip across all slides'
                  : 'Rendering slides in parallel with seamless edges'}
              </p>

              <div className="mt-6 w-full max-w-md">
                <div className="h-2 overflow-hidden rounded-full bg-zinc-800">
                  <div
                    className="h-full rounded-full bg-white transition-all duration-300 ease-out"
                    style={{ width: `${Math.max(4, progressPct)}%` }}
                  />
                </div>
                <div className="mt-2 flex items-center justify-between text-xs text-zinc-400 tabular-nums">
                  <span>{job?.status === 'queued' ? 'Queued' : 'Rendering'}</span>
                  <span>{progressPct}%</span>
                </div>
              </div>
            </div>
          )}

          {!isRendering && error && (
            <div className="flex flex-col items-center justify-center py-10 text-center">
              <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-red-500/15 text-red-400">
                <AlertCircle className="h-6 w-6" />
              </div>
              <h2 className="text-sm font-semibold text-white">Export failed</h2>
              <p className="mt-1.5 max-w-md text-xs leading-relaxed text-zinc-400">{error}</p>
              <button
                type="button"
                onClick={() => void startExport(mode, secondsPerSlide, imageFormat, reelEasing)}
                className="mt-5 inline-flex items-center gap-1.5 rounded-lg bg-white px-4 py-2 text-xs font-semibold text-zinc-950 transition hover:bg-zinc-200"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Retry Export
              </button>
            </div>
          )}

          {!isRendering && !error && job?.status === 'done' && (
            <div className="flex flex-col gap-5">
              {/* Top action bar */}
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-500/25 bg-emerald-500/[0.06] px-4 py-3">
                <div className="flex items-center gap-2.5">
                  <div className="flex h-7 w-7 items-center justify-center rounded-full bg-emerald-500 text-zinc-950">
                    <Check className="h-4 w-4 stroke-[2.5]" />
                  </div>
                  <div>
                    <p className="text-sm font-medium text-white">
                      {activeJobMode === 'reel' ? 'Panning reel ready' : 'Ready to post'}
                    </p>
                    <p className="text-xs text-zinc-400">
                      {activeJobMode === 'reel' && reelSlide
                        ? `${reelSlide.width}×${reelSlide.height} · ${formatBytes(reelSlide.sizeBytes)}${
                            reelSlide.duration ? ` · ${reelSlide.duration.toFixed(1)}s` : ''
                          }`
                        : `${job.slides.length} ${job.slides.length === 1 ? 'slide' : 'slides'} rendered`}
                    </p>
                  </div>
                </div>

                {activeJobMode === 'reel' && reelUrl ? (
                  <a
                    href={reelUrl}
                    download="panning_reel.mp4"
                    className="inline-flex items-center gap-1.5 rounded-lg bg-white px-4 py-2 text-xs font-semibold text-zinc-950 shadow-sm transition hover:bg-zinc-200"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Download Reel (.mp4)
                  </a>
                ) : (
                  job.zipUrl && (
                    <a
                      href={job.zipUrl}
                      download
                      className="inline-flex items-center gap-1.5 rounded-lg bg-white px-4 py-2 text-xs font-semibold text-zinc-950 shadow-sm transition hover:bg-zinc-200"
                    >
                      <FolderArchive className="h-3.5 w-3.5" />
                      Download All (.zip)
                    </a>
                  )
                )}
              </div>

              {/* Reel inline player */}
              {activeJobMode === 'reel' && reelUrl && (
                <div className="flex justify-center rounded-xl border border-zinc-800 bg-black p-3">
                  <video
                    src={reelUrl}
                    controls
                    playsInline
                    autoPlay
                    loop
                    className="max-h-[380px] w-auto rounded-lg"
                  />
                </div>
              )}

              {/* Send to Phone (Wi-Fi) QR Card */}
              {job.shareUrl && (
                <div className="flex flex-col gap-4 rounded-xl border border-zinc-800 bg-zinc-950/60 p-4 sm:flex-row sm:items-center">
                  {job.qrCodeDataUrl && (
                    <div className="shrink-0 overflow-hidden rounded-xl bg-white p-2 shadow-sm">
                      <img
                        src={job.qrCodeDataUrl}
                        alt="QR code to open exported carousel on your phone"
                        className="h-28 w-28"
                      />
                    </div>
                  )}

                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 text-sm font-medium text-white">
                      <Smartphone className="h-4 w-4 text-zinc-300" />
                      Send to Phone (Wi-Fi)
                    </div>
                    <p className="mt-1 text-xs leading-relaxed text-zinc-400">
                      Open on your phone on the same Wi-Fi to save directly to your camera roll.
                    </p>

                    <div className="mt-3 flex flex-wrap items-center gap-2">
                      <code className="min-w-0 flex-1 truncate rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 py-1.5 text-[11px] text-zinc-200">
                        {job.shareUrl}
                      </code>
                      <button
                        type="button"
                        onClick={() => void handleCopyShareUrl()}
                        className="inline-flex h-8 shrink-0 items-center gap-1 rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 text-xs font-medium text-zinc-100 transition hover:bg-zinc-800"
                      >
                        {copiedUrl ? (
                          <>
                            <Check className="h-3.5 w-3.5 text-emerald-400" />
                            Copied
                          </>
                        ) : (
                          <>
                            <Copy className="h-3.5 w-3.5" />
                            Copy
                          </>
                        )}
                      </button>
                      <a
                        href={job.shareUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex h-8 shrink-0 items-center gap-1 rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 text-xs font-medium text-zinc-100 transition hover:bg-zinc-800"
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                        Open
                      </a>
                    </div>
                  </div>
                </div>
              )}

              {/* Carousel rendered slides list/grid */}
              {activeJobMode !== 'reel' && (
                <div>
                  <h2 className="mb-2.5 text-xs font-medium tracking-wider text-zinc-400 uppercase">
                    Rendered Slides
                  </h2>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    {job.slides.map((slide) => {
                      const extBadge =
                        slide.type === 'video'
                          ? 'MP4'
                          : slide.filename.toLowerCase().endsWith('.png')
                            ? 'PNG'
                            : 'JPG';

                      return (
                        <div
                          key={slide.filename}
                          className="flex items-center gap-3 rounded-xl border border-zinc-800 bg-zinc-950/50 p-2.5"
                        >
                          <div className="relative h-20 w-16 shrink-0 overflow-hidden rounded-lg bg-black">
                            {slide.type === 'video' ? (
                              <a
                                href={slide.url}
                                target="_blank"
                                rel="noopener noreferrer"
                                aria-label={`Open ${slide.filename} video`}
                                className="group/vid relative block h-full w-full"
                              >
                                <video
                                  src={`${slide.url}#t=0.1`}
                                  muted
                                  playsInline
                                  preload="metadata"
                                  className="h-full w-full object-cover"
                                />
                                <span className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/25 transition group-hover/vid:bg-black/40">
                                  <span className="flex h-7 w-7 items-center justify-center rounded-full bg-black/70 text-white ring-1 ring-white/25 backdrop-blur-sm transition group-hover/vid:scale-105">
                                    <Play className="ml-0.5 h-3 w-3 fill-current" />
                                  </span>
                                </span>
                              </a>
                            ) : (
                              <img
                                src={slide.url}
                                alt={slide.filename}
                                className="h-full w-full object-cover"
                              />
                            )}
                          </div>

                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5">
                              <span className="truncate text-xs font-medium text-zinc-100">
                                {slide.filename}
                              </span>
                              <span
                                className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase ${
                                  slide.type === 'video'
                                    ? 'bg-violet-500/20 text-violet-300'
                                    : extBadge === 'PNG'
                                      ? 'bg-sky-500/20 text-sky-300'
                                      : 'bg-zinc-800 text-zinc-300'
                                }`}
                              >
                                {extBadge}
                              </span>
                            </div>
                            <p className="mt-1 text-[11px] text-zinc-500 tabular-nums">
                              {slide.width}×{slide.height} · {formatBytes(slide.sizeBytes)}
                            </p>
                            <a
                              href={slide.url}
                              download={slide.filename}
                              className="mt-2 inline-flex items-center gap-1 rounded-md border border-zinc-700/80 bg-zinc-900 px-2.5 py-1 text-[11px] font-medium text-zinc-100 transition hover:bg-zinc-800"
                            >
                              <Download className="h-3 w-3" />
                              Download
                            </a>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </dialog>
  );
}
