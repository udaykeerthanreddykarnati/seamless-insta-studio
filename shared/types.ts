export type AspectRatio = '4:5' | '3:4' | '1:1' | '9:16';

export const ASPECT_DIMENSIONS: Record<AspectRatio, { width: number; height: number }> = {
  '4:5': { width: 1080, height: 1350 },
  '3:4': { width: 1080, height: 1440 },
  '1:1': { width: 1080, height: 1080 },
  '9:16': { width: 1080, height: 1920 },
};

export type MediaType = 'image' | 'video';

export type FilterPreset = 'none' | 'bw' | 'warm' | 'cool' | 'film' | 'fade' | 'vivid';

export type FrameShape = 'rect' | 'arch' | 'circle' | 'pill';

/**
 * Per-frame fine color adjustments.
 * brightness: -30..30, contrast: -30..30, saturation: -50..50 (defaults 0).
 */
export interface FrameAdjustments {
  brightness: number;
  contrast: number;
  saturation: number;
}

export type FrameAlignMode = 'center-x' | 'center-y' | 'fill-slide' | 'span-seam';

export interface BackgroundGradient {
  from: string;
  to: string;
  angle: number;
}

export interface ExtractedPalette {
  colors: string[];
  gradients: BackgroundGradient[];
}

export type TextFontFamily = 'sans' | 'serif' | 'mono' | 'editorial';

export interface TextOverlay {
  id: string;
  text: string;
  x: number;
  y: number;
  width: number;
  fontFamily: TextFontFamily;
  fontSize: number;
  fontWeight: 'normal' | 'bold';
  color: string;
  align: 'left' | 'center' | 'right';
  backgroundColor?: string | null;
  rotation?: number;
  zIndex: number;
}

export interface MediaAsset {
  id: string;
  originalName: string;
  filename: string;
  type: MediaType;
  mimeType: string;
  url: string;
  thumbnailUrl: string;
  width: number;
  height: number;
  duration?: number;
  hasAudio?: boolean;
  createdAt: string;
}

/**
 * Crop state for cover-fit media inside a frame.
 * zoom >= 1, panX/panY in [-1, 1].
 */
export interface FrameCrop {
  zoom: number;
  panX: number;
  panY: number;
}

export interface VideoSettings {
  trimStart: number;
  trimEnd: number;
  muted: boolean;
  coverTime: number;
  speed?: number;
  volume?: number;
}

/**
 * Canvas frame placed on the seamless carousel strip.
 * - x, width are in slide-width units (0..slideCount)
 * - y, height are in slide-height units (0..1)
 * - borderRadius is in 1080px-export pixels (0..120)
 */
export interface CanvasFrame {
  id: string;
  slotId?: string;
  mediaId: string | null;
  x: number;
  y: number;
  width: number;
  height: number;
  zIndex: number;
  borderRadius: number;
  crop: FrameCrop;
  video?: VideoSettings;
  rotation?: number;
  flipX?: boolean;
  borderWidth?: number;
  borderColor?: string;
  filter?: FilterPreset;
  shape?: FrameShape;
  opacity?: number;
  shadow?: boolean;
  locked?: boolean;
  adjustments?: FrameAdjustments;
}

export interface Project {
  id: string;
  name: string;
  aspectRatio: AspectRatio;
  slideCount: number;
  backgroundColor: string;
  backgroundGradient?: BackgroundGradient | null;
  backgroundGrain?: boolean;
  templateId: string;
  frames: CanvasFrame[];
  textOverlays?: TextOverlay[];
  mediaIds: string[];
  caption?: string;
  createdAt: string;
  updatedAt: string;
}

export interface TemplateSlot {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
  zIndex: number;
  borderRadius?: number;
  rotation?: number;
  borderWidth?: number;
  borderColor?: string;
}

export type TemplateCategory = 'single' | 'duo' | 'carousel' | 'collage' | 'story' | 'grid';

export type PhotoCountBucket = 'any' | 'match' | '1-2' | '3-4' | '5-6' | '7+';

export interface CarouselTemplate {
  id: string;
  name: string;
  description: string;
  defaultSlideCount: number;
  defaultAspectRatio?: AspectRatio;
  supportedRatios?: AspectRatio[];
  category?: TemplateCategory;
  backgroundColor: string;
  backgroundGradient?: BackgroundGradient | null;
  backgroundGrain?: boolean;
  defaultBorderRadius: number;
  isCustom?: boolean;
  isSmart?: boolean;
  slots: TemplateSlot[];
}

export interface ExportedSlide {
  index: number;
  filename: string;
  type: 'image' | 'video';
  url: string;
  width: number;
  height: number;
  duration?: number;
  sizeBytes: number;
}

export type ExportMode = 'carousel' | 'reel';

export type ImageExportFormat = 'jpg' | 'png';

export type ReelEasing = 'smooth' | 'steady';

export interface ExportJob {
  id: string;
  projectId: string;
  status: 'queued' | 'rendering' | 'done' | 'error';
  progress: number;
  currentSlide: number;
  totalSlides: number;
  slides: ExportedSlide[];
  mode?: ExportMode;
  imageFormat?: ImageExportFormat;
  reelEasing?: ReelEasing;
  reelUrl?: string;
  zipUrl?: string;
  shareUrl?: string;
  qrCodeDataUrl?: string;
  error?: string;
  createdAt: string;
}
