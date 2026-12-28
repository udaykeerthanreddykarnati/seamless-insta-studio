import { useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  Film,
  Loader2,
  Shuffle,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type { MediaAsset } from '@shared/types';

type MediaFilter = 'all' | 'image' | 'video';

function formatDuration(seconds?: number): string {
  if (!seconds || !Number.isFinite(seconds)) return '0:00';
  const total = Math.max(0, Math.round(seconds));
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

interface MediaTrayProps {
  mediaList: MediaAsset[];
  usedMediaIds: Set<string>;
  isUploading: boolean;
  uploadError: string | null;
  onUploadFiles: (files: File[]) => void;
  onClearUploadError: () => void;
  onAutoFill: () => void;
  onShuffle: () => void;
  onPlaceMedia: (mediaId: string) => void;
  onDeleteMedia: (mediaId: string) => void;
}

export function MediaTray({
  mediaList,
  usedMediaIds,
  isUploading,
  uploadError,
  onUploadFiles,
  onClearUploadError,
  onAutoFill,
  onShuffle,
  onPlaceMedia,
  onDeleteMedia,
}: MediaTrayProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [isDragOver, setIsDragOver] = useState(false);
  const [filter, setFilter] = useState<MediaFilter>('all');

  const handleFiles = (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    onUploadFiles(Array.from(fileList));
  };

  const counts = useMemo(() => {
    let images = 0;
    let videos = 0;
    for (const item of mediaList) {
      if (item.type === 'video') videos += 1;
      else images += 1;
    }
    return { all: mediaList.length, image: images, video: videos };
  }, [mediaList]);

  const filteredMedia = useMemo(() => {
    if (filter === 'all') return mediaList;
    return mediaList.filter((item) => item.type === filter);
  }, [mediaList, filter]);

  return (
    <div className="flex flex-col gap-3 p-3">
      {/* Dropzone */}
      <div
        onDragOver={(e) => {
          if (e.dataTransfer.types.includes('application/x-seamless-media')) return;
          e.preventDefault();
          e.stopPropagation();
          setIsDragOver(true);
        }}
        onDragLeave={(e) => {
          e.preventDefault();
          setIsDragOver(false);
        }}
        onDrop={(e) => {
          if (e.dataTransfer.types.includes('application/x-seamless-media')) return;
          e.preventDefault();
          e.stopPropagation();
          setIsDragOver(false);
          handleFiles(e.dataTransfer.files);
        }}
        className={`relative rounded-xl border border-dashed p-3.5 text-center transition ${
          isDragOver
            ? 'border-white/70 bg-white/[0.08]'
            : 'border-zinc-700/80 bg-zinc-950/50 hover:border-zinc-500/90 hover:bg-white/[0.03]'
        }`}
      >
        <input
          ref={inputRef}
          type="file"
          multiple
          accept="image/*,video/*,.heic,.heif,.mov,.m4v,.webm"
          className="sr-only"
          onChange={(e) => {
            handleFiles(e.target.files);
            e.target.value = '';
          }}
        />
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          disabled={isUploading}
          className="flex w-full flex-col items-center gap-1.5 text-center focus-visible:outline-none disabled:cursor-wait"
        >
          <div className="flex h-9 w-9 items-center justify-center rounded-full bg-zinc-800/90 text-zinc-200">
            {isUploading ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Upload className="h-4 w-4" />
            )}
          </div>
          <span className="text-xs font-medium text-zinc-100">
            {isUploading ? 'Uploading media...' : 'Drop photos or videos'}
          </span>
          <span className="text-[11px] text-zinc-500">
            JPG, PNG, WebP, HEIC, MP4, MOV
          </span>
        </button>
      </div>

      {/* Inline upload error */}
      {uploadError && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-lg border border-red-500/30 bg-red-500/10 px-2.5 py-2 text-xs text-red-200"
        >
          <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-red-400" />
          <p className="min-w-0 flex-1 break-words">{uploadError}</p>
          <button
            type="button"
            aria-label="Dismiss error"
            onClick={onClearUploadError}
            className="rounded p-0.5 text-red-300/80 hover:bg-red-500/20 hover:text-red-100"
          >
            <X className="h-3 w-3" />
          </button>
        </div>
      )}

      {/* Auto-fill & Shuffle actions */}
      {mediaList.length > 0 && (
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={onAutoFill}
            className="flex min-w-0 flex-1 items-center justify-center gap-1.5 rounded-lg bg-white px-2.5 py-2 text-xs font-semibold text-zinc-950 shadow-sm transition hover:bg-zinc-200 active:scale-[0.99]"
          >
            <Sparkles className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">Auto-Fill Template</span>
          </button>
          <button
            type="button"
            onClick={onShuffle}
            title="Shuffle media across frames"
            aria-label="Shuffle media"
            className="flex h-[34px] shrink-0 items-center justify-center gap-1 rounded-lg border border-zinc-700/80 bg-zinc-900 px-2.5 text-xs font-medium text-zinc-200 transition hover:border-zinc-600 hover:bg-zinc-800 hover:text-white active:scale-[0.98]"
          >
            <Shuffle className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Filter pills */}
      {mediaList.length > 0 && (
        <div
          role="group"
          aria-label="Filter media"
          className="grid grid-cols-3 gap-1 rounded-lg border border-zinc-800/80 bg-zinc-950/60 p-0.5"
        >
          {(
            [
              { id: 'all', label: 'All', count: counts.all },
              { id: 'image', label: 'Photos', count: counts.image },
              { id: 'video', label: 'Videos', count: counts.video },
            ] as const
          ).map((option) => {
            const active = filter === option.id;
            return (
              <button
                key={option.id}
                type="button"
                aria-pressed={active}
                onClick={() => setFilter(option.id)}
                className={`rounded-md px-1.5 py-1 text-[11px] font-medium transition tabular-nums ${
                  active
                    ? 'bg-zinc-800 text-white shadow-sm'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                {option.label}
                {option.count > 0 && (
                  <span className="ml-1 text-[10px] text-zinc-500">{option.count}</span>
                )}
              </button>
            );
          })}
        </div>
      )}

      {/* Media grid */}
      {mediaList.length === 0 ? (
        <div className="rounded-xl border border-zinc-800/70 bg-zinc-950/30 px-4 py-8 text-center">
          <p className="text-xs font-medium text-zinc-400">Your tray is empty</p>
          <p className="mt-1 text-[11px] leading-relaxed text-zinc-500">
            Upload photos or video clips, then drag them onto the canvas or click to place.
          </p>
        </div>
      ) : filteredMedia.length === 0 ? (
        <div className="rounded-xl border border-zinc-800/70 bg-zinc-950/30 px-4 py-6 text-center">
          <p className="text-xs text-zinc-400">
            No {filter === 'video' ? 'videos' : 'photos'} yet
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-2">
          {filteredMedia.map((asset) => {
            const isUsed = usedMediaIds.has(asset.id);
            const isVideo = asset.type === 'video';

            return (
              <div
                key={asset.id}
                className="group relative aspect-square overflow-hidden rounded-lg border border-zinc-800 bg-zinc-900 transition hover:border-zinc-500"
              >
                <button
                  type="button"
                  draggable
                  onDragStart={(e) => {
                    e.dataTransfer.setData('application/x-seamless-media', asset.id);
                    e.dataTransfer.setData('text/plain', asset.id);
                    e.dataTransfer.effectAllowed = 'copy';
                  }}
                  onClick={() => onPlaceMedia(asset.id)}
                  aria-label={`Place ${asset.originalName} on canvas`}
                  title={`Click to place or drag onto canvas · ${asset.originalName}`}
                  className="block h-full w-full cursor-grab focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-white/70 active:cursor-grabbing"
                >
                  <img
                    src={asset.thumbnailUrl || asset.url}
                    alt={asset.originalName}
                    loading="lazy"
                    draggable={false}
                    className="h-full w-full object-cover transition duration-200 group-hover:scale-[1.03]"
                  />
                </button>

                {/* Subtle top/bottom legibility gradient */}
                <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/55 via-transparent to-black/20 opacity-90" />

                {/* Used checkmark */}
                {isUsed && (
                  <span
                    title="Placed on canvas"
                    className="pointer-events-none absolute top-1.5 left-1.5 flex h-4.5 w-4.5 items-center justify-center rounded-full bg-emerald-500 text-zinc-950 shadow-sm"
                  >
                    <Check className="h-2.5 w-2.5 stroke-[3]" />
                  </span>
                )}

                {/* Hover delete button */}
                <button
                  type="button"
                  aria-label={`Delete ${asset.originalName}`}
                  title="Delete from library"
                  onClick={(e) => {
                    e.stopPropagation();
                    onDeleteMedia(asset.id);
                  }}
                  className="absolute top-1.5 right-1.5 flex h-6 w-6 items-center justify-center rounded-md bg-black/70 text-zinc-200 opacity-0 backdrop-blur-sm transition hover:bg-red-600 hover:text-white group-hover:opacity-100 focus-visible:opacity-100"
                >
                  <Trash2 className="h-3 w-3" />
                </button>

                {/* Video duration pill */}
                {isVideo && (
                  <span className="pointer-events-none absolute bottom-1.5 left-1.5 inline-flex items-center gap-1 rounded-md bg-black/75 px-1.5 py-0.5 text-[10px] font-medium text-white backdrop-blur-sm tabular-nums">
                    <Film className="h-2.5 w-2.5" />
                    {formatDuration(asset.duration)}
                  </span>
                )}
              </div>
            );
          })}
        </div>
      )}

      {mediaList.length > 0 && (
        <p className="pt-1 text-center text-[11px] text-zinc-500">
          Drag onto canvas or click a tile to place
        </p>
      )}
    </div>
  );
}
