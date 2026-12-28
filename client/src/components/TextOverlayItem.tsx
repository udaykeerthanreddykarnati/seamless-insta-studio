import { memo, useEffect, useRef, useState } from 'react';
import type React from 'react';
import type { CanvasFrame, TextOverlay } from '@shared/types';
import { FONT_PRESETS } from '@shared/filters';
import {
  SNAP_THRESHOLD_PX,
  buildSnapTargets,
  findBestSnap,
  findEdgeSnap,
  type SnapGuide,
} from '../hooks/useCanvasInteractions';

interface TextOverlayItemProps {
  overlay: TextOverlay;
  frames: CanvasFrame[];
  textOverlays: TextOverlay[];
  slideCount: number;
  displaySlideW: number;
  displaySlideH: number;
  isSelected: boolean;
  onSelect: (id: string) => void;
  onUpdate: (id: string, patch: Partial<TextOverlay>, recordHistory?: boolean) => void;
  onCommitHistory: () => void;
  onSnapGuidesChange: (guides: SnapGuide[]) => void;
}

const MIN_TEXT_WIDTH = 0.12;

interface DragState {
  mode: 'drag' | 'resize-w' | 'resize-e';
  pointerId: number;
  captureEl: HTMLElement;
  startX: number;
  startY: number;
  initX: number;
  initY: number;
  initW: number;
  didMutate: boolean;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function TextOverlayItemImpl({
  overlay,
  frames,
  textOverlays,
  slideCount,
  displaySlideW,
  displaySlideH,
  isSelected,
  onSelect,
  onUpdate,
  onCommitHistory,
  onSnapGuidesChange,
}: TextOverlayItemProps) {
  const [isEditing, setIsEditing] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const dragRef = useRef<DragState | null>(null);
  const initialTextRef = useRef<string>(overlay.text);

  const scale = displaySlideW / 1080;
  const leftPx = overlay.x * displaySlideW;
  const topPx = overlay.y * displaySlideH;
  const widthPx = Math.max(40, overlay.width * displaySlideW);
  const scaledFontSize = Math.max(9, overlay.fontSize * scale);
  const hasPill = Boolean(overlay.backgroundColor);
  const padX = hasPill ? Math.max(4, Math.round(18 * scale)) : 0;
  const padY = hasPill ? Math.max(2, Math.round(10 * scale)) : 0;
  const pillRadius = hasPill ? Math.max(3, Math.round(14 * scale)) : 0;
  const rotation = overlay.rotation ?? 0;

  useEffect(() => {
    if (!isSelected && isEditing) {
      setIsEditing(false);
    }
  }, [isEditing, isSelected]);

  useEffect(() => {
    if (isEditing && textareaRef.current) {
      const el = textareaRef.current;
      el.focus();
      el.setSelectionRange(el.value.length, el.value.length);
      el.style.height = 'auto';
      el.style.height = `${el.scrollHeight}px`;
    }
  }, [isEditing]);

  const finishDrag = (pointerId?: number) => {
    const cur = dragRef.current;
    if (!cur) return;
    if (pointerId !== undefined && cur.pointerId !== pointerId) return;
    try {
      if (cur.captureEl.hasPointerCapture(cur.pointerId)) {
        cur.captureEl.releasePointerCapture(cur.pointerId);
      }
    } catch {
      // Ignore release errors.
    }
    dragRef.current = null;
    onSnapGuidesChange([]);
    if (cur.didMutate) {
      onCommitHistory();
    }
  };

  const startMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || isEditing) return;
    e.stopPropagation();
    onSelect(overlay.id);
    const el = e.currentTarget;
    try {
      el.setPointerCapture(e.pointerId);
    } catch {
      // Ignore capture errors.
    }
    dragRef.current = {
      mode: 'drag',
      pointerId: e.pointerId,
      captureEl: el,
      startX: e.clientX,
      startY: e.clientY,
      initX: overlay.x,
      initY: overlay.y,
      initW: overlay.width,
      didMutate: false,
    };
  };

  const startResizeEdge = (e: React.PointerEvent<HTMLDivElement>, mode: 'resize-w' | 'resize-e') => {
    if (e.button !== 0) return;
    e.stopPropagation();
    onSelect(overlay.id);
    const el = e.currentTarget;
    try {
      el.setPointerCapture(e.pointerId);
    } catch {
      // Ignore capture errors.
    }
    dragRef.current = {
      mode,
      pointerId: e.pointerId,
      captureEl: el,
      startX: e.clientX,
      startY: e.clientY,
      initX: overlay.x,
      initY: overlay.y,
      initW: overlay.width,
      didMutate: false,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const cur = dragRef.current;
    if (!cur || cur.pointerId !== e.pointerId) return;
    const dxPx = e.clientX - cur.startX;
    const dyPx = e.clientY - cur.startY;
    if (!cur.didMutate && Math.hypot(dxPx, dyPx) < 1.5) return;

    const safeW = Math.max(1, displaySlideW);
    const safeH = Math.max(1, displaySlideH);
    const dx = dxPx / safeW;
    const dy = dyPx / safeH;
    const threshX = SNAP_THRESHOLD_PX / safeW;
    const threshY = SNAP_THRESHOLD_PX / safeH;
    const { xTargets, yTargets } = buildSnapTargets(
      frames,
      overlay.id,
      slideCount,
      textOverlays,
    );

    if (cur.mode === 'drag') {
      let nextX = clamp(cur.initX + dx, -cur.initW + 0.08, slideCount - 0.08);
      let nextY = clamp(cur.initY + dy, 0, 0.96);
      const guides: SnapGuide[] = [];

      if (!e.altKey) {
        const xSnap = findBestSnap(
          [nextX, nextX + cur.initW / 2, nextX + cur.initW],
          xTargets,
          threshX,
        );
        if (xSnap.guide) {
          nextX += xSnap.delta;
          guides.push({ axis: 'x', pos: xSnap.guide.pos, kind: xSnap.guide.kind });
        }
        const ySnap = findBestSnap([nextY], yTargets, threshY);
        if (ySnap.guide) {
          nextY += ySnap.delta;
          guides.push({ axis: 'y', pos: ySnap.guide.pos, kind: ySnap.guide.kind });
        }
      }

      cur.didMutate = true;
      onSnapGuidesChange(guides);
      onUpdate(overlay.id, { x: nextX, y: nextY }, false);
      return;
    }

    let left = cur.initX;
    let right = cur.initX + cur.initW;
    const guides: SnapGuide[] = [];

    if (cur.mode === 'resize-w') {
      left = cur.initX + dx;
      if (!e.altKey) {
        const snap = findEdgeSnap(left, xTargets, threshX);
        if (snap.guide && right - snap.snapped >= MIN_TEXT_WIDTH) {
          left = snap.snapped;
          guides.push({ axis: 'x', pos: snap.guide.pos, kind: snap.guide.kind });
        }
      }
      left = Math.min(left, right - MIN_TEXT_WIDTH);
    } else if (cur.mode === 'resize-e') {
      right = cur.initX + cur.initW + dx;
      if (!e.altKey) {
        const snap = findEdgeSnap(right, xTargets, threshX);
        if (snap.guide && snap.snapped - left >= MIN_TEXT_WIDTH) {
          right = snap.snapped;
          guides.push({ axis: 'x', pos: snap.guide.pos, kind: snap.guide.kind });
        }
      }
      right = Math.max(right, left + MIN_TEXT_WIDTH);
    }

    cur.didMutate = true;
    onSnapGuidesChange(guides);
    onUpdate(overlay.id, { x: left, width: right - left }, false);
  };

  const textStyle: React.CSSProperties = {
    fontFamily: FONT_PRESETS[overlay.fontFamily]?.cssFamily ?? FONT_PRESETS.sans.cssFamily,
    fontSize: `${scaledFontSize}px`,
    fontWeight: overlay.fontWeight === 'bold' ? 700 : 400,
    lineHeight: 1.2,
    textAlign: overlay.align,
    color: overlay.color,
    backgroundColor: overlay.backgroundColor || 'transparent',
    padding: hasPill ? `${padY}px ${padX}px` : 0,
    borderRadius: hasPill ? `${pillRadius}px` : 0,
    whiteSpace: 'pre-wrap',
    wordBreak: 'break-word',
  };

  return (
    <div
      data-text-id={overlay.id}
      style={{
        left: `${leftPx}px`,
        top: `${topPx}px`,
        width: `${widthPx}px`,
        zIndex: overlay.zIndex,
        transform: rotation ? `rotate(${rotation}deg)` : undefined,
        transformOrigin: 'center center',
        touchAction: 'none',
        userSelect: isEditing ? 'text' : 'none',
        WebkitUserSelect: isEditing ? 'text' : 'none',
      }}
      className={[
        'group absolute outline-none',
        isEditing ? 'cursor-text' : 'cursor-move',
      ].join(' ')}
      onPointerDown={startMove}
      onPointerMove={handlePointerMove}
      onPointerUp={(e) => finishDrag(e.pointerId)}
      onLostPointerCapture={(e) => finishDrag(e.pointerId)}
      onDoubleClick={(e) => {
        e.stopPropagation();
        initialTextRef.current = overlay.text;
        onSelect(overlay.id);
        setIsEditing(true);
      }}
    >
      {isEditing ? (
        <textarea
          ref={textareaRef}
          value={overlay.text}
          rows={1}
          onChange={(e) => {
            onUpdate(overlay.id, { text: e.target.value }, false);
            e.currentTarget.style.height = 'auto';
            e.currentTarget.style.height = `${e.currentTarget.scrollHeight}px`;
          }}
          onPointerDown={(e) => e.stopPropagation()}
          onKeyDown={(e) => {
            e.stopPropagation();
            if (e.key === 'Escape') {
              e.preventDefault();
              setIsEditing(false);
              if (overlay.text !== initialTextRef.current) {
                onCommitHistory();
              }
            }
          }}
          onBlur={() => {
            setIsEditing(false);
            if (overlay.text !== initialTextRef.current) {
              onCommitHistory();
            }
          }}
          style={{ ...textStyle, width: '100%', resize: 'none', overflow: 'hidden' }}
          className="block w-full border-0 outline-none focus:outline-none"
        />
      ) : (
        <div style={textStyle} className="w-full min-h-[1.2em]">
          {overlay.text || (
            <span className="opacity-45">Double-click to edit</span>
          )}
        </div>
      )}

      {/* Selection or hover outline */}
      {isSelected ? (
        <div
          className="pointer-events-none absolute -inset-1 rounded-[3px]"
          style={{
            boxShadow: isEditing
              ? '0 0 0 1.5px #38bdf8, 0 0 0 2.5px rgba(0,0,0,0.4)'
              : '0 0 0 1.5px #ffffff, 0 0 0 2.5px rgba(0,0,0,0.45)',
          }}
        />
      ) : (
        <div className="pointer-events-none absolute -inset-1 rounded-[3px] opacity-0 transition-opacity duration-100 group-hover:opacity-100 ring-1 ring-white/40" />
      )}

      {/* Left/Right width resize handles when selected */}
      {isSelected && !isEditing && (
        <>
          <div
            role="presentation"
            style={{ left: -4, top: '50%', transform: 'translate(-50%, -50%)', cursor: 'ew-resize' }}
            className="absolute z-20 flex h-6 w-4 items-center justify-center"
            onPointerDown={(e) => startResizeEdge(e, 'resize-w')}
            onPointerMove={handlePointerMove}
            onPointerUp={(e) => finishDrag(e.pointerId)}
            onLostPointerCapture={(e) => finishDrag(e.pointerId)}
          >
            <span className="block h-4 w-1.5 rounded-full bg-white ring-1 ring-black/60 shadow-sm" />
          </div>
          <div
            role="presentation"
            style={{ left: 'calc(100% + 4px)', top: '50%', transform: 'translate(-50%, -50%)', cursor: 'ew-resize' }}
            className="absolute z-20 flex h-6 w-4 items-center justify-center"
            onPointerDown={(e) => startResizeEdge(e, 'resize-e')}
            onPointerMove={handlePointerMove}
            onPointerUp={(e) => finishDrag(e.pointerId)}
            onLostPointerCapture={(e) => finishDrag(e.pointerId)}
          >
            <span className="block h-4 w-1.5 rounded-full bg-white ring-1 ring-black/60 shadow-sm" />
          </div>
        </>
      )}
    </div>
  );
}

export const TextOverlayItem = memo(TextOverlayItemImpl);
