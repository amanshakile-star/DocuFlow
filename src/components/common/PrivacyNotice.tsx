import { HardDrive, Lock, ShieldCheck } from 'lucide-react';

export function PrivacyNotice({
  compact = false,
  headingLevel = 'h2',
}: {
  compact?: boolean;
  headingLevel?: 'h2' | 'h3';
}) {
  if (compact) {
    return (
      <div className="flex items-start gap-3 rounded-xl border border-emerald-200/80 bg-emerald-50/70 p-3.5 text-xs text-emerald-950 dark:border-emerald-900/60 dark:bg-emerald-950/30 dark:text-emerald-100">
        <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
        <p className="leading-relaxed">
          <strong className="font-semibold">100% Client-Side Privacy:</strong> Your images, PDFs, and presentations stay on your device. Preferences and recent activity metadata are stored locally in your browser.
        </p>
      </div>
    );
  }

  const HeadingTag = headingLevel;

  return (
    <section
      aria-label="Privacy and data handling notice"
      className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900/80"
    >
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600 dark:bg-emerald-950/60 dark:text-emerald-400">
          <ShieldCheck className="h-5 w-5" />
        </div>
        <div className="space-y-2">
          <HeadingTag className="text-base font-semibold text-slate-900 dark:text-slate-100">
            Privacy Architecture: 100% Local Browser Processing
          </HeadingTag>
          <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-400">
            DocuFlow runs completely on your device with no backend server, user accounts, or cloud database. All document operations (OCR, PDF extraction, and presentation conversion) execute locally in your browser.
          </p>
          <div className="grid gap-2.5 pt-1 sm:grid-cols-2">
            <div className="flex items-start gap-2 rounded-lg bg-slate-50 p-2.5 text-xs text-slate-700 dark:bg-slate-800/60 dark:text-slate-300">
              <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
              <span>Your documents and extracted text are never uploaded to any external server.</span>
            </div>
            <div className="flex items-start gap-2 rounded-lg bg-slate-50 p-2.5 text-xs text-slate-700 dark:bg-slate-800/60 dark:text-slate-300">
              <HardDrive className="mt-0.5 h-3.5 w-3.5 shrink-0 text-blue-600 dark:text-blue-400" />
              <span>Preferences and recent activity metadata are saved locally in browser storage.</span>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
