import { useEffect, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  Copy,
  Download,
  Eye,
  HelpCircle,
  Minus,
  Pencil,
  Plus,
  Redo2,
  Trash2,
  Undo2,
} from 'lucide-react';
import type { AspectRatio, Project } from '@shared/types';
import type { SaveStatus } from '../hooks/useProjectStore';

const ASPECT_OPTIONS: AspectRatio[] = ['4:5', '3:4', '1:1', '9:16'];

interface TopBarProps {
  projects: Project[];
  activeProject: Project;
  saveStatus: SaveStatus;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  onSelectProject: (id: string) => void;
  onCreateProject: () => void;
  onRenameProject: (id: string, name: string) => void;
  onDuplicateProject: (id: string) => void;
  onDeleteProject: (id: string) => void;
  onChangeAspectRatio: (ratio: AspectRatio) => void;
  onChangeSlideCount: (count: number) => void;
  onOpenPreview: () => void;
  onOpenExport: () => void;
  onOpenShortcuts: () => void;
}

export function TopBar({
  projects,
  activeProject,
  saveStatus,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  onSelectProject,
  onCreateProject,
  onRenameProject,
  onDuplicateProject,
  onDeleteProject,
  onChangeAspectRatio,
  onChangeSlideCount,
  onOpenPreview,
  onOpenExport,
  onOpenShortcuts,
}: TopBarProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const menuContainerRef = useRef<HTMLDivElement>(null);
  const renameInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!menuOpen) {
      setRenamingId(null);
      return;
    }

    const handlePointerDown = (event: PointerEvent) => {
      if (!menuContainerRef.current?.contains(event.target as Node)) {
        setMenuOpen(false);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        if (renamingId) {
          setRenamingId(null);
        } else {
          setMenuOpen(false);
        }
      }
    };

    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [menuOpen, renamingId]);

  useEffect(() => {
    if (renamingId) {
      renameInputRef.current?.focus();
      renameInputRef.current?.select();
    }
  }, [renamingId]);

  const startRename = (project: Project) => {
    setRenamingId(project.id);
    setRenameDraft(project.name);
  };

  const commitRename = () => {
    if (renamingId) {
      const trimmed = renameDraft.trim();
      if (trimmed) {
        onRenameProject(renamingId, trimmed);
      }
    }
    setRenamingId(null);
  };

  return (
    <header className="relative z-30 flex h-14 shrink-0 items-center justify-between gap-3 border-b border-zinc-800/80 bg-[#101013] px-3.5 text-zinc-100 select-none">
      {/* Left: Brand + Project Switcher + Save indicator */}
      <div className="flex min-w-0 items-center gap-3">
        <div className="flex shrink-0 items-center gap-2 pr-1">
          <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-white text-zinc-950 shadow-sm">
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
              <rect x="1.5" y="3" width="5.5" height="10" rx="1.4" fill="currentColor" />
              <rect x="8.5" y="3" width="6" height="10" rx="1.4" fill="currentColor" fillOpacity="0.32" />
              <rect
                x="5"
                y="5"
                width="6"
                height="6"
                rx="1.2"
                fill="currentColor"
                fillOpacity="0.92"
                stroke="white"
                strokeWidth="1"
              />
            </svg>
          </div>
          <span className="text-sm font-semibold tracking-tight text-white">Seamless</span>
        </div>

        <span className="h-5 w-px shrink-0 bg-zinc-800" aria-hidden="true" />

        {/* Project switcher */}
        <div ref={menuContainerRef} className="relative min-w-0">
          <button
            type="button"
            onClick={() => setMenuOpen((prev) => !prev)}
            aria-expanded={menuOpen}
            aria-haspopup="menu"
            className="flex max-w-[200px] items-center gap-1.5 rounded-lg px-2 py-1.5 text-sm font-medium text-zinc-100 transition hover:bg-white/[0.06] focus-visible:outline-2 focus-visible:outline-white/40"
          >
            <span className="truncate">{activeProject.name}</span>
            <ChevronDown
              className={`h-3.5 w-3.5 shrink-0 text-zinc-400 transition-transform duration-150 ${
                menuOpen ? 'rotate-180' : ''
              }`}
            />
          </button>

          {menuOpen && (
            <div
              role="menu"
              aria-label="Projects"
              className="absolute top-full left-0 mt-2 w-80 overflow-hidden rounded-xl border border-zinc-800 bg-[#151519] shadow-2xl shadow-black/70"
            >
              <div className="flex items-center justify-between border-b border-zinc-800/80 px-3 py-2">
                <span className="text-[11px] font-medium tracking-wider text-zinc-400 uppercase">
                  Projects
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    onCreateProject();
                  }}
                  className="inline-flex items-center gap-1 rounded-md bg-white px-2 py-1 text-xs font-medium text-zinc-950 transition hover:bg-zinc-200"
                >
                  <Plus className="h-3.5 w-3.5" />
                  New Project
                </button>
              </div>

              <div className="max-h-72 overflow-y-auto p-1.5">
                {projects.map((project) => {
                  const isActive = project.id === activeProject.id;
                  const isRenaming = renamingId === project.id;

                  return (
                    <div
                      key={project.id}
                      className={`group flex items-center justify-between gap-2 rounded-lg px-2.5 py-2 transition ${
                        isActive ? 'bg-white/[0.08]' : 'hover:bg-white/[0.04]'
                      }`}
                    >
                      {isRenaming ? (
                        <form
                          className="flex min-w-0 flex-1 items-center gap-1.5"
                          onSubmit={(e) => {
                            e.preventDefault();
                            commitRename();
                          }}
                        >
                          <label htmlFor={`rename-${project.id}`} className="sr-only">
                            Project name
                          </label>
                          <input
                            ref={renameInputRef}
                            id={`rename-${project.id}`}
                            type="text"
                            value={renameDraft}
                            onChange={(e) => setRenameDraft(e.target.value)}
                            onBlur={commitRename}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                if (e.nativeEvent.isComposing || e.keyCode === 229) {
                                  return;
                                }
                                commitRename();
                              } else if (e.key === 'Escape') {
                                e.stopPropagation();
                                setRenamingId(null);
                              }
                            }}
                            className="min-w-0 flex-1 rounded-md border border-zinc-600 bg-zinc-900 px-2 py-1 text-xs text-white outline-none focus:border-white/60"
                          />
                          <button
                            type="submit"
                            aria-label="Save name"
                            className="rounded-md p-1 text-zinc-300 hover:bg-white/10 hover:text-white"
                          >
                            <Check className="h-3.5 w-3.5" />
                          </button>
                        </form>
                      ) : (
                        <>
                          <button
                            type="button"
                            role="menuitem"
                            onClick={() => {
                              onSelectProject(project.id);
                              setMenuOpen(false);
                            }}
                            className="flex min-w-0 flex-1 flex-col items-start text-left"
                          >
                            <div className="flex w-full items-center gap-1.5">
                              <span
                                className={`truncate text-xs font-medium ${
                                  isActive ? 'text-white' : 'text-zinc-200'
                                }`}
                              >
                                {project.name}
                              </span>
                              {isActive && <Check className="h-3 w-3 shrink-0 text-emerald-400" />}
                            </div>
                            <span className="mt-0.5 text-[11px] text-zinc-500">
                              {project.slideCount} {project.slideCount === 1 ? 'slide' : 'slides'} ·{' '}
                              {project.aspectRatio}
                            </span>
                          </button>

                          <div className="flex shrink-0 items-center gap-0.5 opacity-80 transition group-hover:opacity-100">
                            <button
                              type="button"
                              title="Rename project"
                              aria-label={`Rename ${project.name}`}
                              onClick={(e) => {
                                e.stopPropagation();
                                startRename(project);
                              }}
                              className="rounded-md p-1.5 text-zinc-400 hover:bg-white/10 hover:text-white"
                            >
                              <Pencil className="h-3 w-3" />
                            </button>
                            <button
                              type="button"
                              title="Duplicate project"
                              aria-label={`Duplicate ${project.name}`}
                              onClick={(e) => {
                                e.stopPropagation();
                                onDuplicateProject(project.id);
                                setMenuOpen(false);
                              }}
                              className="rounded-md p-1.5 text-zinc-400 hover:bg-white/10 hover:text-white"
                            >
                              <Copy className="h-3 w-3" />
                            </button>
                            <button
                              type="button"
                              title="Delete project"
                              aria-label={`Delete ${project.name}`}
                              onClick={(e) => {
                                e.stopPropagation();
                                onDeleteProject(project.id);
                              }}
                              className="rounded-md p-1.5 text-zinc-400 hover:bg-red-500/20 hover:text-red-300"
                            >
                              <Trash2 className="h-3 w-3" />
                            </button>
                          </div>
                        </>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Save status */}
        <div
          className="hidden items-center gap-1.5 text-[11px] text-zinc-500 sm:flex"
          aria-live="polite"
        >
          <span
            className={`h-1.5 w-1.5 rounded-full ${
              saveStatus === 'saved'
                ? 'bg-emerald-400'
                : saveStatus === 'saving'
                  ? 'animate-pulse bg-amber-400'
                  : 'bg-red-400'
            }`}
          />
          <span>
            {saveStatus === 'saved'
              ? 'Saved'
              : saveStatus === 'saving'
                ? 'Saving...'
                : 'Error'}
          </span>
        </div>
      </div>

      {/* Center: Aspect Ratio + Slide Count */}
      <div className="flex shrink-0 items-center gap-2.5">
        <div
          role="group"
          aria-label="Aspect ratio"
          className="flex items-center rounded-lg border border-zinc-800 bg-zinc-950/70 p-0.5"
        >
          {ASPECT_OPTIONS.map((ratio) => {
            const active = activeProject.aspectRatio === ratio;
            return (
              <button
                key={ratio}
                type="button"
                aria-pressed={active}
                onClick={() => onChangeAspectRatio(ratio)}
                className={`rounded-md px-2 py-1 text-xs font-medium transition ${
                  active
                    ? 'bg-zinc-200 text-zinc-950 shadow-sm'
                    : 'text-zinc-400 hover:text-zinc-100'
                }`}
              >
                {ratio}
              </button>
            );
          })}
        </div>

        <div
          role="group"
          aria-label="Slide count"
          className="flex items-center rounded-lg border border-zinc-800 bg-zinc-950/70 p-0.5"
        >
          <button
            type="button"
            aria-label="Decrease slides"
            disabled={activeProject.slideCount <= 1}
            onClick={() => onChangeSlideCount(activeProject.slideCount - 1)}
            className="flex h-6 w-6 items-center justify-center rounded-md text-zinc-300 transition hover:bg-white/10 hover:text-white disabled:cursor-not-allowed disabled:opacity-35"
          >
            <Minus className="h-3 w-3" />
          </button>
          <span className="min-w-[54px] px-1.5 text-center text-xs font-medium text-zinc-200 tabular-nums">
            {activeProject.slideCount} {activeProject.slideCount === 1 ? 'slide' : 'slides'}
          </span>
          <button
            type="button"
            aria-label="Increase slides"
            disabled={activeProject.slideCount >= 10}
            onClick={() => onChangeSlideCount(activeProject.slideCount + 1)}
            className="flex h-6 w-6 items-center justify-center rounded-md text-zinc-300 transition hover:bg-white/10 hover:text-white disabled:cursor-not-allowed disabled:opacity-35"
          >
            <Plus className="h-3 w-3" />
          </button>
        </div>
      </div>

      {/* Right: Undo/Redo + Shortcuts + Preview + Export */}
      <div className="flex shrink-0 items-center gap-1.5">
        <div className="mr-1 flex items-center gap-0.5">
          <button
            type="button"
            title="Undo (Cmd/Ctrl+Z)"
            aria-label="Undo"
            disabled={!canUndo}
            onClick={onUndo}
            className="flex h-8 w-8 items-center justify-center rounded-lg text-zinc-300 transition hover:bg-white/[0.07] hover:text-white disabled:cursor-not-allowed disabled:opacity-30"
          >
            <Undo2 className="h-4 w-4" />
          </button>
          <button
            type="button"
            title="Redo (Cmd/Ctrl+Shift+Z)"
            aria-label="Redo"
            disabled={!canRedo}
            onClick={onRedo}
            className="flex h-8 w-8 items-center justify-center rounded-lg text-zinc-300 transition hover:bg-white/[0.07] hover:text-white disabled:cursor-not-allowed disabled:opacity-30"
          >
            <Redo2 className="h-4 w-4" />
          </button>
          <button
            type="button"
            title="Keyboard shortcuts (?)"
            aria-label="Keyboard shortcuts"
            onClick={onOpenShortcuts}
            className="flex h-8 w-8 items-center justify-center rounded-lg text-zinc-400 transition hover:bg-white/[0.07] hover:text-white"
          >
            <HelpCircle className="h-4 w-4" />
          </button>
        </div>

        <button
          type="button"
          onClick={onOpenPreview}
          className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-zinc-700/80 bg-zinc-900 px-3 text-xs font-medium text-zinc-100 transition hover:border-zinc-600 hover:bg-zinc-800"
        >
          <Eye className="h-3.5 w-3.5" />
          <span>Preview</span>
        </button>

        <button
          type="button"
          onClick={onOpenExport}
          className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-white px-3.5 text-xs font-semibold text-zinc-950 shadow-sm transition hover:bg-zinc-200"
        >
          <Download className="h-3.5 w-3.5" />
          <span>Export</span>
        </button>
      </div>
    </header>
  );
}
