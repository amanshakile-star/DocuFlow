import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, ArrowUpDown, Loader2, RotateCcw, Trash2 } from 'lucide-react';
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
  reorderPdfPages,
  type PdfToolProgress,
} from '@/services/pdf/pdfToolsService';
import { formatBytes, sanitizeFileName } from '@/utils/format';

export function ReorderPagesTool() {
  const { addItem } = useProcessingHistory();
  const loader = useSinglePdfLoader({ withPreviewDoc: true });
  const abortRef = useRef<AbortController | null>(null);

  const [pageOrder, setPageOrder] = useState<number[]>([]);
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [processing, setProcessing] = useState(false);
  const [progress, setProgress] = useState<PdfToolProgress | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [outputBytes, setOutputBytes] = useState<Uint8Array | null>(null);

  useEffect(() => {
    return () => abortRef.current?.abort();
  }, []);

  useEffect(() => {
    if (loader.loaded) {
      setPageOrder(Array.from({ length: loader.loaded.pageCount }, (_, i) => i + 1));
    } else {
      setPageOrder([]);
    }
  }, [loader.loaded]);

  const movePage = (fromIndex: number, toIndex: number) => {
    if (toIndex < 0 || toIndex >= pageOrder.length || fromIndex === toIndex) return;
    setPageOrder((prev) => {
      const next = [...prev];
      const [moved] = next.splice(fromIndex, 1);
      next.splice(toIndex, 0, moved);
      return next;
    });
    setOutputBytes(null);
    setSuccessMsg(null);
  };

  const handleExport = async () => {
    if (!loader.loaded || processing || pageOrder.length === 0) return;

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setProcessing(true);
    loader.setError(null);
    setSuccessMsg(null);
    setOutputBytes(null);

    const outName = buildPdfDownloadName(loader.loaded.file.name, '-reordered');

    try {
      const res = await reorderPdfPages({
        fileBytes: loader.loaded.bytes,
        newPageOrder: pageOrder,
        signal: controller.signal,
        onProgress: setProgress,
      });

      setOutputBytes(res.pdfBytes);
      downloadPdfFile(res.pdfBytes, outName);
      setSuccessMsg(
        `Saved reordered PDF (${res.pageCount} pages, ${formatBytes(res.pdfBytes.byteLength)}) as ${outName}.`,
      );

      addItem({
        operationType: 'pdf-tools',
        originalFileName: sanitizeFileName(loader.loaded.file.name),
        fileType: 'application/pdf',
        fileSize: loader.loaded.file.size,
        pageCount: loader.loaded.pageCount,
        selectedPages: `Reordered (${pageOrder.slice(0, 10).join(', ')}${pageOrder.length > 10 ? '...' : ''})`.slice(0, 100),
        processingStatus: 'completed',
        createdAt: new Date(),
        completedAt: new Date(),
      });
    } catch (err) {
      if (err instanceof PdfToolCancelledError) {
        loader.setError('Reorder export was cancelled.');
      } else {
        loader.setError(err instanceof Error ? err.message : 'Failed to reorder pages.');
      }
    } finally {
      if (abortRef.current === controller) abortRef.current = null;
      setProcessing(false);
      setProgress(null);
    }
  };

  const outName = loader.loaded
    ? buildPdfDownloadName(loader.loaded.file.name, '-reordered')
    : 'reordered.pdf';

  return (
    <div className="space-y-5">
      {!loader.loaded && !loader.loading && (
        <PdfDropzone
          disabled={processing}
          onPdfSelected={(file, warn) => {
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
          <span>Rendering page thumbnails...</span>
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
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3 dark:border-slate-800">
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {loader.loaded.file.name}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Drag cards or use the arrow buttons to rearrange {pageOrder.length} pages.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={processing}
                onClick={() =>
                  setPageOrder(
                    Array.from({ length: loader.loaded!.pageCount }, (_, i) => i + 1),
                  )
                }
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Reset Order
              </button>
              <button
                type="button"
                disabled={processing}
                onClick={() => {
                  loader.reset();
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
            {pageOrder.map((origPageNum, idx) => (
              <div
                key={`pos-${idx}-page-${origPageNum}`}
                draggable={!processing}
                onDragStart={() => setDragIndex(idx)}
                onDragOver={(e) => e.preventDefault()}
                onDrop={() => {
                  if (dragIndex !== null) {
                    movePage(dragIndex, idx);
                    setDragIndex(null);
                  }
                }}
                className="flex flex-col rounded-xl border border-slate-200 bg-slate-50/70 p-2 dark:border-slate-800 dark:bg-slate-950/40"
              >
                {loader.loaded?.pdfDoc ? (
                  <PdfPageThumbnail pdfDoc={loader.loaded.pdfDoc} pageNumber={origPageNum} />
                ) : (
                  <div className="flex aspect-[3/4] items-center justify-center rounded-lg bg-slate-100 text-xs font-semibold text-slate-500 dark:bg-slate-800">
                    Page {origPageNum}
                  </div>
                )}

                <div className="mt-2 flex items-center justify-between gap-1">
                  <span className="text-[11px] font-semibold text-slate-700 dark:text-slate-300">
                    #{idx + 1} (p.{origPageNum})
                  </span>
                  <div className="flex items-center gap-0.5">
                    <button
                      type="button"
                      disabled={processing || idx === 0}
                      onClick={() => movePage(idx, idx - 1)}
                      aria-label={`Move page ${origPageNum} earlier`}
                      className="rounded p-1 text-slate-600 hover:bg-slate-200 disabled:opacity-30 dark:text-slate-300 dark:hover:bg-slate-800"
                    >
                      <ArrowLeft className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={processing || idx === pageOrder.length - 1}
                      onClick={() => movePage(idx, idx + 1)}
                      aria-label={`Move page ${origPageNum} later`}
                      className="rounded p-1 text-slate-600 hover:bg-slate-200 disabled:opacity-30 dark:text-slate-300 dark:hover:bg-slate-800"
                    >
                      <ArrowRight className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>

          <div className="flex justify-end pt-2">
            <button
              type="button"
              disabled={processing}
              onClick={() => void handleExport()}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
            >
              <ArrowUpDown className="h-4 w-4" />
              Export Reordered PDF
            </button>
          </div>
        </section>
      )}
    </div>
  );
}

