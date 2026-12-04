import { useEffect, useMemo, useRef, useState } from 'react';
import { Archive, Download, Loader2, Scissors, Trash2 } from 'lucide-react';
import { PdfDropzone } from '@/components/upload/PdfDropzone';
import { ImageValidationBanner } from '@/components/upload/ImageDropzone';
import { ToolProgressBar, ToolSuccessBanner } from '../components/ToolProgressBar';
import { useSinglePdfLoader } from '../components/useSinglePdfLoader';
import { useProcessingHistory } from '@/hooks/useProcessingHistory';
import {
  buildZipDownloadName,
  downloadPdfFile,
  downloadZipFile,
} from '@/services/downloads/pdfDownload';
import {
  parseSplitRangeGroups,
  PdfToolCancelledError,
  splitPdfDocument,
  type PdfToolProgress,
  type SplitPdfOutputItem,
} from '@/services/pdf/pdfToolsService';
import { formatBytes, sanitizeFileName } from '@/utils/format';

export function SplitPdfTool() {
  const { addItem } = useProcessingHistory();
  const loader = useSinglePdfLoader({ withPreviewDoc: false });
  const abortRef = useRef<AbortController | null>(null);

  const [mode, setMode] = useState<'individual' | 'ranges'>('individual');
  const [rangeInput, setRangeInput] = useState('1-2; 3-4');
  const [chunkSize, setChunkSize] = useState(2);
  const [processing, setProcessing] = useState(false);
  const [progress, setProgress] = useState<PdfToolProgress | null>(null);
  const [outputs, setOutputs] = useState<SplitPdfOutputItem[]>([]);
  const [zipBytes, setZipBytes] = useState<Uint8Array | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  useEffect(() => {
    return () => abortRef.current?.abort();
  }, []);

  const parsedRanges = useMemo(() => {
    if (!loader.loaded || mode !== 'ranges') return { groups: [] as number[][], error: undefined };
    return parseSplitRangeGroups(rangeInput, loader.loaded.pageCount);
  }, [loader.loaded, mode, rangeInput]);

  const applyEveryNPages = (n: number) => {
    if (!loader.loaded) return;
    const total = loader.loaded.pageCount;
    const step = Math.max(1, Math.min(total, n));
    const segments: string[] = [];
    for (let start = 1; start <= total; start += step) {
      const end = Math.min(total, start + step - 1);
      segments.push(start === end ? `${start}` : `${start}-${end}`);
    }
    setMode('ranges');
    setRangeInput(segments.join('; '));
  };

  const handleSplit = async () => {
    if (!loader.loaded || processing) return;
    if (mode === 'ranges' && parsedRanges.error) {
      loader.setError(parsedRanges.error);
      return;
    }

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setProcessing(true);
    loader.setError(null);
    setSuccessMsg(null);
    setOutputs([]);
    setZipBytes(null);
    setProgress({ percent: 5, label: 'Splitting PDF...' });

    try {
      const res = await splitPdfDocument({
        fileName: loader.loaded.file.name,
        fileBytes: loader.loaded.bytes,
        mode,
        rangeGroupsInput: rangeInput,
        signal: controller.signal,
        onProgress: setProgress,
      });

      setOutputs(res.outputs);
      setZipBytes(res.zipBytes);

      if (res.zipBytes) {
        const zipName = buildZipDownloadName(loader.loaded.file.name, '-split');
        downloadZipFile(res.zipBytes, zipName);
        setSuccessMsg(
          `Split into ${res.outputs.length} PDF files and packaged into ${zipName} (${formatBytes(res.zipBytes.byteLength)}).`,
        );
      } else if (res.outputs.length === 1) {
        downloadPdfFile(res.outputs[0].bytes, res.outputs[0].name);
        setSuccessMsg(`Created ${res.outputs[0].name} (${res.outputs[0].pageCount} page(s)).`);
      }

      addItem({
        operationType: 'pdf-tools',
        originalFileName: sanitizeFileName(loader.loaded.file.name),
        fileType: 'application/pdf',
        fileSize: loader.loaded.file.size,
        pageCount: loader.loaded.pageCount,
        selectedPages: `Split (${res.outputs.length} parts)`,
        processingStatus: 'completed',
        createdAt: new Date(),
        completedAt: new Date(),
      });
    } catch (err) {
      if (err instanceof PdfToolCancelledError) {
        loader.setError('Split operation was cancelled.');
      } else {
        loader.setError(err instanceof Error ? err.message : 'Split failed.');
      }
    } finally {
      if (abortRef.current === controller) abortRef.current = null;
      setProcessing(false);
      setProgress(null);
    }
  };

  return (
    <div className="space-y-5">
      {!loader.loaded && !loader.loading && (
        <PdfDropzone
          disabled={processing}
          onPdfSelected={(file, warn) => {
            setOutputs([]);
            setZipBytes(null);
            setSuccessMsg(null);
            void loader.selectFile(file, warn).then(() => {
              // Initialize sensible default ranges once loaded
            });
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
      <ToolSuccessBanner
        message={successMsg}
        downloadLabel={zipBytes ? 'Download ZIP Again' : 'Download PDF Again'}
        onDownloadAgain={
          zipBytes && loader.loaded
            ? () => downloadZipFile(zipBytes, buildZipDownloadName(loader.loaded!.file.name, '-split'))
            : outputs.length === 1
              ? () => downloadPdfFile(outputs[0].bytes, outputs[0].name)
              : undefined
        }
      />

      {loader.loaded && (
        <section className="space-y-5 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-start justify-between gap-2 border-b border-slate-100 pb-3 dark:border-slate-800">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {loader.loaded.file.name}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {loader.loaded.pageCount} pages · {formatBytes(loader.loaded.file.size)}
              </p>
            </div>
            <button
              type="button"
              disabled={processing}
              onClick={() => {
                loader.reset();
                setOutputs([]);
                setZipBytes(null);
                setSuccessMsg(null);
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
              onClick={() => setMode('individual')}
              className={`rounded-xl border p-3.5 text-left transition-colors ${
                mode === 'individual'
                  ? 'border-blue-600 bg-blue-50/70 dark:border-blue-500 dark:bg-blue-950/40'
                  : 'border-slate-200 hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-slate-800/60'
              }`}
            >
              <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Individual Pages
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Creates {loader.loaded.pageCount} separate single-page PDFs{loader.loaded.pageCount > 1 ? ' in a ZIP archive' : ''}.
              </p>
            </button>

            <button
              type="button"
              disabled={processing}
              onClick={() => setMode('ranges')}
              className={`rounded-xl border p-3.5 text-left transition-colors ${
                mode === 'ranges'
                  ? 'border-blue-600 bg-blue-50/70 dark:border-blue-500 dark:bg-blue-950/40'
                  : 'border-slate-200 hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-slate-800/60'
              }`}
            >
              <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Custom Page Ranges
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Define custom output PDFs separated by semicolons or new lines.
              </p>
            </button>
          </div>

          {mode === 'ranges' && (
            <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-950/40">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label
                  htmlFor="split-ranges-input"
                  className="text-xs font-semibold text-slate-700 dark:text-slate-300"
                >
                  Output ranges (separate PDFs with <code>;</code> or new lines)
                </label>
                <div className="flex items-center gap-1.5 text-xs">
                  <span>Every</span>
                  <input
                    type="number"
                    min={1}
                    max={loader.loaded.pageCount}
                    value={chunkSize}
                    onChange={(e) => setChunkSize(Math.max(1, Number(e.target.value) || 1))}
                    aria-label="Pages per split chunk"
                    className="w-14 rounded-lg border border-slate-200 bg-white px-2 py-1 text-center text-xs dark:border-slate-700 dark:bg-slate-800"
                  />
                  <button
                    type="button"
                    onClick={() => applyEveryNPages(chunkSize)}
                    className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                  >
                    Fill
                  </button>
                </div>
              </div>

              <textarea
                id="split-ranges-input"
                rows={3}
                value={rangeInput}
                disabled={processing}
                onChange={(e) => setRangeInput(e.target.value)}
                placeholder="1-3; 4-6; 7"
                className="w-full rounded-xl border border-slate-200 bg-white p-3 font-mono text-xs text-slate-900 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />

              {parsedRanges.error ? (
                <p role="alert" className="text-xs text-rose-600 dark:text-rose-400">
                  {parsedRanges.error}
                </p>
              ) : (
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Will generate {parsedRanges.groups.length} output PDF(s).
                </p>
              )}
            </div>
          )}

          <div className="flex justify-end">
            <button
              type="button"
              disabled={processing || (mode === 'ranges' && Boolean(parsedRanges.error))}
              onClick={() => void handleSplit()}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
            >
              {mode === 'individual' && loader.loaded.pageCount > 1 ? (
                <Archive className="h-4 w-4" />
              ) : (
                <Scissors className="h-4 w-4" />
              )}
              <span>Split PDF</span>
            </button>
          </div>

          {outputs.length > 0 && (
            <div className="space-y-2 border-t border-slate-100 pt-4 dark:border-slate-800">
              <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Generated Files ({outputs.length})
              </p>
              <ul className="grid gap-2 sm:grid-cols-2">
                {outputs.map((out) => (
                  <li
                    key={out.name}
                    className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 px-3 py-2 text-xs dark:border-slate-800"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-medium text-slate-900 dark:text-slate-100">
                        {out.name}
                      </p>
                      <p className="text-[11px] text-slate-500">
                        Pages {out.pagesLabel} · {formatBytes(out.bytes.byteLength)}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => downloadPdfFile(out.bytes, out.name)}
                      aria-label={`Download ${out.name}`}
                      className="rounded-lg p-1.5 text-blue-600 hover:bg-blue-50 dark:text-blue-400 dark:hover:bg-blue-950/40"
                    >
                      <Download className="h-4 w-4" />
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>
      )}
    </div>
  );
}

