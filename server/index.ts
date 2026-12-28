import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import cors from 'cors';
import express, { type NextFunction, type Request, type Response } from 'express';
import multer from 'multer';
import QRCode from 'qrcode';
import {
  TEMPLATES,
  buildFramesForTemplate,
  createCustomTemplateFromProject,
} from '../shared/templates.js';
import type {
  AspectRatio,
  BackgroundGradient,
  CanvasFrame,
  CarouselTemplate,
  ExportJob,
  ExportMode,
  ImageExportFormat,
  MediaAsset,
  Project,
  ReelEasing,
  TextOverlay,
} from '../shared/types.js';
import { renderExportJob } from './exporter.js';
import { checkFfmpegAvailable, processUploadedFile, uploadMiddleware } from './media.js';
import { getLanBaseUrl, getLanIp } from './network.js';
import { renderNotFoundSharePage, renderSharePage } from './sharePage.js';
import {
  PATHS,
  addCustomTemplate,
  addMedia,
  createExport,
  createProject,
  deleteCustomTemplate,
  deleteMedia,
  deleteProject,
  ensureStorageDirs,
  getExport,
  getMedia,
  getMediaMap,
  getProject,
  isValidId,
  listCustomTemplates,
  listExportsByProject,
  listMedia,
  listProjects,
  pruneOldExports,
  updateExport,
  updateProject,
} from './storage.js';

const PORT = Number(process.env.PORT) || 3001;
const VALID_ASPECT_RATIOS = new Set<AspectRatio>(['4:5', '3:4', '1:1', '9:16']);
const VALID_EXPORT_MODES = new Set<ExportMode>(['carousel', 'reel']);
const VALID_IMAGE_FORMATS = new Set<ImageExportFormat>(['jpg', 'png']);
const VALID_REEL_EASINGS = new Set<ReelEasing>(['smooth', 'steady']);

function paramId(req: Request, key: string): string | null {
  const raw = req.params[key];
  const value = Array.isArray(raw) ? raw[0] : raw;
  if (!value || !isValidId(value)) return null;
  return value;
}

function clampSlideCount(value: unknown, fallback: number): number {
  const num = Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(1, Math.min(10, Math.round(num)));
}

function safeName(value: unknown, fallback: string): string {
  if (typeof value !== 'string') return fallback;
  const trimmed = value.trim().slice(0, 120);
  return trimmed || fallback;
}

function sanitizeCaption(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  return value.trim().slice(0, 2200);
}

function sanitizeBackgroundGradient(value: unknown): BackgroundGradient | null | undefined {
  if (value === null) return null;
  if (!value || typeof value !== 'object') return undefined;
  const grad = value as Partial<BackgroundGradient>;
  if (typeof grad.from !== 'string' || typeof grad.to !== 'string') return undefined;
  const from = grad.from.trim().slice(0, 32);
  const to = grad.to.trim().slice(0, 32);
  const angle = Number(grad.angle);
  if (!from || !to || !Number.isFinite(angle)) return undefined;
  return { from, to, angle };
}

function cloneFrames(frames: CanvasFrame[]): CanvasFrame[] {
  return frames.map((frame) => ({
    ...frame,
    crop: { ...frame.crop },
    ...(frame.video ? { video: { ...frame.video } } : {}),
    ...(frame.adjustments ? { adjustments: { ...frame.adjustments } } : {}),
  }));
}

function cloneTextOverlays(overlays?: TextOverlay[]): TextOverlay[] {
  if (!Array.isArray(overlays)) return [];
  return overlays.map((overlay) => ({ ...overlay }));
}

function sanitizeRenderedTextOverlays(value: unknown): Record<string, string> | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
  const result: Record<string, string> = {};
  for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
    if (
      key &&
      key.length <= 120 &&
      typeof val === 'string' &&
      val.startsWith('data:image/png;base64,')
    ) {
      result[key] = val;
    }
  }
  return Object.keys(result).length > 0 ? result : undefined;
}

function clampSecondsPerSlide(value: unknown): number {
  const num = Number(value);
  if (!Number.isFinite(num)) return 3;
  return Math.max(1.5, Math.min(8, num));
}

ensureStorageDirs();
pruneOldExports(20);

const app = express();
app.use(cors());
app.use(express.json({ limit: '25mb' }));

// Static assets for uploaded media and exported carousels
app.use('/uploads', express.static(PATHS.uploadsDir, { maxAge: '7d', immutable: true, fallthrough: true }));
app.use('/exports', express.static(PATHS.exportsDir, { maxAge: '7d', immutable: true, fallthrough: true }));

// Health & network info
app.get('/api/health', async (_req: Request, res: Response) => {
  const ffmpeg = await checkFfmpegAvailable();
  res.json({ ok: true, ffmpeg });
});

app.get('/api/network', (_req: Request, res: Response) => {
  const lanIp = getLanIp();
  const lanUrl = getLanBaseUrl(PORT);
  res.json({ lanIp, lanUrl, port: PORT });
});

app.get('/api/templates', (_req: Request, res: Response) => {
  res.json([...TEMPLATES, ...listCustomTemplates()]);
});

app.post('/api/templates/custom', (req: Request, res: Response) => {
  const body = (req.body ?? {}) as {
    projectId?: unknown;
    template?: Partial<CarouselTemplate>;
    name?: unknown;
  };

  const id = `custom-${crypto.randomUUID().slice(0, 8)}`;

  if (typeof body.projectId === 'string' && body.projectId.trim()) {
    const projectId = body.projectId.trim();
    if (!isValidId(projectId)) {
      res.status(400).json({ error: 'Invalid project ID.' });
      return;
    }
    const project = getProject(projectId);
    if (!project) {
      res.status(404).json({ error: 'Project not found.' });
      return;
    }
    const templateName = safeName(body.name, `${project.name} Template`);
    const created = createCustomTemplateFromProject(project, templateName, id);
    addCustomTemplate(created);
    res.status(201).json(created);
    return;
  }

  if (body.template && typeof body.template === 'object' && Array.isArray(body.template.slots)) {
    const src = body.template;
    const slots = body.template.slots;
    const templateName = safeName(body.name ?? src.name, 'Custom Template');
    const slideCount = clampSlideCount(src.defaultSlideCount, 4);
    const defaultAspectRatio: AspectRatio | undefined =
      src.defaultAspectRatio && VALID_ASPECT_RATIOS.has(src.defaultAspectRatio)
        ? src.defaultAspectRatio
        : undefined;
    const gradient = sanitizeBackgroundGradient(src.backgroundGradient);

    const created: CarouselTemplate = {
      id,
      name: templateName,
      description:
        typeof src.description === 'string' && src.description.trim()
          ? src.description.trim().slice(0, 200)
          : `Custom template · ${slideCount} ${slideCount === 1 ? 'slide' : 'slides'}`,
      defaultSlideCount: slideCount,
      ...(defaultAspectRatio ? { defaultAspectRatio } : {}),
      backgroundColor:
        typeof src.backgroundColor === 'string' && src.backgroundColor.trim()
          ? src.backgroundColor.trim().slice(0, 32)
          : '#0e0e10',
      ...(gradient !== undefined ? { backgroundGradient: gradient } : {}),
      ...(src.backgroundGrain !== undefined ? { backgroundGrain: Boolean(src.backgroundGrain) } : {}),
      defaultBorderRadius: Number.isFinite(Number(src.defaultBorderRadius))
        ? Math.max(0, Math.min(120, Math.round(Number(src.defaultBorderRadius))))
        : 0,
      isCustom: true,
      slots,
    };

    addCustomTemplate(created);
    res.status(201).json(created);
    return;
  }

  res.status(400).json({ error: 'Provide either a valid projectId or a template with slots.' });
});

app.delete('/api/templates/custom/:id', (req: Request, res: Response) => {
  const id = paramId(req, 'id');
  if (!id) {
    res.status(400).json({ error: 'Invalid template ID.' });
    return;
  }
  const deleted = deleteCustomTemplate(id);
  if (!deleted) {
    res.status(404).json({ error: 'Custom template not found.' });
    return;
  }
  res.json({ ok: true, id });
});

// ---------------------------------------------------------------------------
// Projects
// ---------------------------------------------------------------------------

app.get('/api/projects', (_req: Request, res: Response) => {
  res.json(listProjects());
});

app.post('/api/projects', (req: Request, res: Response) => {
  const body = (req.body ?? {}) as Partial<Project>;
  const customTemplates = listCustomTemplates();
  const template =
    customTemplates.find((t) => t.id === body.templateId) ??
    TEMPLATES.find((t) => t.id === body.templateId) ??
    TEMPLATES.find((t) => t.id === 'seamless-panorama') ??
    TEMPLATES[0];

  const aspectRatio: AspectRatio =
    body.aspectRatio && VALID_ASPECT_RATIOS.has(body.aspectRatio)
      ? body.aspectRatio
      : template.defaultAspectRatio && VALID_ASPECT_RATIOS.has(template.defaultAspectRatio)
        ? template.defaultAspectRatio
        : '4:5';
  const slideCount = clampSlideCount(body.slideCount, template.defaultSlideCount);
  const mediaMap = getMediaMap();
  const initialFrames: CanvasFrame[] = Array.isArray(body.frames)
    ? body.frames
    : buildFramesForTemplate(template.id, slideCount, [], mediaMap, { customTemplates });
  const gradient = sanitizeBackgroundGradient(body.backgroundGradient);
  const now = new Date().toISOString();

  const project: Project = {
    id: crypto.randomUUID(),
    name: safeName(body.name, 'Untitled Carousel'),
    aspectRatio,
    slideCount,
    backgroundColor:
      typeof body.backgroundColor === 'string' && body.backgroundColor.trim()
        ? body.backgroundColor.trim().slice(0, 32)
        : template.backgroundColor,
    backgroundGradient:
      gradient !== undefined
        ? gradient
        : template.backgroundGradient
          ? { ...template.backgroundGradient }
          : null,
    backgroundGrain:
      body.backgroundGrain !== undefined
        ? Boolean(body.backgroundGrain)
        : Boolean(template.backgroundGrain),
    templateId: template.id,
    frames: initialFrames,
    textOverlays: Array.isArray(body.textOverlays) ? cloneTextOverlays(body.textOverlays) : [],
    ...(body.caption !== undefined ? { caption: sanitizeCaption(body.caption) ?? '' } : {}),
    mediaIds: Array.isArray(body.mediaIds)
      ? body.mediaIds.filter((id): id is string => typeof id === 'string')
      : [],
    createdAt: now,
    updatedAt: now,
  };

  createProject(project);
  res.status(201).json(project);
});

app.get('/api/projects/:id', (req: Request, res: Response) => {
  const id = paramId(req, 'id');
  if (!id) {
    res.status(400).json({ error: 'Invalid project ID.' });
    return;
  }
  const project = getProject(id);
  if (!project) {
    res.status(404).json({ error: 'Project not found.' });
    return;
  }
  res.json(project);
});

app.put('/api/projects/:id', (req: Request, res: Response) => {
  const id = paramId(req, 'id');
  if (!id) {
    res.status(400).json({ error: 'Invalid project ID.' });
    return;
  }
  const existing = getProject(id);
  if (!existing) {
    res.status(404).json({ error: 'Project not found.' });
    return;
  }

  const body = (req.body ?? {}) as Partial<Project>;
  const patch: Partial<Project> = {};

  if (body.name !== undefined) patch.name = safeName(body.name, existing.name);
  if (body.aspectRatio !== undefined && VALID_ASPECT_RATIOS.has(body.aspectRatio)) {
    patch.aspectRatio = body.aspectRatio;
  }
  if (body.slideCount !== undefined) {
    patch.slideCount = clampSlideCount(body.slideCount, existing.slideCount);
  }
  if (typeof body.backgroundColor === 'string' && body.backgroundColor.trim()) {
    patch.backgroundColor = body.backgroundColor.trim().slice(0, 32);
  }
  if (body.backgroundGradient !== undefined) {
    const gradient = sanitizeBackgroundGradient(body.backgroundGradient);
    if (gradient !== undefined) patch.backgroundGradient = gradient;
  }
  if (body.backgroundGrain !== undefined) {
    patch.backgroundGrain = Boolean(body.backgroundGrain);
  }
  if (typeof body.templateId === 'string' && body.templateId.trim()) {
    patch.templateId = body.templateId.trim().slice(0, 64);
  }
  if (Array.isArray(body.frames)) {
    patch.frames = body.frames;
  }
  if (Array.isArray(body.textOverlays)) {
    patch.textOverlays = cloneTextOverlays(body.textOverlays);
  }
  if (body.caption !== undefined) {
    const caption = sanitizeCaption(body.caption);
    if (caption !== undefined) patch.caption = caption;
  }
  if (Array.isArray(body.mediaIds)) {
    patch.mediaIds = body.mediaIds.filter((mid): mid is string => typeof mid === 'string');
  }

  const updated = updateProject(id, patch);
  res.json(updated);
});

app.delete('/api/projects/:id', (req: Request, res: Response) => {
  const id = paramId(req, 'id');
  if (!id) {
    res.status(400).json({ error: 'Invalid project ID.' });
    return;
  }
  const deleted = deleteProject(id);
  if (!deleted) {
    res.status(404).json({ error: 'Project not found.' });
    return;
  }
  res.json({ ok: true, id });
});

app.post('/api/projects/:id/duplicate', (req: Request, res: Response) => {
  const id = paramId(req, 'id');
  if (!id) {
    res.status(400).json({ error: 'Invalid project ID.' });
    return;
  }
  const existing = getProject(id);
  if (!existing) {
    res.status(404).json({ error: 'Project not found.' });
    return;
  }

  const now = new Date().toISOString();
  const cloned: Project = {
    ...existing,
    id: crypto.randomUUID(),
    name: `${existing.name} (Copy)`,
    backgroundGradient: existing.backgroundGradient ? { ...existing.backgroundGradient } : null,
    backgroundGrain: Boolean(existing.backgroundGrain),
    frames: cloneFrames(existing.frames),
    textOverlays: cloneTextOverlays(existing.textOverlays),
    ...(existing.caption !== undefined ? { caption: existing.caption } : {}),
    mediaIds: [...existing.mediaIds],
    createdAt: now,
    updatedAt: now,
  };

  createProject(cloned);
  res.status(201).json(cloned);
});

// ---------------------------------------------------------------------------
// Media Library
// ---------------------------------------------------------------------------

app.get('/api/media', (_req: Request, res: Response) => {
  res.json(listMedia());
});

const handleUploadFields = uploadMiddleware.fields([
  { name: 'files', maxCount: 50 },
  { name: 'file', maxCount: 50 },
]);

app.post('/api/media/upload', (req: Request, res: Response, next: NextFunction) => {
  handleUploadFields(req, res, async (err: unknown) => {
    if (err) {
      if (err instanceof multer.MulterError) {
        res.status(400).json({ error: err.message });
        return;
      }
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Failed to upload media.',
      });
      return;
    }

    try {
      const filesMap = req.files as Record<string, Express.Multer.File[]> | undefined;
      const uploadedFiles = [
        ...(filesMap?.files ?? []),
        ...(filesMap?.file ?? []),
      ];

      if (uploadedFiles.length === 0) {
        res.status(400).json({ error: 'No files uploaded.' });
        return;
      }

      const assets: MediaAsset[] = [];
      for (const file of uploadedFiles) {
        const asset = await processUploadedFile(file);
        addMedia(asset);
        assets.push(asset);
      }

      res.status(201).json({ media: assets });
    } catch (processErr) {
      next(processErr);
    }
  });
});

app.delete('/api/media/:id', (req: Request, res: Response) => {
  const id = paramId(req, 'id');
  if (!id) {
    res.status(400).json({ error: 'Invalid media ID.' });
    return;
  }
  const existing = getMedia(id);
  if (!existing) {
    res.status(404).json({ error: 'Media asset not found.' });
    return;
  }
  deleteMedia(id);
  res.json({ ok: true, id });
});

// ---------------------------------------------------------------------------
// Export & Mobile Share Page
// ---------------------------------------------------------------------------

app.get('/api/projects/:id/exports', (req: Request, res: Response) => {
  const id = paramId(req, 'id');
  if (!id) {
    res.status(400).json({ error: 'Invalid project ID.' });
    return;
  }
  res.json(listExportsByProject(id, 10));
});

app.post('/api/projects/:id/export', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const id = paramId(req, 'id');
    if (!id) {
      res.status(400).json({ error: 'Invalid project ID.' });
      return;
    }
    const project = getProject(id);
    if (!project) {
      res.status(404).json({ error: 'Project not found.' });
      return;
    }

    const body = (req.body ?? {}) as {
      mode?: unknown;
      secondsPerSlide?: unknown;
      imageFormat?: unknown;
      reelEasing?: unknown;
      renderedTextOverlays?: unknown;
    };
    const mode: ExportMode =
      typeof body.mode === 'string' && VALID_EXPORT_MODES.has(body.mode as ExportMode)
        ? (body.mode as ExportMode)
        : 'carousel';
    const imageFormat: ImageExportFormat =
      typeof body.imageFormat === 'string' &&
      VALID_IMAGE_FORMATS.has(body.imageFormat as ImageExportFormat)
        ? (body.imageFormat as ImageExportFormat)
        : 'jpg';
    const reelEasing: ReelEasing =
      typeof body.reelEasing === 'string' &&
      VALID_REEL_EASINGS.has(body.reelEasing as ReelEasing)
        ? (body.reelEasing as ReelEasing)
        : 'smooth';
    const secondsPerSlide = clampSecondsPerSlide(body.secondsPerSlide);
    const renderedTextOverlays = sanitizeRenderedTextOverlays(body.renderedTextOverlays);

    const exportId = crypto.randomUUID();
    const outputDir = path.join(PATHS.exportsDir, exportId);
    fs.mkdirSync(outputDir, { recursive: true });

    const shareUrl = `${getLanBaseUrl(PORT)}/share/${exportId}`;
    const qrCodeDataUrl = await QRCode.toDataURL(shareUrl, { margin: 1, width: 280 });

    const projectSnapshot: Project = {
      ...project,
      backgroundGradient: project.backgroundGradient ? { ...project.backgroundGradient } : null,
      backgroundGrain: Boolean(project.backgroundGrain),
      frames: cloneFrames(project.frames),
      textOverlays: cloneTextOverlays(project.textOverlays),
      ...(project.caption !== undefined ? { caption: project.caption } : {}),
      mediaIds: [...project.mediaIds],
    };
    const mediaSnapshot = getMediaMap();

    const job: ExportJob = {
      id: exportId,
      projectId: project.id,
      status: 'rendering',
      progress: 0,
      currentSlide: 0,
      totalSlides: projectSnapshot.slideCount,
      slides: [],
      mode,
      imageFormat,
      reelEasing,
      shareUrl,
      qrCodeDataUrl,
      createdAt: new Date().toISOString(),
    };

    createExport(job);
    pruneOldExports(20);

    // Kick off FFmpeg rendering asynchronously so polling gets immediate progress updates.
    void renderExportJob({
      project: projectSnapshot,
      mediaMap: mediaSnapshot,
      uploadsDir: PATHS.uploadsDir,
      outputDir,
      exportId,
      mode,
      secondsPerSlide,
      imageFormat,
      reelEasing,
      renderedTextOverlays,
      onProgress: (progress, currentSlide) => {
        updateExport(exportId, {
          progress: Math.max(0, Math.min(100, Math.round(progress))),
          currentSlide,
        });
      },
    })
      .then(({ slides, zipFilename, reelFilename }) => {
        updateExport(exportId, {
          status: 'done',
          progress: 100,
          currentSlide: projectSnapshot.slideCount,
          slides,
          ...(zipFilename
            ? { zipUrl: `/exports/${encodeURIComponent(exportId)}/${encodeURIComponent(zipFilename)}` }
            : {}),
          ...(reelFilename
            ? {
                reelUrl: `/exports/${encodeURIComponent(exportId)}/${encodeURIComponent(reelFilename)}`,
              }
            : {}),
        });
      })
      .catch((renderErr: unknown) => {
        console.error(`[export] Failed job ${exportId}:`, renderErr);
        updateExport(exportId, {
          status: 'error',
          error: renderErr instanceof Error ? renderErr.message : 'Export rendering failed.',
        });
      });

    res.status(202).json(job);
  } catch (err) {
    next(err);
  }
});

app.get('/api/exports/:exportId', (req: Request, res: Response) => {
  const exportId = paramId(req, 'exportId');
  if (!exportId) {
    res.status(400).json({ error: 'Invalid export ID.' });
    return;
  }
  const job = getExport(exportId);
  if (!job) {
    res.status(404).json({ error: 'Export job not found.' });
    return;
  }
  res.json(job);
});

app.get('/share/:exportId', (req: Request, res: Response) => {
  const exportId = paramId(req, 'exportId');
  if (!exportId) {
    res.status(404).type('html').send(renderNotFoundSharePage());
    return;
  }
  const job = getExport(exportId);
  if (!job) {
    res.status(404).type('html').send(renderNotFoundSharePage());
    return;
  }
  const project = getProject(job.projectId);
  res.type('html').send(renderSharePage(job, project));
});

// ---------------------------------------------------------------------------
// Production SPA Static Serving (Express 5 compatible fallback)
// ---------------------------------------------------------------------------

const clientDistDir = path.join(PATHS.rootDir, 'dist', 'client');
const clientDistIndex = path.join(clientDistDir, 'index.html');

if (process.env.NODE_ENV === 'production' || fs.existsSync(clientDistIndex)) {
  app.use(express.static(clientDistDir));
  app.use((req: Request, res: Response, next: NextFunction) => {
    if (req.method !== 'GET') {
      next();
      return;
    }
    if (
      req.path === '/api' ||
      req.path.startsWith('/api/') ||
      req.path.startsWith('/uploads/') ||
      req.path.startsWith('/exports/') ||
      req.path.startsWith('/share/')
    ) {
      next();
      return;
    }
    if (fs.existsSync(clientDistIndex)) {
      res.sendFile(clientDistIndex);
      return;
    }
    next();
  });
}

// Global error handler
app.use((err: unknown, req: Request, res: Response, _next: NextFunction) => {
  console.error('[server] Unhandled error:', err);
  if (req.path.startsWith('/api/')) {
    const message = err instanceof Error ? err.message : 'Internal server error.';
    res.status(500).json({ error: message });
    return;
  }
  res.status(500).send('Internal server error');
});

app.listen(PORT, '0.0.0.0', () => {
  const lanUrl = getLanBaseUrl(PORT);
  console.log(`[seamless] Server listening on http://localhost:${PORT} (LAN: ${lanUrl})`);
});
