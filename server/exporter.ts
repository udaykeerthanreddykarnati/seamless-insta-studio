import fs from 'node:fs';
import path from 'node:path';
import { ZipArchive } from 'archiver';
import { ASPECT_DIMENSIONS } from '../shared/types';
import type {
  CanvasFrame,
  ExportedSlide,
  ExportMode,
  FrameShape,
  ImageExportFormat,
  MediaAsset,
  Project,
  ReelEasing,
  TextOverlay,
} from '../shared/types';
import { computeCoverCropRect, frameIntersectsSlide } from '../shared/cropMath';
import { buildCombinedFfmpegFilter } from '../shared/filters';
import { probeFile, runFfmpeg } from './ffmpegUtils';
import {
  writeDropShadowPng,
  writeGradientBgPng,
  writeRoundedMaskPng,
  writeSolidRoundedRectPng,
} from './roundedMask';

export interface RenderExportJobParams {
  project: Project;
  mediaMap: Record<string, MediaAsset>;
  uploadsDir: string;
  outputDir: string;
  exportId: string;
  mode?: ExportMode;
  secondsPerSlide?: number;
  imageFormat?: ImageExportFormat;
  reelEasing?: ReelEasing;
  renderedTextOverlays?: Record<string, string>;
  onProgress: (progress: number, currentSlide: number) => void;
}

export interface RenderExportJobResult {
  slides: ExportedSlide[];
  zipFilename?: string;
  reelFilename?: string;
}

interface FrameGeometry {
  frame: CanvasFrame;
  media: MediaAsset;
  srcPath: string;
  relX: number; // slide-relative X (or strip X in reel mode)
  relY: number;
  pxW: number;
  pxH: number;
  innerW: number;
  innerH: number;
  scaledW: number;
  scaledH: number;
  cropX: number;
  cropY: number;
  radius: number;
  shape: FrameShape;
  opacity: number;
  shadow: boolean;
  borderWidth: number;
  borderColor: string;
  innerRadius: number;
  rotationDeg: number;
  rotOffsetX: number;
  rotOffsetY: number;
}

interface PreparedVideoFrame extends FrameGeometry {
  trimStart: number;
  sourceClipDur: number;
  clipDur: number; // effective duration after applying speed
  speed: number;
  volume: number;
  hasAudio: boolean;
  muted: boolean;
}

interface DecodedTextOverlay {
  overlay: TextOverlay;
  pngPath: string;
  pngW: number;
  pngH: number;
  relX: number;
  relY: number;
  targetW: number;
  targetH: number;
  rotationDeg: number;
  rotW: number;
  rotH: number;
  rotOffsetX: number;
  rotOffsetY: number;
}

type DrawItem =
  | { kind: 'frame'; zIndex: number; order: number; data: FrameGeometry | PreparedVideoFrame }
  | { kind: 'text'; zIndex: number; order: number; data: DecodedTextOverlay };

const PNG_MAGIC = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

function hexToFfmpegColor(input: string): string {
  const cleaned = (input || '').trim().replace(/^#|^0x/i, '');
  if (/^[0-9a-fA-F]{6}$/.test(cleaned)) {
    return `0x${cleaned.toLowerCase()}`;
  }
  if (/^[0-9a-fA-F]{3}$/.test(cleaned)) {
    const expanded = cleaned
      .split('')
      .map((ch) => ch + ch)
      .join('')
      .toLowerCase();
    return `0x${expanded}`;
  }
  return '0x0e0e10';
}

function formatSlideFilename(oneBasedIndex: number, ext: 'jpg' | 'png' | 'mp4'): string {
  return `${String(oneBasedIndex).padStart(2, '0')}_slide.${ext}`;
}

function computeRotationBounds(w: number, h: number, deg: number) {
  if (Math.abs(deg) <= 0.05) {
    return { rotW: w, rotH: h, rotOffsetX: 0, rotOffsetY: 0 };
  }
  const rad = (deg * Math.PI) / 180;
  const cos = Math.abs(Math.cos(rad));
  const sin = Math.abs(Math.sin(rad));
  const rotW = Math.ceil(w * cos + h * sin);
  const rotH = Math.ceil(w * sin + h * cos);
  return {
    rotW,
    rotH,
    rotOffsetX: -Math.round((rotW - w) / 2),
    rotOffsetY: -Math.round((rotH - h) / 2),
  };
}

function readPngDimensions(buf: Buffer): { width: number; height: number } | null {
  if (buf.length < 24) return null;
  if (!buf.subarray(0, 8).equals(PNG_MAGIC)) return null;
  const width = buf.readUInt32BE(16);
  const height = buf.readUInt32BE(20);
  if (width < 1 || height < 1) return null;
  return { width, height };
}

async function decodeTextOverlayMap(
  project: Project,
  renderedTextOverlays: Record<string, string> | undefined,
  tmpDir: string,
): Promise<Map<string, { pngPath: string; pngW: number; pngH: number }>> {
  const result = new Map<string, { pngPath: string; pngW: number; pngH: number }>();
  if (!renderedTextOverlays || !project.textOverlays?.length) return result;

  let idx = 0;
  for (const overlay of project.textOverlays) {
    const dataUrl = renderedTextOverlays[overlay.id];
    if (typeof dataUrl !== 'string') continue;

    const match = /^data:image\/png;base64,([\s\S]+)$/i.exec(dataUrl.trim());
    if (!match) continue;

    const buf = Buffer.from(match[1].replace(/\s+/g, ''), 'base64');
    const dims = readPngDimensions(buf);
    if (!dims) continue;

    const safeId = overlay.id.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 64) || 'overlay';
    const pngPath = path.join(tmpDir, `text_${safeId}_${idx++}.png`);
    await fs.promises.writeFile(pngPath, buf);
    result.set(overlay.id, { pngPath, pngW: dims.width, pngH: dims.height });
  }

  return result;
}

function buildFrameGeometry(
  frame: CanvasFrame,
  media: MediaAsset,
  uploadsDir: string,
  slideOffset: number,
  slideW: number,
  slideH: number,
): FrameGeometry {
  const relX = Math.round((frame.x - slideOffset) * slideW);
  const relY = Math.round(frame.y * slideH);
  // Keep frame & inner dimensions even so yuv420p crop filters never truncate by 1px.
  const pxW = Math.max(2, Math.round((frame.width * slideW) / 2) * 2);
  const pxH = Math.max(2, Math.round((frame.height * slideH) / 2) * 2);

  const rawBorder = Number.isFinite(frame.borderWidth) ? frame.borderWidth! : 0;
  const borderWidth = Math.max(0, Math.min(Math.round(rawBorder), Math.floor(Math.min(pxW, pxH) / 4)));
  const innerW = Math.max(2, pxW - 2 * borderWidth);
  const innerH = Math.max(2, pxH - 2 * borderWidth);

  const crop = computeCoverCropRect(innerW, innerH, media.width, media.height, frame.crop);
  const scaledW = Math.max(innerW, Math.round(crop.scaledW));
  const scaledH = Math.max(innerH, Math.round(crop.scaledH));
  const cropX = Math.max(0, Math.min(scaledW - innerW, Math.round(crop.cropX)));
  const cropY = Math.max(0, Math.min(scaledH - innerH, Math.round(crop.cropY)));

  const rawRadius = Number.isFinite(frame.borderRadius) ? frame.borderRadius : 0;
  const radius = Math.max(0, Math.min(Math.round(rawRadius), Math.floor(Math.min(pxW, pxH) / 2)));
  const innerRadius = Math.max(0, Math.min(radius - borderWidth, Math.floor(Math.min(innerW, innerH) / 2)));
  const borderColor = frame.borderColor?.trim() || '#ffffff';

  const shape: FrameShape = frame.shape ?? 'rect';
  const rawOpacity = Number.isFinite(frame.opacity) ? frame.opacity! : 1;
  const opacity = Math.max(0.1, Math.min(1, rawOpacity));
  const shadow = Boolean(frame.shadow);

  const rotationDeg = Number.isFinite(frame.rotation) ? frame.rotation! : 0;
  const { rotOffsetX, rotOffsetY } = computeRotationBounds(pxW, pxH, rotationDeg);

  return {
    frame,
    media,
    srcPath: path.join(uploadsDir, media.filename),
    relX,
    relY,
    pxW,
    pxH,
    innerW,
    innerH,
    scaledW,
    scaledH,
    cropX,
    cropY,
    radius,
    shape,
    opacity,
    shadow,
    borderWidth,
    borderColor,
    innerRadius,
    rotationDeg,
    rotOffsetX,
    rotOffsetY,
  };
}

function buildDecodedTextOverlay(
  overlay: TextOverlay,
  decoded: { pngPath: string; pngW: number; pngH: number },
  slideOffset: number,
  slideW: number,
  slideH: number,
): DecodedTextOverlay {
  const relX = Math.round((overlay.x - slideOffset) * slideW);
  const relY = Math.round(overlay.y * slideH);
  const targetW = Math.max(2, Math.round(overlay.width * slideW));
  const targetH = Math.max(2, Math.round((decoded.pngH / Math.max(1, decoded.pngW)) * targetW));
  const rotationDeg = Number.isFinite(overlay.rotation) ? overlay.rotation! : 0;
  const { rotW, rotH, rotOffsetX, rotOffsetY } = computeRotationBounds(
    targetW,
    targetH,
    rotationDeg,
  );

  return {
    overlay,
    pngPath: decoded.pngPath,
    pngW: decoded.pngW,
    pngH: decoded.pngH,
    relX,
    relY,
    targetW,
    targetH,
    rotationDeg,
    rotW,
    rotH,
    rotOffsetX,
    rotOffsetY,
  };
}

function textIntersectsSlide(item: DecodedTextOverlay, slideW: number, slideH: number): boolean {
  const left = item.relX + item.rotOffsetX;
  const top = item.relY + item.rotOffsetY;
  const right = left + item.rotW;
  const bottom = top + item.rotH;
  return right > 0 && left < slideW && bottom > 0 && top < slideH;
}

async function writeFileAtomic(targetPath: string, writer: (tmpPath: string) => Promise<void>): Promise<void> {
  const unique = `${process.pid}.${Date.now()}.${Math.random().toString(36).slice(2, 8)}`;
  const tmpPath = `${targetPath}.${unique}.tmp`;
  try {
    await writer(tmpPath);
    await fs.promises.rename(tmpPath, targetPath);
  } catch (err) {
    await fs.promises.rm(tmpPath, { force: true }).catch(() => {});
    throw err;
  }
}

async function ensureRoundedMask(
  maskCache: Map<string, Promise<string>>,
  tmpDir: string,
  width: number,
  height: number,
  radius: number,
  shape: FrameShape,
): Promise<string> {
  const key = `mask_${width}x${height}_r${radius}_${shape}`;
  const existing = maskCache.get(key);
  if (existing) return existing;

  const maskPath = path.join(tmpDir, `${key}.png`);
  const promise = writeFileAtomic(maskPath, (tmpPath) =>
    writeRoundedMaskPng(tmpPath, width, height, radius, shape),
  )
    .then(() => maskPath)
    .catch((err) => {
      maskCache.delete(key);
      throw err;
    });
  maskCache.set(key, promise);
  return promise;
}

async function ensureBorderRect(
  maskCache: Map<string, Promise<string>>,
  tmpDir: string,
  width: number,
  height: number,
  radius: number,
  hexColor: string,
  shape: FrameShape,
): Promise<string> {
  const safeColor = hexColor.replace(/[^0-9a-fA-F]/g, '').toLowerCase() || 'ffffff';
  const key = `rect_${width}x${height}_r${radius}_c${safeColor}_${shape}`;
  const existing = maskCache.get(key);
  if (existing) return existing;

  const rectPath = path.join(tmpDir, `${key}.png`);
  const promise = writeFileAtomic(rectPath, (tmpPath) =>
    writeSolidRoundedRectPng(tmpPath, width, height, radius, hexColor, shape),
  )
    .then(() => rectPath)
    .catch((err) => {
      maskCache.delete(key);
      throw err;
    });
  maskCache.set(key, promise);
  return promise;
}

interface ShadowAsset {
  shadowPath: string;
  pad: number;
  totalW: number;
  totalH: number;
}

async function ensureDropShadow(
  shadowCache: Map<string, Promise<ShadowAsset>>,
  tmpDir: string,
  width: number,
  height: number,
  radius: number,
  shape: FrameShape,
  blurPx = 24,
): Promise<ShadowAsset> {
  const key = `shadow_${width}x${height}_r${radius}_${shape}_b${blurPx}`;
  const existing = shadowCache.get(key);
  if (existing) return existing;

  const shadowPath = path.join(tmpDir, `${key}.png`);
  const promise = (async () => {
    const unique = `${process.pid}.${Date.now()}.${Math.random().toString(36).slice(2, 8)}`;
    const tmpPath = `${shadowPath}.${unique}.tmp`;
    try {
      const { pad, totalW, totalH } = await writeDropShadowPng(
        tmpPath,
        width,
        height,
        radius,
        shape,
        blurPx,
      );
      await fs.promises.rename(tmpPath, shadowPath);
      return { shadowPath, pad, totalW, totalH };
    } catch (err) {
      await fs.promises.rm(tmpPath, { force: true }).catch(() => {});
      shadowCache.delete(key);
      throw err;
    }
  })();
  shadowCache.set(key, promise);
  return promise;
}

function buildRotationFilter(deg: number): string {
  const radStr = ((deg * Math.PI) / 180).toFixed(6);
  return `rotate=${radStr}:c=0x00000000:ow='rotw(${radStr})':oh='roth(${radStr})'`;
}

function buildMediaTransformChain(
  layer: FrameGeometry,
  isVideo: boolean,
  videoSpeed = 1,
  speedAlreadyApplied = false,
): string {
  const parts: string[] = [];
  if (isVideo) {
    if (!speedAlreadyApplied && Math.abs(videoSpeed - 1) > 0.005) {
      parts.push(`setpts=(PTS-STARTPTS)/${videoSpeed.toFixed(3)}`, 'fps=30');
    } else {
      parts.push('fps=30', 'setpts=PTS-STARTPTS');
    }
  }
  parts.push(
    `scale=${layer.scaledW}:${layer.scaledH}:flags=lanczos`,
    `crop=${layer.innerW}:${layer.innerH}:${layer.cropX}:${layer.cropY}`,
    'setsar=1',
  );
  if (layer.frame.flipX) {
    parts.push('hflip');
  }
  const filterFfmpeg = buildCombinedFfmpegFilter(layer.frame.filter, layer.frame.adjustments);
  if (filterFfmpeg) {
    parts.push(filterFfmpeg);
  }
  parts.push('format=rgba');
  return parts.join(',');
}

async function appendFrameOverlayFilters(params: {
  layer: FrameGeometry;
  layerIndex: number;
  isVideoSlide: boolean;
  durStr: string;
  isVideoLayer: boolean;
  videoSpeed: number;
  speedAlreadyApplied: boolean;
  mediaIdx: number;
  prevBase: string;
  overlayXExpr: string;
  overlayY: number;
  panExpr?: string; // present in reel mode so shadows pan too
  args: string[];
  filters: string[];
  nextInputIdx: () => number;
  tmpDir: string;
  maskCache: Map<string, Promise<string>>;
  shadowCache: Map<string, Promise<ShadowAsset>>;
}): Promise<string> {
  const {
    layer,
    layerIndex,
    isVideoSlide,
    durStr,
    isVideoLayer,
    videoSpeed,
    speedAlreadyApplied,
    mediaIdx,
    prevBase,
    overlayXExpr,
    overlayY,
    panExpr,
    args,
    filters,
    nextInputIdx,
    tmpDir,
    maskCache,
    shadowCache,
  } = params;

  let currentBase = prevBase;

  // Render optional soft drop shadow directly behind this frame
  if (layer.shadow) {
    const shadow = await ensureDropShadow(
      shadowCache,
      tmpDir,
      layer.pxW,
      layer.pxH,
      layer.radius,
      layer.shape,
      24,
    );
    if (isVideoSlide) {
      args.push('-loop', '1', '-framerate', '30', '-t', durStr, '-i', shadow.shadowPath);
    } else {
      args.push('-i', shadow.shadowPath);
    }
    const shadowIdx = nextInputIdx();
    const shadowLabel = `shd_${layerIndex}`;
    const shdParts = ['format=rgba'];
    if (layer.opacity < 0.995) {
      shdParts.push(`colorchannelmixer=aa=${layer.opacity.toFixed(3)}`);
    }
    if (Math.abs(layer.rotationDeg) > 0.05) {
      shdParts.push(buildRotationFilter(layer.rotationDeg));
    }
    filters.push(`[${shadowIdx}:v]${shdParts.join(',')}[${shadowLabel}]`);

    const shadowRot = computeRotationBounds(shadow.totalW, shadow.totalH, layer.rotationDeg);
    const shdX = layer.relX + Math.round((layer.pxW - shadowRot.rotW) / 2);
    const shdY = layer.relY + Math.round((layer.pxH - shadowRot.rotH) / 2) + 14;
    const shdXExpr = panExpr ? `'${shdX}-${panExpr}'` : `${shdX}`;
    const shdBase = `shdb_${layerIndex}`;
    filters.push(
      isVideoSlide
        ? `[${currentBase}][${shadowLabel}]overlay=x=${shdXExpr}:y=${shdY}:shortest=0:eof_action=repeat:format=auto[${shdBase}]`
        : `[${currentBase}][${shadowLabel}]overlay=x=${shdXExpr}:y=${shdY}:format=auto[${shdBase}]`,
    );
    currentBase = shdBase;
  }

  const rawLabel = `raw_${layerIndex}`;
  filters.push(
    `[${mediaIdx}:v]${buildMediaTransformChain(layer, isVideoLayer, videoSpeed, speedAlreadyApplied)}[${rawLabel}]`,
  );

  let layerLabel = rawLabel;
  const needsShapeMask = layer.shape !== 'rect' || layer.radius > 0;
  const needsInnerMask = layer.shape !== 'rect' || layer.innerRadius > 0;

  if (layer.borderWidth > 0) {
    let innerLabel = rawLabel;
    if (needsInnerMask) {
      const maskPath = await ensureRoundedMask(
        maskCache,
        tmpDir,
        layer.innerW,
        layer.innerH,
        layer.innerRadius,
        layer.shape,
      );
      args.push('-i', maskPath);
      const maskIdx = nextInputIdx();
      const maskLabel = `mask_${layerIndex}`;
      const maskedLabel = `masked_${layerIndex}`;
      if (isVideoSlide) {
        filters.push(
          `[${maskIdx}:v]format=gray,loop=loop=-1:size=1:start=0,setpts=N/(30*TB)[${maskLabel}]`,
        );
        filters.push(`[${rawLabel}][${maskLabel}]alphamerge=shortest=1[${maskedLabel}]`);
      } else {
        filters.push(`[${maskIdx}:v]format=gray[${maskLabel}]`);
        filters.push(`[${rawLabel}][${maskLabel}]alphamerge[${maskedLabel}]`);
      }
      innerLabel = maskedLabel;
    }

    const borderPath = await ensureBorderRect(
      maskCache,
      tmpDir,
      layer.pxW,
      layer.pxH,
      layer.radius,
      layer.borderColor,
      layer.shape,
    );
    if (isVideoSlide) {
      args.push('-loop', '1', '-framerate', '30', '-t', durStr, '-i', borderPath);
    } else {
      args.push('-i', borderPath);
    }
    const borderIdx = nextInputIdx();
    const borderLabel = `border_${layerIndex}`;
    const borderedLabel = `bordered_${layerIndex}`;
    filters.push(`[${borderIdx}:v]format=rgba[${borderLabel}]`);
    filters.push(
      isVideoSlide
        ? `[${borderLabel}][${innerLabel}]overlay=x=${layer.borderWidth}:y=${layer.borderWidth}:shortest=0:eof_action=repeat:format=auto[${borderedLabel}]`
        : `[${borderLabel}][${innerLabel}]overlay=x=${layer.borderWidth}:y=${layer.borderWidth}:format=auto[${borderedLabel}]`,
    );
    layerLabel = borderedLabel;
  } else if (needsShapeMask) {
    const maskPath = await ensureRoundedMask(
      maskCache,
      tmpDir,
      layer.pxW,
      layer.pxH,
      layer.radius,
      layer.shape,
    );
    args.push('-i', maskPath);
    const maskIdx = nextInputIdx();
    const maskLabel = `mask_${layerIndex}`;
    const maskedLabel = `masked_${layerIndex}`;
    if (isVideoSlide) {
      filters.push(
        `[${maskIdx}:v]format=gray,loop=loop=-1:size=1:start=0,setpts=N/(30*TB)[${maskLabel}]`,
      );
      filters.push(`[${rawLabel}][${maskLabel}]alphamerge=shortest=1[${maskedLabel}]`);
    } else {
      filters.push(`[${maskIdx}:v]format=gray[${maskLabel}]`);
      filters.push(`[${rawLabel}][${maskLabel}]alphamerge[${maskedLabel}]`);
    }
    layerLabel = maskedLabel;
  }

  if (layer.opacity < 0.995) {
    const alphaLabel = `alpha_${layerIndex}`;
    filters.push(
      `[${layerLabel}]colorchannelmixer=aa=${layer.opacity.toFixed(3)}[${alphaLabel}]`,
    );
    layerLabel = alphaLabel;
  }

  if (Math.abs(layer.rotationDeg) > 0.05) {
    const rotLabel = `rot_${layerIndex}`;
    filters.push(`[${layerLabel}]${buildRotationFilter(layer.rotationDeg)}[${rotLabel}]`);
    layerLabel = rotLabel;
  }

  const nextBase = `base_${layerIndex + 1}`;
  filters.push(
    isVideoSlide
      ? `[${currentBase}][${layerLabel}]overlay=x=${overlayXExpr}:y=${overlayY}:shortest=0:eof_action=repeat:format=auto[${nextBase}]`
      : `[${currentBase}][${layerLabel}]overlay=x=${overlayXExpr}:y=${overlayY}:format=auto[${nextBase}]`,
  );
  return nextBase;
}

function appendTextOverlayFilters(params: {
  item: DecodedTextOverlay;
  layerIndex: number;
  isVideoSlide: boolean;
  durStr: string;
  prevBase: string;
  overlayXExpr: string;
  overlayY: number;
  args: string[];
  filters: string[];
  nextInputIdx: () => number;
}): string {
  const {
    item,
    layerIndex,
    isVideoSlide,
    durStr,
    prevBase,
    overlayXExpr,
    overlayY,
    args,
    filters,
    nextInputIdx,
  } = params;

  if (isVideoSlide) {
    args.push('-loop', '1', '-framerate', '30', '-t', durStr, '-i', item.pngPath);
  } else {
    args.push('-i', item.pngPath);
  }
  const textIdx = nextInputIdx();

  const textParts = [`scale=${item.targetW}:${item.targetH}:flags=lanczos`, 'format=rgba'];
  if (Math.abs(item.rotationDeg) > 0.05) {
    textParts.push(buildRotationFilter(item.rotationDeg));
  }
  const textLabel = `txt_${layerIndex}`;
  filters.push(`[${textIdx}:v]${textParts.join(',')}[${textLabel}]`);

  const nextBase = `base_${layerIndex + 1}`;
  filters.push(
    isVideoSlide
      ? `[${prevBase}][${textLabel}]overlay=x=${overlayXExpr}:y=${overlayY}:shortest=0:eof_action=repeat:format=auto[${nextBase}]`
      : `[${prevBase}][${textLabel}]overlay=x=${overlayXExpr}:y=${overlayY}:format=auto[${nextBase}]`,
  );
  return nextBase;
}

async function prepareVideoLayer(layer: FrameGeometry): Promise<PreparedVideoFrame> {
  const { frame, media, srcPath } = layer;
  let actualDuration =
    typeof media.duration === 'number' && Number.isFinite(media.duration) && media.duration > 0
      ? media.duration
      : undefined;
  let hasAudio = media.hasAudio;

  if (actualDuration === undefined || hasAudio === undefined) {
    const info = await probeFile(srcPath);
    if (actualDuration === undefined && info.duration > 0) {
      actualDuration = info.duration;
    }
    if (hasAudio === undefined) {
      hasAudio = info.hasAudio;
    }
  }

  let trimStart = Math.max(0, frame.video?.trimStart ?? 0);
  let rawEnd = frame.video?.trimEnd ?? actualDuration ?? 5;
  if (actualDuration !== undefined) {
    if (trimStart >= actualDuration - 0.1) {
      trimStart = Math.max(0, actualDuration - 0.5);
    }
    rawEnd = Math.min(actualDuration, Math.max(rawEnd, trimStart + 0.1));
  }

  const rawSourceDur = Math.max(0.5, Math.min(60, rawEnd - trimStart));
  const sourceClipDur =
    actualDuration !== undefined
      ? Math.max(0.1, Math.min(rawSourceDur, actualDuration - trimStart))
      : rawSourceDur;

  const rawSpeed = Number.isFinite(frame.video?.speed) ? frame.video!.speed! : 1;
  const speed = Math.max(0.5, Math.min(2.0, rawSpeed));
  const rawVolume = Number.isFinite(frame.video?.volume) ? frame.video!.volume! : 1;
  const volume = Math.max(0, Math.min(1, rawVolume));

  const clipDur = Math.max(0.1, Math.min(60, sourceClipDur / speed));

  return {
    ...layer,
    trimStart,
    sourceClipDur,
    clipDur,
    speed,
    volume,
    hasAudio: Boolean(hasAudio),
    muted: Boolean(frame.video?.muted),
  };
}

interface AudioTrackSpec {
  inputIdx: number;
  speed: number;
  volume: number;
  alreadyApplied: boolean;
}

function buildAudioChain(track: AudioTrackSpec, durStr: string): string {
  const parts: string[] = [];
  if (!track.alreadyApplied) {
    if (Math.abs(track.speed - 1) > 0.005) {
      parts.push(`atempo=${track.speed.toFixed(3)}`);
    }
    if (track.volume < 0.995) {
      parts.push(`volume=${track.volume.toFixed(3)}`);
    }
  }
  parts.push(
    'aformat=sample_rates=44100:channel_layouts=stereo',
    `apad=whole_dur=${durStr}`,
    `atrim=0:${durStr}`,
    'asetpts=PTS-STARTPTS',
  );
  return parts.join(',');
}

function appendAudioMixFilter(
  tracks: AudioTrackSpec[],
  durStr: string,
  filters: string[],
): void {
  if (tracks.length === 0) {
    filters.push(`anullsrc=r=44100:cl=stereo,atrim=0:${durStr},asetpts=PTS-STARTPTS[outa]`);
  } else if (tracks.length === 1) {
    filters.push(`[${tracks[0].inputIdx}:a]${buildAudioChain(tracks[0], durStr)}[outa]`);
  } else {
    const mixInputs: string[] = [];
    for (let k = 0; k < tracks.length; k++) {
      const label = `a_${k}`;
      filters.push(`[${tracks[k].inputIdx}:a]${buildAudioChain(tracks[k], durStr)}[${label}]`);
      mixInputs.push(`[${label}]`);
    }
    filters.push(
      `${mixInputs.join('')}amix=inputs=${tracks.length}:duration=longest:dropout_transition=0,atrim=0:${durStr},asetpts=PTS-STARTPTS[outa]`,
    );
  }
}

async function prepareVideoInput(params: {
  vLayer: PreparedVideoFrame;
  targetDuration: number;
  durStr: string;
  tag: string;
  tmpDir: string;
  args: string[];
  nextInputIdx: () => number;
  audioTracks: AudioTrackSpec[];
}): Promise<{ mediaIdx: number; speedAlreadyApplied: boolean }> {
  const { vLayer, targetDuration, durStr, tag, tmpDir, args, nextInputIdx, audioTracks } = params;
  const includeAudio = vLayer.hasAudio && !vLayer.muted && vLayer.volume > 0.001;
  const needsLoop = vLayer.clipDur < targetDuration - 0.05;
  const hasSpeedChange = Math.abs(vLayer.speed - 1) > 0.005;

  if (needsLoop) {
    const tmpClipPath = path.join(tmpDir, `loop_${tag}.mp4`);
    const trimArgs: string[] = [
      '-hide_banner',
      '-loglevel',
      'error',
      '-ss',
      vLayer.trimStart.toFixed(3),
      '-t',
      vLayer.sourceClipDur.toFixed(3),
      '-i',
      vLayer.srcPath,
    ];
    if (hasSpeedChange) {
      trimArgs.push('-vf', `setpts=(PTS-STARTPTS)/${vLayer.speed.toFixed(3)},fps=30`);
    } else {
      trimArgs.push('-r', '30');
    }
    trimArgs.push('-c:v', 'libx264', '-preset', 'ultrafast', '-crf', '16', '-pix_fmt', 'yuv420p');

    if (includeAudio) {
      const afParts: string[] = [];
      if (hasSpeedChange) {
        afParts.push(`atempo=${vLayer.speed.toFixed(3)}`);
      }
      if (vLayer.volume < 0.995) {
        afParts.push(`volume=${vLayer.volume.toFixed(3)}`);
      }
      if (afParts.length > 0) {
        trimArgs.push('-af', afParts.join(','));
      }
      trimArgs.push('-c:a', 'aac', '-b:a', '192k', '-ar', '44100', '-ac', '2');
    } else {
      trimArgs.push('-an');
    }
    trimArgs.push('-movflags', '+faststart', '-y', tmpClipPath);
    await runFfmpeg(trimArgs);

    args.push('-stream_loop', '-1', '-t', durStr, '-i', tmpClipPath);
    const mediaIdx = nextInputIdx();
    if (includeAudio) {
      audioTracks.push({
        inputIdx: mediaIdx,
        speed: vLayer.speed,
        volume: vLayer.volume,
        alreadyApplied: true,
      });
    }
    return { mediaIdx, speedAlreadyApplied: true };
  }

  // Direct input: pull enough source seconds to cover targetDuration * speed
  const neededSourceDur = Math.min(vLayer.sourceClipDur + 0.1, targetDuration * vLayer.speed + 0.1);
  args.push('-ss', vLayer.trimStart.toFixed(3), '-t', neededSourceDur.toFixed(3), '-i', vLayer.srcPath);
  const mediaIdx = nextInputIdx();
  if (includeAudio) {
    audioTracks.push({
      inputIdx: mediaIdx,
      speed: vLayer.speed,
      volume: vLayer.volume,
      alreadyApplied: false,
    });
  }
  return { mediaIdx, speedAlreadyApplied: false };
}

async function renderImageSlide(params: {
  items: DrawItem[];
  slideIndex: number;
  slideCount: number;
  slideW: number;
  slideH: number;
  bgColor: string;
  imageFormat: ImageExportFormat;
  project: Project;
  outPath: string;
  tmpDir: string;
  maskCache: Map<string, Promise<string>>;
  shadowCache: Map<string, Promise<ShadowAsset>>;
}): Promise<void> {
  const {
    items,
    slideIndex,
    slideCount,
    slideW,
    slideH,
    bgColor,
    imageFormat,
    project,
    outPath,
    tmpDir,
    maskCache,
    shadowCache,
  } = params;

  const args: string[] = ['-hide_banner', '-loglevel', 'error'];
  const filters: string[] = [];
  let inputIdx = 0;
  const nextInputIdx = () => inputIdx++;

  const grainFilter = project.backgroundGrain ? ',noise=alls=7:allf=u' : '';

  if (project.backgroundGradient) {
    const bgPath = path.join(tmpDir, `bg_grad_s${slideIndex}.png`);
    await writeGradientBgPng(
      bgPath,
      slideW,
      slideH,
      project.backgroundGradient.from,
      project.backgroundGradient.to,
      project.backgroundGradient.angle,
      slideIndex * slideW,
      Math.max(1, slideCount) * slideW,
    );
    args.push('-i', bgPath);
    const bgIdx = nextInputIdx();
    filters.push(`[${bgIdx}:v]format=rgb24${grainFilter},format=rgba[base0]`);
  } else {
    filters.push(`color=c=${bgColor}:s=${slideW}x${slideH}:r=1:d=1${grainFilter},format=rgba[base0]`);
  }

  let prevBase = 'base0';

  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    if (item.kind === 'frame') {
      const layer = item.data;
      args.push('-i', layer.srcPath);
      const mediaIdx = nextInputIdx();
      prevBase = await appendFrameOverlayFilters({
        layer,
        layerIndex: i,
        isVideoSlide: false,
        durStr: '1.000',
        isVideoLayer: false,
        videoSpeed: 1,
        speedAlreadyApplied: true,
        mediaIdx,
        prevBase,
        overlayXExpr: `${layer.relX + layer.rotOffsetX}`,
        overlayY: layer.relY + layer.rotOffsetY,
        args,
        filters,
        nextInputIdx,
        tmpDir,
        maskCache,
        shadowCache,
      });
    } else {
      const textItem = item.data;
      prevBase = appendTextOverlayFilters({
        item: textItem,
        layerIndex: i,
        isVideoSlide: false,
        durStr: '1.000',
        prevBase,
        overlayXExpr: `${textItem.relX + textItem.rotOffsetX}`,
        overlayY: textItem.relY + textItem.rotOffsetY,
        args,
        filters,
        nextInputIdx,
      });
    }
  }

  if (imageFormat === 'png') {
    filters.push(`[${prevBase}]format=rgb24[outv]`);
    args.push(
      '-filter_complex',
      filters.join(';'),
      '-map',
      '[outv]',
      '-frames:v',
      '1',
      '-compression_level',
      '6',
      '-y',
      outPath,
    );
  } else {
    filters.push(`[${prevBase}]format=yuvj420p[outv]`);
    args.push(
      '-filter_complex',
      filters.join(';'),
      '-map',
      '[outv]',
      '-frames:v',
      '1',
      '-q:v',
      '2',
      '-y',
      outPath,
    );
  }

  await runFfmpeg(args);
}

async function renderVideoSlide(params: {
  items: DrawItem[];
  slideIndex: number;
  slideCount: number;
  slideW: number;
  slideH: number;
  bgColor: string;
  project: Project;
  outPath: string;
  tmpDir: string;
  maskCache: Map<string, Promise<string>>;
  shadowCache: Map<string, Promise<ShadowAsset>>;
}): Promise<number> {
  const {
    items,
    slideIndex,
    slideCount,
    slideW,
    slideH,
    bgColor,
    project,
    outPath,
    tmpDir,
    maskCache,
    shadowCache,
  } = params;

  const preparedItems: DrawItem[] = [];
  const videoClipDurations: number[] = [];

  for (const item of items) {
    if (item.kind === 'frame' && item.data.media.type === 'video') {
      const prepared = await prepareVideoLayer(item.data);
      preparedItems.push({ ...item, data: prepared });
      videoClipDurations.push(prepared.clipDur);
    } else {
      preparedItems.push(item);
    }
  }

  const slideDuration = Math.min(60, Math.max(0.5, ...videoClipDurations));
  const durStr = slideDuration.toFixed(3);

  const args: string[] = ['-hide_banner', '-loglevel', 'error'];
  const filters: string[] = [];
  const audioTracks: AudioTrackSpec[] = [];
  let inputIdx = 0;
  const nextInputIdx = () => inputIdx++;

  if (project.backgroundGradient) {
    const bgPath = path.join(tmpDir, `bg_grad_s${slideIndex}.png`);
    await writeGradientBgPng(
      bgPath,
      slideW,
      slideH,
      project.backgroundGradient.from,
      project.backgroundGradient.to,
      project.backgroundGradient.angle,
      slideIndex * slideW,
      Math.max(1, slideCount) * slideW,
    );
    if (project.backgroundGrain) {
      // Apply static film grain once to a single frame, then loop cleanly at 30fps.
      args.push('-i', bgPath);
      const bgIdx = nextInputIdx();
      filters.push(
        `[${bgIdx}:v]format=rgb24,noise=alls=6:allf=u,loop=loop=-1:size=1:start=0,setpts=N/(30*TB),trim=0:${durStr},format=rgba[base0]`,
      );
    } else {
      args.push('-loop', '1', '-framerate', '30', '-t', durStr, '-i', bgPath);
      const bgIdx = nextInputIdx();
      filters.push(`[${bgIdx}:v]format=rgba[base0]`);
    }
  } else if (project.backgroundGrain) {
    filters.push(
      `color=c=${bgColor}:s=${slideW}x${slideH}:r=1:d=1,format=rgb24,noise=alls=6:allf=u,loop=loop=-1:size=1:start=0,setpts=N/(30*TB),trim=0:${durStr},format=rgba[base0]`,
    );
  } else {
    filters.push(`color=c=${bgColor}:s=${slideW}x${slideH}:r=30:d=${durStr},format=rgba[base0]`);
  }

  let prevBase = 'base0';

  for (let i = 0; i < preparedItems.length; i++) {
    const item = preparedItems[i];
    if (item.kind === 'frame') {
      const layer = item.data;
      const isVideoLayer = layer.media.type === 'video';
      let mediaIdx: number;
      let videoSpeed = 1;
      let speedAlreadyApplied = true;

      if (isVideoLayer) {
        const vLayer = layer as PreparedVideoFrame;
        videoSpeed = vLayer.speed;
        const preparedInput = await prepareVideoInput({
          vLayer,
          targetDuration: slideDuration,
          durStr,
          tag: `s${slideIndex}_l${i}`,
          tmpDir,
          args,
          nextInputIdx,
          audioTracks,
        });
        mediaIdx = preparedInput.mediaIdx;
        speedAlreadyApplied = preparedInput.speedAlreadyApplied;
      } else {
        args.push('-loop', '1', '-framerate', '30', '-t', durStr, '-i', layer.srcPath);
        mediaIdx = nextInputIdx();
      }

      prevBase = await appendFrameOverlayFilters({
        layer,
        layerIndex: i,
        isVideoSlide: true,
        durStr,
        isVideoLayer,
        videoSpeed,
        speedAlreadyApplied,
        mediaIdx,
        prevBase,
        overlayXExpr: `${layer.relX + layer.rotOffsetX}`,
        overlayY: layer.relY + layer.rotOffsetY,
        args,
        filters,
        nextInputIdx,
        tmpDir,
        maskCache,
        shadowCache,
      });
    } else {
      const textItem = item.data;
      prevBase = appendTextOverlayFilters({
        item: textItem,
        layerIndex: i,
        isVideoSlide: true,
        durStr,
        prevBase,
        overlayXExpr: `${textItem.relX + textItem.rotOffsetX}`,
        overlayY: textItem.relY + textItem.rotOffsetY,
        args,
        filters,
        nextInputIdx,
      });
    }
  }

  filters.push(`[${prevBase}]format=yuv420p[outv]`);
  appendAudioMixFilter(audioTracks, durStr, filters);

  args.push(
    '-filter_complex',
    filters.join(';'),
    '-map',
    '[outv]',
    '-map',
    '[outa]',
    '-c:v',
    'libx264',
    '-pix_fmt',
    'yuv420p',
    '-profile:v',
    'high',
    '-level',
    '4.0',
    '-r',
    '30',
    '-preset',
    'veryfast',
    '-crf',
    '18',
    '-movflags',
    '+faststart',
    '-c:a',
    'aac',
    '-b:a',
    '192k',
    '-ar',
    '44100',
    '-ac',
    '2',
    '-t',
    durStr,
    '-y',
    outPath,
  );

  await runFfmpeg(args);
  return slideDuration;
}

async function renderPanningReel(params: {
  project: Project;
  mediaMap: Record<string, MediaAsset>;
  uploadsDir: string;
  decodedTexts: Map<string, { pngPath: string; pngW: number; pngH: number }>;
  slideW: number;
  slideH: number;
  bgColor: string;
  secondsPerSlide?: number;
  reelEasing: ReelEasing;
  outPath: string;
  tmpDir: string;
  maskCache: Map<string, Promise<string>>;
  shadowCache: Map<string, Promise<ShadowAsset>>;
  onProgress: (progress: number, currentSlide: number) => void;
}): Promise<number> {
  const {
    project,
    mediaMap,
    uploadsDir,
    decodedTexts,
    slideW,
    slideH,
    bgColor,
    secondsPerSlide,
    reelEasing,
    outPath,
    tmpDir,
    maskCache,
    shadowCache,
    onProgress,
  } = params;

  const slideCount = Math.max(1, project.slideCount);
  const rawSec = Number.isFinite(secondsPerSlide) ? (secondsPerSlide as number) : 3;
  const secPerSlide = Math.max(1.5, Math.min(8, rawSec));
  const totalPanPx = (slideCount - 1) * slideW;
  const totalDur = Math.min(
    60,
    Math.max(3, slideCount === 1 ? secPerSlide : (slideCount - 1) * secPerSlide + 1.0),
  );
  const durStr = totalDur.toFixed(3);
  const stripW = slideCount * slideW;

  const panExpr =
    slideCount === 1
      ? '0'
      : reelEasing === 'steady'
        ? `max(0\\,min(${totalPanPx}\\,${totalPanPx}*t/${durStr}))`
        : `max(0\\,min(${totalPanPx}\\,${totalPanPx}*0.5*(1-cos(PI*min(t/${durStr}\\,1)))))`;

  const items: DrawItem[] = [];
  let order = 0;

  for (const frame of project.frames) {
    if (!frame.mediaId || !mediaMap[frame.mediaId]) continue;
    const geom = buildFrameGeometry(frame, mediaMap[frame.mediaId], uploadsDir, 0, slideW, slideH);
    const left = geom.relX + geom.rotOffsetX;
    const right = left + geom.pxW - 2 * geom.rotOffsetX;
    const top = geom.relY + geom.rotOffsetY;
    const bottom = top + geom.pxH - 2 * geom.rotOffsetY;
    if (right <= 0 || left >= stripW || bottom <= 0 || top >= slideH) continue;

    if (geom.media.type === 'video') {
      const prepared = await prepareVideoLayer(geom);
      items.push({ kind: 'frame', zIndex: frame.zIndex, order: order++, data: prepared });
    } else {
      items.push({ kind: 'frame', zIndex: frame.zIndex, order: order++, data: geom });
    }
  }

  for (const overlay of project.textOverlays ?? []) {
    const decoded = decodedTexts.get(overlay.id);
    if (!decoded) continue;
    const textItem = buildDecodedTextOverlay(overlay, decoded, 0, slideW, slideH);
    if (!textIntersectsSlide(textItem, stripW, slideH)) continue;
    items.push({ kind: 'text', zIndex: overlay.zIndex, order: order++, data: textItem });
  }

  items.sort((a, b) => a.zIndex - b.zIndex || a.order - b.order);

  onProgress(15, 1);

  const args: string[] = ['-hide_banner', '-loglevel', 'error'];
  const filters: string[] = [];
  const audioTracks: AudioTrackSpec[] = [];
  let inputIdx = 0;
  const nextInputIdx = () => inputIdx++;

  if (project.backgroundGradient) {
    const bgPath = path.join(tmpDir, 'bg_grad_reel.png');
    await writeGradientBgPng(
      bgPath,
      stripW,
      slideH,
      project.backgroundGradient.from,
      project.backgroundGradient.to,
      project.backgroundGradient.angle,
      0,
      stripW,
    );
    if (project.backgroundGrain) {
      // Apply static grain once onto the strip gradient before looping & cropping
      // so the grain pans smoothly with the paper background and compresses cleanly.
      args.push('-i', bgPath);
      const bgIdx = nextInputIdx();
      filters.push(
        `[${bgIdx}:v]format=rgb24,noise=alls=6:allf=u,loop=loop=-1:size=1:start=0,setpts=N/(30*TB),trim=0:${durStr},crop=w=${slideW}:h=${slideH}:x='${panExpr}':y=0,format=rgba[base0]`,
      );
    } else {
      args.push('-loop', '1', '-framerate', '30', '-t', durStr, '-i', bgPath);
      const bgIdx = nextInputIdx();
      filters.push(
        `[${bgIdx}:v]crop=w=${slideW}:h=${slideH}:x='${panExpr}':y=0,format=rgba[base0]`,
      );
    }
  } else if (project.backgroundGrain) {
    filters.push(
      `color=c=${bgColor}:s=${slideW}x${slideH}:r=1:d=1,format=rgb24,noise=alls=6:allf=u,loop=loop=-1:size=1:start=0,setpts=N/(30*TB),trim=0:${durStr},format=rgba[base0]`,
    );
  } else {
    filters.push(`color=c=${bgColor}:s=${slideW}x${slideH}:r=30:d=${durStr},format=rgba[base0]`);
  }

  let prevBase = 'base0';

  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    if (item.kind === 'frame') {
      const layer = item.data;
      const isVideoLayer = layer.media.type === 'video';
      let mediaIdx: number;
      let videoSpeed = 1;
      let speedAlreadyApplied = true;

      if (isVideoLayer) {
        const vLayer = layer as PreparedVideoFrame;
        videoSpeed = vLayer.speed;
        const preparedInput = await prepareVideoInput({
          vLayer,
          targetDuration: totalDur,
          durStr,
          tag: `reel_l${i}`,
          tmpDir,
          args,
          nextInputIdx,
          audioTracks,
        });
        mediaIdx = preparedInput.mediaIdx;
        speedAlreadyApplied = preparedInput.speedAlreadyApplied;
      } else {
        args.push('-loop', '1', '-framerate', '30', '-t', durStr, '-i', layer.srcPath);
        mediaIdx = nextInputIdx();
      }

      const stripX = layer.relX + layer.rotOffsetX;
      prevBase = await appendFrameOverlayFilters({
        layer,
        layerIndex: i,
        isVideoSlide: true,
        durStr,
        isVideoLayer,
        videoSpeed,
        speedAlreadyApplied,
        mediaIdx,
        prevBase,
        overlayXExpr: `'${stripX}-${panExpr}'`,
        overlayY: layer.relY + layer.rotOffsetY,
        panExpr,
        args,
        filters,
        nextInputIdx,
        tmpDir,
        maskCache,
        shadowCache,
      });
    } else {
      const textItem = item.data;
      const stripX = textItem.relX + textItem.rotOffsetX;
      prevBase = appendTextOverlayFilters({
        item: textItem,
        layerIndex: i,
        isVideoSlide: true,
        durStr,
        prevBase,
        overlayXExpr: `'${stripX}-${panExpr}'`,
        overlayY: textItem.relY + textItem.rotOffsetY,
        args,
        filters,
        nextInputIdx,
      });
    }
  }

  filters.push(`[${prevBase}]format=yuv420p[outv]`);
  appendAudioMixFilter(audioTracks, durStr, filters);

  args.push(
    '-filter_complex',
    filters.join(';'),
    '-map',
    '[outv]',
    '-map',
    '[outa]',
    '-c:v',
    'libx264',
    '-pix_fmt',
    'yuv420p',
    '-profile:v',
    'high',
    '-level',
    '4.0',
    '-r',
    '30',
    '-preset',
    'veryfast',
    '-crf',
    '18',
    '-movflags',
    '+faststart',
    '-c:a',
    'aac',
    '-b:a',
    '192k',
    '-ar',
    '44100',
    '-ac',
    '2',
    '-t',
    durStr,
    '-y',
    outPath,
  );

  await runFfmpeg(args);
  onProgress(90, slideCount);
  return totalDur;
}

async function createZipArchive(
  slides: ExportedSlide[],
  outputDir: string,
  zipPath: string,
): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    const output = fs.createWriteStream(zipPath);
    const archive = new ZipArchive({ store: true, zlib: { level: 0 } });
    let settled = false;

    const fail = (err: Error) => {
      if (!settled) {
        settled = true;
        reject(err);
      }
    };

    output.on('close', () => {
      if (!settled) {
        settled = true;
        resolve();
      }
    });
    output.on('error', fail);
    archive.on('error', fail);
    archive.on('warning', (err) => {
      if (err.code !== 'ENOENT') {
        fail(err);
      }
    });

    archive.pipe(output);

    for (const slide of slides) {
      archive.file(path.join(outputDir, slide.filename), { name: slide.filename });
    }

    archive.finalize().catch(fail);
  });
}

export async function renderExportJob(
  params: RenderExportJobParams,
): Promise<RenderExportJobResult> {
  const {
    project,
    mediaMap,
    uploadsDir,
    outputDir,
    exportId,
    mode = 'carousel',
    secondsPerSlide = 3,
    imageFormat = 'jpg',
    reelEasing = 'smooth',
    renderedTextOverlays,
    onProgress,
  } = params;
  const tmpDir = path.join(outputDir, '.tmp');
  const { width: slideW, height: slideH } = ASPECT_DIMENSIONS[project.aspectRatio];
  const bgColor = hexToFfmpegColor(project.backgroundColor);

  await fs.promises.mkdir(outputDir, { recursive: true });
  await fs.promises.mkdir(tmpDir, { recursive: true });

  const maskCache = new Map<string, Promise<string>>();
  const shadowCache = new Map<string, Promise<ShadowAsset>>();

  try {
    const decodedTexts = await decodeTextOverlayMap(project, renderedTextOverlays, tmpDir);

    if (mode === 'reel') {
      const reelFilename = 'panning_reel.mp4';
      const outPath = path.join(outputDir, reelFilename);
      const duration = await renderPanningReel({
        project,
        mediaMap,
        uploadsDir,
        decodedTexts,
        slideW,
        slideH,
        bgColor,
        secondsPerSlide,
        reelEasing,
        outPath,
        tmpDir,
        maskCache,
        shadowCache,
        onProgress,
      });

      const stat = fs.statSync(outPath);
      const slide: ExportedSlide = {
        index: 1,
        filename: reelFilename,
        type: 'video',
        url: `/exports/${exportId}/${reelFilename}`,
        width: slideW,
        height: slideH,
        duration: Number(duration.toFixed(3)),
        sizeBytes: stat.size,
      };
      onProgress(100, Math.max(1, project.slideCount));
      return { slides: [slide], reelFilename };
    }

    const totalSlides = Math.max(0, project.slideCount);
    const exportedSlides: ExportedSlide[] = new Array(totalSlides);

    const renderSingleSlide = async (s: number): Promise<ExportedSlide> => {
      const items: DrawItem[] = [];
      let order = 0;

      for (const frame of project.frames) {
        if (!frame.mediaId || !mediaMap[frame.mediaId]) continue;
        const geom = buildFrameGeometry(
          frame,
          mediaMap[frame.mediaId],
          uploadsDir,
          s,
          slideW,
          slideH,
        );
        const intersects =
          frameIntersectsSlide(frame, s) ||
          (Math.abs(geom.rotationDeg) > 0.05 &&
            geom.relX + geom.rotOffsetX < slideW &&
            geom.relX + geom.pxW - geom.rotOffsetX > 0 &&
            geom.relY + geom.rotOffsetY < slideH &&
            geom.relY + geom.pxH - geom.rotOffsetY > 0);
        if (!intersects) continue;

        items.push({ kind: 'frame', zIndex: frame.zIndex, order: order++, data: geom });
      }

      for (const overlay of project.textOverlays ?? []) {
        const decoded = decodedTexts.get(overlay.id);
        if (!decoded) continue;
        const textItem = buildDecodedTextOverlay(overlay, decoded, s, slideW, slideH);
        if (!textIntersectsSlide(textItem, slideW, slideH)) continue;

        items.push({ kind: 'text', zIndex: overlay.zIndex, order: order++, data: textItem });
      }

      items.sort((a, b) => a.zIndex - b.zIndex || a.order - b.order);

      const hasVideo = items.some((it) => it.kind === 'frame' && it.data.media.type === 'video');
      const slideIndex = s + 1;

      if (hasVideo) {
        const filename = formatSlideFilename(slideIndex, 'mp4');
        const outPath = path.join(outputDir, filename);
        const duration = await renderVideoSlide({
          items,
          slideIndex: s,
          slideCount: totalSlides,
          slideW,
          slideH,
          bgColor,
          project,
          outPath,
          tmpDir,
          maskCache,
          shadowCache,
        });

        const stat = fs.statSync(outPath);
        return {
          index: slideIndex,
          filename,
          type: 'video',
          url: `/exports/${exportId}/${filename}`,
          width: slideW,
          height: slideH,
          duration: Number(duration.toFixed(3)),
          sizeBytes: stat.size,
        };
      }

      const ext = imageFormat === 'png' ? 'png' : 'jpg';
      const filename = formatSlideFilename(slideIndex, ext);
      const outPath = path.join(outputDir, filename);
      await renderImageSlide({
        items,
        slideIndex: s,
        slideCount: totalSlides,
        slideW,
        slideH,
        bgColor,
        imageFormat: ext,
        project,
        outPath,
        tmpDir,
        maskCache,
        shadowCache,
      });

      const stat = fs.statSync(outPath);
      return {
        index: slideIndex,
        filename,
        type: 'image',
        url: `/exports/${exportId}/${filename}`,
        width: slideW,
        height: slideH,
        sizeBytes: stat.size,
      };
    };

    const concurrency = Math.min(3, totalSlides);
    let nextSlideIdx = 0;
    let completedCount = 0;

    const worker = async () => {
      while (true) {
        const s = nextSlideIdx++;
        if (s >= totalSlides) return;
        const slide = await renderSingleSlide(s);
        exportedSlides[s] = slide;
        completedCount++;
        onProgress(Math.round((completedCount / totalSlides) * 90), completedCount);
      }
    };

    if (concurrency > 0) {
      await Promise.all(Array.from({ length: concurrency }, () => worker()));
    }

    const zipFilename = 'slides.zip';
    const zipPath = path.join(outputDir, zipFilename);
    await createZipArchive(exportedSlides, outputDir, zipPath);

    onProgress(100, totalSlides);
    return { slides: exportedSlides, zipFilename };
  } finally {
    await fs.promises.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
  }
}
