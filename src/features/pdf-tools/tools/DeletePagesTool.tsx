import { useEffect, useMemo, useRef, useState } from 'react';
import { AlertCircle, Loader2, Trash2 } from 'lucide-react';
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
import { formatPageNumbersSummary } from '@/services/pdf/pageRangeParser';
import {
  deletePdfPages,
  PdfToolCancelledError,
  type PdfToolProgress,
} from '@/services/pdf/pdfToolsService';
import { formatBytes, sanitizeFileName } from '@/utils/format';

export function DeletePagesTool() {
  const { addItem } = useProcessingHistory();
  const loader = useSinglePdfLoader({ withPreviewDoc: true });
  const abortRef = useRef<AbortController | null>(null);

  const [pagesToDelete, setPagesToDelete] = useState<number[]>([]);
  const [processing, setProcessing] = useState(false);
  const [progress, setProgress] = useState<PdfToolProgress | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [outputBytes, setOutputBytes] = useState<Uint8Array | null>(null);

  useEffect(() => {
    return () => abortRef.current?.abort();
  }, []);

  const remainingPages = useMemo(() => {
    if (!loader.loaded) return [];
    const delSet = new Set(pagesToDelete);
    return Array.from({ length: loader.loaded.pageCount }, (_, i) => i + 1).filter(
      (p) => !delSet.has(p),
    );
  }, [loader.loaded, pagesToDelete]);

  const toggleDeletePage = (pageNum: number) => {
    setPagesToDelete((prev) =>
      prev.includes(pageNum)
        ? prev.filter((p) => p !== pageNum)
        : [...prev, pageNum].sort((a, b) => a - b),
    );
    setOutputBytes(null);
    setSuccessMsg(null);
  };

  const handleExport = async () => {
    if (!loader.loaded || processing) return;
    if (remainingPages.length === 0) {
      loader.setError('Cannot delete all pages. At least one page must remain.');
      return;
    }
    if (pagesToDelete.length === 0) {
      loader.setError('Select at least one page to delete.');
      return;
    }

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setProcessing(true);
    loader.setError(null);
    setSuccessMsg(null);
    setOutputBytes(null);

    const outName = buildPdfDownloadName(loader.loaded.file.name, '-trimmed');
    const deletedSummary = formatPageNumbersSummary(pagesToDelete, loader.loaded.pageCount);

    try {
      const res = await deletePdfPages({
        fileBytes: loader.loaded.bytes,
        pagesToDelete,
        signal: controller.signal,
        onProgress: setProgress,
      });

      setOutputBytes(res.pdfBytes);
      downloadPdfFile(res.pdfBytes, outName);
      setSuccessMsg(
        `Removed ${pagesToDelete.length} page(s). Exported ${res.pageCount} remaining page(s) as ${outName} (${formatBytes(res.pdfBytes.byteLength)}).`,
      );

      addItem({
        operationType: 'pdf-tools',
        originalFileName: sanitizeFileName(loader.loaded.file.name),
        fileType: 'application/pdf',
        fileSize: loader.loaded.file.size,
        pageCount: loader.loaded.pageCount,
        selectedPages: `Deleted (${deletedSummary})`,
        processingStatus: 'completed',
        createdAt: new Date(),
        completedAt: new Date(),
      });
    } catch (err) {
      if (err instanceof PdfToolCancelledError) {
        loader.setError('Page deletion was cancelled.');
      } else {
        loader.setError(err instanceof Error ? err.message : 'Failed to delete pages.');
      }
    } finally {
      if (abortRef.current === controller) abortRef.current = null;
      setProcessing(false);
      setProgress(null);
    }
  };

  const allDeleted = Boolean(loader.loaded && remainingPages.length === 0);
  const outName = loader.loaded
    ? buildPdfDownloadName(loader.loaded.file.name, '-trimmed')
    : 'trimmed.pdf';

  return (
    <div className="space-y-5">
      {!loader.loaded && !loader.loading && (
        <PdfDropzone
          disabled={processing}
          onPdfSelected={(file, warn) => {
            setPagesToDelete([]);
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
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3 dark:border-slate-800">
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {loader.loaded.file.name}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {pagesToDelete.length} marked for deletion · {remainingPages.length} remaining page(s)
              </p>
            </div>
            <div className="flex items-center gap-2">
              {pagesToDelete.length > 0 && (
                <button
                  type="button"
                  disabled={processing}
                  onClick={() => setPagesToDelete([])}
                  className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200"
                >
                  Restore All
                </button>
              )}
              <button
                type="button"
                disabled={processing}
                onClick={() => {
                  loader.reset();
                  setPagesToDelete([]);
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

          {allDeleted && (
            <div
              role="alert"
              className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-200"
            >
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>At least one page must remain in the PDF. Unmark one or more pages to export.</span>
            </div>
          )}

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 md:grid-cols-5">
            {Array.from({ length: loader.loaded.pageCount }, (_, idx) => {
              const pageNum = idx + 1;
              const marked = pagesToDelete.includes(pageNum);
              return (
                <button
                  key={pageNum}
                  type="button"
                  disabled={processing}
                  onClick={() => toggleDeletePage(pageNum)}
                  aria-pressed={marked}
                  aria-label={marked ? `Keep page ${pageNum}` : `Mark page ${pageNum} for deletion`}
                  className={`flex flex-col overflow-hidden rounded-xl border p-2 text-left transition-all ${
                    marked
                      ? 'border-rose-500 bg-rose-50/70 opacity-65 ring-2 ring-rose-500/20 dark:border-rose-500 dark:bg-rose-950/30'
                      : 'border-slate-200 hover:border-slate-300 dark:border-slate-800'
                  }`}
                >
                  {loader.loaded?.pdfDoc ? (
                    <PdfPageThumbnail pdfDoc={loader.loaded.pdfDoc} pageNumber={pageNum} />
                  ) : (
                    <div className="flex aspect-[3/4] items-center justify-center rounded-lg bg-slate-100 text-xs font-semibold text-slate-500 dark:bg-slate-800">
                      Page {pageNum}
                    </div>
                  )}
                  <div className="mt-2 flex items-center justify-between text-xs font-semibold">
                    <span className={marked ? 'line-through text-rose-700 dark:text-rose-300' : ''}>
                      Page {pageNum}
                    </span>
                    <span className={`text-[11px] ${marked ? 'text-rose-600' : 'text-slate-400'}`}>
                      {marked ? 'Delete' : 'Keep'}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>

          <div className="flex justify-end pt-2">
            <button
              type="button"
              disabled={processing || pagesToDelete.length === 0 || remainingPages.length === 0}
              onClick={() => void handleExport()}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
            >
              <Trash2 className="h-4 w-4" />
              Export Remaining ({remainingPages.length} pages)
            </button>
          </div>
        </section>
      )}
    </div>
  );
}

