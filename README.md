# Seamless — Instagram Carousel & Panning Reel Studio

A fast, local-first SCRL-style studio for designing seamless Instagram carousels, photo dumps, stories, and smooth panning reels—exported pixel-accurately with pure JS + local FFmpeg (no cloud uploads or native Node addons).

## Highlights & Features

- **Templates & Smart Fit**
  - **28 curated templates** across `4:5`, `3:4`, `1:1`, and `9:16` covering 1–10+ photos (including `Seamless Panorama`, `Polaroid Scrapbook`, `Magazine Cover`, `Story Flow`, `Contact Sheet 6`, and `Photo Dump 9`).
  - **Smart Fit exact-`N` generator** synthesizes harmonious `Smart Seamless`, `Smart Clean Grid`, and `Smart Polaroids` layouts for the exact number of uploaded photos/videos at your active aspect ratio.
  - Filter by aspect ratio or photo count (`Any`, `For N`, `1–2`, `3–4`, `5–6`, `7+`), switch templates without losing placed media or color settings, and save your own reusable custom templates.
- **Media & Video Editing (CapCut-style)**
  - Drag-and-drop multi-file uploads for images (`JPG`, `PNG`, `WebP`, iPhone `HEIC`/`HEIF` auto-converted via macOS `sips`/FFmpeg) and videos (`MP4`, `MOV`, `WebM`, `M4V`).
  - Global clipboard paste (`Cmd/Ctrl+V`) for images directly onto the canvas.
  - Per-video dual-handle trimming (up to 60s), looping for shorter clips, cover-frame scrubbing, mute/unmute, volume control, and playback speed (`0.5×`, `1×`, `1.5×`, `2×`).
- **Frame Styling & Shapes (Unfold-style)**
  - Frame shapes: `Rect`, `Arch`, `Circle`, and `Pill` with anti-aliased SDF masking in exports.
  - Corner radius, borders (width & color), soft drop shadows, opacity, rotation, horizontal flip, and custom text overlays (`Sans`, `Serif`, `Mono`, `Editorial`).
  - Seamless solid, linear gradient, and film-grain backgrounds spanning across slide seams.
- **Color Grading & Palette (VSCO-style)**
  - 7 curated filter presets (`Original`, `B&W`, `Warm`, `Cool`, `Film`, `Fade`, `Vivid`) with live CSS preview and matching FFmpeg grading.
  - Per-frame fine-tune adjustments (`Brightness`, `Contrast`, `Saturation`) with 1-click **Apply to all frames**.
  - Automatic **Photo Palette** extraction generating matching background swatches and gradients directly from your uploaded photos.
- **Precision Canvas (Figma-style)**
  - Smooth pointer drag/resize/rotate across slide seams with magnetic snap guides (`Alt+Drag` to bypass), inline pan/zoom crop mode, safe-zone grid overlay, lock/unlock, quick align (`Center H`, `Center V`, `Fill Slide`, `Span Seam`), z-order controls, context menu, minimap, and 40-step undo/redo.
- **Preview & Planning (Planoly-style)**
  - Interactive **Instagram Swipe Preview** matching exact aspect ratio and synced video playback.
  - Built-in **Caption & Hashtags** composer (Instagram `2,200` character counter + Copy) and `3:4` **Profile Grid** mockup to preview how your cover looks on your feed.
- **Export & Phone Transfer**
  - **Carousel export**: crisp `1080px`-wide slides as `JPG` or `PNG` (for image-only slides) and `H.264 / yuv420p / AAC` `MP4` (for slides containing video), bundled into `slides.zip`.
  - **Panning Reel export**: smooth continuous horizontal camera pan across the whole strip (`panning_reel.mp4`) with `smooth` or `steady` easing and configurable duration per slide.
  - **Send to Phone (Wi-Fi)**: local LAN share page (`/share/:exportId`) with QR code, inline previews, Web Share API support, individual saves, and `.zip` / `.mp4` download.

## Prerequisites

- **Node.js 20+**
- **FFmpeg & FFprobe** available on `PATH` or installed via Homebrew at `/opt/homebrew/bin/ffmpeg` and `/opt/homebrew/bin/ffprobe`

## Quick Start

```bash
# Install dependencies
npm install

# Run dev server (Express API on :3001 + Vite client on :5173)
npm run dev

# Build for production and start unified server on :3001
npm run build && npm start

# Run FFmpeg export pipeline verification suite
npx tsx scripts/test-exporter.ts
```

## Keyboard Shortcuts

| Shortcut | Action |
| --- | --- |
| `Cmd / Ctrl + Z` | Undo |
| `Cmd / Ctrl + Shift + Z` | Redo |
| `Cmd / Ctrl + D` | Duplicate selected frame or text |
| `Cmd / Ctrl + V` | Paste image from clipboard |
| `Delete` / `Backspace` | Delete selected frame or text |
| `↑ ↓ ← →` | Nudge selected item by 1px |
| `Shift + ↑ ↓ ← →` | Nudge selected item by 10px |
| `Alt + Drag` | Temporarily bypass magnetic snapping |
| `Double-Click` | Enter crop mode or edit text |
| `Space` | Play / pause selected video |
| `Enter` / `Esc` | Exit crop mode or text editing |
| `?` | Open keyboard shortcuts |

## Project Layout

```text
client/   React 19 + TypeScript + Vite + Tailwind CSS v4 studio UI
server/   Express 5 API, disk-backed JSON store, media probe/thumbs, FFmpeg exporter, LAN share page
shared/   Shared TypeScript types, cover-crop math, filter definitions, 28 templates + Smart Fit generator
scripts/  Automated FFmpeg exporter verification suite (test-exporter.ts)
```
