import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { CarouselTemplate, ExportJob, MediaAsset, Project } from '../shared/types.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const DATA_DIR = path.join(ROOT_DIR, 'data');

export const PATHS = {
  rootDir: ROOT_DIR,
  dataDir: DATA_DIR,
  uploadsDir: path.join(DATA_DIR, 'uploads'),
  thumbsDir: path.join(DATA_DIR, 'uploads', 'thumbs'),
  exportsDir: path.join(DATA_DIR, 'exports'),
  projectsFile: path.join(DATA_DIR, 'projects.json'),
  mediaFile: path.join(DATA_DIR, 'media.json'),
  exportsFile: path.join(DATA_DIR, 'exports.json'),
  customTemplatesFile: path.join(DATA_DIR, 'custom-templates.json'),
} as const;

const SAFE_ID_PATTERN = /^[a-zA-Z0-9_-]{1,80}$/;

export function isValidId(id: string): boolean {
  return typeof id === 'string' && SAFE_ID_PATTERN.test(id);
}

export function resolveSafeChildPath(baseDir: string, filename: string): string | null {
  if (!filename || filename.includes('\0')) return null;
  const base = path.resolve(baseDir);
  const target = path.resolve(base, filename);
  if (target === base || !target.startsWith(base + path.sep)) {
    return null;
  }
  return target;
}

export function ensureStorageDirs(): void {
  fs.mkdirSync(PATHS.dataDir, { recursive: true });
  fs.mkdirSync(PATHS.uploadsDir, { recursive: true });
  fs.mkdirSync(PATHS.thumbsDir, { recursive: true });
  fs.mkdirSync(PATHS.exportsDir, { recursive: true });
}

function readJsonFile<T>(filePath: string, fallback: T): T {
  try {
    if (!fs.existsSync(filePath)) return fallback;
    const raw = fs.readFileSync(filePath, 'utf8');
    if (!raw.trim()) return fallback;
    return JSON.parse(raw) as T;
  } catch (err) {
    console.error(`[storage] Failed to read ${filePath}:`, err);
    return fallback;
  }
}

function writeJsonAtomic(filePath: string, data: unknown): void {
  ensureStorageDirs();
  const dir = path.dirname(filePath);
  const tmpName = `.${path.basename(filePath)}.${process.pid}.${Date.now()}.${Math.random()
    .toString(16)
    .slice(2)}.tmp`;
  const tmpPath = path.join(dir, tmpName);
  const serialized = JSON.stringify(data, null, 2);

  try {
    fs.writeFileSync(tmpPath, serialized, 'utf8');
    fs.renameSync(tmpPath, filePath);
  } catch (err) {
    try {
      if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
    } catch {
      // Ignore cleanup errors on temp file.
    }
    throw err;
  }
}

interface StoreCache {
  projects: Project[];
  media: MediaAsset[];
  exports: ExportJob[];
  customTemplates: CarouselTemplate[];
}

let cache: StoreCache | null = null;

function getCache(): StoreCache {
  if (!cache) {
    ensureStorageDirs();
    const projects = readJsonFile<Project[]>(PATHS.projectsFile, []);
    const media = readJsonFile<MediaAsset[]>(PATHS.mediaFile, []);
    const exportsList = readJsonFile<ExportJob[]>(PATHS.exportsFile, []);
    const customTemplates = readJsonFile<CarouselTemplate[]>(PATHS.customTemplatesFile, []);
    cache = {
      projects: Array.isArray(projects) ? projects : [],
      media: Array.isArray(media) ? media : [],
      exports: Array.isArray(exportsList) ? exportsList : [],
      customTemplates: Array.isArray(customTemplates) ? customTemplates : [],
    };
  }
  return cache;
}

function sortByDateDesc<T>(items: T[], getDate: (item: T) => string): T[] {
  return [...items].sort((a, b) => {
    const tA = Date.parse(getDate(a)) || 0;
    const tB = Date.parse(getDate(b)) || 0;
    return tB - tA;
  });
}

function unlinkIfExists(filePath: string | null): void {
  if (!filePath) return;
  try {
    if (fs.existsSync(filePath)) {
      fs.unlinkSync(filePath);
    }
  } catch (err) {
    console.warn(`[storage] Failed to remove file ${filePath}:`, err);
  }
}

// ---------------------------------------------------------------------------
// Projects
// ---------------------------------------------------------------------------

export function listProjects(): Project[] {
  const store = getCache();
  return sortByDateDesc(store.projects, (p) => p.updatedAt);
}

export function getProject(id: string): Project | undefined {
  const store = getCache();
  return store.projects.find((p) => p.id === id);
}

export function createProject(project: Project): Project {
  const store = getCache();
  store.projects.push(project);
  writeJsonAtomic(PATHS.projectsFile, store.projects);
  return project;
}

export function updateProject(id: string, patch: Partial<Project>): Project | undefined {
  const store = getCache();
  const idx = store.projects.findIndex((p) => p.id === id);
  if (idx === -1) return undefined;
  const existing = store.projects[idx];
  const updated: Project = {
    ...existing,
    ...patch,
    id: existing.id,
    createdAt: existing.createdAt,
    updatedAt: new Date().toISOString(),
  };
  store.projects[idx] = updated;
  writeJsonAtomic(PATHS.projectsFile, store.projects);
  return updated;
}

export function deleteProject(id: string): boolean {
  const store = getCache();
  const idx = store.projects.findIndex((p) => p.id === id);
  if (idx === -1) return false;
  store.projects.splice(idx, 1);
  writeJsonAtomic(PATHS.projectsFile, store.projects);
  return true;
}

// ---------------------------------------------------------------------------
// Media
// ---------------------------------------------------------------------------

export function listMedia(): MediaAsset[] {
  const store = getCache();
  return sortByDateDesc(store.media, (m) => m.createdAt);
}

export function getMedia(id: string): MediaAsset | undefined {
  const store = getCache();
  return store.media.find((m) => m.id === id);
}

export function getMediaMap(): Record<string, MediaAsset> {
  const store = getCache();
  const map: Record<string, MediaAsset> = {};
  for (const asset of store.media) {
    map[asset.id] = asset;
  }
  return map;
}

export function addMedia(asset: MediaAsset): MediaAsset {
  const store = getCache();
  store.media.push(asset);
  writeJsonAtomic(PATHS.mediaFile, store.media);
  return asset;
}

export function deleteMedia(id: string): boolean {
  const store = getCache();
  const idx = store.media.findIndex((m) => m.id === id);
  if (idx === -1) return false;

  const [removed] = store.media.splice(idx, 1);
  writeJsonAtomic(PATHS.mediaFile, store.media);

  const filePath = resolveSafeChildPath(PATHS.uploadsDir, removed.filename);
  unlinkIfExists(filePath);

  const thumbPath = resolveSafeChildPath(PATHS.thumbsDir, `${removed.id}.jpg`);
  unlinkIfExists(thumbPath);

  return true;
}

// ---------------------------------------------------------------------------
// Exports
// ---------------------------------------------------------------------------

export function listExports(): ExportJob[] {
  const store = getCache();
  return sortByDateDesc(store.exports, (e) => e.createdAt);
}

export function listExportsByProject(projectId: string, limit = 10): ExportJob[] {
  const store = getCache();
  const safeLimit = Math.max(1, Math.min(100, Math.round(limit)));
  return sortByDateDesc(
    store.exports.filter((e) => e.projectId === projectId),
    (e) => e.createdAt,
  ).slice(0, safeLimit);
}

export function pruneOldExports(maxKeep = 20): number {
  const store = getCache();
  const safeMax = Math.max(1, Math.round(maxKeep));
  if (store.exports.length <= safeMax) return 0;

  const sorted = sortByDateDesc(store.exports, (e) => e.createdAt);
  const keepIds = new Set<string>();
  const toRemove: ExportJob[] = [];

  for (let i = 0; i < sorted.length; i++) {
    const job = sorted[i];
    const isActive = job.status === 'rendering' || job.status === 'queued';
    if (isActive || keepIds.size < safeMax) {
      keepIds.add(job.id);
    } else {
      toRemove.push(job);
    }
  }

  if (toRemove.length === 0) return 0;

  store.exports = store.exports.filter((job) => keepIds.has(job.id));
  writeJsonAtomic(PATHS.exportsFile, store.exports);

  for (const job of toRemove) {
    if (!isValidId(job.id)) continue;
    const exportDir = resolveSafeChildPath(PATHS.exportsDir, job.id);
    if (!exportDir) continue;
    try {
      if (fs.existsSync(exportDir)) {
        fs.rmSync(exportDir, { recursive: true, force: true });
      }
    } catch (err) {
      console.warn(`[storage] Failed to remove pruned export dir ${exportDir}:`, err);
    }
  }

  return toRemove.length;
}

export function getExport(id: string): ExportJob | undefined {
  const store = getCache();
  return store.exports.find((e) => e.id === id);
}

export function createExport(job: ExportJob): ExportJob {
  const store = getCache();
  store.exports.push(job);
  writeJsonAtomic(PATHS.exportsFile, store.exports);
  return job;
}

export function updateExport(id: string, patch: Partial<ExportJob>): ExportJob | undefined {
  const store = getCache();
  const idx = store.exports.findIndex((e) => e.id === id);
  if (idx === -1) return undefined;
  const existing = store.exports[idx];
  const updated: ExportJob = {
    ...existing,
    ...patch,
    id: existing.id,
    projectId: existing.projectId,
    createdAt: existing.createdAt,
  };
  store.exports[idx] = updated;
  writeJsonAtomic(PATHS.exportsFile, store.exports);
  return updated;
}

// ---------------------------------------------------------------------------
// Custom Templates
// ---------------------------------------------------------------------------

export function listCustomTemplates(): CarouselTemplate[] {
  const store = getCache();
  return [...store.customTemplates];
}

export function getCustomTemplate(id: string): CarouselTemplate | undefined {
  const store = getCache();
  return store.customTemplates.find((t) => t.id === id);
}

export function addCustomTemplate(template: CarouselTemplate): CarouselTemplate {
  const store = getCache();
  store.customTemplates.push(template);
  writeJsonAtomic(PATHS.customTemplatesFile, store.customTemplates);
  return template;
}

export function deleteCustomTemplate(id: string): boolean {
  const store = getCache();
  const idx = store.customTemplates.findIndex((t) => t.id === id);
  if (idx === -1) return false;
  store.customTemplates.splice(idx, 1);
  writeJsonAtomic(PATHS.customTemplatesFile, store.customTemplates);
  return true;
}
