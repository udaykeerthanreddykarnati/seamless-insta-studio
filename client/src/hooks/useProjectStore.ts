import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { defaultVideoSettings } from '@shared/cropMath';
import {
  autoFillProjectFrames,
  buildFramesForTemplate,
  generateSmartTemplates,
  TEMPLATES,
} from '@shared/templates';
import {
  ASPECT_DIMENSIONS,
  type AspectRatio,
  type BackgroundGradient,
  type CanvasFrame,
  type CarouselTemplate,
  type ExtractedPalette,
  type FilterPreset,
  type FrameAdjustments,
  type FrameAlignMode,
  type MediaAsset,
  type Project,
  type TextOverlay,
} from '@shared/types';
import { api, type CreateProjectInput } from '../api/client';
import { extractPaletteFromAssets } from '../utils/extractPalette';

export type SaveStatus = 'saved' | 'saving' | 'error';

export interface UploadBannerState {
  count: number;
  message: string;
}

const MAX_HISTORY = 40;
const AUTOSAVE_DELAY_MS = 500;
const DEFAULT_CROP = { zoom: 1, panX: 0, panY: 0 };
const EMPTY_PALETTE: ExtractedPalette = { colors: [], gradients: [] };

function createId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID().slice(0, 8)}`;
  }
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

function cloneProject(project: Project): Project {
  return {
    ...project,
    mediaIds: [...project.mediaIds],
    backgroundGradient: project.backgroundGradient ? { ...project.backgroundGradient } : null,
    backgroundGrain: Boolean(project.backgroundGrain),
    frames: project.frames.map((frame) => ({
      ...frame,
      crop: { ...frame.crop },
      ...(frame.video ? { video: { ...frame.video } } : {}),
      ...(frame.adjustments ? { adjustments: { ...frame.adjustments } } : {}),
    })),
    textOverlays: (project.textOverlays ?? []).map((overlay) => ({ ...overlay })),
  };
}

function snapshotKey(project: Project): string {
  return JSON.stringify({
    aspectRatio: project.aspectRatio,
    slideCount: project.slideCount,
    backgroundColor: project.backgroundColor,
    backgroundGradient: project.backgroundGradient ?? null,
    backgroundGrain: Boolean(project.backgroundGrain),
    templateId: project.templateId,
    frames: project.frames,
    textOverlays: project.textOverlays ?? [],
    mediaIds: project.mediaIds,
  });
}

function syncProjectMediaIds(project: Project): Project {
  const placedIds = new Set<string>();
  for (const frame of project.frames) {
    if (frame.mediaId) placedIds.add(frame.mediaId);
  }
  return { ...project, mediaIds: Array.from(new Set([...project.mediaIds, ...placedIds])) };
}

function readingOrder(a: CanvasFrame, b: CanvasFrame): number {
  if (Math.abs(a.x - b.x) > 0.001) return a.x - b.x;
  if (Math.abs(a.y - b.y) > 0.001) return a.y - b.y;
  return a.zIndex - b.zIndex;
}

function isLightHex(hex: string): boolean {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return false;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return (r * 299 + g * 587 + b * 114) / 1000 > 140;
}

function computeFreeformSize(
  asset: MediaAsset | undefined,
  aspectRatio: AspectRatio,
): { width: number; height: number } {
  const slideDims = ASPECT_DIMENSIONS[aspectRatio];
  const slideAspect = slideDims.width / slideDims.height;

  if (!asset || asset.width <= 0 || asset.height <= 0) {
    return { width: 0.48, height: 0.48 };
  }

  const mediaAspect = asset.width / asset.height;
  const normAspect = mediaAspect / slideAspect;

  let width: number;
  let height: number;
  if (normAspect >= 1) {
    width = 0.62;
    height = width / normAspect;
    if (height < 0.24) {
      height = 0.24;
      width = Math.min(0.92, height * normAspect);
    }
  } else {
    height = 0.56;
    width = height * normAspect;
    if (width < 0.26) {
      width = 0.26;
      height = Math.min(0.84, width / normAspect);
    }
  }

  return {
    width: Math.round(width * 1000) / 1000,
    height: Math.round(height * 1000) / 1000,
  };
}

function isEditableElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName.toLowerCase();
  if (tag === 'input' || tag === 'textarea' || tag === 'select') return true;
  if (target.isContentEditable) return true;
  return Boolean(target.closest('[contenteditable="true"]'));
}

function roundCoord(value: number): number {
  return Math.round(value * 10000) / 10000;
}

export interface UseProjectStoreOptions {
  onToggleShortcuts?: () => void;
}

export function useProjectStore(options?: UseProjectStoreOptions) {
  const [projects, setProjects] = useState<Project[]>([]);
  const [activeProject, setActiveProject] = useState<Project | null>(null);
  const [mediaList, setMediaList] = useState<MediaAsset[]>([]);
  const [allTemplates, setAllTemplates] = useState<CarouselTemplate[]>(TEMPLATES);
  const [selectedFrameId, setSelectedFrameId] = useState<string | null>(null);
  const [selectedTextId, setSelectedTextId] = useState<string | null>(null);
  const [isCropping, setIsCropping] = useState(false);
  const [saveStatus, setSaveStatus] = useState<SaveStatus>('saved');
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [uploadBanner, setUploadBanner] = useState<UploadBannerState | null>(null);
  const [photoPalette, setPhotoPalette] = useState<ExtractedPalette>(EMPTY_PALETTE);
  const [historyVersion, setHistoryVersion] = useState(0);

  const activeProjectRef = useRef<Project | null>(null);
  const mediaListRef = useRef<MediaAsset[]>([]);
  const selectedFrameIdRef = useRef<string | null>(null);
  const selectedTextIdRef = useRef<string | null>(null);
  const isCroppingRef = useRef(false);
  const onToggleShortcutsRef = useRef(options?.onToggleShortcuts);

  const pastRef = useRef<Project[]>([]);
  const futureRef = useRef<Project[]>([]);
  const pendingSaveRef = useRef<Project | null>(null);
  const saveTimerRef = useRef<number | null>(null);
  const bannerTimerRef = useRef<number | null>(null);
  const inFlightSaveRef = useRef(false);
  const dirtyDuringSaveRef = useRef(false);

  activeProjectRef.current = activeProject;
  mediaListRef.current = mediaList;
  selectedFrameIdRef.current = selectedFrameId;
  selectedTextIdRef.current = selectedTextId;
  isCroppingRef.current = isCropping;
  onToggleShortcutsRef.current = options?.onToggleShortcuts;

  const mediaMap = useMemo(() => {
    const map: Record<string, MediaAsset> = {};
    for (const item of mediaList) {
      map[item.id] = item;
    }
    return map;
  }, [mediaList]);

  const mediaMapRef = useRef<Record<string, MediaAsset>>({});
  mediaMapRef.current = mediaMap;

  const customTemplates = useMemo(
    () => allTemplates.filter((t) => Boolean(t.isCustom)),
    [allTemplates],
  );
  const customTemplatesRef = useRef<CarouselTemplate[]>([]);
  customTemplatesRef.current = customTemplates;

  // Derive palette key from placed media (falling back to uploaded tray)
  const paletteAssetIdsKey = useMemo(() => {
    const placedIds = activeProject
      ? Array.from(
          new Set(
            activeProject.frames
              .map((f) => f.mediaId)
              .filter((id): id is string => Boolean(id) && Boolean(mediaMap[id!])),
          ),
        ).sort()
      : [];
    const sourceIds =
      placedIds.length > 0 ? placedIds : mediaList.slice(0, 6).map((item) => item.id).sort();
    return sourceIds.join('|');
  }, [activeProject, mediaList, mediaMap]);

  useEffect(() => {
    if (!paletteAssetIdsKey) {
      setPhotoPalette(EMPTY_PALETTE);
      return;
    }
    let cancelled = false;
    const assets = paletteAssetIdsKey
      .split('|')
      .map((id) => mediaMapRef.current[id])
      .filter((item): item is MediaAsset => Boolean(item));

    void extractPaletteFromAssets(assets).then((palette) => {
      if (!cancelled) setPhotoPalette(palette);
    });
    return () => {
      cancelled = true;
    };
  }, [paletteAssetIdsKey]);

  const dismissUploadBanner = useCallback(() => {
    if (bannerTimerRef.current !== null) {
      window.clearTimeout(bannerTimerRef.current);
      bannerTimerRef.current = null;
    }
    setUploadBanner(null);
  }, []);

  const showUploadBanner = useCallback((count: number) => {
    if (count <= 0) return;
    if (bannerTimerRef.current !== null) {
      window.clearTimeout(bannerTimerRef.current);
    }
    setUploadBanner({
      count,
      message: `Added ${count} ${count === 1 ? 'photo' : 'photos'}`,
    });
    bannerTimerRef.current = window.setTimeout(() => {
      bannerTimerRef.current = null;
      setUploadBanner(null);
    }, 8000);
  }, []);

  const resetHistory = useCallback(() => {
    pastRef.current = [];
    futureRef.current = [];
    setHistoryVersion((v) => v + 1);
  }, []);

  const pushSnapshot = useCallback((project: Project) => {
    const key = snapshotKey(project);
    const prev = pastRef.current[pastRef.current.length - 1];
    if (prev && snapshotKey(prev) === key) {
      return;
    }
    pastRef.current = [...pastRef.current.slice(-(MAX_HISTORY - 1)), cloneProject(project)];
    futureRef.current = [];
    setHistoryVersion((v) => v + 1);
  }, []);

  const flushSave = useCallback(async (projectToSave?: Project) => {
    if (saveTimerRef.current !== null) {
      window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }

    const target = projectToSave ?? pendingSaveRef.current;
    if (!target) return;

    if (inFlightSaveRef.current) {
      pendingSaveRef.current = target;
      dirtyDuringSaveRef.current = true;
      return;
    }

    pendingSaveRef.current = null;
    inFlightSaveRef.current = true;
    setSaveStatus('saving');

    try {
      const saved = await api.updateProject(target);
      setProjects((prev) => {
        const exists = prev.some((p) => p.id === saved.id);
        const updated = exists ? prev.map((p) => (p.id === saved.id ? saved : p)) : [saved, ...prev];
        return [...updated].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
      });
      if (dirtyDuringSaveRef.current && pendingSaveRef.current) {
        dirtyDuringSaveRef.current = false;
        inFlightSaveRef.current = false;
        await flushSave(pendingSaveRef.current);
        return;
      }
      setSaveStatus('saved');
    } catch (err) {
      console.error('Failed to auto-save project:', err);
      setSaveStatus('error');
    } finally {
      inFlightSaveRef.current = false;
    }
  }, []);

  const scheduleSave = useCallback(
    (project: Project) => {
      pendingSaveRef.current = project;
      setSaveStatus('saving');
      if (saveTimerRef.current !== null) {
        window.clearTimeout(saveTimerRef.current);
      }
      saveTimerRef.current = window.setTimeout(() => {
        saveTimerRef.current = null;
        void flushSave();
      }, AUTOSAVE_DELAY_MS);
    },
    [flushSave],
  );

  const applyProjectUpdate = useCallback(
    (updater: (current: Project) => Project, recordHistory = true) => {
      const current = activeProjectRef.current;
      if (!current) return;

      const updated = updater(cloneProject(current));
      if (
        snapshotKey(updated) === snapshotKey(current) &&
        updated.name === current.name &&
        (updated.caption ?? '') === (current.caption ?? '')
      ) {
        return;
      }

      if (recordHistory) {
        pushSnapshot(current);
      }

      const withTimestamp: Project = {
        ...updated,
        updatedAt: new Date().toISOString(),
      };

      activeProjectRef.current = withTimestamp;
      setActiveProject(withTimestamp);
      setProjects((prev) => prev.map((p) => (p.id === withTimestamp.id ? withTimestamp : p)));
      scheduleSave(withTimestamp);
    },
    [pushSnapshot, scheduleSave],
  );

  const commitHistory = useCallback(() => {
    const current = activeProjectRef.current;
    if (!current) return;
    pushSnapshot(current);
  }, [pushSnapshot]);

  const selectFrame = useCallback((id: string | null) => {
    if (id !== null) {
      setSelectedTextId(null);
    }
    setSelectedFrameId((prev) => {
      if (prev !== id) {
        setIsCropping(false);
      }
      return id;
    });
  }, []);

  const selectText = useCallback((id: string | null) => {
    if (id !== null) {
      setSelectedFrameId(null);
      setIsCropping(false);
    }
    setSelectedTextId(id);
  }, []);

  const undo = useCallback(() => {
    const current = activeProjectRef.current;
    if (!current || pastRef.current.length === 0) return;

    const previous = pastRef.current[pastRef.current.length - 1];
    pastRef.current = pastRef.current.slice(0, -1);
    futureRef.current = [cloneProject(current), ...futureRef.current.slice(0, MAX_HISTORY - 1)];

    const restored: Project = {
      ...cloneProject(previous),
      id: current.id,
      name: current.name,
      caption: current.caption,
      createdAt: current.createdAt,
      updatedAt: new Date().toISOString(),
    };

    activeProjectRef.current = restored;
    setActiveProject(restored);
    setProjects((prev) => prev.map((p) => (p.id === restored.id ? restored : p)));
    if (
      selectedFrameIdRef.current &&
      !restored.frames.some((f) => f.id === selectedFrameIdRef.current)
    ) {
      setSelectedFrameId(null);
      setIsCropping(false);
    }
    if (
      selectedTextIdRef.current &&
      !(restored.textOverlays ?? []).some((t) => t.id === selectedTextIdRef.current)
    ) {
      setSelectedTextId(null);
    }
    setHistoryVersion((v) => v + 1);
    scheduleSave(restored);
  }, [scheduleSave]);

  const redo = useCallback(() => {
    const current = activeProjectRef.current;
    if (!current || futureRef.current.length === 0) return;

    const next = futureRef.current[0];
    futureRef.current = futureRef.current.slice(1);
    pastRef.current = [...pastRef.current.slice(-(MAX_HISTORY - 1)), cloneProject(current)];

    const restored: Project = {
      ...cloneProject(next),
      id: current.id,
      name: current.name,
      caption: current.caption,
      createdAt: current.createdAt,
      updatedAt: new Date().toISOString(),
    };

    activeProjectRef.current = restored;
    setActiveProject(restored);
    setProjects((prev) => prev.map((p) => (p.id === restored.id ? restored : p)));
    if (
      selectedFrameIdRef.current &&
      !restored.frames.some((f) => f.id === selectedFrameIdRef.current)
    ) {
      setSelectedFrameId(null);
      setIsCropping(false);
    }
    if (
      selectedTextIdRef.current &&
      !(restored.textOverlays ?? []).some((t) => t.id === selectedTextIdRef.current)
    ) {
      setSelectedTextId(null);
    }
    setHistoryVersion((v) => v + 1);
    scheduleSave(restored);
  }, [scheduleSave]);

  // Initial data load
  useEffect(() => {
    let cancelled = false;

    async function bootstrap() {
      setIsLoading(true);
      setLoadError(null);
      try {
        const [loadedProjects, loadedMedia, loadedTemplates] = await Promise.all([
          api.listProjects(),
          api.listMedia(),
          api.listTemplates().catch(() => TEMPLATES),
        ]);
        if (cancelled) return;

        setMediaList(loadedMedia);
        setAllTemplates(loadedTemplates.length > 0 ? loadedTemplates : TEMPLATES);

        if (loadedProjects.length === 0) {
          const created = await api.createProject({
            name: 'Untitled Carousel',
            templateId: 'seamless-panorama',
            aspectRatio: '4:5',
          });
          if (cancelled) return;
          setProjects([created]);
          setActiveProject(created);
          activeProjectRef.current = created;
        } else {
          setProjects(loadedProjects);
          setActiveProject(loadedProjects[0]);
          activeProjectRef.current = loadedProjects[0];
        }
        resetHistory();
        setSaveStatus('saved');
      } catch (err) {
        if (cancelled) return;
        setLoadError(err instanceof Error ? err.message : 'Failed to load studio workspace.');
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    }

    void bootstrap();

    return () => {
      cancelled = true;
      if (saveTimerRef.current !== null) {
        window.clearTimeout(saveTimerRef.current);
      }
      if (bannerTimerRef.current !== null) {
        window.clearTimeout(bannerTimerRef.current);
      }
    };
  }, [resetHistory]);

  const deleteFrame = useCallback(
    (id: string) => {
      applyProjectUpdate((project) => ({
        ...project,
        frames: project.frames.filter((frame) => frame.id !== id),
      }));
      if (selectedFrameIdRef.current === id) {
        setSelectedFrameId(null);
        setIsCropping(false);
      }
    },
    [applyProjectUpdate],
  );

  const deleteTextOverlay = useCallback(
    (id: string) => {
      applyProjectUpdate((project) => ({
        ...project,
        textOverlays: (project.textOverlays ?? []).filter((t) => t.id !== id),
      }));
      if (selectedTextIdRef.current === id) {
        setSelectedTextId(null);
      }
    },
    [applyProjectUpdate],
  );

  const duplicateFrame = useCallback(
    (id: string) => {
      const current = activeProjectRef.current;
      if (!current) return;
      const source = current.frames.find((f) => f.id === id);
      if (!source) return;

      const maxZ = current.frames.reduce((max, f) => Math.max(max, f.zIndex), 0);
      const newId = createId('frame');
      const offsetX = Math.min(0.04, Math.max(0, current.slideCount - (source.x + source.width)));
      const offsetY = Math.min(0.04, Math.max(0, 1 - (source.y + source.height)));

      const cloned: CanvasFrame = {
        ...source,
        id: newId,
        slotId: undefined,
        locked: false,
        x: roundCoord(source.x + (offsetX > 0.005 ? offsetX : -0.04)),
        y: roundCoord(source.y + (offsetY > 0.005 ? offsetY : -0.04)),
        zIndex: maxZ + 1,
        crop: { ...source.crop },
        ...(source.video ? { video: { ...source.video } } : {}),
        ...(source.adjustments ? { adjustments: { ...source.adjustments } } : {}),
      };

      applyProjectUpdate((project) =>
        syncProjectMediaIds({
          ...project,
          frames: [...project.frames, cloned],
        }),
      );
      setSelectedTextId(null);
      setSelectedFrameId(newId);
      setIsCropping(false);
    },
    [applyProjectUpdate],
  );

  const duplicateTextOverlay = useCallback(
    (id: string) => {
      const current = activeProjectRef.current;
      if (!current) return;
      const source = (current.textOverlays ?? []).find((t) => t.id === id);
      if (!source) return;

      const maxZ = Math.max(
        current.frames.reduce((m, f) => Math.max(m, f.zIndex), 0),
        (current.textOverlays ?? []).reduce((m, t) => Math.max(m, t.zIndex), 0),
      );
      const newId = createId('text');
      const cloned: TextOverlay = {
        ...source,
        id: newId,
        x: roundCoord(Math.min(current.slideCount - 0.1, source.x + 0.03)),
        y: roundCoord(Math.min(0.9, source.y + 0.03)),
        zIndex: maxZ + 1,
      };

      applyProjectUpdate((project) => ({
        ...project,
        textOverlays: [...(project.textOverlays ?? []), cloned],
      }));
      setSelectedFrameId(null);
      setIsCropping(false);
      setSelectedTextId(newId);
    },
    [applyProjectUpdate],
  );

  // Media upload
  const uploadMediaFiles = useCallback(
    async (files: File[]) => {
      if (files.length === 0) return [];
      setIsUploading(true);
      setUploadError(null);

      try {
        const uploaded = await api.uploadMedia(files);
        if (uploaded.length > 0) {
          setMediaList((prev) => [...uploaded, ...prev]);
          const uploadedIds = uploaded.map((m) => m.id);
          applyProjectUpdate(
            (project) => ({
              ...project,
              mediaIds: Array.from(new Set([...uploadedIds, ...project.mediaIds])),
            }),
            false,
          );
          showUploadBanner(uploaded.length);
        }
        return uploaded;
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Upload failed. Please try again.';
        setUploadError(message);
        return [];
      } finally {
        setIsUploading(false);
      }
    },
    [applyProjectUpdate, showUploadBanner],
  );

  // Global clipboard paste handler for images
  useEffect(() => {
    const onPaste = (event: ClipboardEvent) => {
      if (document.querySelector('dialog[open]')) return;
      if (isEditableElement(event.target)) return;

      const items = event.clipboardData?.items;
      if (!items || items.length === 0) return;

      const files: File[] = [];
      for (const item of Array.from(items)) {
        if (item.kind === 'file' && item.type.startsWith('image/')) {
          const blob = item.getAsFile();
          if (blob) {
            const ext = item.type.split('/')[1]?.replace('jpeg', 'jpg') || 'png';
            const named =
              blob.name && blob.name !== 'image.png'
                ? blob
                : new File([blob], `pasted-${Date.now()}-${files.length + 1}.${ext}`, {
                    type: blob.type,
                  });
            files.push(named);
          }
        }
      }

      if (files.length > 0) {
        event.preventDefault();
        void uploadMediaFiles(files);
      }
    };

    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [uploadMediaFiles]);

  // Global keyboard shortcuts (respecting frame.locked)
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (document.querySelector('dialog[open]')) return;
      if (isEditableElement(event.target)) return;

      const mod = event.metaKey || event.ctrlKey;
      const key = event.key.toLowerCase();

      if (event.key === '?' && !mod) {
        event.preventDefault();
        onToggleShortcutsRef.current?.();
        return;
      }

      if (mod && key === 'z') {
        event.preventDefault();
        if (event.shiftKey) redo();
        else undo();
        return;
      }

      if (mod && key === 'd') {
        if (selectedFrameIdRef.current) {
          event.preventDefault();
          duplicateFrame(selectedFrameIdRef.current);
          return;
        }
        if (selectedTextIdRef.current) {
          event.preventDefault();
          duplicateTextOverlay(selectedTextIdRef.current);
          return;
        }
      }

      if ((event.key === 'Delete' || event.key === 'Backspace') && !isCroppingRef.current) {
        if (selectedFrameIdRef.current) {
          const frame = activeProjectRef.current?.frames.find(
            (f) => f.id === selectedFrameIdRef.current,
          );
          if (frame?.locked) return;
          event.preventDefault();
          deleteFrame(selectedFrameIdRef.current);
          return;
        }
        if (selectedTextIdRef.current) {
          event.preventDefault();
          deleteTextOverlay(selectedTextIdRef.current);
          return;
        }
      }

      if (event.key === ' ' && !mod && selectedFrameIdRef.current && !isCroppingRef.current) {
        const current = activeProjectRef.current;
        const frame = current?.frames.find((f) => f.id === selectedFrameIdRef.current);
        const asset = frame?.mediaId ? mediaMapRef.current[frame.mediaId] : undefined;
        if (frame && asset?.type === 'video') {
          event.preventDefault();
          window.dispatchEvent(
            new CustomEvent('seamless:video-preview', {
              detail: { frameId: frame.id, action: 'toggle-play' },
            }),
          );
          return;
        }
      }

      if (
        !mod &&
        !isCroppingRef.current &&
        (event.key === 'ArrowLeft' ||
          event.key === 'ArrowRight' ||
          event.key === 'ArrowUp' ||
          event.key === 'ArrowDown')
      ) {
        const frameId = selectedFrameIdRef.current;
        const textId = selectedTextIdRef.current;
        if (!frameId && !textId) return;

        if (frameId) {
          const frame = activeProjectRef.current?.frames.find((f) => f.id === frameId);
          if (frame?.locked) return;
        }

        event.preventDefault();
        const step = (event.shiftKey ? 10 : 1) / 1080;
        const dx = event.key === 'ArrowLeft' ? -step : event.key === 'ArrowRight' ? step : 0;
        const dy = event.key === 'ArrowUp' ? -step : event.key === 'ArrowDown' ? step : 0;

        applyProjectUpdate((project) => {
          if (frameId) {
            return {
              ...project,
              frames: project.frames.map((f) =>
                f.id === frameId ? { ...f, x: roundCoord(f.x + dx), y: roundCoord(f.y + dy) } : f,
              ),
            };
          }
          return {
            ...project,
            textOverlays: (project.textOverlays ?? []).map((t) =>
              t.id === textId ? { ...t, x: roundCoord(t.x + dx), y: roundCoord(t.y + dy) } : t,
            ),
          };
        }, true);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    applyProjectUpdate,
    deleteFrame,
    deleteTextOverlay,
    duplicateFrame,
    duplicateTextOverlay,
    redo,
    undo,
  ]);

  // Project CRUD
  const selectProject = useCallback(
    async (id: string) => {
      if (activeProjectRef.current?.id === id) return;
      if (pendingSaveRef.current) await flushSave();
      const existing = projects.find((p) => p.id === id);
      if (existing) {
        setActiveProject(existing);
        activeProjectRef.current = existing;
        setSelectedFrameId(null);
        setSelectedTextId(null);
        setIsCropping(false);
        resetHistory();
        setSaveStatus('saved');
        return;
      }
      const fetched = await api.getProject(id);
      setActiveProject(fetched);
      activeProjectRef.current = fetched;
      setSelectedFrameId(null);
      setSelectedTextId(null);
      setIsCropping(false);
      resetHistory();
      setSaveStatus('saved');
    },
    [flushSave, projects, resetHistory],
  );

  const createProject = useCallback(
    async (input?: CreateProjectInput) => {
      if (pendingSaveRef.current) await flushSave();
      const created = await api.createProject({
        name: input?.name ?? 'Untitled Carousel',
        aspectRatio: input?.aspectRatio ?? '4:5',
        templateId: input?.templateId ?? 'seamless-panorama',
        slideCount: input?.slideCount,
        backgroundColor: input?.backgroundColor,
      });
      setProjects((prev) => [created, ...prev]);
      setActiveProject(created);
      activeProjectRef.current = created;
      setSelectedFrameId(null);
      setSelectedTextId(null);
      setIsCropping(false);
      resetHistory();
      setSaveStatus('saved');
      return created;
    },
    [flushSave, resetHistory],
  );

  const renameProject = useCallback(
    async (id: string, name: string) => {
      const trimmed = name.trim();
      if (!trimmed) return;
      const target =
        projects.find((p) => p.id === id) ??
        (activeProjectRef.current?.id === id ? activeProjectRef.current : null);
      if (!target || target.name === trimmed) return;

      const next: Project = { ...target, name: trimmed, updatedAt: new Date().toISOString() };
      setProjects((prev) => prev.map((p) => (p.id === id ? next : p)));
      if (activeProjectRef.current?.id === id) {
        activeProjectRef.current = next;
        setActiveProject(next);
        scheduleSave(next);
      } else {
        try {
          await api.updateProject(next);
        } catch (err) {
          console.error('Failed to rename project:', err);
        }
      }
    },
    [projects, scheduleSave],
  );

  const duplicateProject = useCallback(
    async (id: string) => {
      if (pendingSaveRef.current) await flushSave();
      const copy = await api.duplicateProject(id);
      setProjects((prev) => [copy, ...prev]);
      setActiveProject(copy);
      activeProjectRef.current = copy;
      setSelectedFrameId(null);
      setSelectedTextId(null);
      setIsCropping(false);
      resetHistory();
      setSaveStatus('saved');
      return copy;
    },
    [flushSave, resetHistory],
  );

  const deleteProjectById = useCallback(
    async (id: string) => {
      await api.deleteProject(id);
      const remaining = projects.filter((p) => p.id !== id);
      if (remaining.length === 0) {
        const created = await api.createProject({
          name: 'Untitled Carousel',
          templateId: 'seamless-panorama',
          aspectRatio: '4:5',
        });
        setProjects([created]);
        setActiveProject(created);
        activeProjectRef.current = created;
        setSelectedFrameId(null);
        setSelectedTextId(null);
        setIsCropping(false);
        resetHistory();
        setSaveStatus('saved');
        return;
      }

      setProjects(remaining);
      if (activeProjectRef.current?.id === id) {
        setActiveProject(remaining[0]);
        activeProjectRef.current = remaining[0];
        setSelectedFrameId(null);
        setSelectedTextId(null);
        setIsCropping(false);
        resetHistory();
        setSaveStatus('saved');
      }
    },
    [projects, resetHistory],
  );

  // Custom templates
  const saveCustomTemplate = useCallback(
    async (name: string): Promise<CarouselTemplate | null> => {
      const current = activeProjectRef.current;
      const trimmed = name.trim();
      if (!current || !trimmed) return null;
      if (pendingSaveRef.current) await flushSave();
      const created = await api.createCustomTemplate({ projectId: current.id, name: trimmed });
      setAllTemplates((prev) => [...prev, created]);
      return created;
    },
    [flushSave],
  );

  const deleteCustomTemplate = useCallback(async (id: string) => {
    await api.deleteCustomTemplate(id);
    setAllTemplates((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const deleteMediaAsset = useCallback(
    async (id: string) => {
      try {
        await api.deleteMedia(id);
        setMediaList((prev) => prev.filter((item) => item.id !== id));
        applyProjectUpdate((project) => ({
          ...project,
          mediaIds: project.mediaIds.filter((mid) => mid !== id),
          frames: project.frames.map((frame) => {
            if (frame.mediaId !== id) return frame;
            const next: CanvasFrame = {
              ...frame,
              mediaId: null,
              crop: { ...DEFAULT_CROP },
            };
            delete next.video;
            return next;
          }),
        }));
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Failed to delete media.';
        setUploadError(message);
      }
    },
    [applyProjectUpdate],
  );

  // Canvas & background actions
  const updateAspectRatio = useCallback(
    (aspectRatio: AspectRatio) => {
      applyProjectUpdate((project) => ({ ...project, aspectRatio }));
    },
    [applyProjectUpdate],
  );

  const updateSlideCount = useCallback(
    (nextCount: number) => {
      const clamped = Math.max(1, Math.min(10, Math.round(nextCount)));
      applyProjectUpdate((project) => ({ ...project, slideCount: clamped }));
    },
    [applyProjectUpdate],
  );

  const updateBackground = useCallback(
    (backgroundColor: string) => {
      applyProjectUpdate((project) => ({
        ...project,
        backgroundColor,
        backgroundGradient: null,
      }));
    },
    [applyProjectUpdate],
  );

  const updateBackgroundGradient = useCallback(
    (gradient: BackgroundGradient | null) => {
      applyProjectUpdate((project) => ({
        ...project,
        backgroundGradient: gradient ? { ...gradient } : null,
      }));
    },
    [applyProjectUpdate],
  );

  const toggleBackgroundGrain = useCallback(() => {
    applyProjectUpdate((project) => ({
      ...project,
      backgroundGrain: !project.backgroundGrain,
    }));
  }, [applyProjectUpdate]);

  const updateCaption = useCallback(
    (caption: string) => {
      const clamped = caption.slice(0, 2200);
      applyProjectUpdate((project) => ({ ...project, caption: clamped }), false);
    },
    [applyProjectUpdate],
  );

  const switchTemplate = useCallback(
    (templateOrId: string | CarouselTemplate) => {
      const template =
        typeof templateOrId === 'string'
          ? customTemplatesRef.current.find((t) => t.id === templateOrId) ??
            TEMPLATES.find((t) => t.id === templateOrId)
          : templateOrId;
      if (!template) return;

      applyProjectUpdate((project) => {
        const nextSlideCount = Math.max(1, Math.min(10, Math.round(template.defaultSlideCount)));
        const placedIds = new Set<string>();
        for (const frame of project.frames) {
          if (frame.mediaId) placedIds.add(frame.mediaId);
        }
        const allMediaIds = mediaListRef.current.map((item) => item.id);
        const autoFillIds = template.isSmart
          ? allMediaIds.filter((id) => !placedIds.has(id))
          : placedIds.size === 0
            ? allMediaIds
            : undefined;

        const frames = buildFramesForTemplate(
          template.id,
          nextSlideCount,
          project.frames,
          mediaMapRef.current,
          {
            customTemplates: customTemplatesRef.current,
            templateOverride: template,
            autoFillIds,
          },
        );
        return syncProjectMediaIds({
          ...project,
          templateId: template.id,
          slideCount: nextSlideCount,
          aspectRatio: template.defaultAspectRatio ?? project.aspectRatio,
          backgroundColor: template.backgroundColor,
          backgroundGradient: template.backgroundGradient
            ? { ...template.backgroundGradient }
            : null,
          backgroundGrain: Boolean(template.backgroundGrain),
          frames,
        });
      });
      setSelectedFrameId(null);
      setSelectedTextId(null);
      setIsCropping(false);
    },
    [applyProjectUpdate],
  );

  const applySmartFitNow = useCallback(() => {
    const current = activeProjectRef.current;
    const count = mediaListRef.current.length;
    if (!current || count === 0) {
      dismissUploadBanner();
      return;
    }
    const [smartSeamless] = generateSmartTemplates(count, current.aspectRatio);
    if (smartSeamless) {
      switchTemplate(smartSeamless);
    }
    dismissUploadBanner();
  }, [dismissUploadBanner, switchTemplate]);

  const autoFill = useCallback(() => {
    const orderedIds = mediaListRef.current.map((item) => item.id);
    if (orderedIds.length === 0) return;

    applyProjectUpdate((project) => {
      const nextFrames = autoFillProjectFrames(project.frames, orderedIds, mediaMapRef.current);
      return syncProjectMediaIds({ ...project, frames: nextFrames });
    });
  }, [applyProjectUpdate]);

  const shuffleMediaAcrossFrames = useCallback(() => {
    const current = activeProjectRef.current;
    if (!current || current.frames.length === 0) return;

    const placedIds = current.frames
      .map((f) => f.mediaId)
      .filter((id): id is string => Boolean(id));
    const pool = placedIds.length >= 2 ? [...placedIds] : mediaListRef.current.map((m) => m.id);
    if (pool.length === 0) return;

    const shuffled = [...pool];
    for (let i = shuffled.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }
    if (shuffled.length >= 2 && shuffled.every((id, i) => id === pool[i])) {
      [shuffled[0], shuffled[1]] = [shuffled[1], shuffled[0]];
    }

    applyProjectUpdate((project) => {
      const targetFrames =
        placedIds.length >= 2
          ? project.frames
              .map((f, idx) => ({ f, idx }))
              .filter(({ f }) => f.mediaId !== null)
          : project.frames
              .map((f, idx) => ({ f, idx }))
              .sort((a, b) => readingOrder(a.f, b.f));

      const nextFrames = project.frames.map((f) => ({
        ...f,
        crop: { ...f.crop },
        ...(f.video ? { video: { ...f.video } } : {}),
        ...(f.adjustments ? { adjustments: { ...f.adjustments } } : {}),
      }));

      targetFrames.forEach(({ idx }, cursor) => {
        if (cursor >= shuffled.length) return;
        const mediaId = shuffled[cursor];
        const asset = mediaMapRef.current[mediaId];
        const target = nextFrames[idx];
        target.mediaId = mediaId;
        target.crop = { ...DEFAULT_CROP };
        if (asset?.type === 'video') target.video = defaultVideoSettings(asset.duration);
        else delete target.video;
      });

      return syncProjectMediaIds({ ...project, frames: nextFrames });
    });
  }, [applyProjectUpdate]);

  const updateFrame = useCallback(
    (id: string, patch: Partial<CanvasFrame>, recordHistory = false) => {
      applyProjectUpdate(
        (project) => {
          const nextFrames = project.frames.map((frame) => {
            if (frame.id !== id) return frame;
            return {
              ...frame,
              ...patch,
              crop: patch.crop ? { ...patch.crop } : { ...frame.crop },
              adjustments:
                'adjustments' in patch
                  ? patch.adjustments
                    ? { ...patch.adjustments }
                    : undefined
                  : frame.adjustments
                    ? { ...frame.adjustments }
                    : undefined,
              video:
                'video' in patch
                  ? patch.video
                    ? { ...patch.video }
                    : undefined
                  : frame.video
                    ? { ...frame.video }
                    : undefined,
            };
          });
          return syncProjectMediaIds({ ...project, frames: nextFrames });
        },
        recordHistory,
      );
    },
    [applyProjectUpdate],
  );

  const alignFrame = useCallback(
    (id: string, mode: FrameAlignMode) => {
      applyProjectUpdate((project) => ({
        ...project,
        frames: project.frames.map((frame) => {
          if (frame.id !== id) return frame;
          const centerX = frame.x + frame.width / 2;
          const s = Math.max(0, Math.min(project.slideCount - 1, Math.floor(centerX)));

          if (mode === 'center-x') {
            return { ...frame, x: roundCoord(s + (1 - frame.width) / 2) };
          }
          if (mode === 'center-y') {
            return { ...frame, y: roundCoord((1 - frame.height) / 2) };
          }
          if (mode === 'fill-slide') {
            return { ...frame, x: s, y: 0, width: 1, height: 1, rotation: 0 };
          }
          // span-seam
          if (project.slideCount > 1) {
            const seam = Math.max(1, Math.min(project.slideCount - 1, Math.round(centerX)));
            return { ...frame, x: roundCoord(seam - frame.width / 2) };
          }
          return { ...frame, x: roundCoord((1 - frame.width) / 2) };
        }),
      }));
    },
    [applyProjectUpdate],
  );

  const fitFrameToMedia = useCallback(
    (id: string) => {
      applyProjectUpdate((project) => {
        const slideDims = ASPECT_DIMENSIONS[project.aspectRatio];
        const slideAspect = slideDims.width / slideDims.height;

        return {
          ...project,
          frames: project.frames.map((frame) => {
            if (frame.id !== id || !frame.mediaId) return frame;
            const asset = mediaMapRef.current[frame.mediaId];
            if (!asset || asset.width <= 0 || asset.height <= 0) return frame;

            const mediaAspect = asset.width / asset.height;
            const normAspect = mediaAspect / slideAspect;
            const centerX = frame.x + frame.width / 2;
            const centerY = frame.y + frame.height / 2;

            let nextW = frame.width;
            let nextH = nextW / normAspect;
            if (nextH > 0.96) {
              nextH = 0.96;
              nextW = nextH * normAspect;
            }
            if (nextW < 0.08) {
              nextW = 0.08;
              nextH = Math.min(0.96, nextW / normAspect);
            }

            return {
              ...frame,
              x: roundCoord(centerX - nextW / 2),
              y: roundCoord(centerY - nextH / 2),
              width: roundCoord(nextW),
              height: roundCoord(nextH),
              crop: { ...DEFAULT_CROP },
            };
          }),
        };
      });
    },
    [applyProjectUpdate],
  );

  const applyFilterToAll = useCallback(
    (filter: FilterPreset, adjustments?: FrameAdjustments) => {
      applyProjectUpdate((project) => ({
        ...project,
        frames: project.frames.map((frame) =>
          frame.mediaId
            ? {
                ...frame,
                filter,
                adjustments: adjustments ? { ...adjustments } : undefined,
              }
            : frame,
        ),
      }));
    },
    [applyProjectUpdate],
  );

  const swapFrameMedia = useCallback(
    (sourceFrameId: string, targetFrameId: string) => {
      if (sourceFrameId === targetFrameId) return;
      applyProjectUpdate((project) => {
        const src = project.frames.find((f) => f.id === sourceFrameId);
        const dst = project.frames.find((f) => f.id === targetFrameId);
        if (!src || !dst) return project;

        return {
          ...project,
          frames: project.frames.map((frame) => {
            if (frame.id === sourceFrameId) {
              const swapped: CanvasFrame = {
                ...frame,
                mediaId: dst.mediaId,
                crop: { ...dst.crop },
                filter: dst.filter,
                flipX: dst.flipX,
                adjustments: dst.adjustments ? { ...dst.adjustments } : undefined,
              };
              if (dst.video) swapped.video = { ...dst.video };
              else delete swapped.video;
              return swapped;
            }
            if (frame.id === targetFrameId) {
              const swapped: CanvasFrame = {
                ...frame,
                mediaId: src.mediaId,
                crop: { ...src.crop },
                filter: src.filter,
                flipX: src.flipX,
                adjustments: src.adjustments ? { ...src.adjustments } : undefined,
              };
              if (src.video) swapped.video = { ...src.video };
              else delete swapped.video;
              return swapped;
            }
            return frame;
          }),
        };
      });
    },
    [applyProjectUpdate],
  );

  const addFreeformFrame = useCallback(
    (mediaId: string | null, x: number, y: number) => {
      const current = activeProjectRef.current;
      if (!current) return;

      const asset = mediaId ? mediaMapRef.current[mediaId] : undefined;
      const { width, height } = computeFreeformSize(asset, current.aspectRatio);
      const maxZ = current.frames.reduce((max, f) => Math.max(max, f.zIndex), 0);
      const clampedX = Math.max(
        -width * 0.25,
        Math.min(current.slideCount - width * 0.75, x - width / 2),
      );
      const clampedY = Math.max(-height * 0.25, Math.min(1 - height * 0.75, y - height / 2));

      const frameId = createId('frame');
      const newFrame: CanvasFrame = {
        id: frameId,
        mediaId,
        x: Math.round(clampedX * 1000) / 1000,
        y: Math.round(clampedY * 1000) / 1000,
        width,
        height,
        zIndex: maxZ + 1,
        borderRadius: 0,
        crop: { ...DEFAULT_CROP },
        ...(asset?.type === 'video' ? { video: defaultVideoSettings(asset.duration) } : {}),
      };

      applyProjectUpdate((project) =>
        syncProjectMediaIds({ ...project, frames: [...project.frames, newFrame] }),
      );
      setSelectedTextId(null);
      setSelectedFrameId(frameId);
      setIsCropping(false);
    },
    [applyProjectUpdate],
  );

  const addBlankFrame = useCallback(() => {
    const current = activeProjectRef.current;
    if (!current) return;
    addFreeformFrame(null, Math.min(current.slideCount - 0.5, 0.5), 0.5);
  }, [addFreeformFrame]);

  const dropMediaOnFrame = useCallback(
    (frameId: string, mediaId: string) => {
      const asset = mediaMapRef.current[mediaId];
      applyProjectUpdate((project) => {
        const nextFrames = project.frames.map((frame) => {
          if (frame.id !== frameId) return frame;
          const updated: CanvasFrame = {
            ...frame,
            mediaId,
            crop: { ...DEFAULT_CROP },
          };
          if (asset?.type === 'video') updated.video = defaultVideoSettings(asset.duration);
          else delete updated.video;
          return updated;
        });
        return syncProjectMediaIds({ ...project, frames: nextFrames });
      });
      setSelectedTextId(null);
      setSelectedFrameId(frameId);
      setIsCropping(false);
    },
    [applyProjectUpdate],
  );

  const placeMediaFromTray = useCallback(
    (mediaId: string) => {
      const current = activeProjectRef.current;
      if (!current) return;

      const selectedId = selectedFrameIdRef.current;
      const selectedFrame = selectedId
        ? current.frames.find((f) => f.id === selectedId)
        : undefined;

      if (selectedFrame && selectedFrame.mediaId === null) {
        dropMediaOnFrame(selectedFrame.id, mediaId);
        return;
      }

      const emptyFrame = [...current.frames]
        .sort(readingOrder)
        .find((frame) => frame.mediaId === null);
      if (emptyFrame) {
        dropMediaOnFrame(emptyFrame.id, mediaId);
        return;
      }

      if (selectedFrame) {
        dropMediaOnFrame(selectedFrame.id, mediaId);
        return;
      }

      const targetX = Math.min(current.slideCount - 0.4, Math.max(0.5, current.slideCount / 2));
      addFreeformFrame(mediaId, targetX, 0.5);
    },
    [addFreeformFrame, dropMediaOnFrame],
  );

  const dropExternalFilesOnCanvas = useCallback(
    async (files: File[], targetFrameId: string | null, x: number, y: number) => {
      if (files.length === 0) return;
      const uploaded = await uploadMediaFiles(files);
      if (uploaded.length === 0) return;

      let lastPlacedFrameId: string | null = null;

      applyProjectUpdate((project) => {
        const nextFrames = project.frames.map((frame) => ({
          ...frame,
          crop: { ...frame.crop },
          ...(frame.video ? { video: { ...frame.video } } : {}),
          ...(frame.adjustments ? { adjustments: { ...frame.adjustments } } : {}),
        }));
        let maxZ = nextFrames.reduce((max, f) => Math.max(max, f.zIndex), 0);
        let cursor = 0;

        if (targetFrameId) {
          const targetIdx = nextFrames.findIndex((f) => f.id === targetFrameId);
          if (targetIdx !== -1 && cursor < uploaded.length) {
            const asset = uploaded[cursor++];
            const target = nextFrames[targetIdx];
            target.mediaId = asset.id;
            target.crop = { ...DEFAULT_CROP };
            if (asset.type === 'video') target.video = defaultVideoSettings(asset.duration);
            else delete target.video;
            lastPlacedFrameId = target.id;
          }

          // Fill any remaining empty slots in reading order for extra dropped files
          if (cursor < uploaded.length) {
            const emptyIndices = nextFrames
              .map((frame, index) => ({ frame, index }))
              .filter(({ frame }) => frame.mediaId === null)
              .sort((a, b) => readingOrder(a.frame, b.frame))
              .map(({ index }) => index);

            for (const idx of emptyIndices) {
              if (cursor >= uploaded.length) break;
              const asset = uploaded[cursor++];
              const slot = nextFrames[idx];
              slot.mediaId = asset.id;
              slot.crop = { ...DEFAULT_CROP };
              if (asset.type === 'video') slot.video = defaultVideoSettings(asset.duration);
              else delete slot.video;
              lastPlacedFrameId = slot.id;
            }
          }
        }

        // Create staggered freeform frames for remaining uploaded files
        let stagger = 0;
        while (cursor < uploaded.length) {
          const asset = uploaded[cursor++];
          const { width, height } = computeFreeformSize(asset, project.aspectRatio);
          const offset = stagger * 0.06;
          stagger += 1;
          const clampedX = Math.max(
            -width * 0.25,
            Math.min(project.slideCount - width * 0.75, x + offset - width / 2),
          );
          const clampedY = Math.max(
            -height * 0.25,
            Math.min(1 - height * 0.75, y + offset - height / 2),
          );
          const newId = createId('frame');
          nextFrames.push({
            id: newId,
            mediaId: asset.id,
            x: Math.round(clampedX * 1000) / 1000,
            y: Math.round(clampedY * 1000) / 1000,
            width,
            height,
            zIndex: ++maxZ,
            borderRadius: 0,
            crop: { ...DEFAULT_CROP },
            ...(asset.type === 'video' ? { video: defaultVideoSettings(asset.duration) } : {}),
          });
          lastPlacedFrameId = newId;
        }

        return syncProjectMediaIds({ ...project, frames: nextFrames });
      });

      if (lastPlacedFrameId) {
        setSelectedTextId(null);
        setSelectedFrameId(lastPlacedFrameId);
        setIsCropping(false);
      }
      // If files were placed directly on canvas, dismiss the redundant tray banner
      dismissUploadBanner();
    },
    [applyProjectUpdate, dismissUploadBanner, uploadMediaFiles],
  );

  const clearFrameMedia = useCallback(
    (id: string) => {
      applyProjectUpdate((project) => ({
        ...project,
        frames: project.frames.map((frame) => {
          if (frame.id !== id) return frame;
          const next: CanvasFrame = { ...frame, mediaId: null, crop: { ...DEFAULT_CROP } };
          delete next.video;
          return next;
        }),
      }));
      setIsCropping(false);
    },
    [applyProjectUpdate],
  );

  const reorderFrame = useCallback(
    (id: string, direction: 'forward' | 'backward') => {
      applyProjectUpdate((project) => {
        const sorted = [...project.frames].sort((a, b) => a.zIndex - b.zIndex);
        const index = sorted.findIndex((f) => f.id === id);
        if (index === -1) return project;
        const swapIndex = direction === 'forward' ? index + 1 : index - 1;
        if (swapIndex < 0 || swapIndex >= sorted.length) return project;

        const temp = sorted[index];
        sorted[index] = sorted[swapIndex];
        sorted[swapIndex] = temp;

        const zById = new Map<string, number>();
        sorted.forEach((frame, idx) => zById.set(frame.id, idx + 1));

        return {
          ...project,
          frames: project.frames.map((frame) => ({
            ...frame,
            zIndex: zById.get(frame.id) ?? frame.zIndex,
          })),
        };
      });
    },
    [applyProjectUpdate],
  );

  // Text overlay actions
  const addTextOverlay = useCallback(() => {
    const current = activeProjectRef.current;
    if (!current) return;

    const bgHex = current.backgroundGradient?.from ?? current.backgroundColor;
    const textColor = isLightHex(bgHex) ? '#111114' : '#ffffff';
    const maxZ = Math.max(
      current.frames.reduce((m, f) => Math.max(m, f.zIndex), 0),
      (current.textOverlays ?? []).reduce((m, t) => Math.max(m, t.zIndex), 0),
    );
    const id = createId('text');
    const newOverlay: TextOverlay = {
      id,
      text: 'Double-click to edit',
      x: 0.14,
      y: 0.42,
      width: 0.72,
      fontFamily: 'sans',
      fontSize: 64,
      fontWeight: 'bold',
      color: textColor,
      align: 'center',
      backgroundColor: null,
      rotation: 0,
      zIndex: maxZ + 1,
    };

    applyProjectUpdate((project) => ({
      ...project,
      textOverlays: [...(project.textOverlays ?? []), newOverlay],
    }));
    setSelectedFrameId(null);
    setIsCropping(false);
    setSelectedTextId(id);
  }, [applyProjectUpdate]);

  const updateTextOverlay = useCallback(
    (id: string, patch: Partial<TextOverlay>, recordHistory = false) => {
      applyProjectUpdate(
        (project) => ({
          ...project,
          textOverlays: (project.textOverlays ?? []).map((overlay) =>
            overlay.id === id ? { ...overlay, ...patch } : overlay,
          ),
        }),
        recordHistory,
      );
    },
    [applyProjectUpdate],
  );

  // Slide management actions
  const insertSlide = useCallback(
    (afterIndex: number) => {
      applyProjectUpdate((project) => {
        if (project.slideCount >= 10) return project;
        const splitX = afterIndex + 1;
        return {
          ...project,
          slideCount: project.slideCount + 1,
          frames: project.frames.map((frame) => {
            const center = frame.x + frame.width / 2;
            return center >= splitX ? { ...frame, x: roundCoord(frame.x + 1) } : frame;
          }),
          textOverlays: (project.textOverlays ?? []).map((overlay) => {
            const center = overlay.x + overlay.width / 2;
            return center >= splitX ? { ...overlay, x: roundCoord(overlay.x + 1) } : overlay;
          }),
        };
      });
    },
    [applyProjectUpdate],
  );

  const duplicateSlide = useCallback(
    (slideIndex: number) => {
      applyProjectUpdate((project) => {
        if (project.slideCount >= 10) return project;
        const targetStart = slideIndex;
        const targetEnd = slideIndex + 1;

        const shiftedFrames = project.frames.map((frame) => {
          const center = frame.x + frame.width / 2;
          return center >= targetEnd ? { ...frame, x: roundCoord(frame.x + 1) } : frame;
        });
        const clonedFrames = project.frames
          .filter((frame) => {
            const center = frame.x + frame.width / 2;
            return center >= targetStart && center < targetEnd;
          })
          .map((frame) => ({
            ...frame,
            id: createId('frame'),
            slotId: undefined,
            locked: false,
            x: roundCoord(frame.x + 1),
            crop: { ...frame.crop },
            ...(frame.video ? { video: { ...frame.video } } : {}),
            ...(frame.adjustments ? { adjustments: { ...frame.adjustments } } : {}),
          }));

        const overlays = project.textOverlays ?? [];
        const shiftedOverlays = overlays.map((overlay) => {
          const center = overlay.x + overlay.width / 2;
          return center >= targetEnd ? { ...overlay, x: roundCoord(overlay.x + 1) } : overlay;
        });
        const clonedOverlays = overlays
          .filter((overlay) => {
            const center = overlay.x + overlay.width / 2;
            return center >= targetStart && center < targetEnd;
          })
          .map((overlay) => ({
            ...overlay,
            id: createId('text'),
            x: roundCoord(overlay.x + 1),
          }));

        return syncProjectMediaIds({
          ...project,
          slideCount: project.slideCount + 1,
          frames: [...shiftedFrames, ...clonedFrames],
          textOverlays: [...shiftedOverlays, ...clonedOverlays],
        });
      });
    },
    [applyProjectUpdate],
  );

  const moveSlide = useCallback(
    (slideIndex: number, direction: 'left' | 'right') => {
      applyProjectUpdate((project) => {
        const neighbor = direction === 'left' ? slideIndex - 1 : slideIndex + 1;
        if (neighbor < 0 || neighbor >= project.slideCount) return project;
        const delta = neighbor - slideIndex;

        const shiftItem = <T extends { x: number; width: number }>(item: T): T => {
          const center = item.x + item.width / 2;
          if (center >= slideIndex && center < slideIndex + 1) {
            return { ...item, x: roundCoord(item.x + delta) };
          }
          if (center >= neighbor && center < neighbor + 1) {
            return { ...item, x: roundCoord(item.x - delta) };
          }
          return item;
        };

        return {
          ...project,
          frames: project.frames.map(shiftItem),
          textOverlays: (project.textOverlays ?? []).map(shiftItem),
        };
      });
    },
    [applyProjectUpdate],
  );

  const deleteSlide = useCallback(
    (slideIndex: number) => {
      applyProjectUpdate((project) => {
        if (project.slideCount <= 1) return project;
        const start = slideIndex;
        const end = slideIndex + 1;

        const nextFrames = project.frames
          .filter((frame) => {
            const center = frame.x + frame.width / 2;
            return !(center >= start && center < end);
          })
          .map((frame) => {
            const center = frame.x + frame.width / 2;
            return center >= end ? { ...frame, x: roundCoord(frame.x - 1) } : frame;
          });

        const nextOverlays = (project.textOverlays ?? [])
          .filter((overlay) => {
            const center = overlay.x + overlay.width / 2;
            return !(center >= start && center < end);
          })
          .map((overlay) => {
            const center = overlay.x + overlay.width / 2;
            return center >= end ? { ...overlay, x: roundCoord(overlay.x - 1) } : overlay;
          });

        return {
          ...project,
          slideCount: project.slideCount - 1,
          frames: nextFrames,
          textOverlays: nextOverlays,
        };
      });
      setSelectedFrameId((prev) => {
        const current = activeProjectRef.current;
        if (!prev || !current) return prev;
        return current.frames.some((f) => f.id === prev) ? prev : null;
      });
      setSelectedTextId((prev) => {
        const current = activeProjectRef.current;
        if (!prev || !current) return prev;
        return (current.textOverlays ?? []).some((t) => t.id === prev) ? prev : null;
      });
    },
    [applyProjectUpdate],
  );

  const selectedFrame = useMemo(
    () => activeProject?.frames.find((f) => f.id === selectedFrameId) ?? null,
    [activeProject, selectedFrameId],
  );

  const selectedMedia = useMemo(
    () => (selectedFrame?.mediaId ? mediaMap[selectedFrame.mediaId] ?? null : null),
    [mediaMap, selectedFrame],
  );

  const selectedText = useMemo(
    () => (activeProject?.textOverlays ?? []).find((t) => t.id === selectedTextId) ?? null,
    [activeProject, selectedTextId],
  );

  const usedMediaIds = useMemo(() => {
    const ids = new Set<string>();
    if (!activeProject) return ids;
    for (const frame of activeProject.frames) {
      if (frame.mediaId) ids.add(frame.mediaId);
    }
    return ids;
  }, [activeProject]);

  // eslint-disable-next-line react-hooks/exhaustive-deps
  const canUndo = useMemo(() => pastRef.current.length > 0, [historyVersion]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const canRedo = useMemo(() => futureRef.current.length > 0, [historyVersion]);

  return {
    projects,
    activeProject,
    mediaList,
    mediaMap,
    photoPalette,
    allTemplates,
    customTemplates,
    usedMediaIds,
    selectedFrameId,
    selectedFrame,
    selectedMedia,
    selectedTextId,
    selectedText,
    isCropping,
    setIsCropping,
    saveStatus,
    isLoading,
    loadError,
    isUploading,
    uploadError,
    uploadBanner,
    dismissUploadBanner,
    applySmartFitNow,
    clearUploadError: () => setUploadError(null),
    canUndo,
    canRedo,
    undo,
    redo,
    commitHistory,
    selectFrame,
    selectText,
    selectProject,
    createProject,
    renameProject,
    duplicateProject,
    deleteProject: deleteProjectById,
    saveCustomTemplate,
    deleteCustomTemplate,
    uploadMediaFiles,
    deleteMediaAsset,
    updateAspectRatio,
    updateSlideCount,
    updateBackground,
    updateBackgroundGradient,
    toggleBackgroundGrain,
    updateCaption,
    switchTemplate,
    autoFill,
    shuffleMediaAcrossFrames,
    updateFrame,
    alignFrame,
    duplicateFrame,
    fitFrameToMedia,
    applyFilterToAll,
    swapFrameMedia,
    addFreeformFrame,
    addBlankFrame,
    dropMediaOnFrame,
    dropExternalFilesOnCanvas,
    placeMediaFromTray,
    clearFrameMedia,
    reorderFrame,
    deleteFrame,
    addTextOverlay,
    updateTextOverlay,
    deleteTextOverlay,
    insertSlide,
    duplicateSlide,
    moveSlide,
    deleteSlide,
  };
}
