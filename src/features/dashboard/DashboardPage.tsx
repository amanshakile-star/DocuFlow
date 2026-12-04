import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Clock,
  Download,
  FileText,
  History,
  Image,
  Presentation,
  Settings,
  ShieldCheck,
  Wrench,
} from 'lucide-react';
import { useProcessingHistory } from '@/hooks/useProcessingHistory';
import { useOnlineStatus } from '@/hooks/useOnlineStatus';
import { usePwaInstall } from '@/hooks/usePwaInstall';
import { StatusBadge } from '@/components/common/StatusBadge';
import { PrivacyNotice } from '@/components/common/PrivacyNotice';
import { formatBytes, formatRelativeDate } from '@/utils/format';

const PRIMARY_TOOLS = [
  {
    title: 'Image to Text (OCR)',
    description:
      'Extract editable text from photos, screenshots, and scanned documents locally using Tesseract.js.',
    to: '/image-to-text',
    icon: Image,
    phase: 'Available',
    accent: 'bg-blue-50 text-blue-600 dark:bg-blue-950/60 dark:text-blue-400',
  },
  {
    title: 'PDF to Text',
    description:
      'Extract text from digital or scanned PDFs page by page with custom page range selection.',
    to: '/pdf-to-text',
    icon: FileText,
    phase: 'Available',
    accent: 'bg-indigo-50 text-indigo-600 dark:bg-indigo-950/60 dark:text-indigo-400',
  },
  {
    title: 'PowerPoint to PDF',
    description:
      'Preview PPTX presentations and convert slides directly to PDF inside your browser.',
    to: '/pptx-to-pdf',
    icon: Presentation,
    phase: 'Available',
    accent: 'bg-violet-50 text-violet-600 dark:bg-violet-950/60 dark:text-violet-400',
  },
];

const QUICK_TOOLS = [
  { label: 'Merge & Split PDF', to: '/pdf-tools?tool=merge' },
  { label: 'Extract & Rotate Pages', to: '/pdf-tools?tool=extract' },
  { label: 'Image to PDF', to: '/pdf-tools?tool=image-to-pdf' },
];

export function DashboardPage() {
  const { items: historyItems } = useProcessingHistory();
  const isOnline = useOnlineStatus();
  const { canInstall, isInstalled, promptInstall } = usePwaInstall();

  const recentItems = historyItems.slice(0, 4);

  return (
    <div className="space-y-6">
      {/* Welcome Banner */}
      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-col justify-between gap-4 md:flex-row md:items-center">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge tone="emerald" icon={<ShieldCheck className="h-3.5 w-3.5" />}>
                Local Browser Processing
              </StatusBadge>
              <StatusBadge tone="blue">Phase 1 Foundation Active</StatusBadge>
            </div>
            <h2 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-50">
              Welcome to DocuFlow
            </h2>
            <p className="max-w-2xl text-sm leading-relaxed text-slate-600 dark:text-slate-400">
              A privacy-first, frontend-only document workspace for OCR, PDF text extraction, and presentation conversion. Everything runs locally on your device with no account required.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {canInstall && (
              <button
                type="button"
                onClick={() => void promptInstall()}
                className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-blue-700"
              >
                <Download className="h-4 w-4" />
                Install PWA
              </button>
            )}
            <Link
              to="/settings"
              className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              <Settings className="h-4 w-4" />
              Settings
            </Link>
          </div>
        </div>
      </section>

      {/* Three Main Document-Processing Cards */}
      <section aria-label="Core document tools" className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Core Workspaces
          </h2>
          <span className="text-xs text-slate-500 dark:text-slate-400">
            Built for desktop, tablet &amp; mobile
          </span>
        </div>

        <div className="grid gap-4 md:grid-cols-3">
          {PRIMARY_TOOLS.map((tool) => {
            const Icon = tool.icon;
            return (
              <Link
                key={tool.to}
                to={tool.to}
                className="group flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-xs transition-all hover:border-blue-300 hover:shadow-md dark:border-slate-800 dark:bg-slate-900 dark:hover:border-blue-700"
              >
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <div className={`flex h-11 w-11 items-center justify-center rounded-xl ${tool.accent}`}>
                      <Icon className="h-5 w-5" />
                    </div>
                    <StatusBadge
                      tone={tool.phase === 'Available' ? 'emerald' : 'amber'}
                      icon={tool.phase === 'Available' ? <ShieldCheck className="h-3 w-3" /> : <Clock className="h-3 w-3" />}
                    >
                      {tool.phase}
                    </StatusBadge>
                  </div>
                  <div>
                    <h3 className="text-base font-semibold text-slate-900 group-hover:text-blue-600 dark:text-slate-100 dark:group-hover:text-blue-400">
                      {tool.title}
                    </h3>
                    <p className="mt-1.5 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                      {tool.description}
                    </p>
                  </div>
                </div>

                <div className="mt-5 flex items-center gap-1.5 text-xs font-semibold text-blue-600 dark:text-blue-400">
                  <span>{tool.phase === 'Available' ? 'Open workspace' : 'View roadmap & workspace'}</span>
                  <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
                </div>
              </Link>
            );
          })}
        </div>
      </section>

      {/* Quick Tools + Recent Activity + Platform Status */}
      <div className="grid gap-6 lg:grid-cols-3">
        {/* Recent Activity */}
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs lg:col-span-2 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between gap-3 border-b border-slate-100 pb-3.5 dark:border-slate-800">
            <div className="flex items-center gap-2">
              <History className="h-4 w-4 text-slate-500 dark:text-slate-400" />
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Recent Activity
              </h2>
            </div>
            <Link
              to="/recent-activity"
              className="text-xs font-semibold text-blue-600 hover:text-blue-700 dark:text-blue-400"
            >
              View all
            </Link>
          </div>

          {recentItems.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-10 text-center">
              <div className="flex h-11 w-11 items-center justify-center rounded-full bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400">
                <History className="h-5 w-5" />
              </div>
              <p className="mt-3 text-sm font-medium text-slate-900 dark:text-slate-100">
                No recent operations yet
              </p>
              <p className="mt-1 max-w-sm text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                When you process documents in Phases 2–5, local metadata such as filename, page count, and status will appear here—never your file contents.
              </p>
            </div>
          ) : (
            <ul className="divide-y divide-slate-100 dark:divide-slate-800">
              {recentItems.map((item) => (
                <li key={item.id} className="flex items-center justify-between gap-3 py-3">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-slate-900 dark:text-slate-100">
                      {item.originalFileName}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {item.operationType} · {formatBytes(item.fileSize)} · {item.pageCount} page(s)
                    </p>
                  </div>
                  <div className="shrink-0 text-right">
                    <StatusBadge
                      tone={item.processingStatus === 'completed' ? 'emerald' : 'amber'}
                    >
                      {item.processingStatus}
                    </StatusBadge>
                    <p className="mt-1 text-[11px] text-slate-400">
                      {formatRelativeDate(item.createdAt)}
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* Quick Tools & Status */}
        <div className="space-y-4">
          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Wrench className="h-4 w-4 text-slate-500 dark:text-slate-400" />
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  Document Utilities
                </h2>
              </div>
              <StatusBadge tone="emerald">Available</StatusBadge>
            </div>
            <div className="mt-3 space-y-2">
              {QUICK_TOOLS.map((item) => (
                <Link
                  key={item.label}
                  to={item.to}
                  className="flex items-center justify-between rounded-xl border border-slate-100 bg-slate-50 px-3.5 py-2.5 text-sm font-medium text-slate-700 transition-colors hover:border-slate-300 hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-800/50 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  <span>{item.label}</span>
                  <ArrowRight className="h-3.5 w-3.5 text-slate-400" />
                </Link>
              ))}
            </div>
          </section>

          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Platform Status
            </h2>
            <dl className="mt-3 space-y-2.5 text-xs">
              <div className="flex items-center justify-between">
                <dt className="text-slate-500 dark:text-slate-400">Network</dt>
                <dd className="font-medium text-slate-800 dark:text-slate-200">
                  {isOnline ? 'Online' : 'Offline Mode'}
                </dd>
              </div>
              <div className="flex items-center justify-between">
                <dt className="text-slate-500 dark:text-slate-400">Processing &amp; Storage</dt>
                <dd className="font-medium text-slate-800 dark:text-slate-200">
                  Local Browser Only
                </dd>
              </div>
              <div className="flex items-center justify-between">
                <dt className="text-slate-500 dark:text-slate-400">App Install</dt>
                <dd className="font-medium text-slate-800 dark:text-slate-200">
                  {isInstalled ? 'Installed PWA' : 'Web Browser'}
                </dd>
              </div>
              <div className="flex items-center justify-between">
                <dt className="text-slate-500 dark:text-slate-400">Recorded History</dt>
                <dd className="font-medium text-slate-800 dark:text-slate-200">
                  {historyItems.length} item(s)
                </dd>
              </div>
            </dl>
          </section>
        </div>
      </div>

      <PrivacyNotice />
    </div>
  );
}
