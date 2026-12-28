import type { ExportJob, ExportedSlide, Project } from '../shared/types.js';

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 KB';
  if (bytes >= 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

function mimeForSlide(slide: ExportedSlide): string {
  if (slide.type === 'video') return 'video/mp4';
  if (slide.filename.toLowerCase().endsWith('.png')) return 'image/png';
  return 'image/jpeg';
}

function renderSlideCard(slide: ExportedSlide): string {
  const safeFilename = escapeHtml(slide.filename);
  const safeUrl = escapeHtml(slide.url);
  const badge =
    slide.type === 'video'
      ? 'MP4'
      : slide.filename.toLowerCase().endsWith('.png')
        ? 'PNG'
        : 'JPG';
  const durationLabel =
    slide.type === 'video' && typeof slide.duration === 'number' && Number.isFinite(slide.duration)
      ? ` &middot; ${slide.duration.toFixed(1)}s`
      : '';
  const meta = `${slide.width}&times;${slide.height} &middot; ${formatBytes(slide.sizeBytes)}${durationLabel}`;
  const mime = escapeHtml(mimeForSlide(slide));

  const previewHtml =
    slide.type === 'video'
      ? `<video src="${safeUrl}" controls playsinline preload="metadata" class="media-preview"></video>`
      : `<img src="${safeUrl}" alt="Slide ${slide.index + 1}" loading="lazy" class="media-preview" />`;

  return `
    <article class="slide-card">
      <div class="slide-header">
        <div class="slide-title-group">
          <span class="slide-num">${String(slide.index + 1).padStart(2, '0')}</span>
          <div>
            <div class="slide-filename">${safeFilename}</div>
            <div class="slide-meta">${meta}</div>
          </div>
        </div>
        <span class="type-pill type-${slide.type}">${badge}</span>
      </div>
      <div class="preview-frame">
        ${previewHtml}
      </div>
      <div class="slide-actions">
        <a href="${safeUrl}" download="${safeFilename}" class="btn btn-secondary">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
            <polyline points="7 10 12 15 17 10" />
            <line x1="12" y1="15" x2="12" y2="3" />
          </svg>
          Save Slide
        </a>
        <button
          type="button"
          class="btn btn-primary share-btn"
          data-url="${safeUrl}"
          data-filename="${safeFilename}"
          data-mime="${mime}"
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8" />
            <polyline points="16 6 12 2 8 6" />
            <line x1="12" y1="2" x2="12" y2="15" />
          </svg>
          Share
        </button>
      </div>
    </article>
  `;
}

export function renderSharePage(exportJob: ExportJob, project?: Project): string {
  const projectName = project?.name || 'Untitled Carousel';
  const safeProjectName = escapeHtml(projectName);
  const isReel = exportJob.mode === 'reel';
  const slideCount = exportJob.slides.length || exportJob.totalSlides;
  const countLabel = isReel
    ? 'Panning Reel'
    : `${slideCount} ${slideCount === 1 ? 'slide' : 'slides'}`;
  const slug =
    projectName
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'carousel';
  const safeZipUrl = exportJob.zipUrl ? escapeHtml(exportJob.zipUrl) : '';
  const zipDownloadName = escapeHtml(`${slug}.zip`);

  const reelSlide = isReel ? exportJob.slides[0] : undefined;
  const reelUrl = isReel ? exportJob.reelUrl || reelSlide?.url || '' : '';
  const safeReelUrl = reelUrl ? escapeHtml(reelUrl) : '';
  const reelFilename = escapeHtml(reelSlide?.filename || `${slug}-reel.mp4`);
  const reelMetaParts: string[] = [];
  if (reelSlide) {
    reelMetaParts.push(`${reelSlide.width}&times;${reelSlide.height}`);
    reelMetaParts.push(formatBytes(reelSlide.sizeBytes));
    if (typeof reelSlide.duration === 'number' && Number.isFinite(reelSlide.duration)) {
      reelMetaParts.push(`${reelSlide.duration.toFixed(1)}s`);
    }
  }
  const reelMeta = reelMetaParts.length > 0 ? reelMetaParts.join(' &middot; ') : 'MP4 Video';

  let statusSection = '';
  if (exportJob.status === 'rendering' || exportJob.status === 'queued') {
    const pct = Math.max(0, Math.min(100, Math.round(exportJob.progress)));
    const statusLabel = isReel ? 'Rendering panning reel' : 'Rendering carousel';
    const statusDetail = isReel
      ? `Encoding smooth panoramic motion across ${exportJob.totalSlides} ${exportJob.totalSlides === 1 ? 'slide' : 'slides'}. Refresh in a few seconds.`
      : `Slide ${Math.max(1, exportJob.currentSlide)} of ${exportJob.totalSlides}. Refresh in a few seconds.`;
    statusSection = `
      <div class="status-card">
        <div class="status-title">${statusLabel}&hellip; (${pct}%)</div>
        <div class="status-sub">${statusDetail}</div>
        <div class="progress-track"><div class="progress-fill" style="width:${pct}%"></div></div>
        <button type="button" class="btn btn-secondary" onclick="window.location.reload()" style="margin-top:14px;width:100%;">Refresh Status</button>
      </div>
    `;
  } else if (exportJob.status === 'error') {
    statusSection = `
      <div class="status-card status-error">
        <div class="status-title">Export failed</div>
        <div class="status-sub">${escapeHtml(exportJob.error || 'Something went wrong while rendering.')}</div>
      </div>
    `;
  }

  let primaryCta = '';
  let tipBanner = '';
  let contentHtml = '';

  if (isReel && exportJob.status === 'done' && safeReelUrl) {
    primaryCta = `
      <a href="${safeReelUrl}" download="${reelFilename}" class="btn btn-zip">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
          <polyline points="7 10 12 15 17 10" />
          <line x1="12" y1="15" x2="12" y2="3" />
        </svg>
        Save Reel MP4
      </a>
    `;
    tipBanner = `<div class="tip-banner">Tap <strong>Share</strong> below to save this panning reel directly to your camera roll on iPhone/Android, or use <strong>Save Reel MP4</strong> to download.</div>`;
    contentHtml = `
      <article class="slide-card">
        <div class="slide-header">
          <div class="slide-title-group">
            <span class="slide-num">MP4</span>
            <div>
              <div class="slide-filename">${reelFilename}</div>
              <div class="slide-meta">${reelMeta}</div>
            </div>
          </div>
          <span class="type-pill type-video">REEL</span>
        </div>
        <div class="preview-frame">
          <video src="${safeReelUrl}" controls playsinline preload="metadata" class="media-preview"></video>
        </div>
        <div class="slide-actions">
          <a href="${safeReelUrl}" download="${reelFilename}" class="btn btn-secondary">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
              <polyline points="7 10 12 15 17 10" />
              <line x1="12" y1="15" x2="12" y2="3" />
            </svg>
            Save Reel MP4
          </a>
          <button
            type="button"
            class="btn btn-primary share-btn"
            data-url="${safeReelUrl}"
            data-filename="${reelFilename}"
            data-mime="video/mp4"
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8" />
              <polyline points="16 6 12 2 8 6" />
              <line x1="12" y1="2" x2="12" y2="15" />
            </svg>
            Share
          </button>
        </div>
      </article>
    `;
  } else {
    primaryCta =
      exportJob.status === 'done' && safeZipUrl
        ? `
          <a href="${safeZipUrl}" download="${zipDownloadName}" class="btn btn-zip">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
              <polyline points="7 10 12 15 17 10" />
              <line x1="12" y1="15" x2="12" y2="3" />
            </svg>
            Download All (.zip)
          </a>
        `
        : '';
    tipBanner =
      exportJob.slides.length > 0
        ? `<div class="tip-banner">Tap <strong>Share</strong> on any slide to save directly to your camera roll on iPhone/Android, or use <strong>Save Slide</strong> to download.</div>`
        : '';
    contentHtml = exportJob.slides.map(renderSlideCard).join('');
  }

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover" />
  <meta name="theme-color" content="#0a0a0c" />
  <title>${safeProjectName} &mdash; Seamless Export</title>
  <style>
    :root {
      color-scheme: dark;
      --bg: #0a0a0c;
      --surface: #141418;
      --surface-elevated: #1c1c22;
      --border: rgba(255, 255, 255, 0.1);
      --text: #f5f5f7;
      --muted: #a1a1aa;
      --accent: #f5f5f7;
      --accent-text: #0a0a0c;
      --indigo: #818cf8;
      --danger: #f87171;
    }
    * { box-sizing: border-box; -webkit-tap-highlight-color: transparent; }
    html, body {
      margin: 0;
      padding: 0;
      background: var(--bg);
      color: var(--text);
      font-family: -apple-system, BlinkMacSystemFont, "SF Pro Text", "Segoe UI", Roboto, sans-serif;
      min-height: 100vh;
    }
    .container {
      max-width: 560px;
      margin: 0 auto;
      padding: 20px 16px calc(36px + env(safe-area-inset-bottom));
    }
    .header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      margin-bottom: 18px;
    }
    .brand {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      font-size: 13px;
      font-weight: 600;
      letter-spacing: -0.01em;
      color: var(--muted);
    }
    .brand-mark {
      width: 22px;
      height: 22px;
      border-radius: 6px;
      background: linear-gradient(135deg, #f5f5f7 0%, #a1a1aa 100%);
      display: grid;
      place-items: center;
    }
    .count-badge {
      font-size: 12px;
      font-weight: 600;
      color: var(--muted);
      background: var(--surface);
      border: 1px solid var(--border);
      padding: 4px 10px;
      border-radius: 999px;
      white-space: nowrap;
    }
    h1 {
      margin: 0 0 16px;
      font-size: 24px;
      font-weight: 700;
      letter-spacing: -0.025em;
      line-height: 1.2;
      word-break: break-word;
    }
    .btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 8px;
      border-radius: 12px;
      font-size: 14px;
      font-weight: 600;
      text-decoration: none;
      border: 1px solid transparent;
      padding: 11px 14px;
      cursor: pointer;
      transition: transform 0.12s ease, opacity 0.15s ease, background 0.15s ease;
    }
    .btn:active { transform: scale(0.98); }
    .btn:disabled { opacity: 0.6; cursor: default; }
    .btn-zip {
      width: 100%;
      background: var(--accent);
      color: var(--accent-text);
      padding: 14px 18px;
      font-size: 15px;
      margin-bottom: 14px;
    }
    .btn-primary {
      background: #27272e;
      color: var(--text);
      border-color: rgba(255, 255, 255, 0.14);
    }
    .btn-secondary {
      background: var(--surface-elevated);
      color: var(--text);
      border-color: var(--border);
    }
    .tip-banner {
      background: rgba(129, 140, 248, 0.1);
      border: 1px solid rgba(129, 140, 248, 0.28);
      color: #d4d7ff;
      border-radius: 12px;
      padding: 11px 13px;
      font-size: 13px;
      line-height: 1.45;
      margin-bottom: 18px;
    }
    .status-card {
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 16px;
      padding: 18px;
      margin-bottom: 18px;
    }
    .status-error {
      border-color: rgba(248, 113, 113, 0.35);
      background: rgba(248, 113, 113, 0.08);
    }
    .status-title { font-weight: 600; font-size: 15px; margin-bottom: 4px; }
    .status-sub { color: var(--muted); font-size: 13px; }
    .progress-track {
      height: 6px;
      background: #26262e;
      border-radius: 999px;
      overflow: hidden;
      margin-top: 12px;
    }
    .progress-fill {
      height: 100%;
      background: var(--indigo);
      border-radius: 999px;
    }
    .slides-list {
      display: flex;
      flex-direction: column;
      gap: 16px;
    }
    .slide-card {
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 18px;
      overflow: hidden;
      padding: 14px;
    }
    .slide-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      margin-bottom: 12px;
    }
    .slide-title-group {
      display: flex;
      align-items: center;
      gap: 10px;
      min-width: 0;
    }
    .slide-num {
      min-width: 30px;
      height: 30px;
      padding: 0 6px;
      border-radius: 8px;
      background: var(--surface-elevated);
      border: 1px solid var(--border);
      display: grid;
      place-items: center;
      font-size: 11px;
      font-weight: 700;
      color: var(--text);
      flex-shrink: 0;
      font-variant-numeric: tabular-nums;
    }
    .slide-filename {
      font-size: 14px;
      font-weight: 600;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .slide-meta {
      font-size: 12px;
      color: var(--muted);
      font-variant-numeric: tabular-nums;
    }
    .type-pill {
      font-size: 11px;
      font-weight: 700;
      letter-spacing: 0.04em;
      padding: 4px 8px;
      border-radius: 7px;
      border: 1px solid var(--border);
      background: var(--surface-elevated);
      color: var(--muted);
      flex-shrink: 0;
    }
    .type-video {
      color: #c7d2fe;
      border-color: rgba(129, 140, 248, 0.35);
      background: rgba(129, 140, 248, 0.14);
    }
    .preview-frame {
      background: #050507;
      border-radius: 12px;
      overflow: hidden;
      border: 1px solid rgba(255, 255, 255, 0.06);
      margin-bottom: 12px;
    }
    .media-preview {
      display: block;
      width: 100%;
      height: auto;
      max-height: 75vh;
      object-fit: contain;
    }
    .slide-actions {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 10px;
    }
    .slide-actions.single {
      grid-template-columns: 1fr;
    }
    .hidden { display: none !important; }
    .toast {
      position: fixed;
      left: 50%;
      bottom: calc(20px + env(safe-area-inset-bottom));
      transform: translateX(-50%);
      background: #27272e;
      color: var(--text);
      border: 1px solid rgba(255, 255, 255, 0.16);
      padding: 10px 16px;
      border-radius: 999px;
      font-size: 13px;
      font-weight: 500;
      box-shadow: 0 12px 30px rgba(0, 0, 0, 0.45);
      opacity: 0;
      pointer-events: none;
      transition: opacity 0.2s ease;
      max-width: calc(100vw - 32px);
      text-align: center;
    }
    .toast.visible { opacity: 1; }
  </style>
</head>
<body>
  <main class="container">
    <div class="header">
      <div class="brand">
        <span class="brand-mark" aria-hidden="true">
          <svg width="13" height="13" viewBox="0 0 16 16" fill="none">
            <rect x="1.5" y="2.5" width="7" height="11" rx="1.5" fill="#0a0a0c" />
            <rect x="7" y="4.5" width="7.5" height="7" rx="1.5" fill="#0a0a0c" fill-opacity="0.55" />
          </svg>
        </span>
        Seamless
      </div>
      <span class="count-badge">${countLabel}</span>
    </div>

    <h1>${safeProjectName}</h1>

    ${statusSection}
    ${primaryCta}
    ${tipBanner}

    <section class="slides-list" aria-label="Exported slides">
      ${contentHtml}
    </section>
  </main>

  <div id="toast" class="toast" role="status" aria-live="polite"></div>

  <script>
    (function () {
      var toast = document.getElementById('toast');
      var toastTimer = null;

      function showToast(msg) {
        if (!toast) return;
        toast.textContent = msg;
        toast.classList.add('visible');
        clearTimeout(toastTimer);
        toastTimer = setTimeout(function () {
          toast.classList.remove('visible');
        }, 2600);
      }

      var canFileShare = typeof navigator.share === 'function' && typeof File === 'function';
      var buttons = document.querySelectorAll('.share-btn');

      buttons.forEach(function (btn) {
        if (!canFileShare) {
          btn.classList.add('hidden');
          if (btn.parentElement) btn.parentElement.classList.add('single');
          return;
        }

        btn.addEventListener('click', async function () {
          var url = btn.getAttribute('data-url');
          var filename = btn.getAttribute('data-filename') || 'slide';
          var mime = btn.getAttribute('data-mime') || 'application/octet-stream';
          if (!url) return;

          var originalHtml = btn.innerHTML;
          btn.disabled = true;
          btn.textContent = 'Preparing...';

          try {
            var res = await fetch(url);
            if (!res.ok) throw new Error('Could not load file');
            var blob = await res.blob();
            var file = new File([blob], filename, { type: mime });

            if (navigator.canShare && navigator.canShare({ files: [file] })) {
              await navigator.share({ files: [file], title: filename });
            } else {
              await navigator.share({ title: filename, url: new URL(url, window.location.origin).href });
            }
          } catch (err) {
            if (err && err.name !== 'AbortError') {
              showToast('Sharing unavailable — tap Save Slide instead.');
            }
          } finally {
            btn.disabled = false;
            btn.innerHTML = originalHtml;
          }
        });
      });
    })();
  </script>
</body>
</html>`;
}

export function renderNotFoundSharePage(): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Export Not Found &mdash; Seamless</title>
  <style>
    :root { color-scheme: dark; }
    body {
      margin: 0;
      min-height: 100vh;
      display: grid;
      place-items: center;
      padding: 24px;
      background: #0a0a0c;
      color: #f5f5f7;
      font-family: -apple-system, BlinkMacSystemFont, "SF Pro Text", sans-serif;
    }
    .card {
      max-width: 380px;
      background: #141418;
      border: 1px solid rgba(255, 255, 255, 0.1);
      border-radius: 18px;
      padding: 28px 24px;
      text-align: center;
    }
    h1 { margin: 0 0 8px; font-size: 20px; }
    p { margin: 0; color: #a1a1aa; font-size: 14px; line-height: 1.5; }
  </style>
</head>
<body>
  <div class="card">
    <h1>Export not found</h1>
    <p>This carousel export may have expired or been removed. Re-export it from Seamless on your Mac to get a fresh link.</p>
  </div>
</body>
</html>`;
}
