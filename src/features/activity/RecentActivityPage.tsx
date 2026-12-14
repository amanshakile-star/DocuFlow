import { useState } from 'react';
import { HardDrive, History, RefreshCw, Trash2 } from 'lucide-react';
import { useProcessingHistory } from '@/hooks/useProcessingHistory';
import { StatusBadge } from '@/components/common/StatusBadge';
import { RelatedToolsStrip } from '@/components/common/RelatedToolsStrip';
import { formatBytes, formatRelativeDate } from '@/utils/format';

export function RecentActivityPage() {
  const { items, refresh, removeItem, clearHistory } = useProcessingHistory();
  const [confirmClear, setConfirmClear] = useState(false);

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div className="flex flex-col justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-xs sm:flex-row sm:items-center dark:border-slate-800 dark:bg-slate-900">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
              Processing Metadata History
            </h1>
            <StatusBadge tone="slate" icon={<HardDrive className="h-3 w-3" />}>
              Local Browser Storage
            </StatusBadge>
          </div>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Stores only local file metadata (filename, size, page count, status). Document contents are never saved or uploaded.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={refresh}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh
          </button>

          {items.length > 0 && !confirmClear && (
            <button
              type="button"
              onClick={() => setConfirmClear(true)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-100 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Clear History
            </button>
          )}

          {confirmClear && (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  clearHistory();
                  setConfirmClear(false);
                }}
                className="rounded-xl bg-rose-600 px-3 py-2 text-xs font-semibold text-white hover:bg-rose-700"
              >
                Confirm Clear
              </button>
              <button
                type="button"
                onClick={() => setConfirmClear(false)}
                className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-medium text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300"
              >
                Cancel
              </button>
            </div>
          )}
        </div>
      </div>

      <section className="rounded-2xl border border-slate-200 bg-white shadow-xs dark:border-slate-800 dark:bg-slate-900">
        {items.length === 0 ? (
          <div className="flex flex-col items-center justify-center px-6 py-14 text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-full bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400">
              <History className="h-6 w-6" />
            </div>
            <h2 className="mt-4 text-base font-semibold text-slate-900 dark:text-slate-100">
              No processing activity recorded
            </h2>
            <p className="mt-1.5 max-w-md text-sm text-slate-600 dark:text-slate-400">
              Run any document tool in your browser and metadata for completed, failed, or cancelled operations will appear here locally.
            </p>
          </div>
        ) : (
          <ul className="divide-y divide-slate-100 dark:divide-slate-800">
            {items.map((item) => (
              <li
                key={item.id}
                className="flex flex-col justify-between gap-3 px-6 py-4 sm:flex-row sm:items-center"
              >
                <div className="min-w-0 space-y-1">
                  <p className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {item.originalFileName}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {item.operationType} · {item.fileType} · {formatBytes(item.fileSize)} · Pages:{' '}
                    {item.selectedPages} ({item.pageCount} total)
                  </p>
                </div>

                <div className="flex items-center gap-3 self-end sm:self-center">
                  <div className="text-right">
                    <StatusBadge
                      tone={
                        item.processingStatus === 'completed'
                          ? 'emerald'
                          : item.processingStatus === 'failed'
                            ? 'rose'
                            : 'amber'
                      }
                    >
                      {item.processingStatus}
                    </StatusBadge>
                    <p className="mt-1 text-[11px] text-slate-400">
                      {formatRelativeDate(item.createdAt)}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => removeItem(item.id)}
                    aria-label={`Delete ${item.originalFileName} from history`}
                    className="rounded-lg p-2 text-slate-400 transition-colors hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/40 dark:hover:text-rose-400"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <RelatedToolsStrip
        heading="Start a Document Task"
        links={[
          {
            label: 'Image to Text (OCR)',
            description: 'Extract text from photos, screenshots, and scans.',
            to: '/image-to-text',
          },
          {
            label: 'PDF to Text',
            description: 'Extract text from digital or scanned PDFs page by page.',
            to: '/pdf-to-text',
          },
          {
            label: 'PDF & Image Utilities',
            description: 'Merge, split, rotate, compress, or create PDFs.',
            to: '/pdf-tools',
          },
        ]}
      />
    </div>
  );
}
