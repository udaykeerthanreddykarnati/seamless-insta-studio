import { execFile } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import multer from 'multer';
import type { MediaAsset, MediaType } from '../shared/types.js';
import { PATHS, ensureStorageDirs } from './storage.js';

const execFileAsync = promisify(execFile);

const MAX_FILE_SIZE_BYTES = 500 * 1024 * 1024; // 500MB

const IMAGE_EXTENSIONS = new Set([
  '.jpg',
  '.jpeg',
  '.png',
  '.webp',
  '.gif',
  '.heic',
  '.heif',
  '.avif',
  '.bmp',
  '.tif',
  '.tiff',
]);

const HEIC_EXTENSIONS = new Set(['.heic', '.heif']);

const VIDEO_EXTENSIONS = new Set(['.mp4', '.mov', '.webm', '.m4v', '.mkv', '.avi']);

const MIME_BY_EXT: Record<string, string> = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.heic': 'image/heic',
  '.heif': 'image/heif',
  '.avif': 'image/avif',
  '.bmp': 'image/bmp',
  '.tif': 'image/tiff',
  '.tiff': 'image/tiff',
  '.mp4': 'video/mp4',
  '.mov': 'video/quicktime',
  '.webm': 'video/webm',
  '.m4v': 'video/x-m4v',
  '.mkv': 'video/x-matroska',
  '.avi': 'video/x-msvideo',
};

const FFMPEG_FALLBACKS = ['/opt/homebrew/bin/ffmpeg', '/usr/local/bin/ffmpeg'];
const FFPROBE_FALLBACKS = ['/opt/homebrew/bin/ffprobe', '/usr/local/bin/ffprobe'];
const SIPS_PATH = '/usr/bin/sips';

let cachedFfmpegPath: string | null = null;
let cachedFfprobePath: string | null = null;

async function canRunBinary(binPath: string): Promise<boolean> {
  try {
    await execFileAsync(binPath, ['-version'], { timeout: 5000 });
    return true;
  } catch {
    return false;
  }
}

export async function getFfmpegPath(): Promise<string | null> {
  if (cachedFfmpegPath && (await canRunBinary(cachedFfmpegPath))) {
    return cachedFfmpegPath;
  }
  const candidates = ['ffmpeg', ...FFMPEG_FALLBACKS];
  for (const candidate of candidates) {
    if (await canRunBinary(candidate)) {
      cachedFfmpegPath = candidate;
      return candidate;
    }
  }
  cachedFfmpegPath = null;
  return null;
}

export async function getFfprobePath(): Promise<string | null> {
  if (cachedFfprobePath && (await canRunBinary(cachedFfprobePath))) {
    return cachedFfprobePath;
  }
  const candidates = ['ffprobe', ...FFPROBE_FALLBACKS];
  for (const candidate of candidates) {
    if (await canRunBinary(candidate)) {
      cachedFfprobePath = candidate;
      return candidate;
    }
  }
  cachedFfprobePath = null;
  return null;
}

export async function checkFfmpegAvailable(): Promise<boolean> {
  const [ffmpeg, ffprobe] = await Promise.all([getFfmpegPath(), getFfprobePath()]);
  return Boolean(ffmpeg && ffprobe);
}

function getSafeExt(filename: string): string {
  const ext = path.extname(filename).toLowerCase();
  if (/^\.[a-z0-9]{1,8}$/.test(ext)) return ext;
  return '';
}

function isHeicFile(ext: string, mimeType: string): boolean {
  if (HEIC_EXTENSIONS.has(ext)) return true;
  const lower = mimeType.toLowerCase();
  return lower.includes('heic') || lower.includes('heif');
}

function classifyMedia(ext: string, mimeType: string): MediaType | null {
  if (VIDEO_EXTENSIONS.has(ext)) return 'video';
  if (IMAGE_EXTENSIONS.has(ext)) return 'image';

  const lower = mimeType.toLowerCase();
  if (lower.startsWith('video/')) return 'video';
  if (lower.startsWith('image/')) return 'image';
  return null;
}

function resolveMimeType(ext: string, fallbackMime: string): string {
  if (MIME_BY_EXT[ext]) return MIME_BY_EXT[ext];
  if (fallbackMime && fallbackMime !== 'application/octet-stream') return fallbackMime;
  return 'application/octet-stream';
}

function sanitizeOriginalName(name: string): string {
  const base = path.basename(name || 'upload');
  return base.replace(/[\r\n\0]/g, '').trim() || 'upload';
}

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    try {
      ensureStorageDirs();
      cb(null, PATHS.uploadsDir);
    } catch (err) {
      cb(err as Error, PATHS.uploadsDir);
    }
  },
  filename: (_req, file, cb) => {
    const id = crypto.randomUUID();
    const ext = getSafeExt(file.originalname);
    const inferredExt =
      ext ||
      (file.mimetype.startsWith('video/')
        ? '.mp4'
        : file.mimetype.includes('heic')
          ? '.heic'
          : file.mimetype.includes('png')
            ? '.png'
            : '.jpg');
    cb(null, `${id}${inferredExt}`);
  },
});

export const uploadMiddleware = multer({
  storage,
  limits: {
    fileSize: MAX_FILE_SIZE_BYTES,
    files: 50,
  },
  fileFilter: (_req, file, cb) => {
    const ext = getSafeExt(file.originalname);
    const kind = classifyMedia(ext, file.mimetype || '');
    if (!kind) {
      cb(
        new Error(
          `Unsupported file format: "${sanitizeOriginalName(file.originalname)}". Upload JPG, PNG, WebP, HEIC, MP4, MOV, or WebM.`,
        ),
      );
      return;
    }
    cb(null, true);
  },
});

interface FfprobeStream {
  codec_type?: string;
  width?: number;
  height?: number;
  duration?: string;
  rotation?: number;
  tags?: {
    rotate?: string | number;
    [key: string]: unknown;
  };
  side_data_list?: Array<{
    rotation?: number | string;
    [key: string]: unknown;
  }>;
}

interface FfprobeOutput {
  streams?: FfprobeStream[];
  format?: {
    duration?: string;
    tags?: {
      rotate?: string | number;
      [key: string]: unknown;
    };
  };
}

interface MediaProbeInfo {
  width: number;
  height: number;
  duration?: number;
  hasAudio?: boolean;
}

function extractRotation(stream: FfprobeStream, format?: FfprobeOutput['format']): number {
  if (Array.isArray(stream.side_data_list)) {
    for (const item of stream.side_data_list) {
      if (item && item.rotation !== undefined) {
        const val = Number(item.rotation);
        if (Number.isFinite(val)) return val;
      }
    }
  }
  if (stream.tags?.rotate !== undefined) {
    const val = Number(stream.tags.rotate);
    if (Number.isFinite(val)) return val;
  }
  if (stream.rotation !== undefined && Number.isFinite(Number(stream.rotation))) {
    return Number(stream.rotation);
  }
  if (format?.tags?.rotate !== undefined) {
    const val = Number(format.tags.rotate);
    if (Number.isFinite(val)) return val;
  }
  return 0;
}

async function probeMedia(filePath: string, type: MediaType): Promise<MediaProbeInfo> {
  const ffprobePath = await getFfprobePath();
  if (!ffprobePath) {
    throw new Error('ffprobe is not installed or not found on PATH.');
  }

  const { stdout } = await execFileAsync(
    ffprobePath,
    ['-v', 'quiet', '-print_format', 'json', '-show_format', '-show_streams', filePath],
    { timeout: 30000, maxBuffer: 10 * 1024 * 1024 },
  );

  const parsed = JSON.parse(stdout) as FfprobeOutput;
  const streams = Array.isArray(parsed.streams) ? parsed.streams : [];
  const visualStream = streams.find((s) => s.codec_type === 'video');

  if (!visualStream) {
    throw new Error(`No visual stream detected in media file.`);
  }

  let width = Number(visualStream.width) || 0;
  let height = Number(visualStream.height) || 0;

  const rotation = extractRotation(visualStream, parsed.format);
  if (Math.abs(Math.round(rotation)) % 180 === 90) {
    const tmp = width;
    width = height;
    height = tmp;
  }

  if (width <= 0 || height <= 0) {
    throw new Error(`Could not determine valid dimensions for media file.`);
  }

  if (type === 'video') {
    const rawDuration = visualStream.duration ?? parsed.format?.duration;
    const durationNum = rawDuration !== undefined ? Number(rawDuration) : NaN;
    const duration = Number.isFinite(durationNum) && durationNum > 0 ? durationNum : undefined;
    const hasAudio = streams.some((s) => s.codec_type === 'audio');
    return { width, height, duration, hasAudio };
  }

  return { width, height };
}

async function convertHeicToJpeg(inputPath: string, outputPath: string): Promise<void> {
  let sipsErr: unknown = null;

  if (fs.existsSync(SIPS_PATH)) {
    try {
      await execFileAsync(SIPS_PATH, ['-s', 'format', 'jpeg', inputPath, '--out', outputPath], {
        timeout: 60000,
      });
      if (fs.existsSync(outputPath) && fs.statSync(outputPath).size > 0) {
        return;
      }
    } catch (err) {
      sipsErr = err;
    }
  }

  const ffmpegPath = await getFfmpegPath();
  if (!ffmpegPath) {
    throw new Error(
      `Failed to convert HEIC image: sips failed (${String(sipsErr)}) and ffmpeg is unavailable.`,
    );
  }

  await execFileAsync(ffmpegPath, ['-y', '-v', 'error', '-i', inputPath, '-q:v', '2', outputPath], {
    timeout: 60000,
  });

  if (!fs.existsSync(outputPath) || fs.statSync(outputPath).size === 0) {
    throw new Error('Failed to convert HEIC image to JPEG.');
  }
}

async function generateThumbnail(
  inputPath: string,
  thumbPath: string,
  type: MediaType,
): Promise<boolean> {
  const ffmpegPath = await getFfmpegPath();
  if (!ffmpegPath) return false;

  const scaleFilter = "scale='min(480,iw)':-2";

  if (type === 'video') {
    const seekAttempts = ['0.2', '0'];
    for (const ss of seekAttempts) {
      try {
        await execFileAsync(
          ffmpegPath,
          [
            '-y',
            '-v',
            'error',
            '-ss',
            ss,
            '-i',
            inputPath,
            '-frames:v',
            '1',
            '-vf',
            scaleFilter,
            '-q:v',
            '4',
            thumbPath,
          ],
          { timeout: 30000 },
        );
        if (fs.existsSync(thumbPath) && fs.statSync(thumbPath).size > 0) {
          return true;
        }
      } catch {
        // Try next seek position.
      }
    }
    return false;
  }

  try {
    await execFileAsync(
      ffmpegPath,
      [
        '-y',
        '-v',
        'error',
        '-i',
        inputPath,
        '-frames:v',
        '1',
        '-vf',
        scaleFilter,
        '-q:v',
        '4',
        thumbPath,
      ],
      { timeout: 30000 },
    );
    return fs.existsSync(thumbPath) && fs.statSync(thumbPath).size > 0;
  } catch (err) {
    console.warn(`[media] Thumbnail generation failed for ${path.basename(inputPath)}:`, err);
    return false;
  }
}

function safeUnlink(filePath: string): void {
  try {
    if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
  } catch {
    // Ignore cleanup errors.
  }
}

export async function processUploadedFile(file: Express.Multer.File): Promise<MediaAsset> {
  ensureStorageDirs();

  let currentPath = file.path;
  let filename = file.filename;
  const originalName = sanitizeOriginalName(file.originalname);
  const originalExt = getSafeExt(originalName) || getSafeExt(filename);
  const id = path.basename(filename, path.extname(filename));
  const heic = isHeicFile(originalExt, file.mimetype || '');
  const type = classifyMedia(originalExt, file.mimetype || '') ?? 'image';
  let mimeType = resolveMimeType(originalExt, file.mimetype || '');
  const thumbPath = path.join(PATHS.thumbsDir, `${id}.jpg`);

  try {
    if (heic) {
      const convertedFilename = `${id}.jpg`;
      const convertedPath = path.join(PATHS.uploadsDir, convertedFilename);
      await convertHeicToJpeg(currentPath, convertedPath);
      if (currentPath !== convertedPath) {
        safeUnlink(currentPath);
      }
      currentPath = convertedPath;
      filename = convertedFilename;
      mimeType = 'image/jpeg';
    }

    const probe = await probeMedia(currentPath, type);
    const hasThumb = await generateThumbnail(currentPath, thumbPath, type);

    const url = `/uploads/${encodeURIComponent(filename)}`;
    const thumbnailUrl = hasThumb ? `/uploads/thumbs/${encodeURIComponent(`${id}.jpg`)}` : url;

    const asset: MediaAsset = {
      id,
      originalName,
      filename,
      type,
      mimeType,
      url,
      thumbnailUrl,
      width: probe.width,
      height: probe.height,
      ...(type === 'video'
        ? {
            duration: probe.duration,
            hasAudio: Boolean(probe.hasAudio),
          }
        : {}),
      createdAt: new Date().toISOString(),
    };

    return asset;
  } catch (err) {
    safeUnlink(currentPath);
    safeUnlink(file.path);
    safeUnlink(thumbPath);
    throw err;
  }
}
