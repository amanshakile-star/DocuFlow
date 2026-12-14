import { useEffect, useMemo, useRef, useState } from 'react';
import { Loader2, RotateCcw, RotateCw, Trash2 } from 'lucide-react';
import { PdfDropzone } from '@/components/upload/PdfDropzone';
import { ImageValidationBanner } from '@/components/upload/ImageDropzone';
import { PdfPageThumbnail } from '../components/PdfPageThumbnail';
import { ToolProgressBar, ToolSuccessBanner } from '../components/ToolProgressBar';
import { useSinglePdfLoader } from '../components/useSinglePdfLoader';
import { useProcessingHistory } from '@/hooks/useProcessingHistory';
import {
  buildPdfDownloadName,
  downloadPdfFile,
} from '@/services/downloads/pdfDownload';
import {
  PdfToolCancelledError,
  rotatePdfPages,
  type PdfToolProgress,
  type RotationDelta,
} from '@/services/pdf/pdfToolsService';
import { formatBytes, sanitizeFileName } from '@/utils/format';

export function RotatePagesTool() {
  const { addItem } = useProcessingHistory();
  const loader = useSinglePdfLoader({ withPreviewDoc: true });
  const abortRef = useRef<AbortController | null>(null);

  const [rotations, setRotations] = useState<Record<number, RotationDelta>>({});
  const [processing, setProcessing] = useState(false);
  const [progress, setProgress] = useState<PdfToolProgress | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [outputBytes, setOutputBytes] = useState<Uint8Array | null>(null);

  useEffect(() => {
    return () => abortRef.current?.abort();
  }, []);

  const rotatedCount = useMemo(
    () => Object.values(rotations).filter((deg) => deg !== 0).length,
    [rotations],
  );

  const rotateSinglePage = (pageNum: number, delta: 90 | 180 | 270) => {
    setRotations((prev) => {
      const next = (((prev[pageNum] ?? 0) + delta) % 360) as RotationDelta;
      return { ...prev, [pageNum]: next };
    });
    setOutputBytes(null);
    setSuccessMsg(null);
  };

  const rotateAllPages = (delta: 90 | 180 | 270) => {
    if (!loader.loaded) return;
    setRotations((prev) => {
      const next: Record<number, RotationDelta> = {};
      for (let p = 1; p <= loader.loaded!.pageCount; p++) {
        next[p] = (((prev[p] ?? 0) + delta) % 360) as RotationDelta;
      }
      return next;
    });
    setOutputBytes(null);
    setSuccessMsg(null);
  };

  const handleExport = async () => {
    if (!loader.loaded || processing || rotatedCount === 0) return;

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setProcessing(true);
    loader.setError(null);
    setSuccessMsg(null);
    setOutputBytes(null);

    const outName = buildPdfDownloadName(loader.loaded.file.name, '-rotated');

    try {
      const res = await rotatePdfPages({
        fileBytes: loader.loaded.bytes,
        rotationsByPage: rotations,
        signal: controller.signal,
        onProgress: setProgress,
      });

      setOutputBytes(res.pdfBytes);
      downloadPdfFile(res.pdfBytes, outName);
      setSuccessMsg(
        `Applied rotation to ${rotatedCount} page(s) and exported ${outName} (${formatBytes(res.pdfBytes.byteLength)}).`,
      );

      addItem({
        operationType: 'pdf-tools',
        originalFileName: sanitizeFileName(loader.loaded.file.name),
        fileType: 'application/pdf',
        fileSize: loader.loaded.file.size,
        pageCount: loader.loaded.pageCount,
        selectedPages: `Rotated ${rotatedCount} page(s)`,
        processingStatus: 'completed',
        createdAt: new Date(),
        completedAt: new Date(),
      });
    } catch (err) {
      if (err instanceof PdfToolCancelledError) {
        loader.setError('Rotation was cancelled.');
      } else {
        loader.setError(err instanceof Error ? err.message : 'Rotation failed.');
      }
    } finally {
      if (abortRef.current === controller) abortRef.current = null;
      setProcessing(false);
      setProgress(null);
    }
  };

  const outName = loader.loaded
    ? buildPdfDownloadName(loader.loaded.file.name, '-rotated')
    : 'rotated.pdf';

  return (
    <div className="space-y-5">
      {!loader.loaded && !loader.loading && (
        <PdfDropzone
          disabled={processing}
          onPdfSelected={(file, warn) => {
            setRotations({});
            setOutputBytes(null);
            setSuccessMsg(null);
            void loader.selectFile(file, warn);
          }}
          onValidationError={(msg) => loader.setError(msg)}
        />
      )}

      {loader.loading && (
        <div className="flex items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-white p-8 text-sm text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300">
          <Loader2 className="h-5 w-5 animate-spin text-blue-600" />
          <span>Loading PDF pages...</span>
        </div>
      )}

      <ImageValidationBanner error={loader.error} warning={loader.warning} />
      <ToolProgressBar progress={progress} onCancel={() => abortRef.current?.abort()} />
      <ToolSuccessBanner
        message={successMsg}
        onDownloadAgain={
          outputBytes ? () => downloadPdfFile(outputBytes, outName) : undefined
        }
      />

      {loader.loaded && (
        <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3 dark:border-slate-800">
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {loader.loaded.file.name}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {loader.loaded.pageCount} pages · {rotatedCount} page(s) rotated
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                disabled={processing}
                onClick={() => rotateAllPages(90)}
                className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200"
              >
                All +90°
              </button>
              <button
                type="button"
                disabled={processing}
                onClick={() => rotateAllPages(180)}
                className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200"
              >
                All +180°
              </button>
              <button
                type="button"
                disabled={processing}
                onClick={() => rotateAllPages(270)}
                className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200"
              >
                All +270°
              </button>
              <button
                type="button"
                disabled={processing || rotatedCount === 0}
                onClick={() => setRotations({})}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50 disabled:opacity-40 dark:border-slate-700 dark:text-slate-300"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Reset
              </button>
              <button
                type="button"
                disabled={processing}
                onClick={() => {
                  loader.reset();
                  setRotations({});
                  setOutputBytes(null);
                  setSuccessMsg(null);
                }}
                aria-label="Clear PDF"
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 md:grid-cols-5">
            {Array.from({ length: loader.loaded.pageCount }, (_, idx) => {
              const pageNum = idx + 1;
              const angle = rotations[pageNum] ?? 0;
              return (
                <div
                  key={pageNum}
                  className="flex flex-col rounded-xl border border-slate-200 p-2 dark:border-slate-800"
                >
                  {loader.loaded?.pdfDoc ? (
                    <PdfPageThumbnail
                      pdfDoc={loader.loaded.pdfDoc}
                      pageNumber={pageNum}
                      rotationDeg={angle}
                    />
                  ) : (
                    <div className="flex aspect-[3/4] items-center justify-center rounded-lg bg-slate-100 text-xs font-semibold text-slate-500 dark:bg-slate-800">
                      Page {pageNum} ({angle}°)
                    </div>
                  )}

                  <div className="mt-2 flex items-center justify-between gap-1">
                    <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                      p.{pageNum} {angle > 0 ? `(${angle}°)` : ''}
                    </span>
                    <button
                      type="button"
                      disabled={processing}
                      onClick={() => rotateSinglePage(pageNum, 90)}
                      aria-label={`Rotate page ${pageNum} by 90 degrees`}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                    >
                      <RotateCw className="h-3 w-3" />
                      90°
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="flex justify-end pt-2">
            <button
              type="button"
              disabled={processing || rotatedCount === 0}
              onClick={() => void handleExport()}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
            >
              <RotateCw className="h-4 w-4" />
              Export Rotated PDF
            </button>
          </div>
        </section>
      )}
    </div>
  );
}

