import { useState } from 'react';
import { Images, LayoutGrid } from 'lucide-react';
import type { AspectRatio, CarouselTemplate, MediaAsset } from '@shared/types';
import { MediaTray } from './MediaTray';
import { TemplatePicker } from './TemplatePicker';

type RailTab = 'media' | 'templates';

interface LeftRailProps {
  mediaList: MediaAsset[];
  mediaCount: number;
  usedMediaIds: Set<string>;
  isUploading: boolean;
  uploadError: string | null;
  activeTemplateId: string;
  activeAspectRatio: AspectRatio;
  customTemplates: CarouselTemplate[];
  onUploadFiles: (files: File[]) => void;
  onClearUploadError: () => void;
  onAutoFill: () => void;
  onShuffle: () => void;
  onPlaceMedia: (mediaId: string) => void;
  onDeleteMedia: (mediaId: string) => void;
  onSelectTemplate: (templateOrId: string | CarouselTemplate) => void;
  onSaveCustomTemplate: (name: string) => Promise<CarouselTemplate | null>;
  onDeleteCustomTemplate: (id: string) => Promise<void>;
}

export function LeftRail({
  mediaList,
  mediaCount,
  usedMediaIds,
  isUploading,
  uploadError,
  activeTemplateId,
  activeAspectRatio,
  customTemplates,
  onUploadFiles,
  onClearUploadError,
  onAutoFill,
  onShuffle,
  onPlaceMedia,
  onDeleteMedia,
  onSelectTemplate,
  onSaveCustomTemplate,
  onDeleteCustomTemplate,
}: LeftRailProps) {
  const [tab, setTab] = useState<RailTab>('media');

  return (
    <aside className="flex h-full w-72 shrink-0 flex-col border-r border-zinc-800/80 bg-[#101013]">
      {/* Tab switcher */}
      <div className="shrink-0 border-b border-zinc-800/80 px-2.5 pt-2.5 pb-2">
        <div role="tablist" aria-label="Studio panel" className="grid grid-cols-2 gap-1 rounded-lg bg-zinc-950/80 p-1">
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'media'}
            onClick={() => setTab('media')}
            className={`inline-flex items-center justify-center gap-1.5 rounded-md py-1.5 text-xs font-medium transition ${
              tab === 'media'
                ? 'bg-zinc-800 text-white shadow-sm'
                : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <Images className="h-3.5 w-3.5" />
            Media
            {mediaList.length > 0 && (
              <span className="rounded-full bg-white/10 px-1.5 text-[10px] tabular-nums text-zinc-300">
                {mediaList.length}
              </span>
            )}
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={tab === 'templates'}
            onClick={() => setTab('templates')}
            className={`inline-flex items-center justify-center gap-1.5 rounded-md py-1.5 text-xs font-medium transition ${
              tab === 'templates'
                ? 'bg-zinc-800 text-white shadow-sm'
                : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <LayoutGrid className="h-3.5 w-3.5" />
            Templates
          </button>
        </div>
      </div>

      {/* Tab content */}
      <div className="min-h-0 flex-1 overflow-y-auto">
        {tab === 'media' ? (
          <MediaTray
            mediaList={mediaList}
            usedMediaIds={usedMediaIds}
            isUploading={isUploading}
            uploadError={uploadError}
            onUploadFiles={onUploadFiles}
            onClearUploadError={onClearUploadError}
            onAutoFill={onAutoFill}
            onShuffle={onShuffle}
            onPlaceMedia={onPlaceMedia}
            onDeleteMedia={onDeleteMedia}
          />
        ) : (
          <TemplatePicker
            activeTemplateId={activeTemplateId}
            activeAspectRatio={activeAspectRatio}
            mediaCount={mediaCount}
            customTemplates={customTemplates}
            onSelectTemplate={onSelectTemplate}
            onSaveCustomTemplate={onSaveCustomTemplate}
            onDeleteCustomTemplate={onDeleteCustomTemplate}
          />
        )}
      </div>
    </aside>
  );
}
