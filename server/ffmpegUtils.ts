import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

export interface ProbeStream {
  index: number;
  codec_type: string;
  codec_name?: string;
  width?: number;
  height?: number;
  pix_fmt?: string;
  r_frame_rate?: string;
  duration?: string;
}

export interface ProbeResult {
  duration: number;
  sizeBytes: number;
  hasVideo: boolean;
  hasAudio: boolean;
  width?: number;
  height?: number;
  codecName?: string;
  pixFmt?: string;
  formatName?: string;
  streams: ProbeStream[];
}

const FALLBACK_DIRS = ['/opt/homebrew/bin', '/usr/local/bin', '/usr/bin'];

let cachedFfmpegPath: string | null = null;
let cachedFfprobePath: string | null = null;

function isExecutableFile(filePath: string): boolean {
  try {
    const stat = fs.statSync(filePath);
    if (!stat.isFile()) return false;
    fs.accessSync(filePath, fs.constants.X_OK);
    return true;
  } catch {
    return false;
  }
}

function locateBinary(name: string): string {
  const pathEnv = process.env.PATH ?? '';
  const pathDirs = pathEnv.split(path.delimiter).filter(Boolean);

  for (const dir of [...pathDirs, ...FALLBACK_DIRS]) {
    const candidate = path.join(dir, name);
    if (isExecutableFile(candidate)) {
      return candidate;
    }
  }

  throw new Error(
    `Could not find "${name}" binary. Checked PATH and fallback directories (${FALLBACK_DIRS.join(', ')}).`,
  );
}

export function resolveFfmpegPath(): string {
  if (!cachedFfmpegPath) {
    cachedFfmpegPath = locateBinary('ffmpeg');
  }
  return cachedFfmpegPath;
}

export function resolveFfprobePath(): string {
  if (!cachedFfprobePath) {
    cachedFfprobePath = locateBinary('ffprobe');
  }
  return cachedFfprobePath;
}

export interface ExecResult {
  stdout: string;
  stderr: string;
}

export function execBinary(
  binaryPath: string,
  args: string[],
  options?: { maxBuffer?: number; timeoutMs?: number },
): Promise<ExecResult> {
  return new Promise((resolve, reject) => {
    execFile(
      binaryPath,
      args,
      {
        maxBuffer: options?.maxBuffer ?? 50 * 1024 * 1024,
        timeout: options?.timeoutMs,
      },
      (error, stdout, stderr) => {
        const outStr = typeof stdout === 'string' ? stdout : String(stdout ?? '');
        const errStr = typeof stderr === 'string' ? stderr : String(stderr ?? '');

        if (error) {
          const code = (error as NodeJS.ErrnoException & { code?: number | string }).code;
          const signal = (error as { signal?: string }).signal;
          const details = [
            `Command failed: ${path.basename(binaryPath)} ${args.join(' ')}`,
            code !== undefined ? `exit code: ${code}` : null,
            signal ? `signal: ${signal}` : null,
            errStr.trim() ? `stderr:\n${errStr.trim()}` : `error: ${error.message}`,
          ]
            .filter(Boolean)
            .join('\n');
          reject(new Error(details));
          return;
        }

        resolve({ stdout: outStr, stderr: errStr });
      },
    );
  });
}

export function runFfmpeg(args: string[]): Promise<ExecResult> {
  return execBinary(resolveFfmpegPath(), args);
}

export function runFfprobe(args: string[]): Promise<ExecResult> {
  return execBinary(resolveFfprobePath(), args);
}

interface RawFfprobeOutput {
  streams?: ProbeStream[];
  format?: {
    duration?: string;
    size?: string;
    format_name?: string;
  };
}

export async function probeFile(filePath: string): Promise<ProbeResult> {
  const { stdout } = await runFfprobe([
    '-v',
    'error',
    '-print_format',
    'json',
    '-show_format',
    '-show_streams',
    filePath,
  ]);

  let parsed: RawFfprobeOutput;
  try {
    parsed = JSON.parse(stdout) as RawFfprobeOutput;
  } catch (err) {
    throw new Error(
      `Failed to parse ffprobe JSON output for ${filePath}: ${(err as Error).message}`,
    );
  }

  const streams = Array.isArray(parsed.streams) ? parsed.streams : [];
  const videoStream = streams.find((s) => s.codec_type === 'video');
  const audioStream = streams.find((s) => s.codec_type === 'audio');

  const formatDuration = parsed.format?.duration ? Number(parsed.format.duration) : NaN;
  const videoDuration = videoStream?.duration ? Number(videoStream.duration) : NaN;
  const duration = Number.isFinite(formatDuration)
    ? formatDuration
    : Number.isFinite(videoDuration)
      ? videoDuration
      : 0;

  let sizeBytes = parsed.format?.size ? Number(parsed.format.size) : NaN;
  if (!Number.isFinite(sizeBytes)) {
    try {
      sizeBytes = fs.statSync(filePath).size;
    } catch {
      sizeBytes = 0;
    }
  }

  return {
    duration,
    sizeBytes,
    hasVideo: Boolean(videoStream),
    hasAudio: Boolean(audioStream),
    width: videoStream?.width,
    height: videoStream?.height,
    codecName: videoStream?.codec_name,
    pixFmt: videoStream?.pix_fmt,
    formatName: parsed.format?.format_name,
    streams,
  };
}
