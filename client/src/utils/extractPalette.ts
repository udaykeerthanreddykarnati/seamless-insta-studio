import type { BackgroundGradient, ExtractedPalette, MediaAsset } from '@shared/types';

interface Rgb {
  r: number;
  g: number;
  b: number;
}

interface Hsl {
  h: number;
  s: number;
  l: number;
}

function rgbToHsl({ r, g, b }: Rgb): Hsl {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  let h = 0;
  let s = 0;

  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case rn:
        h = (gn - bn) / d + (gn < bn ? 6 : 0);
        break;
      case gn:
        h = (bn - rn) / d + 2;
        break;
      default:
        h = (rn - gn) / d + 4;
        break;
    }
    h *= 60;
  }

  return { h, s: s * 100, l: l * 100 };
}

function hslToHex(h: number, s: number, l: number): string {
  const hue = ((h % 360) + 360) % 360;
  const sat = Math.max(0, Math.min(100, s)) / 100;
  const lig = Math.max(0, Math.min(100, l)) / 100;

  const c = (1 - Math.abs(2 * lig - 1)) * sat;
  const x = c * (1 - Math.abs(((hue / 60) % 2) - 1));
  const m = lig - c / 2;

  let r = 0;
  let g = 0;
  let b = 0;

  if (hue < 60) {
    r = c;
    g = x;
  } else if (hue < 120) {
    r = x;
    g = c;
  } else if (hue < 180) {
    g = c;
    b = x;
  } else if (hue < 240) {
    g = x;
    b = c;
  } else if (hue < 300) {
    r = x;
    b = c;
  } else {
    r = c;
    b = x;
  }

  const toHex = (v: number) =>
    Math.round((v + m) * 255)
      .toString(16)
      .padStart(2, '0');

  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.decoding = 'async';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function hueDistance(a: number, b: number): number {
  const diff = Math.abs(a - b) % 360;
  return diff > 180 ? 360 - diff : diff;
}

export async function extractPaletteFromAssets(
  assets: MediaAsset[],
): Promise<ExtractedPalette> {
  if (typeof document === 'undefined' || assets.length === 0) {
    return { colors: [], gradients: [] };
  }

  const sampleUrls = assets
    .slice(0, 6)
    .map((asset) => asset.thumbnailUrl || asset.url)
    .filter(Boolean);

  if (sampleUrls.length === 0) {
    return { colors: [], gradients: [] };
  }

  const size = 32;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return { colors: [], gradients: [] };

  const buckets = new Map<string, { count: number; rSum: number; gSum: number; bSum: number }>();

  for (const url of sampleUrls) {
    const img = await loadImage(url);
    if (!img) continue;

    try {
      ctx.clearRect(0, 0, size, size);
      ctx.drawImage(img, 0, 0, size, size);
      const { data } = ctx.getImageData(0, 0, size, size);

      for (let i = 0; i < data.length; i += 4) {
        const a = data[i + 3];
        if (a < 180) continue;
        const r = data[i];
        const g = data[i + 1];
        const b = data[i + 2];
        // Quantize to 24-step buckets for crisp color clustering
        const key = `${r >> 4},${g >> 4},${b >> 4}`;
        const existing = buckets.get(key);
        if (existing) {
          existing.count += 1;
          existing.rSum += r;
          existing.gSum += g;
          existing.bSum += b;
        } else {
          buckets.set(key, { count: 1, rSum: r, gSum: g, bSum: b });
        }
      }
    } catch {
      // Skip tainted/CORS images gracefully
    }
  }

  if (buckets.size === 0) {
    return { colors: [], gradients: [] };
  }

  const clusters = Array.from(buckets.values())
    .map((bucket) => {
      const rgb: Rgb = {
        r: bucket.rSum / bucket.count,
        g: bucket.gSum / bucket.count,
        b: bucket.bSum / bucket.count,
      };
      const hsl = rgbToHsl(rgb);
      // Favor moderately saturated, non-extreme tones while weighting by pixel count
      const chromaticBoost = hsl.s > 12 ? 1.45 : 0.7;
      const midtoneBoost = hsl.l > 12 && hsl.l < 88 ? 1.25 : 0.65;
      return {
        rgb,
        hsl,
        score: bucket.count * chromaticBoost * midtoneBoost,
      };
    })
    .sort((a, b) => b.score - a.score);

  const primary = clusters[0].hsl;
  const secondaryCluster = clusters.find(
    (cluster) => cluster.hsl.s >= 10 && hueDistance(cluster.hsl.h, primary.h) >= 28,
  );
  const secondary: Hsl = secondaryCluster
    ? secondaryCluster.hsl
    : { h: (primary.h + 36) % 360, s: Math.min(40, primary.s * 0.85), l: primary.l };

  const baseSat = Math.min(42, Math.max(8, primary.s * 0.55));
  const secSat = Math.min(46, Math.max(10, secondary.s * 0.6));

  const deepDark = hslToHex(primary.h, Math.min(28, baseSat * 0.7), 9);
  const richMutedDark = hslToHex(secondary.h, Math.min(34, secSat * 0.8), 16);
  const softMidTone = hslToHex(primary.h, Math.min(28, baseSat * 0.75), 34);
  const warmLightTint = hslToHex(secondary.h, Math.min(24, secSat * 0.55), 89);
  const crispPaleNeutral = hslToHex(primary.h, Math.min(18, baseSat * 0.4), 95);

  const colors = Array.from(
    new Set([deepDark, richMutedDark, softMidTone, warmLightTint, crispPaleNeutral]),
  );

  const gradients: BackgroundGradient[] = [
    { from: deepDark, to: richMutedDark, angle: 135 },
    { from: crispPaleNeutral, to: warmLightTint, angle: 135 },
  ];

  return { colors, gradients };
}
