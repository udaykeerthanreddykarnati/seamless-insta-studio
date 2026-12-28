import type { CanvasFrame, FrameCrop, VideoSettings } from './types';

export interface CoverCropResult {
  scaledW: number;
  scaledH: number;
  cropX: number;
  cropY: number;
  overflowX: number;
  overflowY: number;
}

export function computeCoverCropRect(
  frameW: number,
  frameH: number,
  mediaW: number,
  mediaH: number,
  crop: FrameCrop,
): CoverCropResult {
  const safeMediaW = Math.max(1, mediaW);
  const safeMediaH = Math.max(1, mediaH);
  const zoom = Number.isFinite(crop.zoom) ? Math.max(1, crop.zoom) : 1;
  const coverScale = Math.max(frameW / safeMediaW, frameH / safeMediaH);
  const scale = coverScale * zoom;
  const scaledW = safeMediaW * scale;
  const scaledH = safeMediaH * scale;
  const overflowX = Math.max(0, scaledW - frameW);
  const overflowY = Math.max(0, scaledH - frameH);
  const rawPanX = Number.isFinite(crop.panX) ? crop.panX : 0;
  const rawPanY = Number.isFinite(crop.panY) ? crop.panY : 0;
  const panX = Math.max(-1, Math.min(1, rawPanX));
  const panY = Math.max(-1, Math.min(1, rawPanY));
  const cropX = (overflowX / 2) * (1 - panX);
  const cropY = (overflowY / 2) * (1 - panY);

  return { scaledW, scaledH, cropX, cropY, overflowX, overflowY };
}

export function frameIntersectsSlide(frame: CanvasFrame, slideIndex: number): boolean {
  return (
    frame.x < slideIndex + 1 &&
    frame.x + frame.width > slideIndex &&
    frame.y < 1 &&
    frame.y + frame.height > 0
  );
}

export function defaultVideoSettings(duration?: number): VideoSettings {
  const safeDuration = Number.isFinite(duration) ? (duration as number) : 5;
  return {
    trimStart: 0,
    trimEnd: Math.min(60, Math.max(0.5, safeDuration)),
    muted: false,
    coverTime: 0,
  };
}
