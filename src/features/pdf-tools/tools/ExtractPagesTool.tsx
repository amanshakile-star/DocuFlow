import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, FileOutput, Loader2, Trash2 } from 'lucide-react';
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
import { formatPageNumbersSummary, parsePageSelection } from '@/services/pdf/pageRangeParser';
import {
  extractPdfPages,
  PdfToolCancelledError,
  type PdfToolProgress,
} from '@/services/pdf/pdfToolsService';
import { formatBytes, sanitizeFileName } from '@/utils/format';

export function ExtractPagesTool() {
  const { addItem } = useProcessingHistory();
  const loader = useSinglePdfLoader({ withPreviewDoc: true });
  const abortRef = useRef<AbortController | null>(null);

  const [selectedPages, setSelectedPages] = useState<number[]>([]);
  const [rangeText, setRangeText] = useState('');
  const [processing, setProcessing] = useState(false);
  const [progress, setProgress] = useState<PdfToolProgress | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [outputBytes, setOutputBytes] = useState<Uint8Array | null>(null);

  useEffect(() => {
    return () => abortRef.current?.abort();
  }, []);

  const rangeValidation = useMemo(() => {
    if (!loader.loaded || !rangeText.trim()) return { error: undefined };
    return parsePageSelection(rangeText, loader.loaded.pageCount);
  }, [loader.loaded, rangeText]);

  const togglePage = (pageNum: number) => {
    setSelectedPages((prev) => {
      const next = prev.includes(pageNum)
        ? prev.filter((p) => p !== pageNum)
        : [...prev, pageNum].sort((a, b) => a - b);
      setRangeText(next.length > 0 && loader.loaded ? formatPageNumbersSummary(next, loader.loaded.pageCount) : '');
      return next;
    });
    setOutputBytes(null);
    setSuccessMsg(null);
  };

  const handleRangeChange = (value: string) => {
    setRangeText(value);
    setOutputBytes(null);
    setSuccessMsg(null);
    if (!loader.loaded) return;
    if (!value.trim()) {
      setSelectedPages([]);
      return;
    }
    const parsed = parsePageSelection(value, loader.loaded.pageCount);
    if (!parsed.error) {
      setSelectedPages(parsed.pages);
    }
  };

  const handleExtract = async () => {
    if (!loader.loaded || processing) return;
    if (rangeValidation.error || selectedPages.length === 0) {
      loader.setError(rangeValidation.error ?? 'Select at least one page to extract.');
      return;
    }

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setProcessing(true);
    loader.setError(null);
    setSuccessMsg(null);
    setOutputBytes(null);

    const outName = buildPdfDownloadName(loader.loaded.file.name, '-extracted');
    const summary = formatPageNumbersSummary(selectedPages, loader.loaded.pageCount);

    try {
      const res = await extractPdfPages({
        fileBytes: loader.loaded.bytes,
        pageNumbers: selectedPages,
        signal: controller.signal,
        onProgress: setProgress,
      });

      setOutputBytes(res.pdfBytes);
      downloadPdfFile(res.pdfBytes, outName);
      setSuccessMsg(
        `Extracted ${res.pageCount} page(s) (${summary}) into ${outName} (${formatBytes(res.pdfBytes.byteLength)}).`,
      );

      addItem({
        operationType: 'pdf-tools',
        originalFileName: sanitizeFileName(loader.loaded.file.name),
        fileType: 'application/pdf',
        fileSize: loader.loaded.file.size,
        pageCount: loader.loaded.pageCount,
        selectedPages: `Extract (${summary})`,
        processingStatus: 'completed',
        createdAt: new Date(),
        completedAt: new Date(),
      });
    } catch (err) {
      if (err instanceof PdfToolCancelledError) {
        loader.setError('Extraction was cancelled.');
      } else {
        loader.setError(err instanceof Error ? err.message : 'Extraction failed.');
      }
    } finally {
      if (abortRef.current === controller) abortRef.current = null;
      setProcessing(false);
      setProgress(null);
    }
  };

  const outName = loader.loaded
    ? buildPdfDownloadName(loader.loaded.file.name, '-extracted')
    : 'extracted.pdf';

  return (
    <div className="space-y-5">
      {!loader.loaded && !loader.loading && (
        <PdfDropzone
          disabled={processing}
          onPdfSelected={(file, warn) => {
            setSelectedPages([]);
            setRangeText('');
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
          <div className="flex flex-wrap items-start justify-between gap-2 border-b border-slate-100 pb-3 dark:border-slate-800">
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {loader.loaded.file.name}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {loader.loaded.pageCount} pages · {selectedPages.length} selected for extraction
              </p>
            </div>
            <button
              type="button"
              disabled={processing}
              onClick={() => {
                loader.reset();
                setSelectedPages([]);
                setRangeText('');
                setOutputBytes(null);
                setSuccessMsg(null);
              }}
              aria-label="Clear PDF"
              className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800"
            >
              <Trash2 className="h-4 w-4" />
            </button>
          </div>

          <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
            <div className="flex-1">
              <label
                htmlFor="extract-range-input"
                className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
              >
                Pages or ranges to extract (e.g. <code>1-3, 5, 8</code>)
              </label>
              <input
                id="extract-range-input"
                type="text"
                value={rangeText}
                disabled={processing}
                onChange={(e) => handleRangeChange(e.target.value)}
                placeholder="Click pages below or type ranges (e.g. 1-3, 5)"
                className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={processing}
                onClick={() => {
                  const all = Array.from({ length: loader.loaded!.pageCount }, (_, i) => i + 1);
                  setSelectedPages(all);
                  setRangeText(`1-${loader.loaded!.pageCount}`);
                }}
                className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200"
              >
                Select All
              </button>
              <button
                type="button"
                disabled={processing || selectedPages.length === 0}
                onClick={() => {
                  setSelectedPages([]);
                  setRangeText('');
                }}
                className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-medium text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300"
              >
                Clear
              </button>
            </div>
          </div>

          {rangeValidation.error && (
            <p role="alert" className="text-xs text-rose-600 dark:text-rose-400">
              {rangeValidation.error}
            </p>
          )}

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 md:grid-cols-5">
            {Array.from({ length: loader.loaded.pageCount }, (_, idx) => {
              const pageNum = idx + 1;
              const isSelected = selectedPages.includes(pageNum);
              return (
                <button
                  key={pageNum}
                  type="button"
                  disabled={processing}
                  onClick={() => togglePage(pageNum)}
                  aria-pressed={isSelected}
                  aria-label={`Select page ${pageNum}`}
                  className={`flex flex-col overflow-hidden rounded-xl border p-2 text-left transition-all ${
                    isSelected
                      ? 'border-blue-600 bg-blue-50/50 ring-2 ring-blue-600/20 dark:border-blue-400 dark:bg-blue-950/30'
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
                    <span>Page {pageNum}</span>
                    {isSelected && <Check className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />}
                  </div>
                </button>
              );
            })}
          </div>

          <div className="flex justify-end pt-2">
            <button
              type="button"
              disabled={processing || selectedPages.length === 0 || Boolean(rangeValidation.error)}
              onClick={() => void handleExtract()}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
            >
              <FileOutput className="h-4 w-4" />
              Extract {selectedPages.length} Page(s)
            </button>
          </div>
        </section>
      )}
    </div>
  );
}

