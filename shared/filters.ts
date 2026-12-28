import type {
  BackgroundGradient,
  FilterPreset,
  FrameAdjustments,
  FrameShape,
  TextFontFamily,
} from './types';

export const DEFAULT_ADJUSTMENTS: FrameAdjustments = {
  brightness: 0,
  contrast: 0,
  saturation: 0,
};

export function hasAdjustments(adj?: FrameAdjustments): boolean {
  if (!adj) return false;
  return (
    Math.abs(adj.brightness) > 0.001 ||
    Math.abs(adj.contrast) > 0.001 ||
    Math.abs(adj.saturation) > 0.001
  );
}

export interface FilterPresetDefinition {
  id: FilterPreset;
  label: string;
  css: string;
  ffmpeg: string;
}

export const FILTER_PRESETS: FilterPresetDefinition[] = [
  {
    id: 'none',
    label: 'Original',
    css: 'none',
    ffmpeg: '',
  },
  {
    id: 'bw',
    label: 'B&W',
    css: 'grayscale(1) contrast(1.12)',
    ffmpeg: 'hue=s=0,eq=contrast=1.12',
  },
  {
    id: 'warm',
    label: 'Warm',
    css: 'sepia(0.18) saturate(1.18) brightness(1.03)',
    ffmpeg: 'colorbalance=rs=0.08:gs=0.02:bs=-0.09,eq=saturation=1.15:brightness=0.02',
  },
  {
    id: 'cool',
    label: 'Cool',
    css: 'saturate(0.95) hue-rotate(-6deg) contrast(1.05)',
    ffmpeg: 'colorbalance=rs=-0.07:gs=0.0:bs=0.09,eq=contrast=1.05:saturation=0.95',
  },
  {
    id: 'film',
    label: 'Film',
    css: 'contrast(1.1) saturate(0.88) sepia(0.12)',
    ffmpeg: "curves=all='0/0.04 0.5/0.52 1/0.96',colorbalance=rs=0.05:gs=0.01:bs=-0.04,eq=contrast=1.08:saturation=0.88",
  },
  {
    id: 'fade',
    label: 'Fade',
    css: 'contrast(0.88) brightness(1.06) saturate(0.85)',
    ffmpeg: "curves=all='0/0.08 1/0.95',eq=contrast=0.9:saturation=0.85:brightness=0.03",
  },
  {
    id: 'vivid',
    label: 'Vivid',
    css: 'contrast(1.14) saturate(1.32)',
    ffmpeg: 'eq=contrast=1.14:saturation=1.32',
  },
];

export function getFilterPreset(id?: FilterPreset): FilterPresetDefinition {
  return FILTER_PRESETS.find((preset) => preset.id === id) ?? FILTER_PRESETS[0];
}

export function buildCombinedCssFilter(
  preset?: FilterPreset,
  adjustments?: FrameAdjustments,
): string {
  const parts: string[] = [];
  const baseCss = getFilterPreset(preset).css;
  if (baseCss && baseCss !== 'none') {
    parts.push(baseCss);
  }
  if (adjustments && hasAdjustments(adjustments)) {
    const b = Math.max(-30, Math.min(30, adjustments.brightness));
    const c = Math.max(-30, Math.min(30, adjustments.contrast));
    const s = Math.max(-50, Math.min(50, adjustments.saturation));
    parts.push(
      `brightness(${Number((1 + b / 100).toFixed(3))}) contrast(${Number((1 + c / 100).toFixed(3))}) saturate(${Number((1 + s / 100).toFixed(3))})`,
    );
  }
  return parts.length > 0 ? parts.join(' ') : 'none';
}

export function buildCombinedFfmpegFilter(
  preset?: FilterPreset,
  adjustments?: FrameAdjustments,
): string {
  const parts: string[] = [];
  const baseFfmpeg = getFilterPreset(preset).ffmpeg;
  if (baseFfmpeg) {
    parts.push(baseFfmpeg);
  }
  if (adjustments && hasAdjustments(adjustments)) {
    const b = Math.max(-30, Math.min(30, adjustments.brightness));
    const c = Math.max(-30, Math.min(30, adjustments.contrast));
    const s = Math.max(-50, Math.min(50, adjustments.saturation));
    parts.push(
      `eq=brightness=${(b / 150).toFixed(3)}:contrast=${(1 + c / 100).toFixed(3)}:saturation=${(1 + s / 100).toFixed(3)}`,
    );
  }
  return parts.join(',');
}

export function getFrameBorderRadiusCss(
  shape: FrameShape | undefined,
  scaledRadiusPx: number,
  widthPx: number,
  heightPx: number,
): string {
  if (shape === 'circle') return '50%';
  if (shape === 'pill') return '9999px';
  if (shape === 'arch') {
    const archR = Math.round(Math.min(widthPx / 2, heightPx * 0.55));
    return `${archR}px ${archR}px 0px 0px`;
  }
  return `${Math.max(0, scaledRadiusPx)}px`;
}

export const GRADIENT_PRESETS: Array<{ id: string; label: string; gradient: BackgroundGradient }> = [
  {
    id: 'obsidian-fade',
    label: 'Obsidian Fade',
    gradient: { from: '#0b0b0e', to: '#1d1e26', angle: 135 },
  },
  {
    id: 'warm-paper',
    label: 'Warm Paper',
    gradient: { from: '#f7f4ee', to: '#e5ddd0', angle: 135 },
  },
  {
    id: 'midnight-slate',
    label: 'Midnight Slate',
    gradient: { from: '#0f172a', to: '#1e293b', angle: 135 },
  },
  {
    id: 'sunset-silk',
    label: 'Sunset Silk',
    gradient: { from: '#2b1420', to: '#522526', angle: 125 },
  },
  {
    id: 'sage-mist',
    label: 'Sage Mist',
    gradient: { from: '#19231f', to: '#2c3b34', angle: 135 },
  },
  {
    id: 'soft-blush',
    label: 'Soft Blush',
    gradient: { from: '#f6ece9', to: '#e9d7d2', angle: 140 },
  },
];

export const FONT_PRESETS: Record<TextFontFamily, { label: string; cssFamily: string }> = {
  sans: {
    label: 'Sans',
    cssFamily: '-apple-system, BlinkMacSystemFont, "SF Pro Display", Inter, system-ui, sans-serif',
  },
  serif: {
    label: 'Serif',
    cssFamily: '"New York", Georgia, "Times New Roman", serif',
  },
  mono: {
    label: 'Mono',
    cssFamily: '"SF Mono", "Courier New", ui-monospace, monospace',
  },
  editorial: {
    label: 'Editorial',
    cssFamily: 'Didot, "Bodoni MT", "New York", Georgia, serif',
  },
};
