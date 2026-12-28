import { useCallback, useRef, useState } from 'react';
import type React from 'react';
import type { CanvasFrame, MediaAsset, TextOverlay } from '@shared/types';
import { computeCoverCropRect } from '@shared/cropMath';

export type ResizeHandle = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w';

export interface SnapGuide {
  axis: 'x' | 'y';
  /** Normalized coordinate: slide-width units (0..slideCount) for 'x', slide-height units (0..1) for 'y'. */
  pos: number;
  kind: 'slide' | 'frame';
}

export interface SnapCandidate {
  pos: number;
  kind: 'slide' | 'frame';
}

export type InteractionMode = 'idle' | 'drag' | 'resize' | 'crop-pan' | 'rotate';

interface ActiveInteraction {
  mode: Exclude<InteractionMode, 'idle'>;
  frameId: string;
  pointerId: number;
  captureEl: HTMLElement | null;
  startClientX: number;
  startClientY: number;
  initialFrame: CanvasFrame;
  handle?: ResizeHandle;
  media?: MediaAsset | null;
  centerClientX?: number;
  centerClientY?: number;
  startAngleDeg?: number;
  initialRotationDeg?: number;
  didMutate: boolean;
}

export const SNAP_THRESHOLD_PX = 8;
const MIN_FRAME_SIZE = 0.08;
const MIN_VISIBLE_MARGIN = 0.08;
const ROTATE_SNAP_ANGLES = [0, 15, -15, 30, -30, 45, -45, 90, -90, 180, -180];
const ROTATE_SNAP_THRESHOLD_DEG = 3;

export interface UseCanvasInteractionsOptions {
  frames: CanvasFrame[];
  textOverlays?: TextOverlay[];
  slideCount: number;
  displaySlideW: number;
  displaySlideH: number;
  mediaMap: Record<string, MediaAsset>;
  onSelectFrame: (id: string | null) => void;
  onUpdateFrame: (id: string, patch: Partial<CanvasFrame>, recordHistory?: boolean) => void;
  onCommitHistory: () => void;
}

export function buildSnapTargets(
  frames: CanvasFrame[],
  activeId: string | null,
  slideCount: number,
  textOverlays: TextOverlay[] = [],
): { xTargets: SnapCandidate[]; yTargets: SnapCandidate[] } {
  const xTargets: SnapCandidate[] = [];
  const yTargets: SnapCandidate[] = [
    { pos: 0, kind: 'slide' },
    { pos: 0.5, kind: 'slide' },
    { pos: 1, kind: 'slide' },
  ];

  for (let i = 0; i <= slideCount; i++) {
    xTargets.push({ pos: i, kind: 'slide' });
    if (i < slideCount) {
      xTargets.push({ pos: i + 0.5, kind: 'slide' });
    }
  }

  for (const frame of frames) {
    if (frame.id === activeId) continue;
    xTargets.push(
      { pos: frame.x, kind: 'frame' },
      { pos: frame.x + frame.width / 2, kind: 'frame' },
      { pos: frame.x + frame.width, kind: 'frame' },
    );
    yTargets.push(
      { pos: frame.y, kind: 'frame' },
      { pos: frame.y + frame.height / 2, kind: 'frame' },
      { pos: frame.y + frame.height, kind: 'frame' },
    );
  }

  for (const overlay of textOverlays) {
    if (overlay.id === activeId) continue;
    xTargets.push(
      { pos: overlay.x, kind: 'frame' },
      { pos: overlay.x + overlay.width / 2, kind: 'frame' },
      { pos: overlay.x + overlay.width, kind: 'frame' },
    );
    yTargets.push({ pos: overlay.y, kind: 'frame' });
  }

  return { xTargets, yTargets };
}

export function findBestSnap(
  points: number[],
  targets: SnapCandidate[],
  threshold: number,
): { delta: number; guide: SnapCandidate | null } {
  let bestDist = threshold + 1e-9;
  let bestDelta = 0;
  let bestGuide: SnapCandidate | null = null;

  for (const point of points) {
    for (const target of targets) {
      const dist = Math.abs(target.pos - point);
      if (
        dist < bestDist - 1e-6 ||
        (Math.abs(dist - bestDist) <= 1e-6 && target.kind === 'slide' && bestGuide?.kind === 'frame')
      ) {
        bestDist = dist;
        bestDelta = target.pos - point;
        bestGuide = target;
      }
    }
  }

  return bestGuide ? { delta: bestDelta, guide: bestGuide } : { delta: 0, guide: null };
}

export function findEdgeSnap(
  edgeValue: number,
  targets: SnapCandidate[],
  threshold: number,
): { snapped: number; guide: SnapCandidate | null } {
  const { delta, guide } = findBestSnap([edgeValue], targets, threshold);
  return {
    snapped: guide ? edgeValue + delta : edgeValue,
    guide,
  };
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function normalizeAngleDeg(deg: number): number {
  let result = ((deg + 180) % 360 + 360) % 360 - 180;
  if (result === -180) result = 180;
  return result;
}

export function useCanvasInteractions({
  frames,
  textOverlays = [],
  slideCount,
  displaySlideW,
  displaySlideH,
  mediaMap,
  onSelectFrame,
  onUpdateFrame,
  onCommitHistory,
}: UseCanvasInteractionsOptions) {
  const [snapGuides, setSnapGuides] = useState<SnapGuide[]>([]);
  const [activeMode, setActiveMode] = useState<InteractionMode>('idle');
  const [activeFrameId, setActiveFrameId] = useState<string | null>(null);
  const [activeRotationDeg, setActiveRotationDeg] = useState<number | null>(null);
  const interactionRef = useRef<ActiveInteraction | null>(null);

  const finishInteraction = useCallback(
    (pointerId?: number) => {
      const current = interactionRef.current;
      if (!current) return;
      if (pointerId !== undefined && current.pointerId !== pointerId) return;

      if (current.captureEl) {
        try {
          if (current.captureEl.hasPointerCapture(current.pointerId)) {
            current.captureEl.releasePointerCapture(current.pointerId);
          }
        } catch {
          // Capture may already have been released.
        }
      }

      interactionRef.current = null;
      setActiveMode('idle');
      setActiveFrameId(null);
      setActiveRotationDeg(null);
      setSnapGuides([]);

      if (current.didMutate) {
        onCommitHistory();
      }
    },
    [onCommitHistory],
  );

  const startDrag = useCallback(
    (e: React.PointerEvent<HTMLElement>, frame: CanvasFrame) => {
      if (e.button !== 0) return;
      e.stopPropagation();
      onSelectFrame(frame.id);
      if (frame.locked) return;

      const captureEl = e.currentTarget;
      try {
        captureEl.setPointerCapture(e.pointerId);
      } catch {
        // Ignore if pointer capture isn't supported.
      }

      interactionRef.current = {
        mode: 'drag',
        frameId: frame.id,
        pointerId: e.pointerId,
        captureEl,
        startClientX: e.clientX,
        startClientY: e.clientY,
        initialFrame: { ...frame, crop: { ...frame.crop } },
        didMutate: false,
      };
      setActiveMode('drag');
      setActiveFrameId(frame.id);
    },
    [onSelectFrame],
  );

  const startResize = useCallback(
    (e: React.PointerEvent<HTMLElement>, frame: CanvasFrame, handle: ResizeHandle) => {
      if (e.button !== 0) return;
      e.stopPropagation();
      onSelectFrame(frame.id);
      if (frame.locked) return;

      const captureEl = e.currentTarget;
      try {
        captureEl.setPointerCapture(e.pointerId);
      } catch {
        // Ignore if pointer capture isn't supported.
      }

      interactionRef.current = {
        mode: 'resize',
        frameId: frame.id,
        pointerId: e.pointerId,
        captureEl,
        startClientX: e.clientX,
        startClientY: e.clientY,
        initialFrame: { ...frame, crop: { ...frame.crop } },
        handle,
        didMutate: false,
      };
      setActiveMode('resize');
      setActiveFrameId(frame.id);
    },
    [onSelectFrame],
  );

  const startRotate = useCallback(
    (
      e: React.PointerEvent<HTMLElement>,
      frame: CanvasFrame,
      centerClientX: number,
      centerClientY: number,
    ) => {
      if (e.button !== 0) return;
      e.stopPropagation();
      onSelectFrame(frame.id);
      if (frame.locked) return;

      const captureEl = e.currentTarget;
      try {
        captureEl.setPointerCapture(e.pointerId);
      } catch {
        // Ignore if pointer capture isn't supported.
      }

      const startAngleDeg =
        (Math.atan2(e.clientY - centerClientY, e.clientX - centerClientX) * 180) / Math.PI;
      const initialRotationDeg = frame.rotation ?? 0;

      interactionRef.current = {
        mode: 'rotate',
        frameId: frame.id,
        pointerId: e.pointerId,
        captureEl,
        startClientX: e.clientX,
        startClientY: e.clientY,
        initialFrame: { ...frame, crop: { ...frame.crop } },
        centerClientX,
        centerClientY,
        startAngleDeg,
        initialRotationDeg,
        didMutate: false,
      };
      setActiveMode('rotate');
      setActiveFrameId(frame.id);
      setActiveRotationDeg(Math.round(initialRotationDeg));
    },
    [onSelectFrame],
  );

  const startCropPan = useCallback(
    (e: React.PointerEvent<HTMLElement>, frame: CanvasFrame) => {
      if (e.button !== 0) return;
      e.stopPropagation();
      if (frame.locked) return;
      const media = frame.mediaId ? mediaMap[frame.mediaId] ?? null : null;
      if (!media) return;

      const captureEl = e.currentTarget;
      try {
        captureEl.setPointerCapture(e.pointerId);
      } catch {
        // Ignore if pointer capture isn't supported.
      }

      interactionRef.current = {
        mode: 'crop-pan',
        frameId: frame.id,
        pointerId: e.pointerId,
        captureEl,
        startClientX: e.clientX,
        startClientY: e.clientY,
        initialFrame: { ...frame, crop: { ...frame.crop } },
        media,
        didMutate: false,
      };
      setActiveMode('crop-pan');
      setActiveFrameId(frame.id);
    },
    [mediaMap],
  );

  const handlePointerMove = useCallback(
    (e: React.PointerEvent<HTMLElement>) => {
      const current = interactionRef.current;
      if (!current || current.pointerId !== e.pointerId) return;

      if (
        current.mode === 'rotate' &&
        current.centerClientX !== undefined &&
        current.centerClientY !== undefined &&
        current.startAngleDeg !== undefined
      ) {
        const angleDeg =
          (Math.atan2(e.clientY - current.centerClientY, e.clientX - current.centerClientX) * 180) /
          Math.PI;
        let nextRotation = normalizeAngleDeg(
          (current.initialRotationDeg ?? 0) + (angleDeg - current.startAngleDeg),
        );

        if (!e.altKey) {
          for (const snap of ROTATE_SNAP_ANGLES) {
            if (Math.abs(nextRotation - snap) <= ROTATE_SNAP_THRESHOLD_DEG) {
              nextRotation = snap === 180 || snap === -180 ? 180 : snap;
              break;
            }
          }
        }

        const rounded = Math.round(nextRotation * 10) / 10;
        current.didMutate = true;
        setActiveRotationDeg(Math.round(rounded));
        onUpdateFrame(current.frameId, { rotation: rounded }, false);
        return;
      }

      const dxPx = e.clientX - current.startClientX;
      const dyPx = e.clientY - current.startClientY;
      if (!current.didMutate && Math.hypot(dxPx, dyPx) < 1.5) {
        return;
      }

      const safeSlideW = Math.max(1, displaySlideW);
      const safeSlideH = Math.max(1, displaySlideH);
      const dx = dxPx / safeSlideW;
      const dy = dyPx / safeSlideH;
      const init = current.initialFrame;

      if (current.mode === 'drag') {
        const threshX = SNAP_THRESHOLD_PX / safeSlideW;
        const threshY = SNAP_THRESHOLD_PX / safeSlideH;

        let nextX = clamp(
          init.x + dx,
          -init.width + MIN_VISIBLE_MARGIN,
          slideCount - MIN_VISIBLE_MARGIN,
        );
        let nextY = clamp(
          init.y + dy,
          -init.height + MIN_VISIBLE_MARGIN,
          1 - MIN_VISIBLE_MARGIN,
        );

        const guides: SnapGuide[] = [];
        if (!e.altKey) {
          const { xTargets, yTargets } = buildSnapTargets(
            frames,
            current.frameId,
            slideCount,
            textOverlays,
          );
          const xSnap = findBestSnap(
            [nextX, nextX + init.width / 2, nextX + init.width],
            xTargets,
            threshX,
          );
          if (xSnap.guide) {
            nextX += xSnap.delta;
            guides.push({ axis: 'x', pos: xSnap.guide.pos, kind: xSnap.guide.kind });
          }

          const ySnap = findBestSnap(
            [nextY, nextY + init.height / 2, nextY + init.height],
            yTargets,
            threshY,
          );
          if (ySnap.guide) {
            nextY += ySnap.delta;
            guides.push({ axis: 'y', pos: ySnap.guide.pos, kind: ySnap.guide.kind });
          }
        }

        current.didMutate = true;
        setSnapGuides(guides);
        onUpdateFrame(current.frameId, { x: nextX, y: nextY }, false);
        return;
      }

      if (current.mode === 'resize' && current.handle) {
        const h = current.handle;
        const threshX = SNAP_THRESHOLD_PX / safeSlideW;
        const threshY = SNAP_THRESHOLD_PX / safeSlideH;
        const { xTargets, yTargets } = buildSnapTargets(
          frames,
          current.frameId,
          slideCount,
          textOverlays,
        );

        let left = init.x;
        let right = init.x + init.width;
        let top = init.y;
        let bottom = init.y + init.height;
        const guides: SnapGuide[] = [];

        if (h.includes('w')) {
          left = init.x + dx;
          if (!e.altKey) {
            const snap = findEdgeSnap(left, xTargets, threshX);
            if (snap.guide && right - snap.snapped >= MIN_FRAME_SIZE) {
              left = snap.snapped;
              guides.push({ axis: 'x', pos: snap.guide.pos, kind: snap.guide.kind });
            }
          }
          left = Math.min(left, right - MIN_FRAME_SIZE);
        }

        if (h.includes('e')) {
          right = init.x + init.width + dx;
          if (!e.altKey) {
            const snap = findEdgeSnap(right, xTargets, threshX);
            if (snap.guide && snap.snapped - left >= MIN_FRAME_SIZE) {
              right = snap.snapped;
              guides.push({ axis: 'x', pos: snap.guide.pos, kind: snap.guide.kind });
            }
          }
          right = Math.max(right, left + MIN_FRAME_SIZE);
        }

        if (h.includes('n')) {
          top = init.y + dy;
          if (!e.altKey) {
            const snap = findEdgeSnap(top, yTargets, threshY);
            if (snap.guide && bottom - snap.snapped >= MIN_FRAME_SIZE) {
              top = snap.snapped;
              guides.push({ axis: 'y', pos: snap.guide.pos, kind: snap.guide.kind });
            }
          }
          top = Math.min(top, bottom - MIN_FRAME_SIZE);
        }

        if (h.includes('s')) {
          bottom = init.y + init.height + dy;
          if (!e.altKey) {
            const snap = findEdgeSnap(bottom, yTargets, threshY);
            if (snap.guide && snap.snapped - top >= MIN_FRAME_SIZE) {
              bottom = snap.snapped;
              guides.push({ axis: 'y', pos: snap.guide.pos, kind: snap.guide.kind });
            }
          }
          bottom = Math.max(bottom, top + MIN_FRAME_SIZE);
        }

        current.didMutate = true;
        setSnapGuides(guides);
        onUpdateFrame(
          current.frameId,
          { x: left, y: top, width: right - left, height: bottom - top },
          false,
        );
        return;
      }

      if (current.mode === 'crop-pan' && current.media) {
        const framePxW = init.width * safeSlideW;
        const framePxH = init.height * safeSlideH;
        const rect = computeCoverCropRect(
          framePxW,
          framePxH,
          current.media.width,
          current.media.height,
          init.crop,
        );

        const nextPanX =
          rect.overflowX > 0.5
            ? clamp(init.crop.panX + (2 * dxPx) / rect.overflowX, -1, 1)
            : 0;
        const nextPanY =
          rect.overflowY > 0.5
            ? clamp(init.crop.panY + (2 * dyPx) / rect.overflowY, -1, 1)
            : 0;

        current.didMutate = true;
        onUpdateFrame(
          current.frameId,
          {
            crop: {
              zoom: init.crop.zoom,
              panX: nextPanX,
              panY: nextPanY,
            },
          },
          false,
        );
      }
    },
    [displaySlideH, displaySlideW, frames, onUpdateFrame, slideCount, textOverlays],
  );

  const handlePointerUp = useCallback(
    (e: React.PointerEvent<HTMLElement>) => {
      finishInteraction(e.pointerId);
    },
    [finishInteraction],
  );

  const handleLostPointerCapture = useCallback(
    (e: React.PointerEvent<HTMLElement>) => {
      finishInteraction(e.pointerId);
    },
    [finishInteraction],
  );

  return {
    snapGuides,
    setSnapGuides,
    activeMode,
    activeFrameId,
    activeRotationDeg,
    startDrag,
    startResize,
    startRotate,
    startCropPan,
    handlePointerMove,
    handlePointerUp,
    handleLostPointerCapture,
  };
}
