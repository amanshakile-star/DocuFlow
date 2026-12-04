import { useState } from 'react';
import { Check, Copy, Download, Eraser, Info } from 'lucide-react';

interface ExtractedTextEditorProps {
  text: string;
  onChange: (next: string) => void;
  onDownload: () => void;
  onClearText: () => void;
  direction?: 'ltr' | 'rtl';
  confidence?: number | null;
  processingTimeMs?: number | null;
  disabled?: boolean;
}

export function ExtractedTextEditor({
  text,
  onChange,
  onDownload,
  onClearText,
  direction = 'ltr',
  confidence = null,
  processingTimeMs = null,
  disabled = false,
}: ExtractedTextEditorProps) {
  const [copied, setCopied] = useState(false);

  const wordCount = text.trim() ? text.trim().split(/\s+/).length : 0;
  const charCount = text.length;
  const hasText = text.trim().length > 0;

  const handleCopy = async () => {
    if (!hasText) return;
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(text);
      } else {
        const helper = document.createElement('textarea');
        helper.value = text;
        helper.setAttribute('readonly', '');
        helper.style.position = 'fixed';
        helper.style.opacity = '0';
        document.body.appendChild(helper);
        helper.select();
        document.execCommand('copy');
        document.body.removeChild(helper);
      }
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Ignore clipboard permission denial
    }
  };

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs sm:p-6 dark:border-slate-800 dark:bg-slate-900">
      <div className="flex flex-col justify-between gap-3 border-b border-slate-100 pb-4 sm:flex-row sm:items-center dark:border-slate-800">
        <div>
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            Extracted Text
          </h2>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            {wordCount} words · {charCount} characters
            {confidence !== null ? ` · Estimated confidence: ${confidence}%` : ''}
            {processingTimeMs !== null
              ? ` · ${(processingTimeMs / 1000).toFixed(1)}s`
              : ''}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={!hasText || disabled}
            onClick={() => void handleCopy()}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            {copied ? (
              <>
                <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                <span>Copied</span>
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5" />
                <span>Copy Text</span>
              </>
            )}
          </button>

          <button
            type="button"
            disabled={!hasText || disabled}
            onClick={onDownload}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-blue-700 disabled:opacity-50"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Download TXT</span>
          </button>

          <button
            type="button"
            disabled={!hasText || disabled}
            onClick={onClearText}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            <Eraser className="h-3.5 w-3.5" />
            <span>Clear Text</span>
          </button>
        </div>
      </div>

      <div className="mt-4">
        <label htmlFor="ocr-result-editor" className="sr-only">
          Editable extracted text
        </label>
        <textarea
          id="ocr-result-editor"
          dir={direction}
          value={text}
          disabled={disabled}
          onChange={(e) => onChange(e.target.value)}
          rows={11}
          placeholder="Recognized text will appear here after OCR completes. You can edit, select portions, copy, or download as TXT."
          className="w-full resize-y rounded-xl border border-slate-200 bg-slate-50/70 p-4 font-sans text-sm leading-relaxed text-slate-900 focus:border-blue-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-950/60 dark:text-slate-100 dark:focus:bg-slate-950"
        />
      </div>

      <div className="mt-3 flex items-start gap-2 text-xs text-slate-500 dark:text-slate-400">
        <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
        <span>
          OCR accuracy depends on lighting, resolution, and font clarity. Review and edit extracted text before exporting.
        </span>
      </div>
    </section>
  );
}

