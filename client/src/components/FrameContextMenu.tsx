import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  AlignCenterHorizontal,
  ArrowDown,
  ArrowUp,
  Copy,
  Crop,
  ImageOff,
  Lock,
  Maximize2,
  MoveHorizontal,
  Trash2,
  Unlock,
} from 'lucide-react';
import type { CanvasFrame, FrameAlignMode } from '@shared/types';

interface FrameContextMenuProps {
  frame: CanvasFrame;
  isFilled: boolean;
  slideCount: number;
  x: number;
  y: number;
  onClose: () => void;
  onAdjustCrop: (frameId: string) => void;
  onFitToMedia: (frameId: string) => void;
  onDuplicate: (frameId: string) => void;
  onAlign: (frameId: string, mode: FrameAlignMode) => void;
  onReorder: (frameId: string, direction: 'forward' | 'backward') => void;
  onToggleLock: (frameId: string, locked: boolean) => void;
  onClearMedia: (frameId: string) => void;
  onDelete: (frameId: string) => void;
}

export function FrameContextMenu({
  frame,
  isFilled,
  slideCount,
  x,
  y,
  onClose,
  onAdjustCrop,
  onFitToMedia,
  onDuplicate,
  onAlign,
  onReorder,
  onToggleLock,
  onClearMedia,
  onDelete,
}: FrameContextMenuProps) {
  const menuRef = useRef<HTMLDivElement | null>(null);
  const [pos, setPos] = useState({ left: x, top: y });
  const isLocked = Boolean(frame.locked);

  useLayoutEffect(() => {
    const el = menuRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const pad = 8;
    const left = Math.max(pad, Math.min(x, window.innerWidth - rect.width - pad));
    const top = Math.max(pad, Math.min(y, window.innerHeight - rect.height - pad));
    setPos({ left, top });
  }, [x, y]);

  useEffect(() => {
    const handlePointerDown = (e: PointerEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        onClose();
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    const handleDismiss = () => onClose();

    document.addEventListener('pointerdown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('scroll', handleDismiss, true);
    window.addEventListener('resize', handleDismiss);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('scroll', handleDismiss, true);
      window.removeEventListener('resize', handleDismiss);
    };
  }, [onClose]);

  const run = (fn: () => void) => {
    fn();
    onClose();
  };

  const itemClass =
    'flex w-full items-center justify-between gap-3 rounded-md px-2.5 py-1.5 text-left text-[12px] font-medium text-zinc-200 transition hover:bg-white/10 hover:text-white';

  return (
    <div
      ref={menuRef}
      role="menu"
      aria-label="Frame actions menu"
      style={{ left: `${pos.left}px`, top: `${pos.top}px` }}
      onContextMenu={(e) => e.preventDefault()}
      onPointerDown={(e) => e.stopPropagation()}
      className="fixed z-50 w-52 rounded-xl border border-white/12 bg-[#16161b]/95 p-1.5 shadow-2xl backdrop-blur-md"
    >
      {isFilled && !isLocked && (
        <>
          <button
            type="button"
            role="menuitem"
            className={itemClass}
            onClick={() => run(() => onAdjustCrop(frame.id))}
          >
            <span className="flex items-center gap-2">
              <Crop className="h-3.5 w-3.5 text-zinc-400" />
              <span>Adjust Crop</span>
            </span>
          </button>
          <button
            type="button"
            role="menuitem"
            className={itemClass}
            onClick={() => run(() => onFitToMedia(frame.id))}
          >
            <span className="flex items-center gap-2">
              <Maximize2 className="h-3.5 w-3.5 text-zinc-400" />
              <span>Fit to Media</span>
            </span>
          </button>
          <div className="my-1 h-px bg-white/10" role="separator" />
        </>
      )}

      <button
        type="button"
        role="menuitem"
        className={itemClass}
        onClick={() => run(() => onDuplicate(frame.id))}
      >
        <span className="flex items-center gap-2">
          <Copy className="h-3.5 w-3.5 text-zinc-400" />
          <span>Duplicate</span>
        </span>
        <span className="font-mono text-[10px] text-zinc-500">⌘D</span>
      </button>

      {!isLocked && (
        <>
          <button
            type="button"
            role="menuitem"
            className={itemClass}
            onClick={() =>
              run(() => {
                onAlign(frame.id, 'center-x');
                onAlign(frame.id, 'center-y');
              })
            }
          >
            <span className="flex items-center gap-2">
              <AlignCenterHorizontal className="h-3.5 w-3.5 text-zinc-400" />
              <span>Center on Slide</span>
            </span>
          </button>

          {slideCount > 1 && (
            <button
              type="button"
              role="menuitem"
              className={itemClass}
              onClick={() => run(() => onAlign(frame.id, 'span-seam'))}
            >
              <span className="flex items-center gap-2">
                <MoveHorizontal className="h-3.5 w-3.5 text-zinc-400" />
                <span>Span Across Seam</span>
              </span>
            </button>
          )}

          <div className="my-1 h-px bg-white/10" role="separator" />

          <button
            type="button"
            role="menuitem"
            className={itemClass}
            onClick={() => run(() => onReorder(frame.id, 'forward'))}
          >
            <span className="flex items-center gap-2">
              <ArrowUp className="h-3.5 w-3.5 text-zinc-400" />
              <span>Bring Forward</span>
            </span>
          </button>
          <button
            type="button"
            role="menuitem"
            className={itemClass}
            onClick={() => run(() => onReorder(frame.id, 'backward'))}
          >
            <span className="flex items-center gap-2">
              <ArrowDown className="h-3.5 w-3.5 text-zinc-400" />
              <span>Send Backward</span>
            </span>
          </button>
        </>
      )}

      <div className="my-1 h-px bg-white/10" role="separator" />

      <button
        type="button"
        role="menuitem"
        className={itemClass}
        onClick={() => run(() => onToggleLock(frame.id, !isLocked))}
      >
        <span className="flex items-center gap-2">
          {isLocked ? (
            <Unlock className="h-3.5 w-3.5 text-amber-300" />
          ) : (
            <Lock className="h-3.5 w-3.5 text-zinc-400" />
          )}
          <span className={isLocked ? 'text-amber-200' : undefined}>
            {isLocked ? 'Unlock Frame' : 'Lock Frame'}
          </span>
        </span>
      </button>

      {isFilled && !isLocked && (
        <button
          type="button"
          role="menuitem"
          className={itemClass}
          onClick={() => run(() => onClearMedia(frame.id))}
        >
          <span className="flex items-center gap-2">
            <ImageOff className="h-3.5 w-3.5 text-zinc-400" />
            <span>Clear Media</span>
          </span>
        </button>
      )}

      {!isLocked && (
        <button
          type="button"
          role="menuitem"
          className="flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-[12px] font-medium text-red-300 transition hover:bg-red-500/15 hover:text-red-200"
          onClick={() => run(() => onDelete(frame.id))}
        >
          <Trash2 className="h-3.5 w-3.5" />
          <span>Delete Frame</span>
        </button>
      )}
    </div>
  );
}
