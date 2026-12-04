import { useEffect, useRef, useState } from 'react';
import type { PptxRenderer } from 'pptx-browser';
import { Check, Loader2 } from 'lucide-react';
import { renderPptxSlideToCanvas } from '@/services/powerpoint/pptxToPdfService';

interface SlideThumbnailCardProps {
  renderer: PptxRenderer;
  slideIndex: number;
  selected: boolean;
  isActivePreview: boolean;
  onSelectPreview: (slideIndex: number) => void;
  onToggleInclude: (slideIndex: number) => void;
  disabled?: boolean;
}

export function SlideThumbnailCard({
  renderer,
  slideIndex,
  selected,
  isActivePreview,
  onSelectPreview,
  onToggleInclude,
  disabled = false,
}: SlideThumbnailCardProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [rendering, setRendering] = useState(true);
  const [renderError, setRenderError] = useState(false);

  useEffect(() => {
    let active = true;
    let observer: IntersectionObserver | null = null;
    let started = false;

    const drawThumbnail = () => {
      if (started || !canvasRef.current) return;
      started = true;
      setRendering(true);
      setRenderError(false);

      renderPptxSlideToCanvas(renderer, slideIndex, canvasRef.current, 320)
        .catch(() => {
          if (active) setRenderError(true);
        })
        .finally(() => {
          if (active) setRendering(false);
        });
    };

    if (typeof IntersectionObserver !== 'undefined' && containerRef.current) {
      observer = new IntersectionObserver(
        (entries) => {
          if (entries.some((e) => e.isIntersecting)) {
            observer?.disconnect();
            drawThumbnail();
          }
        },
        { rootMargin: '120px' },
      );
      observer.observe(containerRef.current);
    } else {
      drawThumbnail();
    }

    return () => {
      active = false;
      observer?.disconnect();
    };
  }, [renderer, slideIndex]);

  const slideNumber = slideIndex + 1;

  return (
    <div
      ref={containerRef}
      className={`group relative flex flex-col overflow-hidden rounded-xl border bg-white transition-all dark:bg-slate-900 ${
        isActivePreview
          ? 'border-blue-600 ring-2 ring-blue-600/20 dark:border-blue-400'
          : selected
            ? 'border-slate-300 dark:border-slate-700'
            : 'border-slate-200 opacity-75 dark:border-slate-800'
      }`}
    >
      <button
        type="button"
        onClick={() => onSelectPreview(slideIndex)}
        aria-label={`Preview slide ${slideNumber}`}
        className="relative flex aspect-video w-full items-center justify-center overflow-hidden bg-slate-100 dark:bg-slate-950"
      >
        <canvas
          ref={canvasRef}
          aria-label={`Slide ${slideNumber} thumbnail`}
          className="h-full w-full object-contain"
        />
        {rendering && (
          <div className="absolute inset-0 flex items-center justify-center bg-slate-100/70 dark:bg-slate-950/70">
            <Loader2 className="h-4 w-4 animate-spin text-blue-600" />
          </div>
        )}
        {renderError && (
          <span className="absolute inset-x-2 text-center text-[11px] text-rose-600 dark:text-rose-400">
            Preview error
          </span>
        )}
      </button>

      <div className="flex items-center justify-between gap-2 border-t border-slate-100 px-2.5 py-2 dark:border-slate-800">
        <button
          type="button"
          onClick={() => onSelectPreview(slideIndex)}
          className="text-xs font-semibold text-slate-700 hover:text-blue-600 dark:text-slate-200 dark:hover:text-blue-400"
        >
          Slide {slideNumber}
        </button>

        <button
          type="button"
          disabled={disabled}
          onClick={() => onToggleInclude(slideIndex)}
          aria-pressed={selected}
          aria-label={
            selected ? `Deselect slide ${slideNumber}` : `Select slide ${slideNumber}`
          }
          className={`inline-flex h-6 items-center gap-1 rounded-md px-2 text-[11px] font-semibold transition-colors disabled:opacity-50 ${
            selected
              ? 'bg-blue-600 text-white hover:bg-blue-700'
              : 'border border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
          }`}
        >
          {selected && <Check className="h-3 w-3" />}
          <span>{selected ? 'Included' : 'Skip'}</span>
        </button>
      </div>
    </div>
  );
}

