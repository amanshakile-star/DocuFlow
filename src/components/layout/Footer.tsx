import { Link } from 'react-router-dom';
import { FileStack, ShieldCheck } from 'lucide-react';

export function Footer() {
  return (
    <footer className="border-t border-slate-200 bg-white/80 px-4 py-8 pb-24 sm:px-6 lg:pb-8 dark:border-slate-800 dark:bg-slate-900/50">
      <div className="mx-auto max-w-6xl space-y-6">
        <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
          <div className="space-y-2">
            <Link
              to="/"
              className="inline-flex items-center gap-2 text-sm font-bold text-slate-900 hover:text-blue-600 dark:text-slate-100 dark:hover:text-blue-400"
            >
              <FileStack className="h-4 w-4 text-blue-600 dark:text-blue-400" />
              <span>DocuFlow Document Studio</span>
            </Link>
            <p className="text-xs leading-relaxed text-slate-500 dark:text-slate-400">
              Free, privacy-first browser document tools. All OCR, PDF extraction, and presentation conversions stay on your device.
            </p>
          </div>

          <nav aria-label="Core document tools footer links" className="space-y-2">
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Core Tools
            </p>
            <ul className="space-y-1.5 text-xs">
              <li>
                <Link
                  to="/image-to-text"
                  className="text-slate-600 hover:text-blue-600 dark:text-slate-300 dark:hover:text-blue-400"
                >
                  Image to Text (OCR)
                </Link>
              </li>
              <li>
                <Link
                  to="/pdf-to-text"
                  className="text-slate-600 hover:text-blue-600 dark:text-slate-300 dark:hover:text-blue-400"
                >
                  PDF to Text Extractor
                </Link>
              </li>
              <li>
                <Link
                  to="/pptx-to-pdf"
                  className="text-slate-600 hover:text-blue-600 dark:text-slate-300 dark:hover:text-blue-400"
                >
                  PowerPoint to PDF Converter
                </Link>
              </li>
              <li>
                <Link
                  to="/pdf-tools"
                  className="text-slate-600 hover:text-blue-600 dark:text-slate-300 dark:hover:text-blue-400"
                >
                  All PDF &amp; Image Utilities
                </Link>
              </li>
            </ul>
          </nav>

          <nav aria-label="PDF utilities footer links" className="space-y-2">
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              PDF Utilities
            </p>
            <ul className="space-y-1.5 text-xs">
              <li>
                <Link
                  to="/pdf-tools?tool=merge"
                  className="text-slate-600 hover:text-blue-600 dark:text-slate-300 dark:hover:text-blue-400"
                >
                  Merge PDF Documents
                </Link>
              </li>
              <li>
                <Link
                  to="/pdf-tools?tool=split"
                  className="text-slate-600 hover:text-blue-600 dark:text-slate-300 dark:hover:text-blue-400"
                >
                  Split PDF into Pages or Ranges
                </Link>
              </li>
              <li>
                <Link
                  to="/pdf-tools?tool=compress"
                  className="text-slate-600 hover:text-blue-600 dark:text-slate-300 dark:hover:text-blue-400"
                >
                  Compress PDF Files Locally
                </Link>
              </li>
              <li>
                <Link
                  to="/pdf-tools?tool=image-to-pdf"
                  className="text-slate-600 hover:text-blue-600 dark:text-slate-300 dark:hover:text-blue-400"
                >
                  Convert Images to PDF
                </Link>
              </li>
            </ul>
          </nav>

          <nav aria-label="Workspace footer links" className="space-y-2">
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Workspace
            </p>
            <ul className="space-y-1.5 text-xs">
              <li>
                <Link
                  to="/"
                  className="text-slate-600 hover:text-blue-600 dark:text-slate-300 dark:hover:text-blue-400"
                >
                  DocuFlow Home Dashboard
                </Link>
              </li>
              <li>
                <Link
                  to="/recent-activity"
                  className="text-slate-600 hover:text-blue-600 dark:text-slate-300 dark:hover:text-blue-400"
                >
                  Recent Processing Activity
                </Link>
              </li>
              <li>
                <Link
                  to="/settings"
                  className="text-slate-600 hover:text-blue-600 dark:text-slate-300 dark:hover:text-blue-400"
                >
                  Theme &amp; Language Settings
                </Link>
              </li>
            </ul>
          </nav>
        </div>

        <div className="flex flex-col justify-between gap-2 border-t border-slate-200/80 pt-4 text-[11px] text-slate-500 sm:flex-row sm:items-center dark:border-slate-800 dark:text-slate-400">
          <div className="inline-flex items-center gap-1.5">
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
            <span>100% client-side processing · No server uploads · No account required</span>
          </div>
          <span>Powered locally by Tesseract.js, Mozilla PDF.js, pdf-lib, and pptx-browser</span>
        </div>
      </div>
    </footer>
  );
}

