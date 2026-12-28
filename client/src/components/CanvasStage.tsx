import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type React from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Copy,
  Grid3x3,
  Maximize2,
  Minus,
  Plus,
  Trash2,
} from 'lucide-react';
import {
  ASPECT_DIMENSIONS,
  type CanvasFrame,
  type FrameAlignMode,
  type MediaAsset,
  type Project,
  type TextOverlay,
} from '@shared/types';
import { frameIntersectsSlide } from '@shared/cropMath';
import { useCanvasInteractions, type SnapGuide } from '../hooks/useCanvasInteractions';
import { CanvasFrameItem, FRAME_SWAP_MIME } from './CanvasFrameItem';
import { TextOverlayItem } from './TextOverlayItem';
import { FrameContextMenu } from './FrameContextMenu';
import { SnapGuides } from './SnapGuides';

export interface CanvasStageProps {
  project: Project;
  mediaMap: Record<string, MediaAsset>;
  selectedFrameId: string | null;
  selectedTextId: string | null;
  isCropping: boolean;
  onSetCropping: (cropping: boolean) => void;
  onSelectFrame: (id: string | null) => void;
  onSelectText: (id: string | null) => void;
  onUpdateFrame: (id: string, patch: Partial<CanvasFrame>, recordHistory?: boolean) => void;
  onDeleteFrame: (id: string) => void;
  onAddFreeformFrame: (mediaId: string | null, x: number, y: number) => void;
  onDropMediaOnFrame: (frameId: string, mediaId: string) => void;
  onSwapFrameMedia: (sourceFrameId: string, targetFrameId: string) => void;
  onUpdateText: (id: string, patch: Partial<TextOverlay>, recordHistory?: boolean) => void;
  onDeleteText: (id: string) => void;
  onInsertSlide: (afterIndex: number) => void;
  onDuplicateSlide: (slideIndex: number) => void;
  onMoveSlide: (slideIndex: number, direction: 'left' | 'right') => void;
  onDeleteSlide: (slideIndex: number) => void;
  onCommitHistory: () => void;
  onReorderFrame: (id: string, direction: 'forward' | 'backward') => void;
  onDuplicateFrame: (id: string) => void;
  onFitFrameToMedia: (id: string) => void;
  onAlignFrame: (id: string, mode: FrameAlignMode) => void;
  onClearFrameMedia: (id: string) => void;
  onDropExternalFiles: (files: File[], targetFrameId: string | null, x: number, y: number) => void;
}

const BASE_SLIDE_W = 420;
const MIN_ZOOM = 0.25;
const MAX_ZOOM = 2.5;
const VIEWPORT_PAD_X = 72;
const VIEWPORT_PAD_Y = 88;
const MEDIA_MIME = 'application/x-seamless-media';

function clampZoom(z: number): number {
  return Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, z));
}

function readData(e: React.DragEvent, mime: string): string | null {
  const custom = e.dataTransfer.getData(mime);
  return custom || null;
}

function hasType(e: React.DragEvent, mime: string): boolean {
  const types = Array.from(e.dataTransfer.types || []);
  return types.includes(mime);
}

function isExternalFileDrag(e: React.DragEvent): boolean {
  return (
    hasType(e, 'Files') &&
    !hasType(e, MEDIA_MIME) &&
    !hasType(e, FRAME_SWAP_MIME)
  );
}

function isTypingOrDialogOpen(target: EventTarget | null): boolean {
  if (document.querySelector('dialog[open]')) return true;
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return (
    tag === 'INPUT' ||
    tag === 'TEXTAREA' ||
    tag === 'SELECT' ||
    target.isContentEditable
  );
}

export function CanvasStage({
  project,
  mediaMap,
  selectedFrameId,
  selectedTextId,
  isCropping,
  onSetCropping,
  onSelectFrame,
  onSelectText,
  onUpdateFrame,
  onDeleteFrame,
  onAddFreeformFrame,
  onDropMediaOnFrame,
  onSwapFrameMedia,
  onUpdateText,
  onInsertSlide,
  onDuplicateSlide,
  onMoveSlide,
  onDeleteSlide,
  onCommitHistory,
  onReorderFrame,
  onDuplicateFrame,
  onFitFrameToMedia,
  onAlignFrame,
  onClearFrameMedia,
  onDropExternalFiles,
}: CanvasStageProps) {
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const stripRef = useRef<HTMLDivElement | null>(null);

  const [viewportSize, setViewportSize] = useState({ width: 1000, height: 640 });
  const [zoomMode, setZoomMode] = useState<'fit' | 'manual'>('fit');
  const [manualZoom, setManualZoom] = useState(0.8);
  const [dropState, setDropState] = useState<{ frameId: string; mode: 'media' | 'swap' } | null>(
    null,
  );
  const [isDraggingMediaOverCanvas, setIsDraggingMediaOverCanvas] = useState(false);
  const [showSafeGrid, setShowSafeGrid] = useState(false);
  const [textSnapGuides, setTextSnapGuides] = useState<SnapGuide[]>([]);
  const [contextMenu, setContextMenu] = useState<{ frameId: string; x: number; y: number } | null>(
    null,
  );
  const [isSpaceHeld, setIsSpaceHeld] = useState(false);
  const [isPanning, setIsPanning] = useState(false);
  const panRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    scrollLeft: number;
    scrollTop: number;
  } | null>(null);

  const aspect = ASPECT_DIMENSIONS[project.aspectRatio];
  const slideHeightRatio = aspect.height / aspect.width;
  const textOverlays = project.textOverlays ?? [];

  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return;

    const update = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setViewportSize({ width: rect.width, height: rect.height });
      }
    };

    update();
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const fitZoom = useMemo(() => {
    const availW = Math.max(240, viewportSize.width - VIEWPORT_PAD_X);
    const availH = Math.max(200, viewportSize.height - VIEWPORT_PAD_Y);
    const baseTotalW = BASE_SLIDE_W * project.slideCount;
    const baseH = BASE_SLIDE_W * slideHeightRatio;
    const zW = availW / baseTotalW;
    const zH = availH / baseH;
    return clampZoom(Math.min(zW, zH, 1.35));
  }, [project.slideCount, slideHeightRatio, viewportSize.height, viewportSize.width]);

  const effectiveZoom = zoomMode === 'fit' ? fitZoom : manualZoom;
  const displaySlideW = BASE_SLIDE_W * effectiveZoom;
  const displaySlideH = displaySlideW * slideHeightRatio;
  const totalStripW = displaySlideW * project.slideCount;
  const zoomPercent = Math.round(effectiveZoom * 100);

  const zoomRef = useRef(effectiveZoom);
  zoomRef.current = effectiveZoom;

  const stepZoom = useCallback((delta: number) => {
    setZoomMode('manual');
    setManualZoom(clampZoom(Math.round((zoomRef.current + delta) * 100) / 100));
  }, []);

  // Cmd/Ctrl + wheel zoom
  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return;

    const handleWheel = (e: WheelEvent) => {
      if (!e.metaKey && !e.ctrlKey) return;
      e.preventDefault();
      const factor = e.deltaY < 0 ? 1.09 : 1 / 1.09;
      setZoomMode('manual');
      setManualZoom(clampZoom(zoomRef.current * factor));
    };

    el.addEventListener('wheel', handleWheel, { passive: false });
    return () => el.removeEventListener('wheel', handleWheel);
  }, []);

  // Keyboard zoom shortcuts (Cmd/Ctrl + 0 / = / + / -) + Space hand-pan state
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (isTypingOrDialogOpen(e.target)) return;

      if ((e.metaKey || e.ctrlKey) && !e.altKey) {
        if (e.key === '0') {
          e.preventDefault();
          setZoomMode('fit');
          return;
        }
        if (e.key === '=' || e.key === '+') {
          e.preventDefault();
          stepZoom(0.12);
          return;
        }
        if (e.key === '-' || e.key === '_') {
          e.preventDefault();
          stepZoom(-0.12);
          return;
        }
      }

      if (e.code === 'Space' && !e.repeat && !e.metaKey && !e.ctrlKey && !e.altKey) {
        setIsSpaceHeld(true);
      }
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') {
        setIsSpaceHeld(false);
      }
    };

    const handleBlur = () => {
      setIsSpaceHeld(false);
      panRef.current = null;
      setIsPanning(false);
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    window.addEventListener('blur', handleBlur);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
      window.removeEventListener('blur', handleBlur);
    };
  }, [stepZoom]);

  // Keyboard exit for inline crop mode (Enter / Escape)
  useEffect(() => {
    if (!isCropping) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Enter' || e.key === 'Escape') {
        e.preventDefault();
        onSetCropping(false);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isCropping, onSetCropping]);

  const {
    snapGuides: frameSnapGuides,
    activeMode,
    activeFrameId,
    activeRotationDeg,
    startDrag,
    startResize,
    startRotate,
    startCropPan,
    handlePointerMove,
    handlePointerUp,
    handleLostPointerCapture,
  } = useCanvasInteractions({
    frames: project.frames,
    textOverlays,
    slideCount: project.slideCount,
    displaySlideW,
    displaySlideH,
    mediaMap,
    onSelectFrame,
    onUpdateFrame,
    onCommitHistory,
  });

  const combinedGuides = frameSnapGuides.length > 0 ? frameSnapGuides : textSnapGuides;

  const layers = useMemo(() => {
    const list: Array<
      | { kind: 'frame'; zIndex: number; item: CanvasFrame }
      | { kind: 'text'; zIndex: number; item: TextOverlay }
    > = [
      ...project.frames.map((item) => ({ kind: 'frame' as const, zIndex: item.zIndex, item })),
      ...textOverlays.map((item) => ({ kind: 'text' as const, zIndex: item.zIndex, item })),
    ];
    return list.sort((a, b) => a.zIndex - b.zIndex);
  }, [project.frames, textOverlays]);

  // Identify which slides contain video frames (for subtle sky dot in minimap)
  const slideHasVideo = useMemo(() => {
    return Array.from({ length: project.slideCount }, (_, slideIdx) =>
      project.frames.some((frame) => {
        if (!frame.mediaId) return false;
        const asset = mediaMap[frame.mediaId];
        return asset?.type === 'video' && frameIntersectsSlide(frame, slideIdx);
      }),
    );
  }, [mediaMap, project.frames, project.slideCount]);

  const scrollToSlide = useCallback(
    (slideIndex: number) => {
      const vp = viewportRef.current;
      const strip = stripRef.current;
      if (!vp || !strip) return;
      const vpRect = vp.getBoundingClientRect();
      const stripRect = strip.getBoundingClientRect();
      const slideCenterX =
        stripRect.left - vpRect.left + vp.scrollLeft + (slideIndex + 0.5) * displaySlideW;
      const targetScrollLeft = Math.max(0, slideCenterX - vp.clientWidth / 2);
      vp.scrollTo({ left: targetScrollLeft, behavior: 'smooth' });
    },
    [displaySlideW],
  );

  const handleStagePointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      // Space + drag hand pan on canvas backdrop
      if (isSpaceHeld && e.button === 0 && viewportRef.current) {
        const vp = viewportRef.current;
        try {
          vp.setPointerCapture(e.pointerId);
        } catch {
          // Ignore capture errors.
        }
        panRef.current = {
          pointerId: e.pointerId,
          startX: e.clientX,
          startY: e.clientY,
          scrollLeft: vp.scrollLeft,
          scrollTop: vp.scrollTop,
        };
        setIsPanning(true);
        return;
      }

      if (isCropping) {
        onSetCropping(false);
      } else {
        onSelectFrame(null);
        onSelectText(null);
      }
    },
    [isCropping, isSpaceHeld, onSelectFrame, onSelectText, onSetCropping],
  );

  const handleViewportPointerMove = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    const pan = panRef.current;
    if (!pan || pan.pointerId !== e.pointerId || !viewportRef.current) return;
    viewportRef.current.scrollLeft = pan.scrollLeft - (e.clientX - pan.startX);
    viewportRef.current.scrollTop = pan.scrollTop - (e.clientY - pan.startY);
  }, []);

  const endHandPan = useCallback((pointerId?: number) => {
    const pan = panRef.current;
    if (!pan) return;
    if (pointerId !== undefined && pan.pointerId !== pointerId) return;
    if (viewportRef.current) {
      try {
        if (viewportRef.current.hasPointerCapture(pan.pointerId)) {
          viewportRef.current.releasePointerCapture(pan.pointerId);
        }
      } catch {
        // Ignore.
      }
    }
    panRef.current = null;
    setIsPanning(false);
  }, []);

  const handleDoubleClickFrame = useCallback(
    (frame: CanvasFrame) => {
      if (!frame.mediaId || !mediaMap[frame.mediaId] || frame.locked) return;
      onSelectFrame(frame.id);
      onSetCropping(true);
    },
    [mediaMap, onSelectFrame, onSetCropping],
  );

  const handleContextMenuFrame = useCallback(
    (e: React.MouseEvent<HTMLDivElement>, frameId: string) => {
      onSelectFrame(frameId);
      setContextMenu({ frameId, x: e.clientX, y: e.clientY });
    },
    [onSelectFrame],
  );

  const handleFrameDragEnter = useCallback((e: React.DragEvent<HTMLDivElement>, frameId: string) => {
    if (hasType(e, FRAME_SWAP_MIME)) {
      setDropState({ frameId, mode: 'swap' });
    } else if (hasType(e, MEDIA_MIME) || isExternalFileDrag(e)) {
      setDropState({ frameId, mode: 'media' });
    }
  }, []);

  const handleFrameDragLeave = useCallback((e: React.DragEvent<HTMLDivElement>, frameId: string) => {
    const related = e.relatedTarget as Node | null;
    if (related && e.currentTarget.contains(related)) return;
    setDropState((prev) => (prev?.frameId === frameId ? null : prev));
  }, []);

  const getNormalizedCoords = useCallback(
    (clientX: number, clientY: number) => {
      const stripRect = stripRef.current?.getBoundingClientRect();
      if (!stripRect) {
        return { x: project.slideCount / 2, y: 0.5 };
      }
      const rawX = (clientX - stripRect.left) / Math.max(1, displaySlideW);
      const rawY = (clientY - stripRect.top) / Math.max(1, displaySlideH);
      return {
        x: Math.max(0.05, Math.min(project.slideCount - 0.05, rawX)),
        y: Math.max(0.05, Math.min(0.95, rawY)),
      };
    },
    [displaySlideH, displaySlideW, project.slideCount],
  );

  const handleFrameDrop = useCallback(
    (e: React.DragEvent<HTMLDivElement>, frameId: string) => {
      e.preventDefault();
      e.stopPropagation();
      setDropState(null);
      setIsDraggingMediaOverCanvas(false);

      const swapSrc = readData(e, FRAME_SWAP_MIME);
      if (swapSrc) {
        if (swapSrc !== frameId) {
          onSwapFrameMedia(swapSrc, frameId);
        }
        return;
      }

      if (isExternalFileDrag(e)) {
        const files = Array.from(e.dataTransfer.files || []);
        if (files.length > 0) {
          const { x, y } = getNormalizedCoords(e.clientX, e.clientY);
          onDropExternalFiles(files, frameId, x, y);
        }
        return;
      }

      const mediaId = readData(e, MEDIA_MIME) ?? e.dataTransfer.getData('text/plain');
      if (!mediaId || !mediaMap[mediaId]) return;
      onDropMediaOnFrame(frameId, mediaId);
    },
    [getNormalizedCoords, mediaMap, onDropExternalFiles, onDropMediaOnFrame, onSwapFrameMedia],
  );

  const handleCanvasDragOver = useCallback((e: React.DragEvent<HTMLDivElement>) => {
    if (!hasType(e, MEDIA_MIME) && !isExternalFileDrag(e)) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
    setIsDraggingMediaOverCanvas(true);
  }, []);

  const handleCanvasDragLeave = useCallback((e: React.DragEvent<HTMLDivElement>) => {
    const related = e.relatedTarget as Node | null;
    if (related && e.currentTarget.contains(related)) return;
    setIsDraggingMediaOverCanvas(false);
    setDropState(null);
  }, []);

  const handleCanvasDrop = useCallback(
    (e: React.DragEvent<HTMLDivElement>) => {
      const external = isExternalFileDrag(e);
      if (!hasType(e, MEDIA_MIME) && !external) return;
      e.preventDefault();
      setIsDraggingMediaOverCanvas(false);
      setDropState(null);

      const { x, y } = getNormalizedCoords(e.clientX, e.clientY);

      if (external) {
        const files = Array.from(e.dataTransfer.files || []);
        if (files.length > 0) {
          onDropExternalFiles(files, null, x, y);
        }
        return;
      }

      const mediaId = readData(e, MEDIA_MIME) ?? e.dataTransfer.getData('text/plain');
      if (!mediaId || !mediaMap[mediaId]) return;
      onAddFreeformFrame(mediaId, x, y);
    },
    [getNormalizedCoords, mediaMap, onAddFreeformFrame, onDropExternalFiles],
  );

  const stripBgStyle: React.CSSProperties = project.backgroundGradient
    ? {
        background: `linear-gradient(${project.backgroundGradient.angle}deg, ${project.backgroundGradient.from}, ${project.backgroundGradient.to})`,
      }
    : {
        backgroundColor: project.backgroundColor,
      };

  const profileCropGuide = useMemo(() => {
    if (!showSafeGrid) return null;
    if (project.aspectRatio === '4:5' || project.aspectRatio === '9:16') {
      const targetHeight = (displaySlideW * 4) / 3;
      if (targetHeight < displaySlideH - 2) {
        return {
          top: (displaySlideH - targetHeight) / 2,
          height: targetHeight,
          left: 0,
          width: displaySlideW,
          label: '3:4 Grid Crop',
        };
      }
      const targetWidth = (displaySlideH * 3) / 4;
      return {
        top: 0,
        height: displaySlideH,
        left: (displaySlideW - targetWidth) / 2,
        width: targetWidth,
        label: '3:4 Grid Crop',
      };
    }
    return null;
  }, [displaySlideH, displaySlideW, project.aspectRatio, showSafeGrid]);

  const contextFrame = useMemo(
    () => (contextMenu ? project.frames.find((f) => f.id === contextMenu.frameId) ?? null : null),
    [contextMenu, project.frames],
  );

  return (
    <div
      className="relative h-full w-full flex-1 min-h-0 overflow-hidden bg-[#0b0b0d]"
      style={{
        backgroundImage: 'radial-gradient(rgba(255, 255, 255, 0.075) 1px, transparent 1px)',
        backgroundSize: '20px 20px',
      }}
    >
      {/* Scrollable studio stage */}
      <div
        ref={viewportRef}
        className={[
          'h-full w-full overflow-auto',
          isPanning ? 'cursor-grabbing' : isSpaceHeld ? 'cursor-grab' : '',
        ].join(' ')}
        onPointerDown={handleStagePointerDown}
        onPointerMove={handleViewportPointerMove}
        onPointerUp={(e) => endHandPan(e.pointerId)}
        onLostPointerCapture={(e) => endHandPan(e.pointerId)}
        onDragOver={handleCanvasDragOver}
        onDragLeave={handleCanvasDragLeave}
        onDrop={handleCanvasDrop}
      >
        <div
          className="flex min-h-full min-w-full items-center justify-center"
          style={{ padding: '44px 44px 68px' }}
        >
          <div className="relative flex flex-col items-start">
            {/* Slide headers with hover quick actions */}
            <div
              className="mb-2 flex select-none items-center"
              style={{ width: `${totalStripW}px` }}
            >
              {Array.from({ length: project.slideCount }, (_, idx) => (
                <div
                  key={idx}
                  className="group/slide relative flex h-6 items-center justify-between px-1.5"
                  style={{ width: `${displaySlideW}px` }}
                  onPointerDown={(e) => e.stopPropagation()}
                >
                  <div className="flex items-center gap-1.5 font-mono text-[10px] font-medium tracking-wider text-zinc-500">
                    <span>{String(idx + 1).padStart(2, '0')}</span>
                    {idx === project.slideCount - 1 && (
                      <span className="text-[9px] text-zinc-600">{project.aspectRatio}</span>
                    )}
                  </div>

                  <div className="flex items-center gap-0.5 rounded-md border border-white/10 bg-[#141418]/95 p-0.5 opacity-0 shadow-lg backdrop-blur-sm transition-opacity duration-150 group-hover/slide:opacity-100 focus-within:opacity-100">
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => onMoveSlide(idx, 'left')}
                      title="Move slide left"
                      aria-label={`Move slide ${idx + 1} left`}
                      className="flex h-5 w-5 items-center justify-center rounded text-zinc-300 transition hover:bg-white/12 hover:text-white disabled:opacity-25 disabled:hover:bg-transparent"
                    >
                      <ArrowLeft className="h-3 w-3" />
                    </button>
                    <button
                      type="button"
                      disabled={idx >= project.slideCount - 1}
                      onClick={() => onMoveSlide(idx, 'right')}
                      title="Move slide right"
                      aria-label={`Move slide ${idx + 1} right`}
                      className="flex h-5 w-5 items-center justify-center rounded text-zinc-300 transition hover:bg-white/12 hover:text-white disabled:opacity-25 disabled:hover:bg-transparent"
                    >
                      <ArrowRight className="h-3 w-3" />
                    </button>
                    <button
                      type="button"
                      disabled={project.slideCount >= 10}
                      onClick={() => onDuplicateSlide(idx)}
                      title="Duplicate slide"
                      aria-label={`Duplicate slide ${idx + 1}`}
                      className="flex h-5 w-5 items-center justify-center rounded text-zinc-300 transition hover:bg-white/12 hover:text-white disabled:opacity-25 disabled:hover:bg-transparent"
                    >
                      <Copy className="h-2.5 w-2.5" />
                    </button>
                    <button
                      type="button"
                      disabled={project.slideCount >= 10}
                      onClick={() => onInsertSlide(idx)}
                      title="Insert blank slide after"
                      aria-label={`Insert slide after ${idx + 1}`}
                      className="flex h-5 w-5 items-center justify-center rounded text-zinc-300 transition hover:bg-white/12 hover:text-white disabled:opacity-25 disabled:hover:bg-transparent"
                    >
                      <Plus className="h-3 w-3" />
                    </button>
                    <button
                      type="button"
                      disabled={project.slideCount <= 1}
                      onClick={() => onDeleteSlide(idx)}
                      title="Delete slide"
                      aria-label={`Delete slide ${idx + 1}`}
                      className="flex h-5 w-5 items-center justify-center rounded text-red-300 transition hover:bg-red-500/20 hover:text-red-200 disabled:opacity-25 disabled:hover:bg-transparent"
                    >
                      <Trash2 className="h-2.5 w-2.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>

            {/* Continuous seamless carousel strip */}
            <div
              ref={stripRef}
              className={[
                'relative shrink-0 transition-[box-shadow] duration-150',
                isDraggingMediaOverCanvas && !dropState
                  ? 'ring-2 ring-sky-400/70 ring-offset-4 ring-offset-[#0b0b0d]'
                  : '',
              ].join(' ')}
              style={{
                width: `${totalStripW}px`,
                height: `${displaySlideH}px`,
                ...stripBgStyle,
                boxShadow:
                  '0 24px 64px rgba(0, 0, 0, 0.55), 0 0 0 1px rgba(255, 255, 255, 0.08)',
              }}
              onPointerDown={(e) => {
                if (e.target === e.currentTarget) {
                  handleStagePointerDown(e);
                }
              }}
            >
              {project.backgroundGrain && (
                <div
                  aria-hidden="true"
                  className="studio-grain-overlay pointer-events-none absolute inset-0 z-0"
                />
              )}

              {layers.map((layer) => {
                if (layer.kind === 'frame') {
                  const frame = layer.item;
                  const media = frame.mediaId ? mediaMap[frame.mediaId] ?? null : null;
                  return (
                    <CanvasFrameItem
                      key={frame.id}
                      frame={frame}
                      media={media}
                      backgroundColor={project.backgroundColor}
                      displaySlideW={displaySlideW}
                      displaySlideH={displaySlideH}
                      isSelected={selectedFrameId === frame.id}
                      isCropping={isCropping && selectedFrameId === frame.id}
                      dropMode={dropState?.frameId === frame.id ? dropState.mode : 'none'}
                      isInteracting={activeFrameId === frame.id && activeMode !== 'idle'}
                      activeRotationDeg={
                        activeFrameId === frame.id && activeMode === 'rotate'
                          ? activeRotationDeg
                          : null
                      }
                      onStartDrag={startDrag}
                      onStartResize={startResize}
                      onStartRotate={startRotate}
                      onStartCropPan={startCropPan}
                      onPointerMove={handlePointerMove}
                      onPointerUp={handlePointerUp}
                      onLostPointerCapture={handleLostPointerCapture}
                      onDoubleClickFrame={handleDoubleClickFrame}
                      onUpdateFrame={onUpdateFrame}
                      onCommitHistory={onCommitHistory}
                      onFrameDragEnter={handleFrameDragEnter}
                      onFrameDragLeave={handleFrameDragLeave}
                      onFrameDrop={handleFrameDrop}
                      onContextMenuFrame={handleContextMenuFrame}
                    />
                  );
                }

                const overlay = layer.item;
                return (
                  <TextOverlayItem
                    key={overlay.id}
                    overlay={overlay}
                    frames={project.frames}
                    textOverlays={textOverlays}
                    slideCount={project.slideCount}
                    displaySlideW={displaySlideW}
                    displaySlideH={displaySlideH}
                    isSelected={selectedTextId === overlay.id}
                    onSelect={onSelectText}
                    onUpdate={onUpdateText}
                    onCommitHistory={onCommitHistory}
                    onSnapGuidesChange={setTextSnapGuides}
                  />
                );
              })}

              {showSafeGrid && (
                <div className="pointer-events-none absolute inset-0 z-25" aria-hidden="true">
                  {Array.from({ length: project.slideCount }, (_, idx) => (
                    <div
                      key={idx}
                      className="absolute inset-y-0"
                      style={{ left: `${idx * displaySlideW}px`, width: `${displaySlideW}px` }}
                    >
                      <div className="absolute inset-y-0 left-1/3 w-px bg-sky-300/35" />
                      <div className="absolute inset-y-0 left-2/3 w-px bg-sky-300/35" />
                      <div className="absolute inset-x-0 top-1/3 h-px bg-sky-300/35" />
                      <div className="absolute inset-x-0 top-2/3 h-px bg-sky-300/35" />
                    </div>
                  ))}

                  {profileCropGuide && (
                    <div
                      className="absolute border border-dashed border-amber-300/80 bg-amber-300/[0.04]"
                      style={{
                        left: `${profileCropGuide.left}px`,
                        top: `${profileCropGuide.top}px`,
                        width: `${profileCropGuide.width}px`,
                        height: `${profileCropGuide.height}px`,
                      }}
                    >
                      <span className="absolute top-1.5 left-1.5 rounded bg-zinc-950/80 px-1.5 py-0.5 font-mono text-[9px] font-medium text-amber-200">
                        {profileCropGuide.label}
                      </span>
                    </div>
                  )}
                </div>
              )}

              <div className="pointer-events-none absolute inset-0 z-30" aria-hidden="true">
                {Array.from({ length: Math.max(0, project.slideCount - 1) }, (_, idx) => (
                  <div
                    key={idx}
                    className="absolute inset-y-0 w-px"
                    style={{
                      left: `${(idx + 1) * displaySlideW}px`,
                      backgroundImage:
                        'repeating-linear-gradient(to bottom, rgba(255,255,255,0.68) 0px, rgba(255,255,255,0.68) 5px, rgba(0,0,0,0.45) 5px, rgba(0,0,0,0.45) 10px)',
                      boxShadow: '0 0 0 0.5px rgba(0,0,0,0.2)',
                    }}
                  />
                ))}
              </div>

              <SnapGuides
                guides={combinedGuides}
                displaySlideW={displaySlideW}
                displaySlideH={displaySlideH}
                totalWidth={totalStripW}
              />
            </div>
          </div>
        </div>
      </div>

      {/* Floating bottom-left Slide Minimap Navigator */}
      <div
        role="navigation"
        aria-label="Slide navigator"
        className="absolute bottom-4 left-4 z-40 flex items-center gap-0.5 rounded-lg border border-white/10 bg-[#141418]/90 p-1 shadow-xl backdrop-blur-md"
        onPointerDown={(e) => e.stopPropagation()}
      >
        {Array.from({ length: project.slideCount }, (_, idx) => (
          <button
            key={idx}
            type="button"
            onClick={() => scrollToSlide(idx)}
            title={`Jump to slide ${idx + 1}${slideHasVideo[idx] ? ' (contains video)' : ''}`}
            aria-label={`Jump to slide ${idx + 1}`}
            className="relative flex h-7 min-w-[26px] items-center justify-center rounded-md px-1.5 font-mono text-[10px] font-medium tabular-nums text-zinc-300 transition hover:bg-white/12 hover:text-white"
          >
            <span>{String(idx + 1).padStart(2, '0')}</span>
            {slideHasVideo[idx] && (
              <span
                className="absolute top-1 right-1 h-1.5 w-1.5 rounded-full bg-sky-400"
                aria-hidden="true"
              />
            )}
          </button>
        ))}

        {project.slideCount < 10 && (
          <>
            <span
              role="separator"
              aria-orientation="vertical"
              className="mx-0.5 h-4 w-px bg-white/10"
            />
            <button
              type="button"
              onClick={() => onInsertSlide(project.slideCount - 1)}
              title="Add slide at end"
              aria-label="Add slide at end"
              className="flex h-7 w-7 items-center justify-center rounded-md text-zinc-300 transition hover:bg-white/12 hover:text-white"
            >
              <Plus className="h-3.5 w-3.5" />
            </button>
          </>
        )}
      </div>

      {/* Floating bottom-right Grid + Zoom controls */}
      <div
        role="toolbar"
        aria-label="Canvas view and zoom controls"
        className="absolute right-4 bottom-4 z-40 flex items-center gap-0.5 rounded-lg border border-white/10 bg-[#141418]/90 p-1 shadow-xl backdrop-blur-md"
        onPointerDown={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={() => setShowSafeGrid((v) => !v)}
          aria-pressed={showSafeGrid}
          aria-label="Toggle safe zone and thirds grid"
          title="Safe zone & thirds grid"
          className="flex h-7 items-center gap-1 rounded-md px-2 text-[11px] font-medium text-zinc-300 transition hover:bg-white/10 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-white/60 aria-pressed:bg-sky-500/20 aria-pressed:text-sky-200"
        >
          <Grid3x3 className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">Grid</span>
        </button>

        <span
          role="separator"
          aria-orientation="vertical"
          className="mx-0.5 h-4 w-px bg-white/10"
        />

        <button
          type="button"
          onClick={() => setZoomMode('fit')}
          aria-pressed={zoomMode === 'fit'}
          title="Fit carousel to view (⌘0)"
          className="flex h-7 items-center gap-1 rounded-md px-2 text-[11px] font-medium text-zinc-300 transition hover:bg-white/10 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-white/60 aria-pressed:bg-white/14 aria-pressed:text-white"
        >
          <Maximize2 className="h-3 w-3" />
          <span>Fit</span>
        </button>

        <span
          role="separator"
          aria-orientation="vertical"
          className="mx-0.5 h-4 w-px bg-white/10"
        />

        <button
          type="button"
          onClick={() => stepZoom(-0.12)}
          aria-label="Zoom out"
          title="Zoom out (⌘-)"
          className="flex h-7 w-7 items-center justify-center rounded-md text-zinc-300 transition hover:bg-white/10 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-white/60"
        >
          <Minus className="h-3.5 w-3.5" />
        </button>

        <button
          type="button"
          onClick={() => {
            setZoomMode('manual');
            setManualZoom(1);
          }}
          title="Reset to 100%"
          className="min-w-[44px] rounded-md px-1.5 py-1 text-center font-mono text-[11px] tabular-nums text-zinc-200 transition hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-white/60"
        >
          {zoomPercent}%
        </button>

        <button
          type="button"
          onClick={() => stepZoom(0.12)}
          aria-label="Zoom in"
          title="Zoom in (⌘+)"
          className="flex h-7 w-7 items-center justify-center rounded-md text-zinc-300 transition hover:bg-white/10 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-white/60"
        >
          <Plus className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* Right-click frame context menu */}
      {contextMenu && contextFrame && (
        <FrameContextMenu
          frame={contextFrame}
          isFilled={Boolean(contextFrame.mediaId && mediaMap[contextFrame.mediaId])}
          slideCount={project.slideCount}
          x={contextMenu.x}
          y={contextMenu.y}
          onClose={() => setContextMenu(null)}
          onAdjustCrop={(id) => {
            onSelectFrame(id);
            onSetCropping(true);
          }}
          onFitToMedia={onFitFrameToMedia}
          onDuplicate={onDuplicateFrame}
          onAlign={onAlignFrame}
          onReorder={onReorderFrame}
          onToggleLock={(id, locked) => onUpdateFrame(id, { locked }, true)}
          onClearMedia={onClearFrameMedia}
          onDelete={onDeleteFrame}
        />
      )}
    </div>
  );
}
