import { useEffect, useRef, useState } from 'react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import { Loader2 } from 'lucide-react';
import { renderPdfPageToCanvas } from '@/services/pdf/pdfTextService';

interface PdfPageThumbnailProps {
  pdfDoc: PDFDocumentProxy;
  pageNumber: number;
  rotationDeg?: number;
  targetWidth?: number;
  className?: string;
}

export function PdfPageThumbnail({
  pdfDoc,
  pageNumber,
  rotationDeg = 0,
  targetWidth = 220,
  className = '',
}: PdfPageThumbnailProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [rendering, setRendering] = useState(true);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;
    let observer: IntersectionObserver | null = null;
    let started = false;
    let cancelRender: (() => void) | undefined;

    const draw = () => {
      if (started || !canvasRef.current) return;
      started = true;
      setRendering(true);
      setFailed(false);

      renderPdfPageToCanvas({
        pdfDoc,
        pageNumber,
        canvas: canvasRef.current,
        targetWidth,
      })
        .then((res) => {
          cancelRender = res.cancel;
        })
        .catch((err) => {
          if (!active) return;
          if (err instanceof Error && err.name === 'RenderingCancelledException') return;
          setFailed(true);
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
            draw();
          }
        },
        { rootMargin: '120px' },
      );
      observer.observe(containerRef.current);
    } else {
      draw();
    }

    return () => {
      active = false;
      observer?.disconnect();
      cancelRender?.();
    };
  }, [pdfDoc, pageNumber, targetWidth]);

  return (
    <div
      ref={containerRef}
      className={`relative flex aspect-[3/4] w-full items-center justify-center overflow-hidden rounded-lg bg-slate-100 p-2 dark:bg-slate-950 ${className}`}
    >
      <canvas
        ref={canvasRef}
        aria-label={`Thumbnail of page ${pageNumber}`}
        style={{
          transform: rotationDeg ? `rotate(${rotationDeg}deg)` : undefined,
        }}
        className="max-h-full max-w-full rounded bg-white object-contain shadow-xs transition-transform duration-200"
      />
      {rendering && (
        <div className="absolute inset-0 flex items-center justify-center bg-slate-100/70 dark:bg-slate-950/70">
          <Loader2 className="h-4 w-4 animate-spin text-blue-600" />
        </div>
      )}
      {failed && (
        <span className="absolute inset-x-2 text-center text-[11px] text-rose-600 dark:text-rose-400">
          Preview error
        </span>
      )}
    </div>
  );
}

