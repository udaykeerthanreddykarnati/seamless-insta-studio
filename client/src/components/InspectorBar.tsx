import { useEffect, useRef, useState } from 'react';
import {
  AlignCenter,
  AlignHorizontalJustifyCenter,
  AlignLeft,
  AlignRight,
  AlignVerticalJustifyCenter,
  ArrowDown,
  ArrowUp,
  Bold,
  Copy,
  Crop,
  FlipHorizontal,
  ImageOff,
  Lock,
  Maximize2,
  Palette,
  Plus,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
  Square,
  Trash2,
  Type,
  Unlock,
} from 'lucide-react';
import type {
  BackgroundGradient,
  CanvasFrame,
  ExtractedPalette,
  FilterPreset,
  FrameAdjustments,
  FrameAlignMode,
  FrameShape,
  MediaAsset,
  Project,
  TextFontFamily,
  TextOverlay,
} from '@shared/types';
import {
  DEFAULT_ADJUSTMENTS,
  FILTER_PRESETS,
  FONT_PRESETS,
  GRADIENT_PRESETS,
  buildCombinedCssFilter,
  getFilterPreset,
  hasAdjustments,
} from '@shared/filters';
import { VideoControls } from './VideoControls';

export interface InspectorBarProps {
  project: Project;
  selectedFrame: CanvasFrame | null;
  selectedMedia: MediaAsset | null;
  selectedText: TextOverlay | null;
  isCropping: boolean;
  photoPalette: ExtractedPalette;
  onToggleCropping: () => void;
  onUpdateBackground: (color: string) => void;
  onUpdateBackgroundGradient: (gradient: BackgroundGradient | null) => void;
  onToggleBackgroundGrain: () => void;
  onUpdateFrame: (id: string, patch: Partial<CanvasFrame>, recordHistory?: boolean) => void;
  onCommitHistory: () => void;
  onReorderFrame: (id: string, direction: 'forward' | 'backward') => void;
  onDuplicateFrame: (id: string) => void;
  onFitFrameToMedia: (id: string) => void;
  onAlignFrame: (id: string, mode: FrameAlignMode) => void;
  onApplyFilterToAll: (filter: FilterPreset, adjustments?: FrameAdjustments) => void;
  onClearFrameMedia: (id: string) => void;
  onDeleteFrame: (id: string) => void;
  onAddBlankFrame: () => void;
  onAddTextOverlay: () => void;
  onUpdateText: (id: string, patch: Partial<TextOverlay>, recordHistory?: boolean) => void;
  onDeleteText: (id: string) => void;
}

const BACKGROUND_SWATCHES = [
  { color: '#0e0e10', label: 'Obsidian' },
  { color: '#18181b', label: 'Charcoal' },
  { color: '#ffffff', label: 'White' },
  { color: '#f5f3ee', label: 'Warm Cream' },
  { color: '#e8e2d8', label: 'Sand' },
  { color: '#1a1d24', label: 'Slate Navy' },
  { color: '#26211d', label: 'Espresso' },
];

const BORDER_SWATCHES = ['#ffffff', '#0e0e10', '#f5f3ee', '#d4c5b0'];
const TEXT_COLOR_SWATCHES = ['#ffffff', '#0e0e10', '#f5f3ee', '#fbbf24', '#38bdf8'];
const FONT_KEYS: TextFontFamily[] = ['sans', 'serif', 'mono', 'editorial'];
const SHAPE_OPTIONS: Array<{ id: FrameShape; label: string }> = [
  { id: 'rect', label: 'Rect' },
  { id: 'arch', label: 'Arch' },
  { id: 'circle', label: 'Circle' },
  { id: 'pill', label: 'Pill' },
];

type PopoverId = 'gradient' | 'style' | 'filter' | null;

function isSameGradient(a?: BackgroundGradient | null, b?: BackgroundGradient | null): boolean {
  if (!a || !b) return false;
  return (
    a.from.toLowerCase() === b.from.toLowerCase() &&
    a.to.toLowerCase() === b.to.toLowerCase() &&
    a.angle === b.angle
  );
}

export function InspectorBar({
  project,
  selectedFrame,
  selectedMedia,
  selectedText,
  isCropping,
  photoPalette,
  onToggleCropping,
  onUpdateBackground,
  onUpdateBackgroundGradient,
  onToggleBackgroundGrain,
  onUpdateFrame,
  onCommitHistory,
  onReorderFrame,
  onDuplicateFrame,
  onFitFrameToMedia,
  onAlignFrame,
  onApplyFilterToAll,
  onClearFrameMedia,
  onDeleteFrame,
  onAddBlankFrame,
  onAddTextOverlay,
  onUpdateText,
  onDeleteText,
}: InspectorBarProps) {
  const [openPopover, setOpenPopover] = useState<PopoverId>(null);
  const barRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setOpenPopover(null);
  }, [selectedFrame?.id, selectedText?.id]);

  useEffect(() => {
    if (!openPopover) return;
    const handlePointerDown = (e: PointerEvent) => {
      if (barRef.current && !barRef.current.contains(e.target as Node)) {
        setOpenPopover(null);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpenPopover(null);
    };
    document.addEventListener('pointerdown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [openPopover]);

  // ── Text Overlay Selected ──
  if (selectedText) {
    const rot = Math.round(selectedText.rotation ?? 0);
    const hasPill = Boolean(selectedText.backgroundColor);

    const togglePill = () => {
      const isLightText =
        selectedText.color.toLowerCase() === '#ffffff' ||
        selectedText.color.toLowerCase() === '#f5f3ee';
      onUpdateText(
        selectedText.id,
        {
          backgroundColor: hasPill
            ? null
            : isLightText
              ? 'rgba(10,10,12,0.72)'
              : 'rgba(255,255,255,0.88)',
        },
        true,
      );
    };

    return (
      <div
        ref={barRef}
        role="toolbar"
        aria-label="Text overlay inspector"
        className="relative flex h-14 shrink-0 items-center justify-between gap-2 overflow-x-auto border-t border-white/[0.08] bg-[#101013] px-3"
      >
        <div className="flex shrink-0 items-center gap-2">
          <div
            className="flex items-center rounded-md border border-white/10 bg-white/[0.04] p-0.5"
            role="group"
            aria-label="Font family"
          >
            {FONT_KEYS.map((key) => {
              const active = selectedText.fontFamily === key;
              return (
                <button
                  key={key}
                  type="button"
                  aria-pressed={active}
                  onClick={() => onUpdateText(selectedText.id, { fontFamily: key }, true)}
                  className="h-6 rounded px-2 text-[11px] font-medium text-zinc-300 transition hover:text-white aria-pressed:bg-white aria-pressed:text-zinc-950"
                >
                  {FONT_PRESETS[key].label}
                </button>
              );
            })}
          </div>

          <span role="separator" aria-orientation="vertical" className="h-5 w-px bg-white/10" />

          <div className="flex items-center gap-1.5">
            <label htmlFor="text-size" className="text-[11px] font-medium text-zinc-400">
              Size
            </label>
            <input
              id="text-size"
              type="range"
              min={24}
              max={120}
              step={1}
              value={Math.min(120, Math.max(24, Math.round(selectedText.fontSize)))}
              onChange={(e) =>
                onUpdateText(selectedText.id, { fontSize: Number(e.target.value) }, false)
              }
              onPointerUp={onCommitHistory}
              onKeyUp={onCommitHistory}
              style={{ width: 64 }}
              className="shrink-0"
            />
            <span className="w-7 font-mono text-[10px] tabular-nums text-zinc-300">
              {Math.round(selectedText.fontSize)}
            </span>
          </div>

          <span role="separator" aria-orientation="vertical" className="h-5 w-px bg-white/10" />

          <div className="flex items-center gap-1">
            <button
              type="button"
              aria-pressed={selectedText.fontWeight === 'bold'}
              aria-label="Toggle bold"
              title="Bold"
              onClick={() =>
                onUpdateText(
                  selectedText.id,
                  { fontWeight: selectedText.fontWeight === 'bold' ? 'normal' : 'bold' },
                  true,
                )
              }
              className="flex h-7 w-7 items-center justify-center rounded-md border border-white/10 bg-white/[0.05] text-zinc-300 transition hover:bg-white/[0.12] hover:text-white aria-pressed:bg-white aria-pressed:text-zinc-950"
            >
              <Bold className="h-3.5 w-3.5" />
            </button>
            {(
              [
                { align: 'left', Icon: AlignLeft, label: 'Align left' },
                { align: 'center', Icon: AlignCenter, label: 'Align center' },
                { align: 'right', Icon: AlignRight, label: 'Align right' },
              ] as const
            ).map(({ align, Icon, label }) => (
              <button
                key={align}
                type="button"
                aria-pressed={selectedText.align === align}
                aria-label={label}
                title={label}
                onClick={() => onUpdateText(selectedText.id, { align }, true)}
                className="flex h-7 w-7 items-center justify-center rounded-md border border-white/10 bg-white/[0.05] text-zinc-300 transition hover:bg-white/[0.12] hover:text-white aria-pressed:bg-white/18 aria-pressed:text-white"
              >
                <Icon className="h-3.5 w-3.5" />
              </button>
            ))}
          </div>

          <span role="separator" aria-orientation="vertical" className="h-5 w-px bg-white/10" />

          <div className="flex items-center gap-1">
            {TEXT_COLOR_SWATCHES.map((c) => {
              const active = selectedText.color.toLowerCase() === c.toLowerCase();
              return (
                <button
                  key={c}
                  type="button"
                  aria-pressed={active}
                  aria-label={`Text color ${c}`}
                  onClick={() => onUpdateText(selectedText.id, { color: c }, true)}
                  className="h-5 w-5 rounded-full border border-white/25 transition hover:scale-110 aria-pressed:ring-2 aria-pressed:ring-white aria-pressed:ring-offset-1 aria-pressed:ring-offset-[#101013]"
                  style={{ backgroundColor: c }}
                />
              );
            })}
            <label
              title="Custom text color"
              className="relative ml-0.5 block h-5 w-5 shrink-0 cursor-pointer overflow-hidden rounded-full border border-white/30"
              style={{
                background:
                  'conic-gradient(from 0deg, #f43f5e, #f59e0b, #eab308, #22c55e, #38bdf8, #8b5cf6, #f43f5e)',
              }}
            >
              <input
                type="color"
                value={/^#[0-9a-fA-F]{6}$/.test(selectedText.color) ? selectedText.color : '#ffffff'}
                onChange={(e) => onUpdateText(selectedText.id, { color: e.target.value }, true)}
                aria-label="Custom text color"
                className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
              />
            </label>
          </div>

          <span role="separator" aria-orientation="vertical" className="h-5 w-px bg-white/10" />

          <button
            type="button"
            aria-pressed={hasPill}
            onClick={togglePill}
            className="inline-flex h-7 items-center gap-1 rounded-md border border-white/10 bg-white/[0.05] px-2 text-[11px] font-medium text-zinc-300 transition hover:bg-white/[0.12] hover:text-white aria-pressed:border-sky-400/50 aria-pressed:bg-sky-500/20 aria-pressed:text-sky-200"
          >
            <span>Pill</span>
          </button>

          <div className="flex items-center gap-1.5 border-l border-white/10 pl-2">
            <label htmlFor="text-rot" className="text-[11px] font-medium text-zinc-400">
              Rot
            </label>
            <input
              id="text-rot"
              type="range"
              min={-45}
              max={45}
              step={1}
              value={Math.max(-45, Math.min(45, rot))}
              onChange={(e) =>
                onUpdateText(selectedText.id, { rotation: Number(e.target.value) }, false)
              }
              onPointerUp={onCommitHistory}
              onKeyUp={onCommitHistory}
              style={{ width: 52 }}
              className="shrink-0"
            />
            <button
              type="button"
              onClick={() => onUpdateText(selectedText.id, { rotation: 0 }, true)}
              title="Reset rotation to 0°"
              className="w-7 font-mono text-[10px] tabular-nums text-zinc-300 hover:text-white"
            >
              {rot}°
            </button>
          </div>
        </div>

        <button
          type="button"
          onClick={() => onDeleteText(selectedText.id)}
          aria-label="Delete text overlay"
          title="Delete text (Backspace)"
          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-red-500/20 bg-red-500/10 text-red-300 transition hover:bg-red-500/20 hover:text-red-200"
        >
          <Trash2 className="h-3.5 w-3.5" />
        </button>
      </div>
    );
  }

  // ── Idle State: Solid + Photo Palette + Gradient Popover + Grain ──
  if (!selectedFrame) {
    const activeBg = project.backgroundColor.toLowerCase();
    const hasGradient = Boolean(project.backgroundGradient);
    const paletteDots = photoPalette.colors.slice(0, 3);
    const isCustomBg =
      !hasGradient &&
      !BACKGROUND_SWATCHES.some((s) => s.color.toLowerCase() === activeBg) &&
      !paletteDots.some((c) => c.toLowerCase() === activeBg);

    return (
      <div
        ref={barRef}
        role="toolbar"
        aria-label="Canvas background inspector"
        className="relative flex h-14 shrink-0 items-center justify-between gap-3 border-t border-white/[0.08] bg-[#101013] px-4"
      >
        <div className="flex items-center gap-2" role="group" aria-label="Background">
          <span className="text-[11px] font-medium uppercase tracking-wider text-zinc-500">
            Canvas
          </span>

          <div className="flex items-center gap-1.5">
            {BACKGROUND_SWATCHES.map(({ color, label }) => {
              const active = !hasGradient && activeBg === color.toLowerCase();
              return (
                <button
                  key={color}
                  type="button"
                  onClick={() => {
                    onUpdateBackgroundGradient(null);
                    onUpdateBackground(color);
                  }}
                  aria-pressed={active}
                  aria-label={`Background ${label} (${color})`}
                  title={`${label} (${color})`}
                  className="h-6 w-6 rounded-full border border-white/20 transition hover:scale-110 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white aria-pressed:ring-2 aria-pressed:ring-white aria-pressed:ring-offset-2 aria-pressed:ring-offset-[#101013]"
                  style={{ backgroundColor: color }}
                />
              );
            })}

            {paletteDots.length > 0 && (
              <>
                <span
                  role="separator"
                  aria-orientation="vertical"
                  className="mx-0.5 h-4 w-px bg-white/15"
                />
                {paletteDots.map((color, idx) => {
                  const active = !hasGradient && activeBg === color.toLowerCase();
                  return (
                    <button
                      key={`pal-${idx}-${color}`}
                      type="button"
                      onClick={() => {
                        onUpdateBackgroundGradient(null);
                        onUpdateBackground(color);
                      }}
                      aria-pressed={active}
                      aria-label={`Photo palette color ${color}`}
                      title={`Matched from your photos (${color})`}
                      className="h-6 w-6 rounded-full border border-sky-300/40 transition hover:scale-110 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white aria-pressed:ring-2 aria-pressed:ring-sky-300 aria-pressed:ring-offset-2 aria-pressed:ring-offset-[#101013]"
                      style={{ backgroundColor: color }}
                    />
                  );
                })}
              </>
            )}

            <label
              className={[
                'relative ml-0.5 block h-6 w-6 shrink-0 cursor-pointer overflow-hidden rounded-full border transition hover:scale-110 focus-within:ring-2 focus-within:ring-white focus-within:ring-offset-2 focus-within:ring-offset-[#101013]',
                isCustomBg
                  ? 'border-white/40 ring-2 ring-white ring-offset-2 ring-offset-[#101013]'
                  : 'border-white/30',
              ].join(' ')}
              style={{
                background: isCustomBg
                  ? project.backgroundColor
                  : 'conic-gradient(from 0deg, #f43f5e, #f59e0b, #eab308, #22c55e, #38bdf8, #8b5cf6, #f43f5e)',
              }}
              title="Custom background color"
            >
              <input
                type="color"
                value={
                  /^#[0-9a-fA-F]{6}$/.test(project.backgroundColor)
                    ? project.backgroundColor
                    : '#0e0e10'
                }
                onChange={(e) => {
                  onUpdateBackgroundGradient(null);
                  onUpdateBackground(e.target.value);
                }}
                aria-label="Custom background color"
                className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
              />
            </label>
          </div>

          <span role="separator" aria-orientation="vertical" className="mx-0.5 h-5 w-px bg-white/10" />

          {/* Gradient upward popover */}
          <div className="relative">
            <button
              type="button"
              aria-expanded={openPopover === 'gradient'}
              onClick={() => setOpenPopover((p) => (p === 'gradient' ? null : 'gradient'))}
              className={[
                'inline-flex h-7 items-center gap-1.5 rounded-md border px-2.5 text-[11px] font-medium transition',
                hasGradient
                  ? 'border-sky-400/50 bg-sky-500/15 text-sky-200'
                  : 'border-white/10 bg-white/[0.05] text-zinc-200 hover:bg-white/[0.1]',
              ].join(' ')}
            >
              <Palette className="h-3.5 w-3.5" />
              <span>Gradient</span>
            </button>

            {openPopover === 'gradient' && (
              <div className="absolute bottom-full left-0 z-50 mb-2 w-68 rounded-xl border border-white/12 bg-[#16161b] p-3 shadow-2xl">
                <div className="mb-2 flex items-center justify-between">
                  <span className="text-[11px] font-semibold text-zinc-200">
                    Seamless Gradients
                  </span>
                  {hasGradient && (
                    <button
                      type="button"
                      onClick={() => {
                        onUpdateBackgroundGradient(null);
                        setOpenPopover(null);
                      }}
                      className="text-[10px] font-medium text-zinc-400 hover:text-white"
                    >
                      Use Solid
                    </button>
                  )}
                </div>

                {photoPalette.gradients.length > 0 && (
                  <div className="mb-2.5">
                    <div className="mb-1.5 text-[10px] font-medium uppercase tracking-wider text-sky-300/80">
                      From Your Photos
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      {photoPalette.gradients.map((grad, idx) => {
                        const active = isSameGradient(project.backgroundGradient, grad);
                        return (
                          <button
                            key={`pg-${idx}`}
                            type="button"
                            onClick={() => {
                              onUpdateBackgroundGradient(grad);
                              setOpenPopover(null);
                            }}
                            className={[
                              'flex items-center gap-2 rounded-lg border p-1.5 text-left transition',
                              active
                                ? 'border-sky-400 bg-sky-500/15'
                                : 'border-white/10 bg-white/[0.03] hover:border-white/25 hover:bg-white/[0.07]',
                            ].join(' ')}
                          >
                            <span
                              className="h-6 w-6 shrink-0 rounded-md border border-white/15"
                              style={{
                                background: `linear-gradient(${grad.angle}deg, ${grad.from}, ${grad.to})`,
                              }}
                            />
                            <span className="truncate text-[10px] font-medium text-zinc-200">
                              Match {idx + 1}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-2 gap-1.5">
                  {GRADIENT_PRESETS.map((preset) => {
                    const active = isSameGradient(project.backgroundGradient, preset.gradient);
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => {
                          onUpdateBackgroundGradient(preset.gradient);
                          setOpenPopover(null);
                        }}
                        className={[
                          'flex items-center gap-2 rounded-lg border p-1.5 text-left transition',
                          active
                            ? 'border-white/70 bg-white/10'
                            : 'border-white/10 bg-white/[0.03] hover:border-white/25 hover:bg-white/[0.07]',
                        ].join(' ')}
                      >
                        <span
                          className="h-6 w-6 shrink-0 rounded-md border border-white/15"
                          style={{
                            background: `linear-gradient(${preset.gradient.angle}deg, ${preset.gradient.from}, ${preset.gradient.to})`,
                          }}
                        />
                        <span className="truncate text-[10px] font-medium text-zinc-200">
                          {preset.label}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          <button
            type="button"
            aria-pressed={Boolean(project.backgroundGrain)}
            onClick={onToggleBackgroundGrain}
            title="Toggle subtle film grain across strip"
            className="inline-flex h-7 items-center gap-1 rounded-md border border-white/10 bg-white/[0.05] px-2.5 text-[11px] font-medium text-zinc-300 transition hover:bg-white/[0.1] hover:text-white aria-pressed:border-white/35 aria-pressed:bg-white/15 aria-pressed:text-white"
          >
            <Sparkles className="h-3 w-3" />
            <span>Grain</span>
          </button>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onAddTextOverlay}
            className="inline-flex h-8 items-center gap-1.5 rounded-md border border-white/12 bg-white/[0.05] px-3 text-xs font-medium text-zinc-100 transition hover:bg-white/[0.12]"
          >
            <Type className="h-3.5 w-3.5" />
            <span>Text</span>
          </button>
          <button
            type="button"
            onClick={onAddBlankFrame}
            className="inline-flex h-8 items-center gap-1.5 rounded-md border border-white/12 bg-white/[0.08] px-3 text-xs font-medium text-zinc-100 transition hover:bg-white/[0.15]"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Frame</span>
          </button>
        </div>
      </div>
    );
  }

  // ── Frame Selected: Single-row h-14 bar with upward Style & Filter popovers ──
  const isFilled = Boolean(selectedMedia);
  const isVideo = selectedMedia?.type === 'video';
  const isLocked = Boolean(selectedFrame.locked);
  const zoom = selectedFrame.crop?.zoom ?? 1;
  const panX = selectedFrame.crop?.panX ?? 0;
  const panY = selectedFrame.crop?.panY ?? 0;
  const hasCropOffset = zoom > 1.005 || Math.abs(panX) > 0.005 || Math.abs(panY) > 0.005;
  const radius = Math.round(selectedFrame.borderRadius ?? 0);
  const borderWidth = Math.round(selectedFrame.borderWidth ?? 0);
  const borderColor = selectedFrame.borderColor || '#ffffff';
  const rotation = Math.round(selectedFrame.rotation ?? 0);
  const frameOpacity = Math.round((selectedFrame.opacity ?? 1) * 100);
  const shape: FrameShape = selectedFrame.shape ?? 'rect';
  const filterDef = getFilterPreset(selectedFrame.filter);
  const adjustments: FrameAdjustments = selectedFrame.adjustments ?? DEFAULT_ADJUSTMENTS;
  const hasAdj = hasAdjustments(adjustments);
  const hasStyleCustom =
    borderWidth > 0 ||
    rotation !== 0 ||
    selectedFrame.flipX ||
    selectedFrame.shadow ||
    shape !== 'rect' ||
    frameOpacity < 100;

  const updateAdj = (patch: Partial<FrameAdjustments>, recordHistory = false) => {
    onUpdateFrame(
      selectedFrame.id,
      { adjustments: { ...adjustments, ...patch } },
      recordHistory,
    );
  };

  return (
    <div
      ref={barRef}
      role="toolbar"
      aria-label="Frame inspector"
      className="relative flex h-14 shrink-0 items-center justify-between gap-2 border-t border-white/[0.08] bg-[#101013] px-3"
    >
      <div className="flex shrink-0 items-center gap-1.5">
        {/* Style upward popover */}
        <div className="relative">
          <button
            type="button"
            aria-expanded={openPopover === 'style'}
            onClick={() => setOpenPopover((p) => (p === 'style' ? null : 'style'))}
            className={[
              'inline-flex h-7 items-center gap-1.5 rounded-md border px-2 text-[11px] font-medium transition',
              openPopover === 'style' || hasStyleCustom
                ? 'border-white/30 bg-white/14 text-white'
                : 'border-white/10 bg-white/[0.06] text-zinc-200 hover:bg-white/[0.12]',
            ].join(' ')}
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            <span>Style</span>
          </button>

          {openPopover === 'style' && (
            <div className="absolute bottom-full left-0 z-50 mb-2 w-72 space-y-3 rounded-xl border border-white/12 bg-[#16161b] p-3.5 shadow-2xl">
              {/* Shape segmented picker */}
              <div className="space-y-1.5">
                <span className="text-[11px] font-medium text-zinc-300">Shape</span>
                <div className="grid grid-cols-4 gap-1 rounded-lg border border-white/10 bg-white/[0.03] p-0.5">
                  {SHAPE_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      aria-pressed={shape === opt.id}
                      onClick={() =>
                        onUpdateFrame(selectedFrame.id, { shape: opt.id }, true)
                      }
                      className="h-6 rounded-md text-[10px] font-medium text-zinc-300 transition hover:text-white aria-pressed:bg-white aria-pressed:text-zinc-950"
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Corner Radius */}
              <div className="space-y-1">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="font-medium text-zinc-300">Corner Radius</span>
                  <span className="font-mono text-[10px] tabular-nums text-zinc-400">
                    {shape === 'rect' ? `${radius}px` : shape}
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={80}
                  step={1}
                  disabled={shape !== 'rect'}
                  value={Math.min(80, Math.max(0, radius))}
                  onChange={(e) =>
                    onUpdateFrame(
                      selectedFrame.id,
                      { borderRadius: Number(e.target.value) },
                      false,
                    )
                  }
                  onPointerUp={onCommitHistory}
                  onKeyUp={onCommitHistory}
                  className="w-full disabled:opacity-35"
                />
              </div>

              {/* Border Width + Color */}
              <div className="space-y-1">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="font-medium text-zinc-300">Border</span>
                  <span className="font-mono text-[10px] tabular-nums text-zinc-400">
                    {borderWidth}px
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={24}
                  step={1}
                  value={Math.min(24, Math.max(0, borderWidth))}
                  onChange={(e) =>
                    onUpdateFrame(
                      selectedFrame.id,
                      {
                        borderWidth: Number(e.target.value),
                        borderColor: selectedFrame.borderColor || '#ffffff',
                      },
                      false,
                    )
                  }
                  onPointerUp={onCommitHistory}
                  onKeyUp={onCommitHistory}
                  className="w-full"
                />
                {borderWidth > 0 && (
                  <div className="flex items-center gap-1.5 pt-0.5">
                    {BORDER_SWATCHES.map((c) => {
                      const active = borderColor.toLowerCase() === c.toLowerCase();
                      return (
                        <button
                          key={c}
                          type="button"
                          aria-pressed={active}
                          aria-label={`Border color ${c}`}
                          onClick={() =>
                            onUpdateFrame(selectedFrame.id, { borderColor: c }, true)
                          }
                          className="h-5 w-5 rounded-full border border-white/25 transition hover:scale-110 aria-pressed:ring-2 aria-pressed:ring-white aria-pressed:ring-offset-1 aria-pressed:ring-offset-[#16161b]"
                          style={{ backgroundColor: c }}
                        />
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Opacity + Rotation */}
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="font-medium text-zinc-300">Opacity</span>
                    <span className="font-mono text-[10px] tabular-nums text-zinc-400">
                      {frameOpacity}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={20}
                    max={100}
                    step={1}
                    value={Math.max(20, Math.min(100, frameOpacity))}
                    onChange={(e) =>
                      onUpdateFrame(
                        selectedFrame.id,
                        { opacity: Number(e.target.value) / 100 },
                        false,
                      )
                    }
                    onPointerUp={onCommitHistory}
                    onKeyUp={onCommitHistory}
                    className="w-full"
                  />
                </div>
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="font-medium text-zinc-300">Rotation</span>
                    <button
                      type="button"
                      onClick={() => onUpdateFrame(selectedFrame.id, { rotation: 0 }, true)}
                      className="font-mono text-[10px] tabular-nums text-zinc-400 hover:text-white"
                      title="Reset to 0°"
                    >
                      {rotation}°
                    </button>
                  </div>
                  <input
                    type="range"
                    min={-45}
                    max={45}
                    step={1}
                    value={Math.max(-45, Math.min(45, rotation))}
                    onChange={(e) =>
                      onUpdateFrame(
                        selectedFrame.id,
                        { rotation: Number(e.target.value) },
                        false,
                      )
                    }
                    onPointerUp={onCommitHistory}
                    onKeyUp={onCommitHistory}
                    className="w-full"
                  />
                </div>
              </div>

              {/* Toggles */}
              <div className="grid grid-cols-2 gap-1.5 border-t border-white/10 pt-2.5">
                <button
                  type="button"
                  aria-pressed={Boolean(selectedFrame.flipX)}
                  onClick={() =>
                    onUpdateFrame(selectedFrame.id, { flipX: !selectedFrame.flipX }, true)
                  }
                  className="inline-flex h-7 items-center justify-center gap-1 rounded-md border border-white/10 bg-white/[0.05] text-[11px] font-medium text-zinc-200 transition hover:bg-white/[0.12] aria-pressed:border-sky-400/50 aria-pressed:bg-sky-500/20 aria-pressed:text-sky-200"
                >
                  <FlipHorizontal className="h-3.5 w-3.5" />
                  <span>Flip H</span>
                </button>
                <button
                  type="button"
                  aria-pressed={Boolean(selectedFrame.shadow)}
                  onClick={() =>
                    onUpdateFrame(selectedFrame.id, { shadow: !selectedFrame.shadow }, true)
                  }
                  className="inline-flex h-7 items-center justify-center gap-1 rounded-md border border-white/10 bg-white/[0.05] text-[11px] font-medium text-zinc-200 transition hover:bg-white/[0.12] aria-pressed:border-sky-400/50 aria-pressed:bg-sky-500/20 aria-pressed:text-sky-200"
                >
                  <Square className="h-3 w-3 shadow-[2px_2px_0_rgba(255,255,255,0.4)]" />
                  <span>Shadow</span>
                </button>
                <button
                  type="button"
                  aria-pressed={isLocked}
                  onClick={() =>
                    onUpdateFrame(selectedFrame.id, { locked: !isLocked }, true)
                  }
                  className="inline-flex h-7 items-center justify-center gap-1 rounded-md border border-white/10 bg-white/[0.05] text-[11px] font-medium text-zinc-200 transition hover:bg-white/[0.12] aria-pressed:border-amber-400/50 aria-pressed:bg-amber-500/20 aria-pressed:text-amber-200"
                >
                  {isLocked ? <Lock className="h-3 w-3" /> : <Unlock className="h-3 w-3" />}
                  <span>{isLocked ? 'Locked' : 'Lock'}</span>
                </button>
                {isFilled && (
                  <button
                    type="button"
                    onClick={() => {
                      onFitFrameToMedia(selectedFrame.id);
                      setOpenPopover(null);
                    }}
                    className="inline-flex h-7 items-center justify-center gap-1 rounded-md border border-white/10 bg-white/[0.05] text-[11px] font-medium text-zinc-200 transition hover:bg-white/[0.12]"
                  >
                    <Maximize2 className="h-3 w-3" />
                    <span>Fit Media</span>
                  </button>
                )}
              </div>

              {/* Quick Align */}
              <div className="space-y-1.5 border-t border-white/10 pt-2.5">
                <span className="text-[10px] font-medium uppercase tracking-wider text-zinc-500">
                  Quick Align
                </span>
                <div className="grid grid-cols-4 gap-1">
                  <button
                    type="button"
                    onClick={() => onAlignFrame(selectedFrame.id, 'center-x')}
                    title="Center horizontally in slide"
                    className="flex h-7 flex-col items-center justify-center rounded-md border border-white/10 bg-white/[0.04] text-[10px] font-medium text-zinc-300 transition hover:bg-white/[0.12] hover:text-white"
                  >
                    <AlignHorizontalJustifyCenter className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onAlignFrame(selectedFrame.id, 'center-y')}
                    title="Center vertically"
                    className="flex h-7 flex-col items-center justify-center rounded-md border border-white/10 bg-white/[0.04] text-[10px] font-medium text-zinc-300 transition hover:bg-white/[0.12] hover:text-white"
                  >
                    <AlignVerticalJustifyCenter className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onAlignFrame(selectedFrame.id, 'fill-slide')}
                    title="Fill current slide"
                    className="flex h-7 items-center justify-center rounded-md border border-white/10 bg-white/[0.04] text-[10px] font-medium text-zinc-300 transition hover:bg-white/[0.12] hover:text-white"
                  >
                    Fill
                  </button>
                  <button
                    type="button"
                    onClick={() => onAlignFrame(selectedFrame.id, 'span-seam')}
                    disabled={project.slideCount < 2}
                    title="Center across nearest slide seam"
                    className="flex h-7 items-center justify-center rounded-md border border-white/10 bg-white/[0.04] text-[10px] font-medium text-zinc-300 transition hover:bg-white/[0.12] hover:text-white disabled:opacity-35"
                  >
                    Seam
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Filter & Fine-Tune upward popover (when filled) */}
        {isFilled && (
          <div className="relative">
            <button
              type="button"
              aria-expanded={openPopover === 'filter'}
              onClick={() => setOpenPopover((p) => (p === 'filter' ? null : 'filter'))}
              className={[
                'inline-flex h-7 items-center gap-1 rounded-md border px-2 text-[11px] font-medium transition',
                filterDef.id !== 'none' || hasAdj || openPopover === 'filter'
                  ? 'border-sky-400/50 bg-sky-500/15 text-sky-200'
                  : 'border-white/10 bg-white/[0.06] text-zinc-200 hover:bg-white/[0.12]',
              ].join(' ')}
            >
              <Sparkles className="h-3 w-3" />
              <span>{filterDef.id === 'none' ? 'Filter' : filterDef.label}</span>
              {hasAdj && <span className="h-1.5 w-1.5 rounded-full bg-sky-300" />}
            </button>

            {openPopover === 'filter' && (
              <div className="absolute bottom-full left-0 z-50 mb-2 w-72 space-y-3 rounded-xl border border-white/12 bg-[#16161b] p-3.5 shadow-2xl">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-semibold text-zinc-200">Color & Tone</span>
                  <button
                    type="button"
                    onClick={() => {
                      onApplyFilterToAll(filterDef.id, selectedFrame.adjustments);
                      setOpenPopover(null);
                    }}
                    className="text-[10px] font-medium text-sky-300 hover:text-sky-200"
                  >
                    Apply to all frames
                  </button>
                </div>

                <div className="grid grid-cols-4 gap-1.5">
                  {FILTER_PRESETS.map((preset) => {
                    const active = filterDef.id === preset.id;
                    const thumbFilter = buildCombinedCssFilter(preset.id, adjustments);
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() =>
                          onUpdateFrame(selectedFrame.id, { filter: preset.id }, true)
                        }
                        className={[
                          'flex flex-col items-center gap-1 rounded-lg border p-1 transition',
                          active
                            ? 'border-sky-400 bg-sky-500/15'
                            : 'border-white/10 bg-white/[0.03] hover:border-white/25',
                        ].join(' ')}
                      >
                        <div className="h-8 w-full overflow-hidden rounded bg-zinc-800">
                          {selectedMedia && (
                            <img
                              src={selectedMedia.thumbnailUrl}
                              alt=""
                              className="h-full w-full object-cover"
                              style={{
                                filter: thumbFilter !== 'none' ? thumbFilter : undefined,
                              }}
                            />
                          )}
                        </div>
                        <span className="text-[10px] font-medium text-zinc-200">
                          {preset.label}
                        </span>
                      </button>
                    );
                  })}
                </div>

                {/* Fine-tune sliders */}
                <div className="space-y-2 border-t border-white/10 pt-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-medium uppercase tracking-wider text-zinc-500">
                      Fine-Tune
                    </span>
                    <button
                      type="button"
                      disabled={!hasAdj}
                      onClick={() =>
                        onUpdateFrame(
                          selectedFrame.id,
                          { adjustments: { ...DEFAULT_ADJUSTMENTS } },
                          true,
                        )
                      }
                      className="text-[10px] font-medium text-zinc-400 hover:text-white disabled:opacity-35"
                    >
                      Reset
                    </button>
                  </div>

                  {(
                    [
                      { key: 'brightness', label: 'Brightness', min: -30, max: 30 },
                      { key: 'contrast', label: 'Contrast', min: -30, max: 30 },
                      { key: 'saturation', label: 'Saturation', min: -50, max: 50 },
                    ] as const
                  ).map(({ key, label, min, max }) => {
                    const val = Math.round(adjustments[key]);
                    return (
                      <div key={key} className="flex items-center gap-2">
                        <span className="w-16 text-[10px] font-medium text-zinc-300">
                          {label}
                        </span>
                        <input
                          type="range"
                          min={min}
                          max={max}
                          step={1}
                          value={val}
                          onChange={(e) => updateAdj({ [key]: Number(e.target.value) }, false)}
                          onPointerUp={onCommitHistory}
                          onKeyUp={onCommitHistory}
                          className="flex-1"
                        />
                        <span className="w-7 text-right font-mono text-[10px] tabular-nums text-zinc-400">
                          {val > 0 ? `+${val}` : val}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Crop + Zoom controls when frame has media */}
        {isFilled && (
          <>
            <span
              role="separator"
              aria-orientation="vertical"
              className="h-5 w-px shrink-0 bg-white/10"
            />

            <div className="flex shrink-0 items-center gap-1.5" role="group" aria-label="Crop and zoom">
              <button
                type="button"
                disabled={isLocked}
                onClick={onToggleCropping}
                aria-pressed={isCropping}
                title={isCropping ? 'Finish cropping (Enter)' : 'Adjust crop (double-click frame)'}
                className="inline-flex h-7 items-center gap-1 rounded-md border border-white/10 bg-white/[0.06] px-2 text-[11px] font-medium text-zinc-100 transition hover:bg-white/[0.12] disabled:opacity-40 aria-pressed:border-sky-400/50 aria-pressed:bg-sky-500/20 aria-pressed:text-sky-200"
              >
                <Crop className="h-3.5 w-3.5" />
                <span>{isCropping ? 'Done' : 'Crop'}</span>
              </button>

              <input
                id="inspector-zoom"
                type="range"
                min={1}
                max={3}
                step={0.02}
                value={Math.min(3, Math.max(1, zoom))}
                aria-label="Zoom"
                aria-valuetext={`${zoom.toFixed(1)} times`}
                onChange={(e) =>
                  onUpdateFrame(
                    selectedFrame.id,
                    {
                      crop: {
                        ...selectedFrame.crop,
                        zoom: Number(e.target.value),
                      },
                    },
                    false,
                  )
                }
                onPointerUp={onCommitHistory}
                onKeyUp={onCommitHistory}
                style={{ width: 60 }}
                className="shrink-0"
              />
              <span className="w-7 font-mono text-[10px] tabular-nums text-zinc-300">
                {zoom.toFixed(1)}×
              </span>

              <button
                type="button"
                onClick={() =>
                  onUpdateFrame(
                    selectedFrame.id,
                    { crop: { zoom: 1, panX: 0, panY: 0 } },
                    true,
                  )
                }
                disabled={!hasCropOffset}
                title="Reset crop and zoom"
                aria-label="Reset crop"
                className="flex h-7 w-7 items-center justify-center rounded-md border border-white/10 bg-white/[0.04] text-zinc-300 transition hover:bg-white/[0.1] hover:text-white disabled:cursor-not-allowed disabled:opacity-35"
              >
                <RotateCcw className="h-3 w-3" />
              </button>
            </div>
          </>
        )}

        {/* Inline video controls */}
        {isVideo && selectedMedia && (
          <>
            <span
              role="separator"
              aria-orientation="vertical"
              className="h-5 w-px shrink-0 bg-white/10"
            />
            <VideoControls
              frame={selectedFrame}
              media={selectedMedia}
              onUpdateFrame={onUpdateFrame}
              onCommitHistory={onCommitHistory}
            />
          </>
        )}
      </div>

      {/* Right-aligned layer & frame actions */}
      <div className="flex shrink-0 items-center gap-1" role="group" aria-label="Frame actions">
        {isLocked ? (
          <button
            type="button"
            onClick={() => onUpdateFrame(selectedFrame.id, { locked: false }, true)}
            className="inline-flex h-7 items-center gap-1 rounded-md border border-amber-400/50 bg-amber-500/20 px-2.5 text-[11px] font-medium text-amber-200 transition hover:bg-amber-500/30"
          >
            <Unlock className="h-3 w-3" />
            <span>Unlock</span>
          </button>
        ) : (
          <>
            <button
              type="button"
              onClick={() => onDuplicateFrame(selectedFrame.id)}
              aria-label="Duplicate frame"
              title="Duplicate frame (Cmd+D)"
              className="flex h-7 w-7 items-center justify-center rounded-md border border-white/10 bg-white/[0.05] text-zinc-300 transition hover:bg-white/[0.12] hover:text-white"
            >
              <Copy className="h-3.5 w-3.5" />
            </button>

            <button
              type="button"
              onClick={() => onReorderFrame(selectedFrame.id, 'backward')}
              aria-label="Send frame backward"
              title="Send backward"
              className="flex h-7 w-7 items-center justify-center rounded-md border border-white/10 bg-white/[0.05] text-zinc-300 transition hover:bg-white/[0.12] hover:text-white"
            >
              <ArrowDown className="h-3.5 w-3.5" />
            </button>

            <button
              type="button"
              onClick={() => onReorderFrame(selectedFrame.id, 'forward')}
              aria-label="Bring frame forward"
              title="Bring forward"
              className="flex h-7 w-7 items-center justify-center rounded-md border border-white/10 bg-white/[0.05] text-zinc-300 transition hover:bg-white/[0.12] hover:text-white"
            >
              <ArrowUp className="h-3.5 w-3.5" />
            </button>

            {isFilled && (
              <button
                type="button"
                onClick={() => onClearFrameMedia(selectedFrame.id)}
                aria-label="Clear media from frame"
                title="Clear media"
                className="flex h-7 w-7 items-center justify-center rounded-md border border-white/10 bg-white/[0.05] text-zinc-300 transition hover:bg-white/[0.12] hover:text-white"
              >
                <ImageOff className="h-3.5 w-3.5" />
              </button>
            )}

            <button
              type="button"
              onClick={() => onDeleteFrame(selectedFrame.id)}
              aria-label="Delete frame"
              title="Delete frame (Backspace)"
              className="flex h-7 w-7 items-center justify-center rounded-md border border-red-500/20 bg-red-500/10 text-red-300 transition hover:bg-red-500/20 hover:text-red-200"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          </>
        )}
      </div>
    </div>
  );
}
