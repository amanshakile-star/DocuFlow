import { CheckCircle2, Download, Loader2, XCircle } from 'lucide-react';
import type { PdfToolProgress } from '@/services/pdf/pdfToolsService';

export function ToolProgressBar({
  progress,
  onCancel,
}: {
  progress: PdfToolProgress | null;
  onCancel?: () => void;
}) {
  if (!progress) return null;

  return (
    <div
      role="progressbar"
      aria-valuenow={progress.percent}
      aria-valuemin={0}
      aria-valuemax={100}
      className="space-y-2 rounded-xl border border-blue-200 bg-blue-50/70 p-3.5 dark:border-blue-900/60 dark:bg-blue-950/30"
    >
      <div className="flex items-center justify-between gap-2 text-xs font-medium text-blue-900 dark:text-blue-200">
        <span className="flex items-center gap-1.5 truncate">
          <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin" />
          <span className="truncate">{progress.label}</span>
        </span>
        <span className="shrink-0 font-mono">{progress.percent}%</span>
      </div>
      <div className="h-2 w-full overflow-hidden rounded-full bg-blue-200/70 dark:bg-blue-900/50">
        <div
          className="h-full rounded-full bg-blue-600 transition-all duration-200"
          style={{ width: `${progress.percent}%` }}
        />
      </div>
      {onCancel && (
        <div className="flex justify-end">
          <button
            type="button"
            onClick={onCancel}
            className="inline-flex items-center gap-1 rounded-lg border border-rose-300 bg-white px-2.5 py-1 text-xs font-semibold text-rose-700 hover:bg-rose-50 dark:border-rose-800 dark:bg-slate-900 dark:text-rose-200"
          >
            <XCircle className="h-3.5 w-3.5" />
            Cancel
          </button>
        </div>
      )}
    </div>
  );
}

export function ToolSuccessBanner({
  message,
  onDownloadAgain,
  downloadLabel = 'Download Again',
}: {
  message: string | null;
  onDownloadAgain?: () => void;
  downloadLabel?: string;
}) {
  if (!message) return null;

  return (
    <div
      role="status"
      className="flex flex-col justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-3.5 text-xs text-emerald-950 sm:flex-row sm:items-center dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-200"
    >
      <div className="flex items-start gap-2">
        <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
        <span>{message}</span>
      </div>
      {onDownloadAgain && (
        <button
          type="button"
          onClick={onDownloadAgain}
          className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800"
        >
          <Download className="h-3.5 w-3.5" />
          {downloadLabel}
        </button>
      )}
    </div>
  );
}

