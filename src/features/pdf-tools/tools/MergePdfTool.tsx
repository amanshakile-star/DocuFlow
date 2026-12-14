import { useEffect, useRef, useState, type ChangeEvent, type DragEvent } from 'react';
import { ArrowDown, ArrowUp, FilePlus2, FileText, Loader2, Trash2, Layers } from 'lucide-react';
import { ImageValidationBanner } from '@/components/upload/ImageDropzone';
import { ToolProgressBar, ToolSuccessBanner } from '../components/ToolProgressBar';
import { useProcessingHistory } from '@/hooks/useProcessingHistory';
import {
  buildPdfDownloadName,
  downloadPdfFile,
} from '@/services/downloads/pdfDownload';
import {
  inspectPdfPageCount,
  mergePdfFiles,
  PdfToolCancelledError,
  type PdfToolProgress,
} from '@/services/pdf/pdfToolsService';
import {
  MAX_PDF_SIZE_BYTES,
  SUPPORTED_PDF_MIME_TYPES,
  validateFile,
} from '@/utils/fileValidation';
import { formatBytes, sanitizeFileName } from '@/utils/format';

interface MergeQueueItem {
  id: string;
  file: File;
  bytes: Uint8Array;
  pageCount: number;
}

export function MergePdfTool() {
  const { addItem } = useProcessingHistory();
  const inputRef = useRef<HTMLInputElement>(null);
  const abortRef = useRef<AbortController | null>(null);

  const [items, setItems] = useState<MergeQueueItem[]>([]);
  const [isDragging, setIsDragging] = useState(false);
  const [loadingFiles, setLoadingFiles] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [progress, setProgress] = useState<PdfToolProgress | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [outputBytes, setOutputBytes] = useState<Uint8Array | null>(null);

  useEffect(() => {
    return () => abortRef.current?.abort();
  }, []);

  const addCandidateFiles = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    setError(null);
    setSuccessMsg(null);
    setOutputBytes(null);
    setLoadingFiles(true);

    const added: MergeQueueItem[] = [];
    try {
      for (const file of Array.from(fileList)) {
        const validation = validateFile(file, {
          allowedMimeTypes: SUPPORTED_PDF_MIME_TYPES,
          allowedExtensions: ['.pdf'],
          maxSizeBytes: MAX_PDF_SIZE_BYTES,
        });
        if (!validation.valid) {
          setError(`${file.name}: ${validation.error ?? 'Invalid PDF file.'}`);
          continue;
        }
        const bytes = new Uint8Array(await file.arrayBuffer());
        const pageCount = await inspectPdfPageCount(bytes);
        added.push({
          id: `${file.name}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          file,
          bytes,
          pageCount,
        });
      }
      if (added.length > 0) {
        setItems((prev) => [...prev, ...added]);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to read selected PDF.');
    } finally {
      setLoadingFiles(false);
    }
  };

  const moveItem = (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= items.length) return;
    setItems((prev) => {
      const next = [...prev];
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });
    setOutputBytes(null);
    setSuccessMsg(null);
  };

  const removeItem = (id: string) => {
    setItems((prev) => prev.filter((item) => item.id !== id));
    setOutputBytes(null);
    setSuccessMsg(null);
  };

  const handleMerge = async () => {
    if (items.length < 2 || processing) return;

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setProcessing(true);
    setError(null);
    setSuccessMsg(null);
    setOutputBytes(null);
    setProgress({ percent: 5, label: 'Starting PDF merge...' });

    const totalInputPages = items.reduce((sum, it) => sum + it.pageCount, 0);
    const totalInputBytes = items.reduce((sum, it) => sum + it.file.size, 0);
    const outName = buildPdfDownloadName(items[0].file.name, '-merged');

    try {
      const result = await mergePdfFiles({
        files: items.map((it) => ({ name: it.file.name, bytes: it.bytes })),
        signal: controller.signal,
        onProgress: setProgress,
      });

      setOutputBytes(result.pdfBytes);
      downloadPdfFile(result.pdfBytes, outName);
      setSuccessMsg(
        `Merged ${items.length} PDFs (${result.pageCount} pages, ${formatBytes(result.pdfBytes.byteLength)}) into ${outName}.`,
      );

      addItem({
        operationType: 'pdf-tools',
        originalFileName: sanitizeFileName(`merge-${items[0].file.name}`),
        fileType: 'application/pdf',
        fileSize: totalInputBytes,
        pageCount: totalInputPages,
        selectedPages: `${items.length} files merged`,
        processingStatus: 'completed',
        createdAt: new Date(),
        completedAt: new Date(),
      });
    } catch (err) {
      if (err instanceof PdfToolCancelledError) {
        setError('PDF merge was cancelled.');
      } else {
        setError(err instanceof Error ? err.message : 'Merge failed.');
      }
    } finally {
      if (abortRef.current === controller) abortRef.current = null;
      setProcessing(false);
      setProgress(null);
    }
  };

  const totalPages = items.reduce((sum, it) => sum + it.pageCount, 0);
  const outName = items[0] ? buildPdfDownloadName(items[0].file.name, '-merged') : 'merged.pdf';

  return (
    <div className="space-y-5">
      <div
        onDragOver={(e: DragEvent<HTMLDivElement>) => {
          e.preventDefault();
          if (!processing) setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={(e: DragEvent<HTMLDivElement>) => {
          e.preventDefault();
          setIsDragging(false);
          if (!processing) void addCandidateFiles(e.dataTransfer.files);
        }}
        className={`rounded-2xl border-2 border-dashed p-6 text-center transition-colors ${
          isDragging
            ? 'border-blue-500 bg-blue-50/70 dark:border-blue-400 dark:bg-blue-950/30'
            : 'border-slate-300 bg-white dark:border-slate-700 dark:bg-slate-900'
        }`}
      >
        <input
          ref={inputRef}
          type="file"
          multiple
          accept=".pdf,application/pdf"
          aria-label="Add PDF files to merge"
          onChange={(e: ChangeEvent<HTMLInputElement>) => {
            void addCandidateFiles(e.target.files);
            e.target.value = '';
          }}
          className="sr-only"
          disabled={processing || loadingFiles}
        />

        <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl bg-blue-50 text-blue-600 dark:bg-blue-950/60 dark:text-blue-400">
          <FilePlus2 className="h-5 w-5" />
        </div>
        <h2 className="mt-3 text-sm font-semibold text-slate-900 dark:text-slate-100">
          Drop multiple PDFs here, or click to add files
        </h2>
        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
          Add two or more PDFs, reorder them below, and combine into a single PDF locally.
        </p>

        <button
          type="button"
          disabled={processing || loadingFiles}
          onClick={() => inputRef.current?.click()}
          className="mt-4 inline-flex min-h-[40px] items-center gap-2 rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
        >
          {loadingFiles ? <Loader2 className="h-4 w-4 animate-spin" /> : <FilePlus2 className="h-4 w-4" />}
          {items.length > 0 ? 'Add More PDFs' : 'Select PDFs'}
        </button>
      </div>

      <ImageValidationBanner error={error} />
      <ToolProgressBar progress={progress} onCancel={() => abortRef.current?.abort()} />
      <ToolSuccessBanner
        message={successMsg}
        onDownloadAgain={
          outputBytes ? () => downloadPdfFile(outputBytes, outName) : undefined
        }
      />

      {items.length > 0 && (
        <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3 dark:border-slate-800">
            <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {items.length} file(s) queued · {totalPages} total pages
            </p>
            <button
              type="button"
              disabled={processing}
              onClick={() => {
                setItems([]);
                setOutputBytes(null);
                setSuccessMsg(null);
              }}
              className="text-xs font-medium text-slate-500 hover:text-rose-600 dark:text-slate-400"
            >
              Clear list
            </button>
          </div>

          <ul className="divide-y divide-slate-100 dark:divide-slate-800">
            {items.map((item, idx) => (
              <li key={item.id} className="flex items-center justify-between gap-3 py-3">
                <div className="flex min-w-0 items-center gap-3">
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-xs font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                    {idx + 1}
                  </span>
                  <FileText className="h-4 w-4 shrink-0 text-blue-600 dark:text-blue-400" />
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-slate-900 dark:text-slate-100">
                      {item.file.name}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {item.pageCount} {item.pageCount === 1 ? 'page' : 'pages'} ·{' '}
                      {formatBytes(item.file.size)}
                    </p>
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-1">
                  <button
                    type="button"
                    disabled={processing || idx === 0}
                    onClick={() => moveItem(idx, -1)}
                    aria-label={`Move ${item.file.name} up`}
                    className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 disabled:opacity-30 dark:hover:bg-slate-800"
                  >
                    <ArrowUp className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    disabled={processing || idx === items.length - 1}
                    onClick={() => moveItem(idx, 1)}
                    aria-label={`Move ${item.file.name} down`}
                    className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 disabled:opacity-30 dark:hover:bg-slate-800"
                  >
                    <ArrowDown className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    disabled={processing}
                    onClick={() => removeItem(item.id)}
                    aria-label={`Remove ${item.file.name}`}
                    className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/40"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </li>
            ))}
          </ul>

          <div className="flex justify-end pt-2">
            <button
              type="button"
              disabled={processing || items.length < 2}
              onClick={() => void handleMerge()}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
            >
              <Layers className="h-4 w-4" />
              Merge {items.length} PDFs
            </button>
          </div>
        </section>
      )}
    </div>
  );
}

