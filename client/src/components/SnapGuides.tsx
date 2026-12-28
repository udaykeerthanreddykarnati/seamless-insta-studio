import type { SnapGuide } from '../hooks/useCanvasInteractions';

interface SnapGuidesProps {
  guides: SnapGuide[];
  displaySlideW: number;
  displaySlideH: number;
  totalWidth: number;
}

export function SnapGuides({
  guides,
  displaySlideW,
  displaySlideH,
  totalWidth,
}: SnapGuidesProps) {
  if (guides.length === 0) return null;

  return (
    <div
      className="pointer-events-none absolute inset-0 z-50 overflow-visible"
      aria-hidden="true"
    >
      {guides.map((guide, index) => {
        const isSlide = guide.kind === 'slide';
        const lineColor = isSlide ? '#38bdf8' : '#f472b6';
        const glowColor = isSlide
          ? 'rgba(56, 189, 248, 0.45)'
          : 'rgba(244, 114, 182, 0.45)';

        if (guide.axis === 'x') {
          const left = guide.pos * displaySlideW;
          return (
            <div
              key={`x-${guide.kind}-${guide.pos.toFixed(4)}-${index}`}
              className="absolute -top-3 -bottom-3 w-px"
              style={{
                left: `${left}px`,
                backgroundColor: lineColor,
                boxShadow: `0 0 0 0.5px rgba(0, 0, 0, 0.35), 0 0 6px ${glowColor}`,
              }}
            />
          );
        }

        const top = guide.pos * displaySlideH;
        return (
          <div
            key={`y-${guide.kind}-${guide.pos.toFixed(4)}-${index}`}
            className="absolute -left-3 h-px"
            style={{
              top: `${top}px`,
              width: `${totalWidth + 24}px`,
              backgroundColor: lineColor,
              boxShadow: `0 0 0 0.5px rgba(0, 0, 0, 0.35), 0 0 6px ${glowColor}`,
            }}
          />
        );
      })}
    </div>
  );
}
