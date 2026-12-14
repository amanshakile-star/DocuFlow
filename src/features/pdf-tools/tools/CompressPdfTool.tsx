import { useEffect, useRef, useState } from 'react';
import { AlertTriangle, Download, FileArchive, Info, Loader2, Trash2 } from 'lucide-react';
import { PdfDropzone } from '@/components/upload/PdfDropzone';
import { ImageValidationBanner } from '@/components/upload/ImageDropzone';
import { ToolProgressBar } from '../components/ToolProgressBar';
import { useSinglePdfLoader } from '../components/useSinglePdfLoader';
import { useProcessingHistory } from '@/hooks/useProcessingHistory';
import {
  buildPdfDownloadName,
  downloadPdfFile,
} from '@/services/downloads/pdfDownload';
import {
  compressPdfDocument,
  PdfToolCancelledError,
  type PdfCompressionResult,
  type PdfToolProgress,
} from '@/services/pdf/pdfToolsService';
import { formatBytes, sanitizeFileName } from '@/utils/format';

export function CompressPdfTool() {
  const { addItem } = useProcessingHistory();
  const loader = useSinglePdfLoader({ withPreviewDoc: false });
  const abortRef = useRef<AbortController | null>(null);

  const [mode, setMode] = useState<'lossless' | 'rasterize'>('lossless');
  const [dpi, setDpi] = useState<number>(120);
  const [quality, setQuality] = useState<number>(0.72);
  const [processing, setProcessing] = useState(false);
  const [progress, setProgress] = useState<PdfToolProgress | null>(null);
  const [result, setResult] = useState<PdfCompressionResult | null>(null);

  useEffect(() => {
    return () => abortRef.current?.abort();
  }, []);

  const handleCompress = async () => {
    if (!loader.loaded || processing) return;

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setProcessing(true);
    loader.setError(null);
    setResult(null);

    try {
      const compressed = await compressPdfDocument({
        fileBytes: loader.loaded.bytes,
        mode,
        dpi,
        quality,
        signal: controller.signal,
        onProgress: setProgress,
      });
      setResult(compressed);

      addItem({
        operationType: 'pdf-tools',
        originalFileName: sanitizeFileName(loader.loaded.file.name),
        fileType: 'application/pdf',
        fileSize: loader.loaded.file.size,
        pageCount: loader.loaded.pageCount,
        selectedPages: `Compress (${mode})`,
        processingStatus: 'completed',
        createdAt: new Date(),
        completedAt: new Date(),
      });
    } catch (err) {
      if (err instanceof PdfToolCancelledError) {
        loader.setError('Compression was cancelled.');
      } else {
        loader.setError(err instanceof Error ? err.message : 'Compression failed.');
      }
    } finally {
      if (abortRef.current === controller) abortRef.current = null;
      setProcessing(false);
      setProgress(null);
    }
  };

  const outName = loader.loaded
    ? buildPdfDownloadName(loader.loaded.file.name, '-compressed')
    : 'compressed.pdf';

  return (
    <div className="space-y-5">
      {!loader.loaded && !loader.loading && (
        <PdfDropzone
          disabled={processing}
          onPdfSelected={(file, warn) => {
            setResult(null);
            void loader.selectFile(file, warn);
          }}
          onValidationError={(msg) => loader.setError(msg)}
        />
      )}

      {loader.loading && (
        <div className="flex items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-white p-8 text-sm text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300">
          <Loader2 className="h-5 w-5 animate-spin text-blue-600" />
          <span>Inspecting PDF...</span>
        </div>
      )}

      <ImageValidationBanner error={loader.error} warning={loader.warning} />
      <ToolProgressBar progress={progress} onCancel={() => abortRef.current?.abort()} />

      {loader.loaded && (
        <section className="space-y-5 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-start justify-between gap-2 border-b border-slate-100 pb-3 dark:border-slate-800">
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {loader.loaded.file.name}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {loader.loaded.pageCount} pages · Original size: {formatBytes(loader.loaded.file.size)}
              </p>
            </div>
            <button
              type="button"
              disabled={processing}
              onClick={() => {
                loader.reset();
                setResult(null);
              }}
              aria-label="Clear PDF"
              className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800"
            >
              <Trash2 className="h-4 w-4" />
            </button>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <button
              type="button"
              disabled={processing}
              onClick={() => setMode('lossless')}
              className={`rounded-xl border p-3.5 text-left transition-colors ${
                mode === 'lossless'
                  ? 'border-blue-600 bg-blue-50/70 dark:border-blue-500 dark:bg-blue-950/40'
                  : 'border-slate-200 hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-slate-800/60'
              }`}
            >
              <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Lossless Structure Optimization
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Preserves selectable vector text and cleans redundant PDF objects. Best for multi-edit PDFs; minimal savings on already-compact files.
              </p>
            </button>

            <button
              type="button"
              disabled={processing}
              onClick={() => setMode('rasterize')}
              className={`rounded-xl border p-3.5 text-left transition-colors ${
                mode === 'rasterize'
                  ? 'border-blue-600 bg-blue-50/70 dark:border-blue-500 dark:bg-blue-950/40'
                  : 'border-slate-200 hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-slate-800/60'
              }`}
            >
              <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Image Re-compression (Scanned PDFs)
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Re-renders pages as compressed JPEG images. Significantly shrinks heavy photo scans, but flattens selectable text.
              </p>
            </button>
          </div>

          {mode === 'rasterize' && (
            <div className="grid gap-4 rounded-xl border border-slate-200 bg-slate-50 p-4 sm:grid-cols-2 dark:border-slate-800 dark:bg-slate-950/40">
              <div>
                <label
                  htmlFor="compress-dpi"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                >
                  Target Resolution
                </label>
                <select
                  id="compress-dpi"
                  value={dpi}
                  disabled={processing}
                  onChange={(e) => setDpi(Number(e.target.value))}
                  className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
                >
                  <option value={96}>96 DPI (Smallest size)</option>
                  <option value={120}>120 DPI (Balanced)</option>
                  <option value={150}>150 DPI (Higher clarity)</option>
                </select>
              </div>
              <div>
                <label
                  htmlFor="compress-quality"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                >
                  JPEG Quality ({Math.round(quality * 100)}%)
                </label>
                <input
                  id="compress-quality"
                  type="range"
                  min={0.45}
                  max={0.9}
                  step={0.05}
                  value={quality}
                  disabled={processing}
                  onChange={(e) => setQuality(Number(e.target.value))}
                  className="mt-3 w-full"
                />
              </div>
            </div>
          )}

          <div className="flex justify-end">
            <button
              type="button"
              disabled={processing}
              onClick={() => void handleCompress()}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
            >
              <FileArchive className="h-4 w-4" />
              Optimize PDF
            </button>
          </div>

          {result && (
            <div
              role="status"
              className={`space-y-3 rounded-xl border p-4 text-xs ${
                result.isSmaller
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-950 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-200'
                  : 'border-amber-200 bg-amber-50 text-amber-950 dark:border-amber-900/60 dark:bg-amber-950/35 dark:text-amber-200'
              }`}
            >
              <div className="grid gap-2 sm:grid-cols-3">
                <div>
                  <span className="block text-[11px] opacity-75">Original Size</span>
                  <strong className="text-sm">{formatBytes(result.originalSize)}</strong>
                </div>
                <div>
                  <span className="block text-[11px] opacity-75">Resulting Size</span>
                  <strong className="text-sm">{formatBytes(result.compressedSize)}</strong>
                </div>
                <div>
                  <span className="block text-[11px] opacity-75">Change</span>
                  <strong className="text-sm">
                    {result.isSmaller
                      ? `-${formatBytes(result.savedBytes)} (${result.savedPercent}% smaller)`
                      : 'Not smaller'}
                  </strong>
                </div>
              </div>

              {!result.isSmaller && (
                <div className="flex items-start gap-2">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>
                    This file is already compact under {result.mode === 'lossless' ? 'lossless object optimization' : 'the chosen settings'}. Keep your original file, or try Image Re-compression at lower DPI/quality for scanned PDFs.
                  </span>
                </div>
              )}

              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => downloadPdfFile(result.pdfBytes, outName)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-500"
                >
                  <Download className="h-3.5 w-3.5" />
                  Download Result ({formatBytes(result.compressedSize)})
                </button>
              </div>
            </div>
          )}

          <div className="flex items-start gap-2 text-[11px] text-slate-500 dark:text-slate-400">
            <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>
              Browser-only compression cannot run proprietary font subsetting or server-grade JBIG2/MRC stream encoders. DocuFlow reports exact before/after sizes honestly.
            </span>
          </div>
        </section>
      )}
    </div>
  );
}

