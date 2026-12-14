import { useEffect, useMemo, useRef, useState } from 'react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import {
  AlertCircle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Languages,
  Loader2,
  Play,
  RefreshCw,
  ScanText,
  ShieldCheck,
  Trash2,
  XCircle,
} from 'lucide-react';
import { PdfDropzone } from '@/components/upload/PdfDropzone';
import { ImageValidationBanner } from '@/components/upload/ImageDropzone';
import { ExtractedTextEditor } from '@/components/editor/ExtractedTextEditor';
import { StatusBadge } from '@/components/common/StatusBadge';
import { PrivacyNotice } from '@/components/common/PrivacyNotice';
import { RelatedToolsStrip } from '@/components/common/RelatedToolsStrip';
import { PdfPageSelector, type PageSelectionMode } from './PdfPageSelector';
import { usePreferences } from '@/hooks/usePreferences';
import { useProcessingHistory } from '@/hooks/useProcessingHistory';
import { OCR_LANGUAGE_OPTIONS } from '@/services/ocr/tesseractOcrService';
import {
  formatPageNumbersSummary,
  parsePageSelection,
} from '@/services/pdf/pageRangeParser';
import {
  destroyPdfDocument,
  extractPagesFromPdf,
  loadPdfDocumentFromFile,
  PdfExtractionCancelledError,
  renderPdfPageToCanvas,
  type PdfExtractionProgress,
} from '@/services/pdf/pdfTextService';
import { buildTextDownloadName, downloadTextFile } from '@/services/downloads/textDownload';
import { formatBytes, sanitizeFileName } from '@/utils/format';
import type { OcrLanguage } from '@/types';

export function PdfToTextPage() {
  const { preferences } = usePreferences();
  const { addItem } = useProcessingHistory();

  const initialLang = useMemo<OcrLanguage>(() => {
    const found = OCR_LANGUAGE_OPTIONS.find(
      (opt) => opt.code === preferences.defaultOcrLanguage && opt.available,
    );
    return found ? found.code : 'eng';
  }, [preferences.defaultOcrLanguage]);

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [pdfDoc, setPdfDoc] = useState<PDFDocumentProxy | null>(null);
  const [totalPages, setTotalPages] = useState(0);
  const [loadingPdf, setLoadingPdf] = useState(false);

  const [previewPage, setPreviewPage] = useState(1);
  const [previewRendering, setPreviewRendering] = useState(false);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const [selectionMode, setSelectionMode] = useState<PageSelectionMode>('all');
  const [individualPages, setIndividualPages] = useState<number[]>([1]);
  const [rangeInput, setRangeInput] = useState('1');

  const [enableOcrFallback, setEnableOcrFallback] = useState(true);
  const [ocrLanguage, setOcrLanguage] = useState<OcrLanguage>(initialLang);

  const [validationWarning, setValidationWarning] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);

  const [processing, setProcessing] = useState(false);
  const [progressInfo, setProgressInfo] = useState<PdfExtractionProgress | null>(null);

  const [extractedText, setExtractedText] = useState('');
  const [hasCompletedRun, setHasCompletedRun] = useState(false);
  const [processingTimeMs, setProcessingTimeMs] = useState<number | null>(null);
  const [extractionSummary, setExtractionSummary] = useState<{
    digitalPages: number[];
    ocrPages: number[];
    emptyPages: number[];
  } | null>(null);

  const abortControllerRef = useRef<AbortController | null>(null);
  const pdfDocRef = useRef<PDFDocumentProxy | null>(null);

  // Cleanup active extraction & PDF.js document on unmount
  useEffect(() => {
    return () => {
      abortControllerRef.current?.abort();
      void destroyPdfDocument(pdfDocRef.current);
      pdfDocRef.current = null;
    };
  }, []);

  // Render preview page whenever pdfDoc or previewPage changes
  useEffect(() => {
    if (!pdfDoc || !previewCanvasRef.current) return;
    let cancelled = false;
    let cancelRender: (() => void) | undefined;

    setPreviewRendering(true);
    setPreviewError(null);

    renderPdfPageToCanvas({
      pdfDoc,
      pageNumber: previewPage,
      canvas: previewCanvasRef.current,
      targetWidth: 640,
    })
      .then((res) => {
        cancelRender = res.cancel;
      })
      .catch((err) => {
        if (cancelled) return;
        const name = err instanceof Error ? err.name : '';
        if (name === 'RenderingCancelledException') return;
        setPreviewError('Could not render preview for this page.');
      })
      .finally(() => {
        if (!cancelled) {
          setPreviewRendering(false);
        }
      });

    return () => {
      cancelled = true;
      cancelRender?.();
    };
  }, [pdfDoc, previewPage]);

  const pageSelection = useMemo(() => {
    if (totalPages < 1) {
      return { pages: [] as number[], error: undefined as string | undefined };
    }

    switch (selectionMode) {
      case 'all':
        return {
          pages: Array.from({ length: totalPages }, (_, i) => i + 1),
          error: undefined,
        };
      case 'current':
        return {
          pages: [Math.min(Math.max(1, previewPage), totalPages)],
          error: undefined,
        };
      case 'individual':
        if (individualPages.length === 0) {
          return {
            pages: [],
            error: 'Select at least one page to extract.',
          };
        }
        return {
          pages: individualPages.filter((p) => p >= 1 && p <= totalPages),
          error: undefined,
        };
      case 'range':
        return parsePageSelection(rangeInput, totalPages);
    }
  }, [selectionMode, totalPages, previewPage, individualPages, rangeInput]);

  const selectedLangMeta =
    OCR_LANGUAGE_OPTIONS.find((opt) => opt.code === ocrLanguage) ?? OCR_LANGUAGE_OPTIONS[0];

  const handleResetAll = () => {
    abortControllerRef.current?.abort();
    const oldDoc = pdfDocRef.current;
    pdfDocRef.current = null;
    void destroyPdfDocument(oldDoc);

    setSelectedFile(null);
    setPdfDoc(null);
    setTotalPages(0);
    setPreviewPage(1);
    setPreviewError(null);
    setSelectionMode('all');
    setIndividualPages([1]);
    setRangeInput('1');
    setValidationWarning(null);
    setError(null);
    setStatusNotice(null);
    setExtractedText('');
    setHasCompletedRun(false);
    setProcessingTimeMs(null);
    setExtractionSummary(null);
    setProgressInfo(null);
    setProcessing(false);
  };

  const handlePdfSelected = async (file: File, warning?: string) => {
    abortControllerRef.current?.abort();
    const oldDoc = pdfDocRef.current;
    pdfDocRef.current = null;
    void destroyPdfDocument(oldDoc);

    setSelectedFile(file);
    setPdfDoc(null);
    setTotalPages(0);
    setPreviewPage(1);
    setPreviewError(null);
    setValidationWarning(warning ?? null);
    setError(null);
    setStatusNotice(null);
    setExtractedText('');
    setHasCompletedRun(false);
    setProcessingTimeMs(null);
    setExtractionSummary(null);
    setProgressInfo(null);
    setLoadingPdf(true);

    try {
      const loaded = await loadPdfDocumentFromFile(file);
      pdfDocRef.current = loaded;
      setPdfDoc(loaded);
      setTotalPages(loaded.numPages);
      setSelectionMode('all');
      setIndividualPages([1]);
      setRangeInput(loaded.numPages > 1 ? `1-${Math.min(5, loaded.numPages)}` : '1');
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Unable to open the selected PDF file.';
      setError(message);
      setSelectedFile(null);
      setPdfDoc(null);
      setTotalPages(0);
    } finally {
      setLoadingPdf(false);
    }
  };

  const handleExtract = async () => {
    if (!pdfDoc || !selectedFile || processing) return;
    if (pageSelection.error || pageSelection.pages.length === 0) {
      setError(pageSelection.error ?? 'Select at least one page to extract.');
      return;
    }

    abortControllerRef.current?.abort();
    const controller = new AbortController();
    abortControllerRef.current = controller;

    setProcessing(true);
    setError(null);
    setStatusNotice(null);
    setExtractionSummary(null);
    setProgressInfo({
      currentPageIndex: 1,
      totalSelectedPages: pageSelection.pages.length,
      currentPageNumber: pageSelection.pages[0],
      stage: 'reading-text',
      stageLabel: `Starting extraction for ${pageSelection.pages.length} page(s)...`,
      overallPercent: 1,
    });

    const pagesSummary = formatPageNumbersSummary(pageSelection.pages, totalPages);

    try {
      const result = await extractPagesFromPdf({
        pdfDoc,
        pageNumbers: pageSelection.pages,
        enableOcrFallback,
        ocrLanguage,
        signal: controller.signal,
        onProgress: (info) => setProgressInfo(info),
      });

      setExtractedText(result.combinedText);
      setProcessingTimeMs(result.processingTimeMs);
      setExtractionSummary({
        digitalPages: result.digitalPages,
        ocrPages: result.ocrPages,
        emptyPages: result.emptyPages,
      });
      setHasCompletedRun(true);

      if (result.ocrPages.length > 0) {
        setStatusNotice(
          `Extracted ${result.pages.length} page(s). OCR was applied to scanned page(s): ${formatPageNumbersSummary(result.ocrPages, totalPages)}.`,
        );
      } else if (result.digitalPages.length > 0) {
        setStatusNotice(
          `Extracted embedded text from ${result.digitalPages.length} digital page(s) without needing OCR.`,
        );
      } else {
        setStatusNotice(
          'No embedded text was found on the selected pages. Enable OCR for scanned pages if they contain images of text.',
        );
      }

      addItem({
        operationType: 'pdf-to-text',
        originalFileName: sanitizeFileName(selectedFile.name),
        fileType: selectedFile.type || 'application/pdf',
        fileSize: selectedFile.size,
        pageCount: totalPages,
        selectedPages: pagesSummary,
        processingStatus: 'completed',
        createdAt: new Date(),
        completedAt: new Date(),
      });
    } catch (err) {
      if (err instanceof PdfExtractionCancelledError) {
        setStatusNotice('PDF text extraction was cancelled.');
        addItem({
          operationType: 'pdf-to-text',
          originalFileName: sanitizeFileName(selectedFile.name),
          fileType: selectedFile.type || 'application/pdf',
          fileSize: selectedFile.size,
          pageCount: totalPages,
          selectedPages: pagesSummary,
          processingStatus: 'cancelled',
          createdAt: new Date(),
          completedAt: null,
        });
      } else {
        const message =
          err instanceof Error ? err.message : 'An unexpected error occurred while reading PDF.';
        setError(message);
        addItem({
          operationType: 'pdf-to-text',
          originalFileName: sanitizeFileName(selectedFile.name),
          fileType: selectedFile.type || 'application/pdf',
          fileSize: selectedFile.size,
          pageCount: totalPages,
          selectedPages: pagesSummary,
          processingStatus: 'failed',
          createdAt: new Date(),
          completedAt: null,
        });
      }
    } finally {
      if (abortControllerRef.current === controller) {
        abortControllerRef.current = null;
      }
      setProcessing(false);
    }
  };

  const handleDownloadTxt = () => {
    if (!extractedText.trim()) return;
    const filename = buildTextDownloadName(selectedFile?.name ?? 'document', '-extracted');
    downloadTextFile(extractedText, filename);
  };

  const editorDirection =
    enableOcrFallback && (extractionSummary?.ocrPages.length ?? 0) > 0
      ? selectedLangMeta.direction
      : 'ltr';

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      {/* Header */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs sm:p-6 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge tone="emerald" icon={<ShieldCheck className="h-3.5 w-3.5" />}>
                Local Browser Processing
              </StatusBadge>
              <StatusBadge tone="blue">PDF.js + Tesseract OCR</StatusBadge>
            </div>
            <h1 className="mt-2 text-xl font-bold tracking-tight text-slate-900 sm:text-2xl dark:text-slate-50">
              PDF to Text
            </h1>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
              Extract embedded text from digital PDFs and automatically run local OCR only on scanned pages.
            </p>
          </div>

          {selectedFile && (
            <button
              type="button"
              onClick={handleResetAll}
              disabled={processing}
              className="inline-flex min-h-[40px] items-center justify-center gap-1.5 self-start rounded-xl border border-slate-200 px-3.5 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-50 sm:self-center dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Reset Workspace
            </button>
          )}
        </div>
      </section>

      {/* Upload */}
      {!selectedFile && !loadingPdf && (
        <PdfDropzone
          disabled={processing || loadingPdf}
          onPdfSelected={(file, warning) => void handlePdfSelected(file, warning)}
          onValidationError={(msg) => {
            setError(msg);
            setValidationWarning(null);
          }}
        />
      )}

      {loadingPdf && (
        <div className="flex items-center justify-center gap-2.5 rounded-2xl border border-slate-200 bg-white p-10 text-sm text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300">
          <Loader2 className="h-5 w-5 animate-spin text-blue-600" />
          <span>Opening PDF document locally...</span>
        </div>
      )}

      <ImageValidationBanner error={error} warning={validationWarning} />

      {statusNotice && !error && (
        <div
          role="status"
          className="flex items-start gap-2.5 rounded-xl border border-blue-200 bg-blue-50 p-3.5 text-xs text-blue-900 dark:border-blue-900/60 dark:bg-blue-950/40 dark:text-blue-200"
        >
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{statusNotice}</span>
        </div>
      )}

      {/* Loaded PDF Workspace */}
      {selectedFile && pdfDoc && totalPages > 0 && (
        <div className="grid gap-6 lg:grid-cols-12">
          {/* Left column: Preview, Page Navigation, Selection, OCR Options */}
          <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs lg:col-span-5 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-start justify-between gap-2 border-b border-slate-100 pb-3 dark:border-slate-800">
              <div className="min-w-0">
                <h2 className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {selectedFile.name}
                </h2>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  {totalPages} {totalPages === 1 ? 'page' : 'pages'} · {formatBytes(selectedFile.size)}
                </p>
              </div>
              <button
                type="button"
                disabled={processing}
                onClick={handleResetAll}
                aria-label="Clear selected PDF"
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-50 dark:hover:bg-slate-800 dark:hover:text-slate-200"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </div>

            {/* PDF Page Preview */}
            <div className="space-y-2.5">
              <div className="relative flex min-h-[220px] items-center justify-center overflow-hidden rounded-xl border border-slate-200 bg-slate-100 p-2 dark:border-slate-800 dark:bg-slate-950">
                <canvas
                  ref={previewCanvasRef}
                  aria-label={`Preview of page ${previewPage}`}
                  className="max-h-72 max-w-full rounded-md bg-white shadow-xs"
                />
                {previewRendering && (
                  <div className="absolute inset-0 flex items-center justify-center bg-white/60 dark:bg-slate-950/60">
                    <Loader2 className="h-5 w-5 animate-spin text-blue-600" />
                  </div>
                )}
                {previewError && (
                  <p className="absolute inset-x-4 text-center text-xs text-rose-600 dark:text-rose-400">
                    {previewError}
                  </p>
                )}
              </div>

              {/* Page Navigation */}
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  disabled={previewPage <= 1}
                  onClick={() => setPreviewPage((p) => Math.max(1, p - 1))}
                  aria-label="Previous page"
                  className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  <ChevronLeft className="h-4 w-4" />
                  Prev
                </button>

                <div className="flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300">
                  <span>Page</span>
                  <input
                    type="number"
                    min={1}
                    max={totalPages}
                    aria-label="Preview page number"
                    value={previewPage}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      if (Number.isInteger(val) && val >= 1 && val <= totalPages) {
                        setPreviewPage(val);
                      }
                    }}
                    className="w-14 rounded-lg border border-slate-200 bg-white px-2 py-1 text-center text-xs font-semibold text-slate-900 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                  />
                  <span>of {totalPages}</span>
                </div>

                <button
                  type="button"
                  disabled={previewPage >= totalPages}
                  onClick={() => setPreviewPage((p) => Math.min(totalPages, p + 1))}
                  aria-label="Next page"
                  className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  Next
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>
            </div>

            {/* Page Selection Controls */}
            <PdfPageSelector
              totalPages={totalPages}
              currentPreviewPage={previewPage}
              mode={selectionMode}
              onModeChange={setSelectionMode}
              individualPages={individualPages}
              onIndividualPagesChange={setIndividualPages}
              rangeInput={rangeInput}
              onRangeInputChange={setRangeInput}
              resolvedPages={pageSelection.pages}
              validationError={pageSelection.error}
              disabled={processing}
            />

            {/* OCR Fallback Options */}
            <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-950/40">
              <label className="flex cursor-pointer items-start justify-between gap-3">
                <span className="flex items-start gap-2 text-xs text-slate-700 dark:text-slate-200">
                  <ScanText className="mt-0.5 h-4 w-4 shrink-0 text-blue-600 dark:text-blue-400" />
                  <span>
                    <strong className="block font-semibold">OCR for scanned pages</strong>
                    <span className="text-[11px] text-slate-500 dark:text-slate-400">
                      Runs Tesseract OCR only on pages with no embedded selectable text.
                    </span>
                  </span>
                </span>
                <input
                  type="checkbox"
                  checked={enableOcrFallback}
                  disabled={processing}
                  onChange={(e) => setEnableOcrFallback(e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                />
              </label>

              {enableOcrFallback && (
                <div>
                  <label
                    htmlFor="pdf-ocr-language-select"
                    className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300"
                  >
                    <Languages className="h-3.5 w-3.5 text-slate-500" />
                    OCR Language (for scanned pages)
                  </label>
                  <select
                    id="pdf-ocr-language-select"
                    value={ocrLanguage}
                    disabled={processing}
                    onChange={(e) => setOcrLanguage(e.target.value as OcrLanguage)}
                    className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none disabled:opacity-60 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                  >
                    {OCR_LANGUAGE_OPTIONS.map((opt) => (
                      <option key={opt.code} value={opt.code} disabled={!opt.available}>
                        {opt.label}
                        {!opt.available ? ' (Unavailable upstream)' : ''}
                      </option>
                    ))}
                  </select>
                  {selectedLangMeta.note && (
                    <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                      {selectedLangMeta.note}
                    </p>
                  )}
                </div>
              )}
            </div>

            {/* Extraction Progress */}
            {processing && progressInfo && (
              <div
                role="progressbar"
                aria-valuenow={progressInfo.overallPercent}
                aria-valuemin={0}
                aria-valuemax={100}
                className="space-y-1.5 rounded-xl border border-blue-200 bg-blue-50/70 p-3 dark:border-blue-900/60 dark:bg-blue-950/30"
              >
                <div className="flex items-center justify-between gap-2 text-xs font-medium text-blue-900 dark:text-blue-200">
                  <span className="flex items-center gap-1.5 truncate">
                    <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin" />
                    <span className="truncate">{progressInfo.stageLabel}</span>
                  </span>
                  <span className="shrink-0 font-mono">{progressInfo.overallPercent}%</span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-blue-200/70 dark:bg-blue-900/50">
                  <div
                    className="h-full rounded-full bg-blue-600 transition-all duration-200"
                    style={{ width: `${progressInfo.overallPercent}%` }}
                  />
                </div>
              </div>
            )}

            {/* Action Buttons */}
            <div className="flex flex-wrap gap-2">
              {!processing ? (
                <button
                  type="button"
                  disabled={Boolean(pageSelection.error) || pageSelection.pages.length === 0}
                  onClick={() => void handleExtract()}
                  className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-blue-700 disabled:opacity-50"
                >
                  {hasCompletedRun ? (
                    <>
                      <RefreshCw className="h-4 w-4" />
                      <span>Process Again</span>
                    </>
                  ) : (
                    <>
                      <Play className="h-4 w-4" />
                      <span>Extract Text</span>
                    </>
                  )}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => abortControllerRef.current?.abort()}
                  className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-xl border border-rose-300 bg-rose-50 px-4 py-2.5 text-sm font-semibold text-rose-700 transition-colors hover:bg-rose-100 dark:border-rose-800 dark:bg-rose-950/50 dark:text-rose-200"
                >
                  <XCircle className="h-4 w-4" />
                  <span>Cancel</span>
                </button>
              )}

              <button
                type="button"
                disabled={processing}
                onClick={handleResetAll}
                className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                Clear
              </button>
            </div>
          </section>

          {/* Right column: Extraction Breakdown & Text Editor */}
          <div className="space-y-4 lg:col-span-7">
            {extractionSummary && (
              <section className="flex flex-wrap items-center gap-2 rounded-2xl border border-slate-200 bg-white px-4 py-3 text-xs shadow-xs dark:border-slate-800 dark:bg-slate-900">
                <span className="font-semibold text-slate-700 dark:text-slate-300">
                  Extraction Summary:
                </span>
                {extractionSummary.digitalPages.length > 0 && (
                  <StatusBadge tone="emerald">
                    Digital PDF: {formatPageNumbersSummary(extractionSummary.digitalPages, totalPages)}
                  </StatusBadge>
                )}
                {extractionSummary.ocrPages.length > 0 && (
                  <StatusBadge tone="blue" icon={<ScanText className="h-3 w-3" />}>
                    Processed via OCR: {formatPageNumbersSummary(extractionSummary.ocrPages, totalPages)}
                  </StatusBadge>
                )}
                {extractionSummary.emptyPages.length > 0 && (
                  <StatusBadge tone="amber">
                    No text: {formatPageNumbersSummary(extractionSummary.emptyPages, totalPages)}
                  </StatusBadge>
                )}
              </section>
            )}

            <ExtractedTextEditor
              text={extractedText}
              onChange={setExtractedText}
              onDownload={handleDownloadTxt}
              onClearText={() => {
                setExtractedText('');
                setExtractionSummary(null);
                setStatusNotice(null);
              }}
              direction={editorDirection}
              processingTimeMs={processingTimeMs}
              disabled={processing}
            />
          </div>
        </div>
      )}

      {!selectedFile && !loadingPdf && (
        <div className="flex items-start gap-2.5 rounded-xl border border-slate-200 bg-white p-4 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-blue-600 dark:text-blue-400" />
          <span>
            Digital PDFs extract text directly with PDF.js without running OCR. Only scanned pages without selectable text trigger Tesseract OCR when enabled.
          </span>
        </div>
      )}

      <RelatedToolsStrip
        links={[
          {
            label: 'Image to Text (OCR)',
            description: 'Run OCR directly on photos, screenshots, and scanned images.',
            to: '/image-to-text',
          },
          {
            label: 'Extract PDF Pages',
            description: 'Save selected PDF pages into a clean new PDF document.',
            to: '/pdf-tools?tool=extract',
          },
          {
            label: 'Compress PDF',
            description: 'Optimize PDF size or re-compress scanned pages locally.',
            to: '/pdf-tools?tool=compress',
          },
        ]}
      />

      <PrivacyNotice compact />
    </div>
  );
}
