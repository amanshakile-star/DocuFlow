import { useState } from 'react';
import { AlertCircle, Check } from 'lucide-react';
import { formatPageNumbersSummary } from '@/services/pdf/pageRangeParser';

export type PageSelectionMode = 'all' | 'current' | 'individual' | 'range';

interface PdfPageSelectorProps {
  totalPages: number;
  currentPreviewPage: number;
  mode: PageSelectionMode;
  onModeChange: (mode: PageSelectionMode) => void;
  individualPages: number[];
  onIndividualPagesChange: (pages: number[]) => void;
  rangeInput: string;
  onRangeInputChange: (value: string) => void;
  resolvedPages: number[];
  validationError?: string;
  disabled?: boolean;
}

const CHIPS_PER_GROUP = 40;

export function PdfPageSelector({
  totalPages,
  currentPreviewPage,
  mode,
  onModeChange,
  individualPages,
  onIndividualPagesChange,
  rangeInput,
  onRangeInputChange,
  resolvedPages,
  validationError,
  disabled = false,
}: PdfPageSelectorProps) {
  const [chipGroupIndex, setChipGroupIndex] = useState(0);

  const totalChipGroups = Math.max(1, Math.ceil(totalPages / CHIPS_PER_GROUP));
  const safeGroup = Math.min(chipGroupIndex, totalChipGroups - 1);
  const startPage = safeGroup * CHIPS_PER_GROUP + 1;
  const endPage = Math.min(totalPages, startPage + CHIPS_PER_GROUP - 1);

  const toggleIndividualPage = (pageNum: number) => {
    if (individualPages.includes(pageNum)) {
      onIndividualPagesChange(individualPages.filter((p) => p !== pageNum));
    } else {
      onIndividualPagesChange([...individualPages, pageNum].sort((a, b) => a - b));
    }
  };

  const modeButtons: Array<{ value: PageSelectionMode; label: string }> = [
    { value: 'all', label: `All (${totalPages})` },
    { value: 'current', label: `Current (p.${currentPreviewPage})` },
    { value: 'individual', label: 'Pick Pages' },
    { value: 'range', label: 'Custom Range' },
  ];

  return (
    <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-950/40">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
          Pages to Extract
        </span>
        <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
          {resolvedPages.length > 0
            ? `${resolvedPages.length} selected (${formatPageNumbersSummary(resolvedPages, totalPages)})`
            : '0 selected'}
        </span>
      </div>

      <div className="grid grid-cols-2 gap-1.5">
        {modeButtons.map((btn) => {
          const active = mode === btn.value;
          return (
            <button
              key={btn.value}
              type="button"
              disabled={disabled}
              onClick={() => onModeChange(btn.value)}
              className={`min-h-[36px] rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors disabled:opacity-50 ${
                active
                  ? 'border-blue-600 bg-blue-50 text-blue-700 dark:border-blue-500 dark:bg-blue-950/60 dark:text-blue-300'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700'
              }`}
            >
              {btn.label}
            </button>
          );
        })}
      </div>

      {mode === 'individual' && (
        <div className="space-y-2.5 pt-1">
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
            <button
              type="button"
              disabled={disabled}
              onClick={() => toggleIndividualPage(currentPreviewPage)}
              className="font-semibold text-blue-600 hover:text-blue-700 disabled:opacity-50 dark:text-blue-400"
            >
              {individualPages.includes(currentPreviewPage)
                ? `Remove current page (${currentPreviewPage})`
                : `Add current page (${currentPreviewPage})`}
            </button>

            {individualPages.length > 0 && (
              <button
                type="button"
                disabled={disabled}
                onClick={() => onIndividualPagesChange([])}
                className="font-medium text-slate-500 hover:text-slate-800 dark:text-slate-400"
              >
                Clear picks
              </button>
            )}
          </div>

          {totalChipGroups > 1 && (
            <div className="flex flex-wrap gap-1">
              {Array.from({ length: totalChipGroups }, (_, idx) => {
                const gStart = idx * CHIPS_PER_GROUP + 1;
                const gEnd = Math.min(totalPages, gStart + CHIPS_PER_GROUP - 1);
                return (
                  <button
                    key={gStart}
                    type="button"
                    disabled={disabled}
                    onClick={() => setChipGroupIndex(idx)}
                    className={`rounded-md px-2 py-0.5 text-[11px] font-medium ${
                      safeGroup === idx
                        ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                        : 'bg-white text-slate-600 ring-1 ring-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:ring-slate-700'
                    }`}
                  >
                    {gStart}-{gEnd}
                  </button>
                );
              })}
            </div>
          )}

          <div className="grid grid-cols-5 gap-1.5 sm:grid-cols-8">
            {Array.from({ length: endPage - startPage + 1 }, (_, idx) => {
              const pageNum = startPage + idx;
              const selected = individualPages.includes(pageNum);
              return (
                <button
                  key={pageNum}
                  type="button"
                  disabled={disabled}
                  onClick={() => toggleIndividualPage(pageNum)}
                  aria-pressed={selected}
                  className={`inline-flex min-h-[32px] items-center justify-center gap-0.5 rounded-lg text-xs font-medium transition-colors disabled:opacity-50 ${
                    selected
                      ? 'bg-blue-600 text-white'
                      : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
                  }`}
                >
                  {selected && <Check className="h-3 w-3" />}
                  <span>{pageNum}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {mode === 'range' && (
        <div className="space-y-1.5 pt-1">
          <label
            htmlFor="pdf-page-range-input"
            className="block text-[11px] font-medium text-slate-600 dark:text-slate-400"
          >
            Enter pages or ranges (e.g. <code>2-5, 8, 10-12</code>)
          </label>
          <input
            id="pdf-page-range-input"
            type="text"
            disabled={disabled}
            value={rangeInput}
            onChange={(e) => onRangeInputChange(e.target.value)}
            placeholder={`1-${Math.min(5, totalPages)}`}
            className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none disabled:opacity-60 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
          />
        </div>
      )}

      {validationError && (
        <div
          role="alert"
          className="flex items-start gap-1.5 rounded-lg border border-rose-200 bg-rose-50 p-2.5 text-xs text-rose-800 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-200"
        >
          <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>{validationError}</span>
        </div>
      )}
    </div>
  );
}

