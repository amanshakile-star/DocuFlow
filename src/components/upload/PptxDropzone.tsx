import { useRef, useState, type ChangeEvent, type DragEvent } from 'react';
import { Presentation, Upload } from 'lucide-react';
import {
  MAX_PPTX_SIZE_BYTES,
  SUPPORTED_PPTX_MIME_TYPES,
  validateFile,
} from '@/utils/fileValidation';

const PPTX_EXTENSIONS = ['.pptx'] as const;
const PPTX_WARN_BYTES = 20 * 1024 * 1024; // 20 MB mobile memory warning

interface PptxDropzoneProps {
  disabled?: boolean;
  onPptxSelected: (file: File, warning?: string) => void;
  onValidationError: (message: string) => void;
}

export function PptxDropzone({
  disabled = false,
  onPptxSelected,
  onValidationError,
}: PptxDropzoneProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [isDragging, setIsDragging] = useState(false);

  const handleCandidateFile = (file: File | undefined) => {
    if (!file) return;

    if (file.name.toLowerCase().endsWith('.ppt')) {
      onValidationError(
        'Legacy binary .ppt files are not supported in the browser. Save or export your presentation as .pptx and try again.',
      );
      return;
    }

    const validation = validateFile(file, {
      allowedMimeTypes: SUPPORTED_PPTX_MIME_TYPES,
      allowedExtensions: PPTX_EXTENSIONS,
      maxSizeBytes: MAX_PPTX_SIZE_BYTES,
      warnSizeBytes: PPTX_WARN_BYTES,
    });

    if (!validation.valid) {
      onValidationError(validation.error ?? 'Unsupported PowerPoint file.');
      return;
    }

    onPptxSelected(file, validation.warning);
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
          ? 'border-violet-500 bg-violet-50/70 dark:border-violet-400 dark:bg-violet-950/30'
          : 'border-slate-300 bg-white hover:border-slate-400 dark:border-slate-700 dark:bg-slate-900 dark:hover:border-slate-600'
      } ${disabled ? 'pointer-events-none opacity-60' : ''}`}
    >
      <input
        ref={inputRef}
        type="file"
        accept=".pptx,application/vnd.openxmlformats-officedocument.presentationml.presentation"
        onChange={handleFileChange}
        className="sr-only"
        aria-label="Choose PowerPoint PPTX file"
        disabled={disabled}
      />

      <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-violet-50 text-violet-600 dark:bg-violet-950/60 dark:text-violet-400">
        <Presentation className="h-6 w-6" />
      </div>

      <h2 className="mt-4 text-base font-semibold text-slate-900 dark:text-slate-100">
        Drop a PowerPoint (.pptx) presentation here, or select a file
      </h2>
      <p className="mx-auto mt-1.5 max-w-md text-xs leading-relaxed text-slate-500 dark:text-slate-400">
        Supports modern OpenXML <code>.pptx</code> files up to 50 MB. Legacy binary <code>.ppt</code> files are not supported.
      </p>

      <div className="mt-5 flex justify-center">
        <button
          type="button"
          disabled={disabled}
          onClick={() => inputRef.current?.click()}
          className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-blue-700"
        >
          <Upload className="h-4 w-4" />
          Select PPTX
        </button>
      </div>
    </div>
  );
}

