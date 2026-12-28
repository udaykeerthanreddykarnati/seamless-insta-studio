import fs from 'node:fs';
import zlib from 'node:zlib';
import type { FrameShape } from '../shared/types';

const PNG_SIGNATURE = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

// Precompute IEEE 802.3 CRC32 lookup table
const CRC_TABLE = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) {
    c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  CRC_TABLE[n] = c >>> 0;
}

function crc32(type: Buffer, data: Buffer): number {
  let crc = 0xffffffff;
  for (let i = 0; i < type.length; i++) {
    crc = CRC_TABLE[(crc ^ type[i]) & 0xff] ^ (crc >>> 8);
  }
  for (let i = 0; i < data.length; i++) {
    crc = CRC_TABLE[(crc ^ data[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function makeChunk(typeName: string, data: Buffer): Buffer {
  const type = Buffer.from(typeName, 'ascii');
  const len = Buffer.allocUnsafe(4);
  len.writeUInt32BE(data.length, 0);
  const crc = Buffer.allocUnsafe(4);
  crc.writeUInt32BE(crc32(type, data), 0);
  return Buffer.concat([len, type, data, crc]);
}

function encodePng(width: number, height: number, colorType: 0 | 2 | 6, raw: Buffer): Buffer {
  const ihdr = Buffer.allocUnsafe(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth: 8
  ihdr[9] = colorType; // 0 = grayscale, 2 = RGB, 6 = RGBA
  ihdr[10] = 0; // compression method: deflate
  ihdr[11] = 0; // filter method: adaptive
  ihdr[12] = 0; // interlace: none

  const idat = zlib.deflateSync(raw, { level: 1 });

  return Buffer.concat([
    PNG_SIGNATURE,
    makeChunk('IHDR', ihdr),
    makeChunk('IDAT', idat),
    makeChunk('IEND', Buffer.alloc(0)),
  ]);
}

export function parseHexRgb(
  hex: string,
  fallback: [number, number, number] = [255, 255, 255],
): [number, number, number] {
  const cleaned = (hex || '').trim().replace(/^#|^0x/i, '');
  if (/^[0-9a-fA-F]{6}$/.test(cleaned)) {
    return [
      parseInt(cleaned.slice(0, 2), 16),
      parseInt(cleaned.slice(2, 4), 16),
      parseInt(cleaned.slice(4, 6), 16),
    ];
  }
  if (/^[0-9a-fA-F]{3}$/.test(cleaned)) {
    return [
      parseInt(cleaned[0] + cleaned[0], 16),
      parseInt(cleaned[1] + cleaned[1], 16),
      parseInt(cleaned[2] + cleaned[2], 16),
    ];
  }
  return fallback;
}

function distToAlpha(dist: number): number {
  if (dist <= -0.5) return 255;
  if (dist >= 0.5) return 0;
  return Math.round((0.5 - dist) * 255);
}

/**
 * Fill a single-channel `w * h` alpha buffer using crisp 1px anti-aliased SDFs
 * matching CSS shapes (`rect`, `pill`, `circle`, `arch`).
 */
function fillShapeAlphaBuffer(
  w: number,
  h: number,
  radius: number,
  shape: FrameShape,
  out: Uint8Array,
  outOffset = 0,
  outStride = w,
): void {
  // Start fully opaque
  for (let y = 0; y < h; y++) {
    const rowStart = outOffset + y * outStride;
    out.fill(255, rowStart, rowStart + w);
  }

  if (shape === 'circle') {
    const rx = w / 2;
    const ry = h / 2;
    const minR = Math.min(rx, ry);
    const invRx = 1 / rx;
    const invRy = 1 / ry;
    const halfH = Math.ceil(h / 2);

    for (let y = 0; y < halfH; y++) {
      const dyNorm = (y + 0.5 - ry) * invRy;
      const dyNormSq = dyNorm * dyNorm;
      const topRow = outOffset + y * outStride;
      const botRow = outOffset + (h - 1 - y) * outStride;

      for (let x = 0; x < Math.ceil(w / 2); x++) {
        const dxNorm = (x + 0.5 - rx) * invRx;
        const dist = (Math.sqrt(dxNorm * dxNorm + dyNormSq) - 1) * minR;
        if (dist <= -0.5) {
          break;
        }
        const alpha = distToAlpha(dist);
        const rxIdx = w - 1 - x;
        out[topRow + x] = alpha;
        out[topRow + rxIdx] = alpha;
        out[botRow + x] = alpha;
        out[botRow + rxIdx] = alpha;
      }
    }
    return;
  }

  if (shape === 'arch') {
    const rTop = Math.max(0, Math.min(w / 2, h * 0.55));
    if (rTop <= 0) return;

    const hw = w / 2;
    const innerX = hw - rTop;
    const cornerLimitX = Math.min(Math.ceil(w / 2), Math.ceil(rTop) + 2);
    const cornerLimitY = Math.min(h, Math.ceil(rTop) + 2);

    for (let y = 0; y < cornerLimitY; y++) {
      const py = y + 0.5;
      // Only top corners are rounded; bottom corners stay square
      if (py >= rTop) break;
      const dy = rTop - py;
      const row = outOffset + y * outStride;

      for (let x = 0; x < cornerLimitX; x++) {
        const px = x + 0.5;
        const dx = Math.abs(px - hw) - innerX;
        const outX = dx > 0 ? dx : 0;
        const maxD = dx > dy ? dx : dy;
        const dist = Math.hypot(outX, dy) + (maxD < 0 ? maxD : 0) - rTop;
        if (dist <= -0.5) {
          break;
        }
        const alpha = distToAlpha(dist);
        out[row + x] = alpha;
        out[row + (w - 1 - x)] = alpha;
      }
    }
    return;
  }

  // 'rect' or 'pill'
  const effectiveRadius =
    shape === 'pill'
      ? Math.min(w, h) / 2
      : Math.max(0, Math.min(radius, Math.min(w, h) / 2));

  if (effectiveRadius <= 0) return;

  const hw = w / 2;
  const hh = h / 2;
  const innerX = hw - effectiveRadius;
  const innerY = hh - effectiveRadius;
  const cornerLimitX = Math.min(Math.ceil(w / 2), Math.ceil(effectiveRadius) + 2);
  const cornerLimitY = Math.min(Math.ceil(h / 2), Math.ceil(effectiveRadius) + 2);

  for (let y = 0; y < cornerLimitY; y++) {
    const py = y + 0.5;
    const dy = Math.abs(py - hh) - innerY;
    const outY = dy > 0 ? dy : 0;
    const topRow = outOffset + y * outStride;
    const botRow = outOffset + (h - 1 - y) * outStride;

    for (let x = 0; x < cornerLimitX; x++) {
      const px = x + 0.5;
      const dx = Math.abs(px - hw) - innerX;
      const outX = dx > 0 ? dx : 0;
      const maxD = dx > dy ? dx : dy;
      const dist = Math.hypot(outX, outY) + (maxD < 0 ? maxD : 0) - effectiveRadius;
      if (dist <= -0.5) {
        break;
      }
      const alpha = distToAlpha(dist);
      const rxIdx = w - 1 - x;
      out[topRow + x] = alpha;
      out[topRow + rxIdx] = alpha;
      out[botRow + x] = alpha;
      out[botRow + rxIdx] = alpha;
    }
  }
}

/**
 * Generate an 8-bit grayscale PNG representing a crisp anti-aliased shape mask.
 */
export function generateRoundedMaskPng(
  width: number,
  height: number,
  radius: number,
  shape: FrameShape = 'rect',
): Buffer {
  const w = Math.max(1, Math.round(width));
  const h = Math.max(1, Math.round(height));
  const stride = w + 1;
  const raw = Buffer.allocUnsafe(stride * h);
  for (let y = 0; y < h; y++) {
    raw[y * stride] = 0;
  }
  fillShapeAlphaBuffer(w, h, radius, shape, raw, 1, stride);
  return encodePng(w, h, 0, raw);
}

export async function writeRoundedMaskPng(
  filePath: string,
  width: number,
  height: number,
  radius: number,
  shape: FrameShape = 'rect',
): Promise<void> {
  const png = generateRoundedMaskPng(width, height, radius, shape);
  await fs.promises.writeFile(filePath, png);
}

/**
 * Generate an 8-bit RGBA PNG containing an anti-aliased SDF shape filled with
 * a solid hex color (for crisp frame borders without alpha fringing).
 */
export function generateSolidRoundedRectPng(
  width: number,
  height: number,
  radius: number,
  hexColor: string,
  shape: FrameShape = 'rect',
): Buffer {
  const w = Math.max(1, Math.round(width));
  const h = Math.max(1, Math.round(height));
  const [cr, cg, cb] = parseHexRgb(hexColor, [255, 255, 255]);

  const alpha = new Uint8Array(w * h);
  fillShapeAlphaBuffer(w, h, radius, shape, alpha, 0, w);

  const stride = 1 + w * 4;
  const raw = Buffer.allocUnsafe(stride * h);

  // Fill RGB template row once, then copy and write alpha
  const rowTemplate = Buffer.allocUnsafe(stride);
  rowTemplate[0] = 0;
  for (let x = 0; x < w; x++) {
    const off = 1 + x * 4;
    rowTemplate[off] = cr;
    rowTemplate[off + 1] = cg;
    rowTemplate[off + 2] = cb;
    rowTemplate[off + 3] = 255;
  }
  for (let y = 0; y < h; y++) {
    const rowOff = y * stride;
    rowTemplate.copy(raw, rowOff);
    const alphaRow = y * w;
    for (let x = 0; x < w; x++) {
      raw[rowOff + 1 + x * 4 + 3] = alpha[alphaRow + x];
    }
  }

  return encodePng(w, h, 6, raw);
}

export async function writeSolidRoundedRectPng(
  outPath: string,
  width: number,
  height: number,
  radius: number,
  hexColor: string,
  shape: FrameShape = 'rect',
): Promise<void> {
  const png = generateSolidRoundedRectPng(width, height, radius, hexColor, shape);
  await fs.promises.writeFile(outPath, png);
}

/**
 * Fast O(W*H) separable 2-pass sliding-window box blur on an alpha buffer.
 */
function boxBlur2Pass(
  src: Uint8Array,
  w: number,
  h: number,
  radius: number,
): Float32Array {
  const r = Math.max(1, Math.round(radius));
  const diam = 2 * r + 1;
  const invDiam = 1 / diam;
  const tmp = new Float32Array(w * h);
  const dst = new Float32Array(w * h);

  // Pass 1: horizontal
  for (let y = 0; y < h; y++) {
    const row = y * w;
    let sum = 0;
    for (let dx = -r; dx <= r; dx++) {
      const sx = dx < 0 ? 0 : dx >= w ? w - 1 : dx;
      sum += src[row + sx];
    }
    tmp[row] = sum * invDiam;

    for (let x = 1; x < w; x++) {
      const addIdx = x + r;
      const subIdx = x - r - 1;
      const addVal = addIdx >= w ? src[row + w - 1] : src[row + addIdx];
      const subVal = subIdx < 0 ? src[row] : src[row + subIdx];
      sum += addVal - subVal;
      tmp[row + x] = sum * invDiam;
    }
  }

  // Pass 2: vertical
  for (let x = 0; x < w; x++) {
    let sum = 0;
    for (let dy = -r; dy <= r; dy++) {
      const sy = dy < 0 ? 0 : dy >= h ? h - 1 : dy;
      sum += tmp[sy * w + x];
    }
    dst[x] = sum * invDiam;

    for (let y = 1; y < h; y++) {
      const addY = y + r;
      const subY = y - r - 1;
      const addVal = addY >= h ? tmp[(h - 1) * w + x] : tmp[addY * w + x];
      const subVal = subY < 0 ? tmp[x] : tmp[subY * w + x];
      sum += addVal - subVal;
      dst[y * w + x] = sum * invDiam;
    }
  }

  return dst;
}

/**
 * Generate a soft drop-shadow RGBA PNG matching the frame shape using a fast
 * 2-pass separable box blur on the alpha channel scaled to 0.36 opacity.
 */
export async function writeDropShadowPng(
  outPath: string,
  width: number,
  height: number,
  radius: number,
  shape: FrameShape = 'rect',
  blurPx = 24,
): Promise<{ pad: number; totalW: number; totalH: number }> {
  const w = Math.max(1, Math.round(width));
  const h = Math.max(1, Math.round(height));
  const safeBlur = Math.max(2, Math.round(blurPx));
  const pad = Math.max(16, Math.round(safeBlur * 1.5));
  const totalW = w + 2 * pad;
  const totalH = h + 2 * pad;

  const alphaSrc = new Uint8Array(totalW * totalH);
  fillShapeAlphaBuffer(w, h, radius, shape, alphaSrc, pad * totalW + pad, totalW);

  const blurred = boxBlur2Pass(alphaSrc, totalW, totalH, Math.round(safeBlur / 2));

  const stride = 1 + totalW * 4;
  const raw = Buffer.alloc(stride * totalH); // zero-filled (RGB = 0, filter = 0)
  for (let y = 0; y < totalH; y++) {
    const rowOff = y * stride + 1;
    const bRow = y * totalW;
    for (let x = 0; x < totalW; x++) {
      const a = Math.round(blurred[bRow + x] * 0.36);
      raw[rowOff + x * 4 + 3] = a > 255 ? 255 : a < 0 ? 0 : a;
    }
  }

  const png = encodePng(totalW, totalH, 6, raw);
  await fs.promises.writeFile(outPath, png);
  return { pad, totalW, totalH };
}

/**
 * Generate an 8-bit RGB PNG matching CSS `linear-gradient(${angleDeg}deg, ${fromHex}, ${toHex})`
 * across a continuous strip of size `(totalWidth, height)`, sliced at `(offsetX, 0, width, height)`.
 * CSS angles: 0deg = bottom->top, 90deg = left->right, 180deg = top->bottom.
 */
export function generateGradientBgPng(
  width: number,
  height: number,
  fromHex: string,
  toHex: string,
  angleDeg: number,
  offsetX = 0,
  totalWidth = width,
): Buffer {
  const w = Math.max(1, Math.round(width));
  const h = Math.max(1, Math.round(height));
  const fullW = Math.max(1, Math.round(totalWidth));
  const [r0, g0, b0] = parseHexRgb(fromHex, [14, 14, 16]);
  const [r1, g1, b1] = parseHexRgb(toHex, [29, 30, 38]);

  const rad = ((Number.isFinite(angleDeg) ? angleDeg : 135) * Math.PI) / 180;
  const dx = Math.sin(rad);
  const dy = -Math.cos(rad);
  const len = Math.abs(fullW * dx) + Math.abs(h * dy);
  const invLen = len > 1e-6 ? 1 / len : 0;
  const dxOverLen = dx * invLen;
  const dyOverLen = dy * invLen;
  const cx = fullW / 2;
  const cy = h / 2;

  const dr = r1 - r0;
  const dg = g1 - g0;
  const db = b1 - b0;

  const xTerms = new Float64Array(w);
  for (let x = 0; x < w; x++) {
    xTerms[x] = (offsetX + x + 0.5 - cx) * dxOverLen + 0.5;
  }

  const stride = 1 + w * 3;
  const raw = Buffer.allocUnsafe(stride * h);

  for (let y = 0; y < h; y++) {
    const rowOff = y * stride;
    raw[rowOff] = 0;
    const yTerm = (y + 0.5 - cy) * dyOverLen;

    for (let x = 0; x < w; x++) {
      let t = xTerms[x] + yTerm;
      if (t < 0) t = 0;
      else if (t > 1) t = 1;

      const pxOff = rowOff + 1 + x * 3;
      raw[pxOff] = Math.round(r0 + dr * t);
      raw[pxOff + 1] = Math.round(g0 + dg * t);
      raw[pxOff + 2] = Math.round(b0 + db * t);
    }
  }

  return encodePng(w, h, 2, raw);
}

export async function writeGradientBgPng(
  outPath: string,
  width: number,
  height: number,
  fromHex: string,
  toHex: string,
  angleDeg: number,
  offsetX = 0,
  totalWidth = width,
): Promise<void> {
  const png = generateGradientBgPng(width, height, fromHex, toHex, angleDeg, offsetX, totalWidth);
  await fs.promises.writeFile(outPath, png);
}
