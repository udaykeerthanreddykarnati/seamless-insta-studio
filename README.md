# Seamless

Fast, local SCRL-style Instagram carousel & panning reel studio for photos and videos.

## Requirements

- **Node.js 20+**
- **FFmpeg** (`brew install ffmpeg` on macOS)

## Download & Run

```bash
git clone https://github.com/udaykeerthanreddykarnati/seamless-insta-studio.git
cd seamless-insta-studio
npm install
npm run dev
```

Open `http://localhost:5173` in your browser. Phone transfer works automatically over the same Wi-Fi via the QR code in Export.

## Production Build

```bash
npm run build && npm start
```

Serves everything on `http://localhost:3001`.

## Features

- **Templates & Ratios:** 28 curated layouts + Smart Fit exact photo-count generator across `4:5`, `3:4`, `1:1`, and `9:16`.
- **Photos & Videos:** Drag-and-drop or paste (`⌘V`) JPG, PNG, WebP, HEIC, MP4, MOV, and WebM with trim, speed, volume, and cover frame controls.
- **Creative Tools:** Rect/Arch/Circle/Pill shapes, borders, soft drop shadows, opacity, rotation, filters, fine-tune adjustments, text overlays, and auto-extracted photo palettes.
- **Preview:** Swipeable Instagram carousel preview, `3:4` profile grid mockup, and auto-saved caption composer (`2200` chars).
- **Export:** Parallel Carousel slides (`JPG`/`PNG`/`MP4` + `.zip`), smooth or steady Panning Reel MP4, recent exports history, and instant Wi-Fi QR phone sharing.
