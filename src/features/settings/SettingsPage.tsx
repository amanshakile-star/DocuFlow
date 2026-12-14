import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Check, Download, Globe, HardDrive, Languages, Monitor, Moon, Sun, Trash2 } from 'lucide-react';
import { usePreferences } from '@/hooks/usePreferences';
import { usePwaInstall } from '@/hooks/usePwaInstall';
import { useProcessingHistory } from '@/hooks/useProcessingHistory';
import { PrivacyNotice } from '@/components/common/PrivacyNotice';
import type { AppLanguage, OcrLanguage, ThemeMode } from '@/types';

const THEME_OPTIONS: Array<{ value: ThemeMode; label: string; icon: typeof Sun }> = [
  { value: 'light', label: 'Light', icon: Sun },
  { value: 'dark', label: 'Dark', icon: Moon },
  { value: 'system', label: 'System', icon: Monitor },
];

const APP_LANGUAGES: Array<{ value: AppLanguage; label: string }> = [
  { value: 'en', label: 'English' },
  { value: 'ar', label: 'Arabic (العربية)' },
  { value: 'om', label: 'Afaan Oromo' },
  { value: 'am', label: 'Amharic (አማርኛ)' },
];

const OCR_LANGUAGES: Array<{ value: OcrLanguage; label: string; note: string }> = [
  { value: 'eng', label: 'English', note: 'Stage 1 priority' },
  { value: 'ara', label: 'Arabic (RTL)', note: 'Stage 2' },
  { value: 'orm', label: 'Afaan Oromo', note: 'Stage 3 (where data available)' },
  { value: 'amh', label: 'Amharic', note: 'Stage 4 (where data available)' },
];

export function SettingsPage() {
  const { preferences, updatePreferences } = usePreferences();
  const { canInstall, isInstalled, promptInstall } = usePwaInstall();
  const { clearHistory } = useProcessingHistory();
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  const handleSave = (
    patch: Parameters<typeof updatePreferences>[0],
    message: string,
  ) => {
    updatePreferences(patch);
    setSavedNotice(message);
    window.setTimeout(() => setSavedNotice(null), 2500);
  };

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            Workspace Preferences
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Settings are saved locally in your browser on this device.
          </p>
        </div>

        <div className="flex items-center gap-2 text-xs">
          {savedNotice && (
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 font-medium text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
              <Check className="h-3.5 w-3.5" />
              {savedNotice}
            </span>
          )}
        </div>
      </div>

      {/* Theme */}
      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs dark:border-slate-800 dark:bg-slate-900">
        <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Appearance</h2>
        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
          Choose light mode, dark mode, or follow your device system theme.
        </p>

        <div className="mt-4 grid grid-cols-3 gap-3">
          {THEME_OPTIONS.map((option) => {
            const Icon = option.icon;
            const active = preferences.theme === option.value;
            return (
              <button
                key={option.value}
                type="button"
                onClick={() => handleSave({ theme: option.value }, 'Theme updated')}
                className={`flex flex-col items-center justify-center gap-2 rounded-xl border p-3.5 text-sm font-medium transition-all ${
                  active
                    ? 'border-blue-600 bg-blue-50 text-blue-700 ring-1 ring-blue-600 dark:border-blue-500 dark:bg-blue-950/50 dark:text-blue-300'
                    : 'border-slate-200 text-slate-700 hover:bg-slate-50 dark:border-slate-800 dark:text-slate-300 dark:hover:bg-slate-800'
                }`}
              >
                <Icon className="h-4 w-4" />
                <span>{option.label}</span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Languages */}
      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs dark:border-slate-800 dark:bg-slate-900">
        <h2 className="mb-4 text-sm font-semibold text-slate-900 dark:text-slate-100">
          Language &amp; OCR Defaults
        </h2>
        <div className="space-y-5">
          <div>
            <label
              htmlFor="app-language"
              className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100"
            >
              <Globe className="h-4 w-4 text-slate-500" />
              Preferred Interface Language
            </label>
            <select
              id="app-language"
              value={preferences.language}
              onChange={(e) =>
                handleSave({ language: e.target.value as AppLanguage }, 'Language saved')
              }
              className="mt-2 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            >
              {APP_LANGUAGES.map((lang) => (
                <option key={lang.value} value={lang.value}>
                  {lang.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="ocr-language"
              className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100"
            >
              <Languages className="h-4 w-4 text-slate-500" />
              Default OCR Language
            </label>
            <select
              id="ocr-language"
              value={preferences.defaultOcrLanguage}
              onChange={(e) =>
                handleSave(
                  { defaultOcrLanguage: e.target.value as OcrLanguage },
                  'Default OCR language saved',
                )
              }
              className="mt-2 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            >
              {OCR_LANGUAGES.map((lang) => (
                <option key={lang.value} value={lang.value}>
                  {lang.label} — {lang.note}
                </option>
              ))}
            </select>
          </div>
        </div>
      </section>

      {/* PWA & Storage Controls */}
      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs dark:border-slate-800 dark:bg-slate-900">
        <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
          App &amp; Local Storage Controls
        </h2>

        <div className="mt-4 space-y-3">
          <div className="flex flex-col justify-between gap-3 rounded-xl border border-slate-100 bg-slate-50 p-4 sm:flex-row sm:items-center dark:border-slate-800 dark:bg-slate-800/50">
            <div>
              <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                Progressive Web App (PWA)
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {isInstalled
                  ? 'DocuFlow is installed on this device.'
                  : canInstall
                    ? 'Ready to install for standalone app access.'
                    : 'Use your browser menu ("Add to Home screen" / "Install app") if install prompt is not shown.'}
              </p>
            </div>
            {canInstall && (
              <button
                type="button"
                onClick={() => void promptInstall()}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-700"
              >
                <Download className="h-3.5 w-3.5" />
                Install App
              </button>
            )}
          </div>

          <div className="flex flex-col justify-between gap-3 rounded-xl border border-slate-100 bg-slate-50 p-4 sm:flex-row sm:items-center dark:border-slate-800 dark:bg-slate-800/50">
            <div className="flex items-start gap-2.5">
              <HardDrive className="mt-0.5 h-4 w-4 shrink-0 text-blue-600 dark:text-blue-400" />
              <div>
                <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                  Local-Only Storage
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  DocuFlow is a purely client-side application. No account, cloud database, or remote server is used.
                </p>
              </div>
            </div>
          </div>

          <div className="flex flex-col justify-between gap-3 rounded-xl border border-rose-200/70 bg-rose-50/50 p-4 sm:flex-row sm:items-center dark:border-rose-900/40 dark:bg-rose-950/20">
            <div>
              <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                Clear Processing History
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Removes saved operation metadata from local browser storage on this device.{' '}
                <Link
                  to="/recent-activity"
                  className="font-semibold text-blue-600 hover:underline dark:text-blue-400"
                >
                  Inspect recent activity
                </Link>
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                clearHistory();
                setSavedNotice('History cleared');
                window.setTimeout(() => setSavedNotice(null), 2500);
              }}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-rose-300 bg-white px-3.5 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-50 dark:border-rose-800 dark:bg-slate-900 dark:text-rose-300"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Clear History
            </button>
          </div>
        </div>
      </section>

      <PrivacyNotice headingLevel="h2" />
    </div>
  );
}
