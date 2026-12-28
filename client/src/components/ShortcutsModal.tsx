import { useEffect, useRef } from 'react';
import { Keyboard, X } from 'lucide-react';

interface ShortcutGroup {
  title: string;
  items: Array<{ keys: string[]; label: string }>;
}

const SHORTCUT_GROUPS: ShortcutGroup[] = [
  {
    title: 'Editing',
    items: [
      { keys: ['⌘ / Ctrl', 'Z'], label: 'Undo' },
      { keys: ['⌘ / Ctrl', 'Shift', 'Z'], label: 'Redo' },
      { keys: ['⌘ / Ctrl', 'D'], label: 'Duplicate selected frame or text' },
      { keys: ['⌘ / Ctrl', 'V'], label: 'Paste image from clipboard' },
      { keys: ['Delete'], label: 'Delete selected frame or text' },
    ],
  },
  {
    title: 'Position & Nudge',
    items: [
      { keys: ['↑ ↓ ← →'], label: 'Nudge selected item by 1px' },
      { keys: ['Shift', '↑ ↓ ← →'], label: 'Nudge selected item by 10px' },
      { keys: ['Alt', 'Drag'], label: 'Temporarily bypass magnetic snapping' },
    ],
  },
  {
    title: 'Crop, Video & Navigation',
    items: [
      { keys: ['⌘ / Ctrl', '0 / + / -'], label: 'Zoom Fit / In / Out' },
      { keys: ['Right-click frame'], label: 'Quick actions menu' },
      { keys: ['Drop Finder files'], label: 'Drop directly onto canvas/slots' },
      { keys: ['Double-Click'], label: 'Enter crop mode or edit text' },
      { keys: ['Space'], label: 'Play / pause selected video' },
      { keys: ['Enter / Esc'], label: 'Exit crop mode or text editing' },
      { keys: ['?'], label: 'Open keyboard shortcuts' },
    ],
  },
];

interface ShortcutsModalProps {
  open: boolean;
  onClose: () => void;
}

export function ShortcutsModal({ open, onClose }: ShortcutsModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const pressOutsideRef = useRef(false);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open) {
      if (!dialog.open) dialog.showModal();
    } else if (dialog.open) {
      dialog.close();
    }
  }, [open]);

  // Safari fallback for closedby="any" light dismiss
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog || 'closedBy' in HTMLDialogElement.prototype) return;

    const isOutside = (e: PointerEvent) => {
      const r = dialog.getBoundingClientRect();
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    };
    const onDown = (e: PointerEvent) => {
      pressOutsideRef.current = isOutside(e);
    };
    const onUp = (e: PointerEvent) => {
      if (pressOutsideRef.current && isOutside(e)) dialog.close();
      pressOutsideRef.current = false;
    };

    dialog.addEventListener('pointerdown', onDown);
    dialog.addEventListener('pointerup', onUp);
    return () => {
      dialog.removeEventListener('pointerdown', onDown);
      dialog.removeEventListener('pointerup', onUp);
    };
  }, []);

  return (
    <dialog
      ref={dialogRef}
      {...({ closedby: 'any' } as Record<string, string>)}
      aria-labelledby="shortcuts-modal-title"
      onClose={onClose}
      className="m-auto w-full max-w-md overscroll-contain bg-transparent p-4 text-zinc-100 outline-none backdrop:overflow-hidden backdrop:bg-black/75 backdrop:backdrop-blur-md backdrop:[overscroll-behavior:contain]"
    >
      <div className="overflow-hidden rounded-2xl border border-zinc-800 bg-[#121216] shadow-2xl shadow-black/80">
        <div className="flex items-center justify-between border-b border-zinc-800/80 px-5 py-3.5">
          <div className="flex items-center gap-2">
            <Keyboard className="h-4 w-4 text-zinc-300" />
            <h1 id="shortcuts-modal-title" className="text-sm font-semibold text-white">
              Keyboard Shortcuts
            </h1>
          </div>
          <button
            type="button"
            aria-label="Close keyboard shortcuts"
            onClick={() => dialogRef.current?.close()}
            className="flex h-7 w-7 items-center justify-center rounded-lg text-zinc-400 transition hover:bg-white/10 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex flex-col gap-4 p-5">
          {SHORTCUT_GROUPS.map((group) => (
            <section key={group.title} className="flex flex-col gap-2">
              <h2 className="text-[11px] font-medium tracking-wider text-zinc-500 uppercase">
                {group.title}
              </h2>
              <div className="flex flex-col divide-y divide-zinc-800/60 rounded-xl border border-zinc-800/70 bg-zinc-950/40">
                {group.items.map((item) => (
                  <div
                    key={item.label}
                    className="flex items-center justify-between gap-3 px-3 py-2"
                  >
                    <span className="text-xs text-zinc-300">{item.label}</span>
                    <div className="flex shrink-0 items-center gap-1">
                      {item.keys.map((keyLabel) => (
                        <kbd
                          key={keyLabel}
                          className="rounded-md border border-zinc-700/80 bg-zinc-800/80 px-1.5 py-0.5 font-mono text-[10px] font-medium text-zinc-200"
                        >
                          {keyLabel}
                        </kbd>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </section>
          ))}
        </div>
      </div>
    </dialog>
  );
}
