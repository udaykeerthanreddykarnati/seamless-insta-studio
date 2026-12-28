import { useEffect, useMemo, useRef, useState } from 'react';
import { BookmarkPlus, Check, Loader2, Minus, Plus, Sparkles, Trash2, X } from 'lucide-react';
import { filterAndRankTemplates, generateSmartTemplates, TEMPLATES } from '@shared/templates';
import {
  ASPECT_DIMENSIONS,
  type AspectRatio,
  type CarouselTemplate,
  type PhotoCountBucket,
} from '@shared/types';

const RATIO_OPTIONS: Array<{ id: AspectRatio | 'all'; label: string }> = [
  { id: 'all', label: 'All' },
  { id: '4:5', label: '4:5' },
  { id: '3:4', label: '3:4' },
  { id: '1:1', label: '1:1' },
  { id: '9:16', label: '9:16' },
];

const BUCKET_OPTIONS: Array<{ id: Exclude<PhotoCountBucket, 'match'>; label: string }> = [
  { id: 'any', label: 'Any' },
  { id: '1-2', label: '1–2' },
  { id: '3-4', label: '3–4' },
  { id: '5-6', label: '5–6' },
  { id: '7+', label: '7+' },
];

function isLightHex(hex: string): boolean {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return false;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return (r * 299 + g * 587 + b * 114) / 1000 > 140;
}

function TemplateWireframe({ template }: { template: CarouselTemplate }) {
  const slides = Math.max(1, template.defaultSlideCount);
  const dims = ASPECT_DIMENSIONS[template.defaultAspectRatio ?? '4:5'];
  const slideW = 48;
  const slideH = Math.round((slideW * dims.height) / dims.width);
  const viewW = slides * slideW;
  const viewH = slideH;
  const bgHex = template.backgroundGradient?.from ?? template.backgroundColor;
  const lightBg = isLightHex(bgHex);

  const slotFill = lightBg ? 'rgba(24, 24, 27, 0.2)' : 'rgba(244, 244, 246, 0.22)';
  const slotStroke = lightBg ? 'rgba(24, 24, 27, 0.45)' : 'rgba(244, 244, 246, 0.48)';
  const seamColor = lightBg ? 'rgba(24, 24, 27, 0.26)' : 'rgba(255, 255, 255, 0.24)';

  const sortedSlots = [...template.slots].sort((a, b) => a.zIndex - b.zIndex);
  const backgroundStyle = template.backgroundGradient
    ? `linear-gradient(${template.backgroundGradient.angle}deg, ${template.backgroundGradient.from}, ${template.backgroundGradient.to})`
    : template.backgroundColor;

  return (
    <div
      className="relative h-16 w-full overflow-hidden rounded-md border border-black/20"
      style={{ background: backgroundStyle }}
    >
      <svg
        viewBox={`0 0 ${viewW} ${viewH}`}
        className="h-full w-full"
        preserveAspectRatio="xMidYMid meet"
        aria-hidden="true"
      >
        {sortedSlots.map((slot) => {
          const x = slot.x * slideW;
          const y = slot.y * slideH;
          const w = slot.width * slideW;
          const h = slot.height * slideH;
          const cx = x + w / 2;
          const cy = y + h / 2;
          const radiusPx = ((slot.borderRadius ?? template.defaultBorderRadius) / 1080) * slideW;
          const borderPx = slot.borderWidth
            ? Math.max(0.9, (slot.borderWidth / 1080) * slideW * 1.4)
            : 0.9;
          const strokeColor = slot.borderWidth ? slot.borderColor || '#ffffff' : slotStroke;
          const transform = slot.rotation ? `rotate(${slot.rotation} ${cx} ${cy})` : undefined;

          return (
            <rect
              key={slot.id}
              x={x}
              y={y}
              width={w}
              height={h}
              rx={Math.min(radiusPx, 5)}
              ry={Math.min(radiusPx, 5)}
              fill={slotFill}
              stroke={strokeColor}
              strokeWidth={borderPx}
              transform={transform}
            />
          );
        })}

        {Array.from({ length: Math.max(0, slides - 1) }, (_, i) => {
          const x = (i + 1) * slideW;
          return (
            <line
              key={i}
              x1={x}
              y1={0}
              x2={x}
              y2={viewH}
              stroke={seamColor}
              strokeWidth="1"
              strokeDasharray="2.5 2.5"
            />
          );
        })}
      </svg>
    </div>
  );
}

interface TemplateCardProps {
  template: CarouselTemplate;
  isActive: boolean;
  onSelect: () => void;
  onDelete?: () => void;
}

function TemplateCard({ template, isActive, onSelect, onDelete }: TemplateCardProps) {
  const slotCount = template.slots.length;
  const slideCount = template.defaultSlideCount;

  return (
    <div className="group relative">
      <button
        type="button"
        onClick={onSelect}
        aria-pressed={isActive}
        className={`flex w-full flex-col gap-2 rounded-xl border p-2.5 text-left transition ${
          isActive
            ? 'border-white/55 bg-white/[0.07] shadow-sm'
            : template.isSmart
              ? 'border-zinc-700/80 bg-white/[0.025] hover:border-zinc-500 hover:bg-white/[0.05]'
              : 'border-zinc-800/80 bg-zinc-950/40 hover:border-zinc-700 hover:bg-white/[0.03]'
        }`}
      >
        <TemplateWireframe template={template} />

        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5">
              <span className="truncate text-xs font-medium text-zinc-100">
                {template.name}
              </span>
              {template.isSmart && (
                <span className="shrink-0 rounded bg-sky-500/15 px-1 py-0.5 text-[9px] font-semibold tracking-wide text-sky-300 uppercase">
                  Exact
                </span>
              )}
            </div>
            <div className="mt-1 flex flex-wrap items-center gap-1">
              <span className="rounded bg-zinc-800/90 px-1.5 py-0.5 text-[10px] font-medium text-zinc-300 tabular-nums">
                {slotCount} {slotCount === 1 ? 'photo' : 'photos'}
              </span>
              <span className="rounded bg-zinc-800/70 px-1.5 py-0.5 text-[10px] font-medium text-zinc-400 tabular-nums">
                {slideCount} {slideCount === 1 ? 'slide' : 'slides'}
              </span>
              {template.defaultAspectRatio && (
                <span className="rounded bg-zinc-900 px-1.5 py-0.5 text-[10px] font-medium text-zinc-400 ring-1 ring-zinc-800">
                  {template.defaultAspectRatio}
                </span>
              )}
            </div>
          </div>

          {isActive && (
            <span className="mt-0.5 flex h-4.5 w-4.5 shrink-0 items-center justify-center rounded-full bg-white text-zinc-950">
              <Check className="h-2.5 w-2.5 stroke-[3]" />
            </span>
          )}
        </div>
      </button>

      {onDelete && (
        <button
          type="button"
          aria-label={`Delete template ${template.name}`}
          title="Delete custom template"
          onClick={(e) => {
            e.stopPropagation();
            onDelete();
          }}
          className="absolute top-3.5 right-3.5 flex h-6 w-6 items-center justify-center rounded-md bg-black/75 text-zinc-200 opacity-0 backdrop-blur-sm transition hover:bg-red-600 hover:text-white group-hover:opacity-100 focus-visible:opacity-100"
        >
          <Trash2 className="h-3 w-3" />
        </button>
      )}
    </div>
  );
}

interface TemplatePickerProps {
  activeTemplateId: string;
  activeAspectRatio: AspectRatio;
  mediaCount: number;
  customTemplates: CarouselTemplate[];
  onSelectTemplate: (templateOrId: string | CarouselTemplate) => void;
  onSaveCustomTemplate: (name: string) => Promise<CarouselTemplate | null>;
  onDeleteCustomTemplate: (id: string) => Promise<void>;
}

export function TemplatePicker({
  activeTemplateId,
  activeAspectRatio,
  mediaCount,
  customTemplates,
  onSelectTemplate,
  onSaveCustomTemplate,
  onDeleteCustomTemplate,
}: TemplatePickerProps) {
  const [savingOpen, setSavingOpen] = useState(false);
  const [templateName, setTemplateName] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const [selectedRatio, setSelectedRatio] = useState<AspectRatio | 'all'>('all');
  const [selectedBucket, setSelectedBucket] = useState<PhotoCountBucket>('any');
  const [manualSmartCount, setManualSmartCount] = useState<number | null>(null);

  const defaultSmartCount = mediaCount > 0 ? Math.min(12, mediaCount) : 4;
  const smartCount = manualSmartCount ?? defaultSmartCount;
  const smartRatio: AspectRatio = selectedRatio !== 'all' ? selectedRatio : activeAspectRatio;

  const smartTemplates = useMemo(
    () => generateSmartTemplates(smartCount, smartRatio),
    [smartCount, smartRatio],
  );

  const filteredCurated = useMemo(
    () =>
      filterAndRankTemplates(TEMPLATES, {
        ratio: selectedRatio,
        photoBucket: selectedBucket,
        uploadedCount: mediaCount,
        activeRatio: activeAspectRatio,
      }),
    [selectedRatio, selectedBucket, mediaCount, activeAspectRatio],
  );

  useEffect(() => {
    if (savingOpen) {
      inputRef.current?.focus();
    }
  }, [savingOpen]);

  // If user clears all media while 'For N' is selected, revert gracefully to 'any'
  useEffect(() => {
    if (mediaCount === 0 && selectedBucket === 'match') {
      setSelectedBucket('any');
    }
  }, [mediaCount, selectedBucket]);

  const handleSave = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const trimmed = templateName.trim();
    if (!trimmed || isSaving) return;

    setIsSaving(true);
    setSaveError(null);
    try {
      await onSaveCustomTemplate(trimmed);
      setTemplateName('');
      setSavingOpen(false);
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'Failed to save template.');
    } finally {
      setIsSaving(false);
    }
  };

  const hasActiveFilters = selectedRatio !== 'all' || selectedBucket !== 'any';

  return (
    <div className="flex flex-col gap-3 p-3">
      {/* Save Current Layout */}
      {savingOpen ? (
        <form
          onSubmit={(e) => void handleSave(e)}
          className="flex flex-col gap-2 rounded-xl border border-zinc-700/80 bg-zinc-950/70 p-2.5"
        >
          <label htmlFor="custom-template-name" className="text-[11px] font-medium text-zinc-300">
            Template name
          </label>
          <input
            ref={inputRef}
            id="custom-template-name"
            type="text"
            value={templateName}
            onChange={(e) => setTemplateName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                if (e.nativeEvent.isComposing || e.keyCode === 229) return;
                void handleSave();
              } else if (e.key === 'Escape') {
                setSavingOpen(false);
                setSaveError(null);
              }
            }}
            placeholder="e.g. Weekend Editorial"
            className="w-full rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 text-xs text-white placeholder-zinc-500 outline-none focus:border-white/60"
          />
          {saveError && <p className="text-[11px] text-red-400">{saveError}</p>}
          <div className="flex items-center justify-end gap-1.5">
            <button
              type="button"
              onClick={() => {
                setSavingOpen(false);
                setSaveError(null);
              }}
              className="inline-flex h-7 items-center gap-1 rounded-md px-2 text-[11px] font-medium text-zinc-400 hover:bg-white/5 hover:text-zinc-200"
            >
              <X className="h-3 w-3" />
              Cancel
            </button>
            <button
              type="submit"
              disabled={!templateName.trim() || isSaving}
              className="inline-flex h-7 items-center gap-1 rounded-md bg-white px-2.5 text-[11px] font-semibold text-zinc-950 transition hover:bg-zinc-200 disabled:cursor-not-allowed disabled:opacity-40"
            >
              {isSaving ? <Loader2 className="h-3 w-3 animate-spin" /> : <Check className="h-3 w-3" />}
              Save
            </button>
          </div>
        </form>
      ) : (
        <button
          type="button"
          onClick={() => setSavingOpen(true)}
          className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-zinc-700/80 bg-zinc-900 px-3 py-2 text-xs font-medium text-zinc-100 transition hover:border-zinc-600 hover:bg-zinc-800"
        >
          <BookmarkPlus className="h-3.5 w-3.5" />
          Save Current Layout
        </button>
      )}

      {/* Filters */}
      <div className="flex flex-col gap-2 rounded-xl border border-zinc-800/80 bg-zinc-950/50 p-2.5">
        {/* Ratio pills */}
        <div className="flex flex-col gap-1">
          <span className="text-[10px] font-medium tracking-wider text-zinc-500 uppercase">
            Ratio
          </span>
          <div role="group" aria-label="Filter templates by ratio" className="grid grid-cols-5 gap-1">
            {RATIO_OPTIONS.map((option) => {
              const active = selectedRatio === option.id;
              const isProjectRatio = option.id !== 'all' && option.id === activeAspectRatio;
              return (
                <button
                  key={option.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setSelectedRatio(option.id)}
                  className={`relative flex items-center justify-center rounded-md px-1 py-1 text-[10px] font-medium transition tabular-nums ${
                    active
                      ? 'bg-zinc-200 text-zinc-950 shadow-sm'
                      : 'bg-zinc-900/90 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200'
                  }`}
                >
                  {option.label}
                  {isProjectRatio && !active && (
                    <span
                      title="Active canvas ratio"
                      className="absolute top-0.5 right-0.5 h-1 w-1 rounded-full bg-emerald-400"
                    />
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Photo count pills */}
        <div className="flex flex-col gap-1">
          <span className="text-[10px] font-medium tracking-wider text-zinc-500 uppercase">
            Photos
          </span>
          <div role="group" aria-label="Filter templates by photo count" className="flex flex-wrap gap-1">
            {BUCKET_OPTIONS.map((option) => {
              const active = selectedBucket === option.id;
              return (
                <button
                  key={option.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setSelectedBucket(option.id)}
                  className={`rounded-md px-2 py-1 text-[10px] font-medium transition tabular-nums ${
                    active
                      ? 'bg-zinc-200 text-zinc-950 shadow-sm'
                      : 'bg-zinc-900/90 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200'
                  }`}
                >
                  {option.label}
                </button>
              );
            })}
            {mediaCount > 0 && (
              <button
                type="button"
                aria-pressed={selectedBucket === 'match'}
                onClick={() => setSelectedBucket('match')}
                className={`rounded-md px-2 py-1 text-[10px] font-medium transition tabular-nums ${
                  selectedBucket === 'match'
                    ? 'bg-emerald-400 text-zinc-950 shadow-sm'
                    : 'bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25'
                }`}
              >
                For {mediaCount}
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Smart Fit section */}
      <section className="flex flex-col gap-2">
        <div className="flex items-center justify-between gap-2 px-0.5">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <Sparkles className="h-3.5 w-3.5 text-sky-400" />
              <h2 className="text-[11px] font-semibold tracking-wider text-zinc-200 uppercase">
                Smart Fit
              </h2>
            </div>
            <p className="mt-0.5 text-[10px] text-zinc-500 tabular-nums">
              {smartCount} {smartCount === 1 ? 'photo' : 'photos'} · {smartRatio}
            </p>
          </div>

          <div
            role="group"
            aria-label="Smart Fit photo count"
            className="flex shrink-0 items-center rounded-lg border border-zinc-800 bg-zinc-950/80 p-0.5"
          >
            <button
              type="button"
              aria-label="Decrease Smart Fit photo count"
              disabled={smartCount <= 1}
              onClick={() => setManualSmartCount(Math.max(1, smartCount - 1))}
              className="flex h-5 w-5 items-center justify-center rounded text-zinc-300 transition hover:bg-white/10 hover:text-white disabled:cursor-not-allowed disabled:opacity-35"
            >
              <Minus className="h-2.5 w-2.5" />
            </button>
            <button
              type="button"
              title={
                manualSmartCount !== null && mediaCount > 0
                  ? `Reset to ${mediaCount} uploaded`
                  : 'Exact photo count'
              }
              onClick={() => setManualSmartCount(null)}
              className="min-w-[24px] px-1 text-center text-[11px] font-semibold text-white tabular-nums hover:text-sky-300"
            >
              {smartCount}
            </button>
            <button
              type="button"
              aria-label="Increase Smart Fit photo count"
              disabled={smartCount >= 12}
              onClick={() => setManualSmartCount(Math.min(12, smartCount + 1))}
              className="flex h-5 w-5 items-center justify-center rounded text-zinc-300 transition hover:bg-white/10 hover:text-white disabled:cursor-not-allowed disabled:opacity-35"
            >
              <Plus className="h-2.5 w-2.5" />
            </button>
          </div>
        </div>

        {smartTemplates.map((template) => (
          <TemplateCard
            key={template.id}
            template={template}
            isActive={template.id === activeTemplateId}
            onSelect={() => onSelectTemplate(template)}
          />
        ))}
      </section>

      {/* Custom Templates */}
      {customTemplates.length > 0 && (
        <section className="flex flex-col gap-2 pt-1">
          <h2 className="px-0.5 text-[10px] font-semibold tracking-wider text-zinc-400 uppercase">
            Your Templates
          </h2>
          {customTemplates.map((template) => (
            <TemplateCard
              key={template.id}
              template={template}
              isActive={template.id === activeTemplateId}
              onSelect={() => onSelectTemplate(template)}
              onDelete={() => void onDeleteCustomTemplate(template.id)}
            />
          ))}
        </section>
      )}

      {/* Curated Templates */}
      <section className="flex flex-col gap-2 pt-1">
        <div className="flex items-center justify-between px-0.5">
          <h2 className="text-[10px] font-semibold tracking-wider text-zinc-400 uppercase tabular-nums">
            Curated · {filteredCurated.length}
          </h2>
          {hasActiveFilters && (
            <button
              type="button"
              onClick={() => {
                setSelectedRatio('all');
                setSelectedBucket('any');
              }}
              className="text-[10px] font-medium text-zinc-400 hover:text-white"
            >
              Reset
            </button>
          )}
        </div>

        {filteredCurated.length === 0 ? (
          <div className="flex flex-col items-center gap-2 rounded-xl border border-zinc-800/70 bg-zinc-950/30 px-4 py-6 text-center">
            <p className="text-xs text-zinc-400">No curated templates match these filters.</p>
            <button
              type="button"
              onClick={() => {
                setSelectedRatio('all');
                setSelectedBucket('any');
              }}
              className="rounded-md border border-zinc-700 bg-zinc-900 px-2.5 py-1 text-[11px] font-medium text-zinc-200 transition hover:bg-zinc-800"
            >
              Reset filters
            </button>
          </div>
        ) : (
          filteredCurated.map((template) => (
            <TemplateCard
              key={template.id}
              template={template}
              isActive={template.id === activeTemplateId}
              onSelect={() => onSelectTemplate(template)}
            />
          ))
        )}
      </section>
    </div>
  );
}
