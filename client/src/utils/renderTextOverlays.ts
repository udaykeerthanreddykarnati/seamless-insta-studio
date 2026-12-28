import { FONT_PRESETS } from '@shared/filters';
import { ASPECT_DIMENSIONS, type Project, type TextOverlay } from '@shared/types';

function wrapTextLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
): string[] {
  const safeMaxWidth = Math.max(20, maxWidth);
  const paragraphs = text.split('\n');
  const lines: string[] = [];

  for (const paragraph of paragraphs) {
    if (!paragraph.trim()) {
      lines.push('');
      continue;
    }

    const words = paragraph.split(/\s+/);
    let currentLine = '';

    for (const word of words) {
      const candidate = currentLine ? `${currentLine} ${word}` : word;
      if (ctx.measureText(candidate).width <= safeMaxWidth) {
        currentLine = candidate;
      } else {
        if (currentLine) {
          lines.push(currentLine);
          currentLine = '';
        }
        // Break overly long single words cleanly
        if (ctx.measureText(word).width > safeMaxWidth) {
          let chunk = '';
          for (const char of word) {
            const test = chunk + char;
            if (chunk && ctx.measureText(test).width > safeMaxWidth) {
              lines.push(chunk);
              chunk = char;
            } else {
              chunk = test;
            }
          }
          currentLine = chunk;
        } else {
          currentLine = word;
        }
      }
    }

    if (currentLine) {
      lines.push(currentLine);
    }
  }

  return lines.length > 0 ? lines : [''];
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const radius = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function renderSingleOverlay(overlay: TextOverlay, slideW: number): string | null {
  const rawText = overlay.text;
  if (!rawText || !rawText.trim()) return null;

  const targetW = Math.max(32, Math.round(overlay.width * slideW));
  const fontSize = Math.max(12, Math.round(overlay.fontSize));
  const fontSpec = `${overlay.fontWeight === 'bold' ? '700' : '400'} ${fontSize}px ${
    FONT_PRESETS[overlay.fontFamily]?.cssFamily ?? FONT_PRESETS.sans.cssFamily
  }`;
  const lineHeight = fontSize * 1.24;

  const hasPill = Boolean(overlay.backgroundColor);
  const padX = hasPill ? Math.round(fontSize * 0.44) : Math.round(fontSize * 0.12);
  const padY = hasPill ? Math.round(fontSize * 0.24) : Math.round(fontSize * 0.12);
  const pillRadius = hasPill ? Math.round(fontSize * 0.3) : 0;

  const measureCanvas = document.createElement('canvas');
  const measureCtx = measureCanvas.getContext('2d');
  if (!measureCtx) return null;
  measureCtx.font = fontSpec;

  const maxLineWidth = Math.max(24, targetW - padX * 2);
  const lines = wrapTextLines(measureCtx, rawText, maxLineWidth);
  const targetH = Math.max(
    Math.ceil(lineHeight + padY * 2),
    Math.ceil(lines.length * lineHeight + padY * 2),
  );

  const canvas = document.createElement('canvas');
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.clearRect(0, 0, targetW, targetH);

  if (hasPill && overlay.backgroundColor) {
    ctx.fillStyle = overlay.backgroundColor;
    drawRoundedRect(ctx, 0, 0, targetW, targetH, pillRadius);
    ctx.fill();
  }

  ctx.font = fontSpec;
  ctx.fillStyle = overlay.color || '#ffffff';
  ctx.textBaseline = 'top';

  if (overlay.align === 'center') {
    ctx.textAlign = 'center';
  } else if (overlay.align === 'right') {
    ctx.textAlign = 'right';
  } else {
    ctx.textAlign = 'left';
  }

  const drawX =
    overlay.align === 'center'
      ? targetW / 2
      : overlay.align === 'right'
        ? targetW - padX
        : padX;

  lines.forEach((line, index) => {
    const drawY = padY + index * lineHeight + (lineHeight - fontSize) * 0.12;
    ctx.fillText(line, drawX, drawY);
  });

  return canvas.toDataURL('image/png');
}

export async function renderTextOverlaysToDataUrls(
  project: Project,
): Promise<Record<string, string>> {
  const overlays = project.textOverlays ?? [];
  if (overlays.length === 0) return {};

  if (typeof document !== 'undefined' && 'fonts' in document) {
    try {
      await document.fonts.ready;
    } catch {
      // Proceed with fallback system fonts
    }
  }

  const slideW = ASPECT_DIMENSIONS[project.aspectRatio].width;
  const rendered: Record<string, string> = {};

  for (const overlay of overlays) {
    const dataUrl = renderSingleOverlay(overlay, slideW);
    if (dataUrl) {
      rendered[overlay.id] = dataUrl;
    }
  }

  return rendered;
}
