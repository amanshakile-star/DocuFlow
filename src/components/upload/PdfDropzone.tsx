import { useRef, useState, type ChangeEvent, type DragEvent } from 'react';
import { FileText, Upload } from 'lucide-react';
import {
  MAX_PDF_SIZE_BYTES,
  SUPPORTED_PDF_MIME_TYPES,
  validateFile,
} from '@/utils/fileValidation';

const PDF_EXTENSIONS = ['.pdf'] as const;
const PDF_WARN_BYTES = 25 * 1024 * 1024; // 25 MB mobile memory warning

interface PdfDropzoneProps {
  disabled?: boolean;
  onPdfSelected: (file: File, warning?: string) => void;
  onValidationError: (message: string) => void;
}

export function PdfDropzone({
  disabled = false,
  onPdfSelected,
  onValidationError,
}: PdfDropzoneProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [isDragging, setIsDragging] = useState(false);

  const handleCandidateFile = (file: File | undefined) => {
    if (!file) return;

    const validation = validateFile(file, {
      allowedMimeTypes: SUPPORTED_PDF_MIME_TYPES,
      allowedExtensions: PDF_EXTENSIONS,
      maxSizeBytes: MAX_PDF_SIZE_BYTES,
      warnSizeBytes: PDF_WARN_BYTES,
    });

    if (!validation.valid) {
      onValidationError(validation.error ?? 'Unsupported PDF file.');
      return;
    }

    onPdfSelected(file, validation.warning);
  };

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    handleCandidateFile(file);
  };

  const handleDragOver = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    if (!disabled) setIsDragging(true);
  };

  const handleDragLeave = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    if (disabled) return;
    const file = e.dataTransfer.files?.[0];
    handleCandidateFile(file);
  };

  return (
    <div
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      className={`rounded-2xl border-2 border-dashed p-6 text-center transition-colors sm:p-8 ${
        isDragging
          ? 'border-indigo-500 bg-indigo-50/70 dark:border-indigo-400 dark:bg-indigo-950/30'
          : 'border-slate-300 bg-white hover:border-slate-400 dark:border-slate-700 dark:bg-slate-900 dark:hover:border-slate-600'
      } ${disabled ? 'pointer-events-none opacity-60' : ''}`}
    >
      <input
        ref={inputRef}
        type="file"
        accept=".pdf,application/pdf"
        onChange={handleFileChange}
        className="sr-only"
        aria-label="Choose PDF file"
        disabled={disabled}
      />

      <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-600 dark:bg-indigo-950/60 dark:text-indigo-400">
        <FileText className="h-6 w-6" />
      </div>

      <h2 className="mt-4 text-base font-semibold text-slate-900 dark:text-slate-100">
        Drop a PDF document here, or select a file
      </h2>
      <p className="mx-auto mt-1.5 max-w-md text-xs leading-relaxed text-slate-500 dark:text-slate-400">
        Supports digital and scanned PDFs up to 100 MB. Pages are processed one at a time locally in your browser.
      </p>

      <div className="mt-5 flex justify-center">
        <button
          type="button"
          disabled={disabled}
          onClick={() => inputRef.current?.click()}
          className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-blue-700"
        >
          <Upload className="h-4 w-4" />
          Select PDF
        </button>
      </div>
    </div>
  );
}

