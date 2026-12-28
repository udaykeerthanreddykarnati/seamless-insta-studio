import type {
  AspectRatio,
  BackgroundGradient,
  CarouselTemplate,
  ExportJob,
  ExportMode,
  ImageExportFormat,
  MediaAsset,
  Project,
  ReelEasing,
  TextOverlay,
} from '@shared/types';

export interface HealthResponse {
  ok: boolean;
  ffmpeg: boolean;
}

export interface NetworkResponse {
  lanIp: string;
  lanUrl: string;
  port: number;
}

export interface CreateProjectInput {
  name?: string;
  aspectRatio?: AspectRatio;
  templateId?: string;
  slideCount?: number;
  backgroundColor?: string;
  backgroundGradient?: BackgroundGradient | null;
  backgroundGrain?: boolean;
  textOverlays?: TextOverlay[];
}

export interface StartExportOptions {
  mode?: ExportMode;
  secondsPerSlide?: number;
  imageFormat?: ImageExportFormat;
  reelEasing?: ReelEasing;
  renderedTextOverlays?: Record<string, string>;
}

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const headers = new Headers(init?.headers);
  if (init?.body && !(init.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const res = await fetch(url, { ...init, headers });

  if (!res.ok) {
    let message = `Request failed (${res.status})`;
    try {
      const data = (await res.json()) as { error?: string; message?: string };
      message = data.error || data.message || message;
    } catch {
      try {
        const text = await res.text();
        if (text.trim()) message = text.trim();
      } catch {
        // Keep status fallback message
      }
    }
    throw new Error(message);
  }

  if (res.status === 204) {
    return undefined as T;
  }

  return (await res.json()) as T;
}

export const api = {
  getHealth: () => requestJson<HealthResponse>('/api/health'),

  getNetwork: () => requestJson<NetworkResponse>('/api/network'),

  listTemplates: () => requestJson<CarouselTemplate[]>('/api/templates'),

  getTemplates: () => requestJson<CarouselTemplate[]>('/api/templates'),

  createCustomTemplate: (payload: { projectId: string; name: string }) =>
    requestJson<CarouselTemplate>('/api/templates/custom', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  deleteCustomTemplate: async (id: string): Promise<void> => {
    await requestJson<unknown>(`/api/templates/custom/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
  },

  listProjects: () => requestJson<Project[]>('/api/projects'),

  createProject: (input: CreateProjectInput = {}) =>
    requestJson<Project>('/api/projects', {
      method: 'POST',
      body: JSON.stringify(input),
    }),

  getProject: (id: string) => requestJson<Project>(`/api/projects/${encodeURIComponent(id)}`),

  updateProject: (project: Project) =>
    requestJson<Project>(`/api/projects/${encodeURIComponent(project.id)}`, {
      method: 'PUT',
      body: JSON.stringify(project),
    }),

  deleteProject: async (id: string): Promise<void> => {
    await requestJson<unknown>(`/api/projects/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
  },

  duplicateProject: (id: string) =>
    requestJson<Project>(`/api/projects/${encodeURIComponent(id)}/duplicate`, {
      method: 'POST',
    }),

  listMedia: () => requestJson<MediaAsset[]>('/api/media'),

  uploadMedia: async (files: File[]): Promise<MediaAsset[]> => {
    const formData = new FormData();
    for (const file of files) {
      formData.append('files', file);
    }
    const res = await requestJson<{ media?: MediaAsset[] } | MediaAsset[]>('/api/media/upload', {
      method: 'POST',
      body: formData,
    });
    if (Array.isArray(res)) return res;
    return res.media ?? [];
  },

  deleteMedia: async (id: string): Promise<void> => {
    await requestJson<unknown>(`/api/media/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
  },

  startExport: (projectId: string, options?: StartExportOptions) =>
    requestJson<ExportJob>(`/api/projects/${encodeURIComponent(projectId)}/export`, {
      method: 'POST',
      body: JSON.stringify(options ?? {}),
    }),

  listProjectExports: (projectId: string) =>
    requestJson<ExportJob[]>(`/api/projects/${encodeURIComponent(projectId)}/exports`),

  getExport: (exportId: string) =>
    requestJson<ExportJob>(`/api/exports/${encodeURIComponent(exportId)}`),
};
