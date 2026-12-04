import { useEffect, useRef, useState, type ChangeEvent, type DragEvent } from 'react';
import { ArrowDown, ArrowUp, FileImage, FilePlus2, Trash2 } from 'lucide-react';
import { ImageValidationBanner } from '@/components/upload/ImageDropzone';
import { ToolProgressBar, ToolSuccessBanner } from '../components/ToolProgressBar';
import { useProcessingHistory } from '@/hooks/useProcessingHistory';
import {
  buildPdfDownloadName,
  downloadPdfFile,
} from '@/services/downloads/pdfDownload';
import {
  convertImagesToPdf,
  type ImagePdfPageSize,
} from '@/services/pdf/imageToPdfService';
import { PdfToolCancelledError, type PdfToolProgress } from '@/services/pdf/pdfToolsService';
import {
  MAX_IMAGE_SIZE_BYTES,
  SUPPORTED_IMAGE_MIME_TYPES,
  validateFile,
} from '@/utils/fileValidation';
import { formatBytes, sanitizeFileName } from '@/utils/format';

interface QueuedImage {
  id: string;
  file: File;
  previewUrl: string;
}

export function ImageToPdfTool() {
  const { addItem } = useProcessingHistory();
  const inputRef = useRef<HTMLInputElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  const itemsRef = useRef<QueuedImage[]>([]);

  const [items, setItems] = useState<QueuedImage[]>([]);
  const [pageSize, setPageSize] = useState<ImagePdfPageSize>('a4-portrait');
  const [isDragging, setIsDragging] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [progress, setProgress] = useState<PdfToolProgress | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [outputBytes, setOutputBytes] = useState<Uint8Array | null>(null);

  useEffect(() => {
    itemsRef.current = items;
  }, [items]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
      for (const item of itemsRef.current) {
        URL.revokeObjectURL(item.previewUrl);
      }
    };
  }, []);

  const addCandidateImages = (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    setError(null);
    setSuccessMsg(null);
    setOutputBytes(null);

    const added: QueuedImage[] = [];
    for (const file of Array.from(fileList)) {
      const validation = validateFile(file, {
        allowedMimeTypes: SUPPORTED_IMAGE_MIME_TYPES,
        allowedExtensions: ['.jpg', '.jpeg', '.png', '.webp'],
        maxSizeBytes: MAX_IMAGE_SIZE_BYTES,
      });
      if (!validation.valid) {
        setError(`${file.name}: ${validation.error ?? 'Unsupported image format.'}`);
        continue;
      }
      added.push({
        id: `${file.name}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        file,
        previewUrl: URL.createObjectURL(file),
      });
    }

    if (added.length > 0) {
      setItems((prev) => [...prev, ...added]);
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
    setItems((prev) => {
      const target = prev.find((it) => it.id === id);
      if (target) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((it) => it.id !== id);
    });
    setOutputBytes(null);
    setSuccessMsg(null);
  };

  const clearAll = () => {
    for (const item of items) {
      URL.revokeObjectURL(item.previewUrl);
    }
    setItems([]);
    setOutputBytes(null);
    setSuccessMsg(null);
  };

  const handleConvert = async () => {
    if (items.length === 0 || processing) return;

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setProcessing(true);
    setError(null);
    setSuccessMsg(null);
    setOutputBytes(null);

    const outName = buildPdfDownloadName(items[0].file.name, '-images');
    const totalBytes = items.reduce((sum, it) => sum + it.file.size, 0);

    try {
      const res = await convertImagesToPdf({
        items: items.map((it) => ({ id: it.id, file: it.file })),
        pageSize,
        signal: controller.signal,
        onProgress: setProgress,
      });

      setOutputBytes(res.pdfBytes);
      downloadPdfFile(res.pdfBytes, outName);
      setSuccessMsg(
        `Created ${outName} with ${res.pageCount} page(s) (${formatBytes(res.pdfBytes.byteLength)}).`,
      );

      addItem({
        operationType: 'image-to-pdf',
        originalFileName: sanitizeFileName(items[0].file.name),
        fileType: items[0].file.type || 'image/*',
        fileSize: totalBytes,
        pageCount: res.pageCount,
        selectedPages: `${items.length} image(s)`,
        processingStatus: 'completed',
        createdAt: new Date(),
        completedAt: new Date(),
      });
    } catch (err) {
      if (err instanceof PdfToolCancelledError) {
        setError('Image to PDF conversion was cancelled.');
      } else {
        setError(err instanceof Error ? err.message : 'Image to PDF conversion failed.');
      }
    } finally {
      if (abortRef.current === controller) abortRef.current = null;
      setProcessing(false);
      setProgress(null);
    }
  };

  const outName = items[0] ? buildPdfDownloadName(items[0].file.name, '-images') : 'images.pdf';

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
          if (!processing) addCandidateImages(e.dataTransfer.files);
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
          accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
          aria-label="Add images to convert to PDF"
          onChange={(e: ChangeEvent<HTMLInputElement>) => {
            addCandidateImages(e.target.files);
            e.target.value = '';
          }}
          className="sr-only"
          disabled={processing}
        />

        <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl bg-blue-50 text-blue-600 dark:bg-blue-950/60 dark:text-blue-400">
          <FileImage className="h-5 w-5" />
        </div>
        <h3 className="mt-3 text-sm font-semibold text-slate-900 dark:text-slate-100">
          Drop JPG, JPEG, PNG, or WebP images here
        </h3>
        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
          Add one or multiple images, reorder pages, choose page sizing, and export as a PDF.
        </p>

        <button
          type="button"
          disabled={processing}
          onClick={() => inputRef.current?.click()}
          className="mt-4 inline-flex min-h-[40px] items-center gap-2 rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
        >
          <FilePlus2 className="h-4 w-4" />
          {items.length > 0 ? 'Add More Images' : 'Select Images'}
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
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3 dark:border-slate-800">
            <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {items.length} image(s) selected
            </p>
            <div className="flex flex-wrap items-center gap-3">
              <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-300">
                <span>Page Size</span>
                <select
                  value={pageSize}
                  disabled={processing}
                  onChange={(e) => setPageSize(e.target.value as ImagePdfPageSize)}
                  aria-label="PDF page size"
                  className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium dark:border-slate-700 dark:bg-slate-800"
                >
                  <option value="a4-portrait">A4 Portrait</option>
                  <option value="a4-landscape">A4 Landscape</option>
                  <option value="letter-portrait">US Letter Portrait</option>
                  <option value="letter-landscape">US Letter Landscape</option>
                  <option value="fit">Fit to Image Dimensions</option>
                </select>
              </label>

              <button
                type="button"
                disabled={processing}
                onClick={clearAll}
                className="text-xs font-medium text-slate-500 hover:text-rose-600 dark:text-slate-400"
              >
                Clear list
              </button>
            </div>
          </div>

          <ul className="divide-y divide-slate-100 dark:divide-slate-800">
            {items.map((item, idx) => (
              <li key={item.id} className="flex items-center justify-between gap-3 py-3">
                <div className="flex min-w-0 items-center gap-3">
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-xs font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                    {idx + 1}
                  </span>
                  <img
                    src={item.previewUrl}
                    alt={`Preview of ${item.file.name}`}
                    className="h-11 w-11 shrink-0 rounded-lg border border-slate-200 object-cover dark:border-slate-700"
                  />
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-slate-900 dark:text-slate-100">
                      {item.file.name}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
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
              disabled={processing}
              onClick={() => void handleConvert()}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
            >
              <FileImage className="h-4 w-4" />
              Create PDF ({items.length} {items.length === 1 ? 'image' : 'images'})
            </button>
          </div>
        </section>
      )}
    </div>
  );
}

