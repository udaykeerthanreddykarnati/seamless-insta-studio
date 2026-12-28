import { lazy, Suspense, useState } from 'react';
import { AlertCircle, Loader2, RefreshCw, Sparkles, X } from 'lucide-react';
import { CanvasStage } from './components/CanvasStage';
import { InspectorBar } from './components/InspectorBar';
import { LeftRail } from './components/LeftRail';
import { TopBar } from './components/TopBar';
import { useProjectStore } from './hooks/useProjectStore';

const InstagramPreviewModal = lazy(() =>
  import('./components/InstagramPreviewModal').then((m) => ({ default: m.InstagramPreviewModal })),
);
const ExportModal = lazy(() =>
  import('./components/ExportModal').then((m) => ({ default: m.ExportModal })),
);
const ShortcutsModal = lazy(() =>
  import('./components/ShortcutsModal').then((m) => ({ default: m.ShortcutsModal })),
);

export default function App() {
  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewMounted, setPreviewMounted] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [exportMounted, setExportMounted] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [shortcutsMounted, setShortcutsMounted] = useState(false);

  const openPreview = () => {
    setPreviewMounted(true);
    setPreviewOpen(true);
  };
  const openExport = () => {
    setExportMounted(true);
    setExportOpen(true);
  };
  const toggleShortcuts = () => {
    setShortcutsMounted(true);
    setShortcutsOpen((prev) => !prev);
  };

  const store = useProjectStore({
    onToggleShortcuts: toggleShortcuts,
  });

  if (store.isLoading) {
    return (
      <div className="flex h-full items-center justify-center bg-[#0b0b0d] text-zinc-300">
        <div className="flex flex-col items-center gap-3">
          <Loader2 className="h-6 w-6 animate-spin text-zinc-400" />
          <p className="text-xs font-medium text-zinc-400">Loading Seamless Studio...</p>
        </div>
      </div>
    );
  }

  if (store.loadError || !store.activeProject) {
    return (
      <div className="flex h-full items-center justify-center bg-[#0b0b0d] p-6 text-zinc-200">
        <div className="flex max-w-sm flex-col items-center rounded-2xl border border-zinc-800 bg-[#121216] p-6 text-center">
          <AlertCircle className="mb-3 h-7 w-7 text-red-400" />
          <h1 className="text-sm font-semibold text-white">Couldn&apos;t load studio</h1>
          <p className="mt-1.5 text-xs text-zinc-400">
            {store.loadError || 'Unable to connect to the local Seamless server.'}
          </p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-white px-3.5 py-2 text-xs font-semibold text-zinc-950 transition hover:bg-zinc-200"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Reload
          </button>
        </div>
      </div>
    );
  }

  const project = store.activeProject;
  const totalMediaCount = store.mediaList.length;

  return (
    <div className="flex h-full flex-col overflow-hidden bg-[#0b0b0d] text-zinc-100">
      <TopBar
        projects={store.projects}
        activeProject={project}
        saveStatus={store.saveStatus}
        canUndo={store.canUndo}
        canRedo={store.canRedo}
        onUndo={store.undo}
        onRedo={store.redo}
        onSelectProject={(id) => void store.selectProject(id)}
        onCreateProject={() => void store.createProject()}
        onRenameProject={(id, name) => void store.renameProject(id, name)}
        onDuplicateProject={(id) => void store.duplicateProject(id)}
        onDeleteProject={(id) => void store.deleteProject(id)}
        onChangeAspectRatio={store.updateAspectRatio}
        onChangeSlideCount={store.updateSlideCount}
        onOpenPreview={openPreview}
        onOpenExport={openExport}
        onOpenShortcuts={toggleShortcuts}
      />

      <div className="flex min-h-0 flex-1 overflow-hidden">
        <LeftRail
          mediaList={store.mediaList}
          mediaCount={totalMediaCount}
          usedMediaIds={store.usedMediaIds}
          isUploading={store.isUploading}
          uploadError={store.uploadError}
          activeTemplateId={project.templateId}
          activeAspectRatio={project.aspectRatio}
          customTemplates={store.customTemplates}
          onUploadFiles={(files) => void store.uploadMediaFiles(files)}
          onClearUploadError={store.clearUploadError}
          onAutoFill={store.autoFill}
          onShuffle={store.shuffleMediaAcrossFrames}
          onPlaceMedia={store.placeMediaFromTray}
          onDeleteMedia={(id) => void store.deleteMediaAsset(id)}
          onSelectTemplate={store.switchTemplate}
          onSaveCustomTemplate={store.saveCustomTemplate}
          onDeleteCustomTemplate={store.deleteCustomTemplate}
        />

        <main className="flex min-w-0 flex-1 flex-col overflow-hidden">
          <div className="relative flex min-h-0 flex-1 flex-col overflow-hidden">
            {/* Floating post-upload Smart Fit banner */}
            {store.uploadBanner && totalMediaCount > 0 && (
              <div
                role="status"
                aria-live="polite"
                className="pointer-events-auto absolute top-3 left-1/2 z-30 flex -translate-x-1/2 items-center gap-2.5 rounded-full border border-zinc-700/80 bg-[#15151a]/95 py-1.5 pr-2 pl-3.5 text-xs text-zinc-100 shadow-2xl shadow-black/60 backdrop-blur-md"
              >
                <span className="font-medium text-zinc-200">{store.uploadBanner.message}</span>
                <button
                  type="button"
                  onClick={store.applySmartFitNow}
                  className="inline-flex items-center gap-1.5 rounded-full bg-white px-2.5 py-1 text-[11px] font-semibold text-zinc-950 transition hover:bg-zinc-200"
                >
                  <Sparkles className="h-3 w-3" />
                  Fit into {totalMediaCount}-photo layout
                </button>
                <button
                  type="button"
                  aria-label="Dismiss banner"
                  onClick={store.dismissUploadBanner}
                  className="flex h-5 w-5 items-center justify-center rounded-full text-zinc-400 transition hover:bg-white/10 hover:text-white"
                >
                  <X className="h-3 w-3" />
                </button>
              </div>
            )}

            <CanvasStage
              project={project}
              mediaMap={store.mediaMap}
              selectedFrameId={store.selectedFrameId}
              selectedTextId={store.selectedTextId}
              isCropping={store.isCropping}
              onSetCropping={store.setIsCropping}
              onSelectFrame={store.selectFrame}
              onSelectText={store.selectText}
              onUpdateFrame={store.updateFrame}
              onDeleteFrame={store.deleteFrame}
              onDuplicateFrame={store.duplicateFrame}
              onFitFrameToMedia={store.fitFrameToMedia}
              onAlignFrame={store.alignFrame}
              onClearFrameMedia={store.clearFrameMedia}
              onAddFreeformFrame={store.addFreeformFrame}
              onDropMediaOnFrame={store.dropMediaOnFrame}
              onDropExternalFiles={(files, targetFrameId, x, y) =>
                void store.dropExternalFilesOnCanvas(files, targetFrameId, x, y)
              }
              onSwapFrameMedia={store.swapFrameMedia}
              onUpdateText={store.updateTextOverlay}
              onDeleteText={store.deleteTextOverlay}
              onInsertSlide={store.insertSlide}
              onDuplicateSlide={store.duplicateSlide}
              onMoveSlide={store.moveSlide}
              onDeleteSlide={store.deleteSlide}
              onCommitHistory={store.commitHistory}
              onReorderFrame={store.reorderFrame}
            />
          </div>

          <InspectorBar
            project={project}
            selectedFrame={store.selectedFrame}
            selectedMedia={store.selectedMedia}
            selectedText={store.selectedText}
            isCropping={store.isCropping}
            photoPalette={store.photoPalette}
            onToggleCropping={() => store.setIsCropping((prev) => !prev)}
            onUpdateBackground={store.updateBackground}
            onUpdateBackgroundGradient={store.updateBackgroundGradient}
            onToggleBackgroundGrain={store.toggleBackgroundGrain}
            onUpdateFrame={store.updateFrame}
            onAlignFrame={store.alignFrame}
            onCommitHistory={store.commitHistory}
            onReorderFrame={store.reorderFrame}
            onDuplicateFrame={store.duplicateFrame}
            onFitFrameToMedia={store.fitFrameToMedia}
            onApplyFilterToAll={store.applyFilterToAll}
            onClearFrameMedia={store.clearFrameMedia}
            onDeleteFrame={store.deleteFrame}
            onAddBlankFrame={store.addBlankFrame}
            onAddTextOverlay={store.addTextOverlay}
            onUpdateText={store.updateTextOverlay}
            onDeleteText={store.deleteTextOverlay}
          />
        </main>
      </div>

      <Suspense fallback={null}>
        {previewMounted && (
          <InstagramPreviewModal
            open={previewOpen}
            project={project}
            projects={store.projects}
            mediaMap={store.mediaMap}
            onUpdateCaption={store.updateCaption}
            onClose={() => setPreviewOpen(false)}
          />
        )}

        {exportMounted && (
          <ExportModal
            open={exportOpen}
            project={project}
            onClose={() => setExportOpen(false)}
          />
        )}

        {shortcutsMounted && (
          <ShortcutsModal
            open={shortcutsOpen}
            onClose={() => setShortcutsOpen(false)}
          />
        )}
      </Suspense>
    </div>
  );
}
