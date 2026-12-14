import { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Download,
  FileDown,
  Info,
  Loader2,
  Presentation,
  RefreshCw,
  ShieldCheck,
  Trash2,
  XCircle,
} from 'lucide-react';
import { PptxDropzone } from '@/components/upload/PptxDropzone';
import { ImageValidationBanner } from '@/components/upload/ImageDropzone';
import { StatusBadge } from '@/components/common/StatusBadge';
import { PrivacyNotice } from '@/components/common/PrivacyNotice';
import { RelatedToolsStrip } from '@/components/common/RelatedToolsStrip';
import { SlideThumbnailCard } from './SlideThumbnailCard';
import { useProcessingHistory } from '@/hooks/useProcessingHistory';
import { formatPageNumbersSummary } from '@/services/pdf/pageRangeParser';
import {
  exportPptxSlidesToPdf,
  loadPptxPresentation,
  PptxConversionCancelledError,
  renderPptxSlideToCanvas,
  type LoadedPptxPresentation,
  type PptxExportProgress,
} from '@/services/powerpoint/pptxToPdfService';
import { buildPdfDownloadName, downloadPdfFile } from '@/services/downloads/pdfDownload';
import { formatBytes, sanitizeFileName } from '@/utils/format';

export function PptxToPdfPage() {
  const { addItem } = useProcessingHistory();

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [loadedPptx, setLoadedPptx] = useState<LoadedPptxPresentation | null>(null);
  const [loadingPptx, setLoadingPptx] = useState(false);

  const [previewSlideIndex, setPreviewSlideIndex] = useState(0);
  const [previewRendering, setPreviewRendering] = useState(false);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const [selectedSlides, setSelectedSlides] = useState<number[]>([]);
  const [renderWidth, setRenderWidth] = useState<number>(1600);

  const [validationWarning, setValidationWarning] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);

  const [exporting, setExporting] = useState(false);
  const [progressInfo, setProgressInfo] = useState<PptxExportProgress | null>(null);
  const [exportedPdfBytes, setExportedPdfBytes] = useState<Uint8Array | null>(null);

  const loadedRef = useRef<LoadedPptxPresentation | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);

  // Release PptxRenderer blob URLs & cancel export on unmount
  useEffect(() => {
    return () => {
      abortControllerRef.current?.abort();
      loadedRef.current?.renderer.destroy();
      loadedRef.current = null;
    };
  }, []);

  // Render active main slide preview whenever loadedPptx or previewSlideIndex changes
  useEffect(() => {
    if (!loadedPptx || !previewCanvasRef.current) return;
    let active = true;

    setPreviewRendering(true);
    setPreviewError(null);

    renderPptxSlideToCanvas(
      loadedPptx.renderer,
      previewSlideIndex,
      previewCanvasRef.current,
      960,
    )
      .catch(() => {
        if (active) setPreviewError('Could not render preview for this slide.');
      })
      .finally(() => {
        if (active) setPreviewRendering(false);
      });

    return () => {
      active = false;
    };
  }, [loadedPptx, previewSlideIndex]);

  const handleResetAll = () => {
    abortControllerRef.current?.abort();
    loadedRef.current?.renderer.destroy();
    loadedRef.current = null;

    setSelectedFile(null);
    setLoadedPptx(null);
    setPreviewSlideIndex(0);
    setPreviewError(null);
    setSelectedSlides([]);
    setValidationWarning(null);
    setError(null);
    setStatusNotice(null);
    setExporting(false);
    setProgressInfo(null);
    setExportedPdfBytes(null);
  };

  const handlePptxSelected = async (file: File, warning?: string) => {
    abortControllerRef.current?.abort();
    loadedRef.current?.renderer.destroy();
    loadedRef.current = null;

    setSelectedFile(file);
    setLoadedPptx(null);
    setPreviewSlideIndex(0);
    setPreviewError(null);
    setSelectedSlides([]);
    setValidationWarning(warning ?? null);
    setError(null);
    setStatusNotice(null);
    setExportedPdfBytes(null);
    setProgressInfo(null);
    setLoadingPptx(true);

    try {
      const presentation = await loadPptxPresentation(file);
      loadedRef.current = presentation;
      setLoadedPptx(presentation);
      setSelectedSlides(
        Array.from({ length: presentation.slideCount }, (_, idx) => idx),
      );
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Unable to load the selected PowerPoint file.';
      setError(msg);
      setSelectedFile(null);
      setLoadedPptx(null);
    } finally {
      setLoadingPptx(false);
    }
  };

  const toggleSlideSelection = (slideIndex: number) => {
    setSelectedSlides((prev) =>
      prev.includes(slideIndex)
        ? prev.filter((idx) => idx !== slideIndex)
        : [...prev, slideIndex].sort((a, b) => a - b),
    );
  };

  const handleSelectAllSlides = () => {
    if (!loadedPptx) return;
    setSelectedSlides(
      Array.from({ length: loadedPptx.slideCount }, (_, idx) => idx),
    );
  };

  const handleClearSelection = () => {
    setSelectedSlides([]);
  };

  const handleExportPdf = async () => {
    if (!loadedPptx || !selectedFile || exporting || selectedSlides.length === 0) return;

    abortControllerRef.current?.abort();
    const controller = new AbortController();
    abortControllerRef.current = controller;

    setExporting(true);
    setError(null);
    setStatusNotice(null);
    setExportedPdfBytes(null);
    setProgressInfo({
      currentIndex: 1,
      totalSelected: selectedSlides.length,
      slideNumber: selectedSlides[0] + 1,
      percent: 2,
      stageLabel: `Preparing ${selectedSlides.length} slide(s) for PDF export...`,
    });

    const selectedSummary = formatPageNumbersSummary(
      selectedSlides.map((idx) => idx + 1),
      loadedPptx.slideCount,
    );

    try {
      const result = await exportPptxSlidesToPdf({
        renderer: loadedPptx.renderer,
        slideIndices: selectedSlides,
        renderWidth,
        quality: 0.92,
        signal: controller.signal,
        onProgress: (info) => setProgressInfo(info),
      });

      setExportedPdfBytes(result.pdfBytes);
      const outputName = buildPdfDownloadName(selectedFile.name);
      downloadPdfFile(result.pdfBytes, outputName);

      setStatusNotice(
        `Exported ${result.pageCount} slide(s) to ${outputName} (${formatBytes(result.pdfBytes.byteLength)}) in ${(result.processingTimeMs / 1000).toFixed(1)}s.`,
      );

      addItem({
        operationType: 'pptx-to-pdf',
        originalFileName: sanitizeFileName(selectedFile.name),
        fileType:
          selectedFile.type ||
          'application/vnd.openxmlformats-officedocument.presentationml.presentation',
        fileSize: selectedFile.size,
        pageCount: loadedPptx.slideCount,
        selectedPages: selectedSummary,
        processingStatus: 'completed',
        createdAt: new Date(),
        completedAt: new Date(),
      });
    } catch (err) {
      if (err instanceof PptxConversionCancelledError) {
        setStatusNotice('PowerPoint to PDF conversion was cancelled.');
        addItem({
          operationType: 'pptx-to-pdf',
          originalFileName: sanitizeFileName(selectedFile.name),
          fileType:
            selectedFile.type ||
            'application/vnd.openxmlformats-officedocument.presentationml.presentation',
          fileSize: selectedFile.size,
          pageCount: loadedPptx.slideCount,
          selectedPages: selectedSummary,
          processingStatus: 'cancelled',
          createdAt: new Date(),
          completedAt: null,
        });
      } else {
        const msg =
          err instanceof Error ? err.message : 'Failed to convert slides to PDF.';
        setError(msg);
        addItem({
          operationType: 'pptx-to-pdf',
          originalFileName: sanitizeFileName(selectedFile.name),
          fileType:
            selectedFile.type ||
            'application/vnd.openxmlformats-officedocument.presentationml.presentation',
          fileSize: selectedFile.size,
          pageCount: loadedPptx.slideCount,
          selectedPages: selectedSummary,
          processingStatus: 'failed',
          createdAt: new Date(),
          completedAt: null,
        });
      }
    } finally {
      if (abortControllerRef.current === controller) {
        abortControllerRef.current = null;
      }
      setExporting(false);
    }
  };

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      {/* Header */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs sm:p-6 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge tone="emerald" icon={<ShieldCheck className="h-3.5 w-3.5" />}>
                Local Browser Conversion
              </StatusBadge>
              <StatusBadge tone="blue">pptx-browser + pdf-lib</StatusBadge>
            </div>
            <h1 className="mt-2 text-xl font-bold tracking-tight text-slate-900 sm:text-2xl dark:text-slate-50">
              PowerPoint to PDF
            </h1>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
              Preview <code>.pptx</code> slides locally, select the slides you want, and export them to PDF without uploading your presentation.
            </p>
          </div>

          {selectedFile && (
            <button
              type="button"
              onClick={handleResetAll}
              disabled={exporting}
              className="inline-flex min-h-[40px] items-center justify-center gap-1.5 self-start rounded-xl border border-slate-200 px-3.5 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-50 sm:self-center dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Reset Workspace
            </button>
          )}
        </div>
      </section>

      {/* Upload */}
      {!selectedFile && !loadingPptx && (
        <PptxDropzone
          disabled={exporting || loadingPptx}
          onPptxSelected={(file, warning) => void handlePptxSelected(file, warning)}
          onValidationError={(msg) => {
            setError(msg);
            setValidationWarning(null);
          }}
        />
      )}

      {loadingPptx && (
        <div className="flex items-center justify-center gap-2.5 rounded-2xl border border-slate-200 bg-white p-10 text-sm text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300">
          <Loader2 className="h-5 w-5 animate-spin text-blue-600" />
          <span>Parsing PowerPoint presentation locally...</span>
        </div>
      )}

      <ImageValidationBanner error={error} warning={validationWarning} />

      {statusNotice && !error && (
        <div
          role="status"
          className="flex flex-col justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-3.5 text-xs text-emerald-950 sm:flex-row sm:items-center dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-200"
        >
          <div className="flex items-start gap-2">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
            <span>{statusNotice}</span>
          </div>
          {exportedPdfBytes && selectedFile && (
            <button
              type="button"
              onClick={() =>
                downloadPdfFile(exportedPdfBytes, buildPdfDownloadName(selectedFile.name))
              }
              className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800"
            >
              <Download className="h-3.5 w-3.5" />
              Download Again
            </button>
          )}
        </div>
      )}

      {/* Loaded Presentation Workspace */}
      {selectedFile && loadedPptx && (
        <div className="space-y-6">
          {/* Presentation Info & Compatibility Warnings */}
          {loadedPptx.warnings.length > 0 && (
            <div
              role="status"
              className="space-y-1.5 rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-950 dark:border-amber-900/60 dark:bg-amber-950/35 dark:text-amber-200"
            >
              <div className="flex items-center gap-2 font-semibold">
                <AlertTriangle className="h-4 w-4 shrink-0" />
                <span>Compatibility Notes for This Presentation</span>
              </div>
              <ul className="list-disc space-y-1 pl-6">
                {loadedPptx.warnings.map((w) => (
                  <li key={w}>{w}</li>
                ))}
              </ul>
            </div>
          )}

          <div className="grid gap-6 lg:grid-cols-12">
            {/* Left / Top: Main Active Slide Preview & Export Controls */}
            <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs lg:col-span-5 dark:border-slate-800 dark:bg-slate-900">
              <div className="flex items-start justify-between gap-2 border-b border-slate-100 pb-3 dark:border-slate-800">
                <div className="min-w-0">
                  <h2 className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {selectedFile.name}
                  </h2>
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                    {loadedPptx.slideCount} {loadedPptx.slideCount === 1 ? 'slide' : 'slides'} ·{' '}
                    {loadedPptx.aspectRatioLabel} · {formatBytes(selectedFile.size)}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={exporting}
                  onClick={handleResetAll}
                  aria-label="Clear selected PowerPoint"
                  className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-50 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>

              {/* Active Slide Canvas */}
              <div className="space-y-2.5">
                <div className="relative flex aspect-video items-center justify-center overflow-hidden rounded-xl border border-slate-200 bg-slate-100 p-2 dark:border-slate-800 dark:bg-slate-950">
                  <canvas
                    ref={previewCanvasRef}
                    aria-label={`Main preview of slide ${previewSlideIndex + 1}`}
                    className="max-h-full max-w-full rounded-md bg-white shadow-xs"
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

                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    disabled={previewSlideIndex <= 0}
                    onClick={() => setPreviewSlideIndex((i) => Math.max(0, i - 1))}
                    aria-label="Previous slide"
                    className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                  >
                    <ChevronLeft className="h-4 w-4" />
                    Prev
                  </button>

                  <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
                    Slide {previewSlideIndex + 1} of {loadedPptx.slideCount}
                  </span>

                  <button
                    type="button"
                    disabled={previewSlideIndex >= loadedPptx.slideCount - 1}
                    onClick={() =>
                      setPreviewSlideIndex((i) =>
                        Math.min(loadedPptx.slideCount - 1, i + 1),
                      )
                    }
                    aria-label="Next slide"
                    className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                  >
                    Next
                    <ChevronRight className="h-4 w-4" />
                  </button>
                </div>
              </div>

              {/* Export Resolution Setting */}
              <div>
                <label
                  htmlFor="pptx-export-resolution"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                >
                  PDF Render Quality
                </label>
                <select
                  id="pptx-export-resolution"
                  value={renderWidth}
                  disabled={exporting}
                  onChange={(e) => setRenderWidth(Number(e.target.value))}
                  className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none disabled:opacity-60 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                >
                  <option value={1280}>Standard (1280px — faster, smaller file)</option>
                  <option value={1600}>High (1600px — balanced, recommended)</option>
                  <option value={1920}>Full HD (1920px — sharpest slides)</option>
                </select>
              </div>

              {/* Progress Indicator */}
              {exporting && progressInfo && (
                <div
                  role="progressbar"
                  aria-valuenow={progressInfo.percent}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  className="space-y-1.5 rounded-xl border border-blue-200 bg-blue-50/70 p-3 dark:border-blue-900/60 dark:bg-blue-950/30"
                >
                  <div className="flex items-center justify-between gap-2 text-xs font-medium text-blue-900 dark:text-blue-200">
                    <span className="flex items-center gap-1.5 truncate">
                      <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin" />
                      <span className="truncate">{progressInfo.stageLabel}</span>
                    </span>
                    <span className="shrink-0 font-mono">{progressInfo.percent}%</span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-blue-200/70 dark:bg-blue-900/50">
                    <div
                      className="h-full rounded-full bg-blue-600 transition-all duration-200"
                      style={{ width: `${progressInfo.percent}%` }}
                    />
                  </div>
                </div>
              )}

              {/* Export Action Buttons */}
              <div className="flex flex-wrap gap-2">
                {!exporting ? (
                  <button
                    type="button"
                    disabled={selectedSlides.length === 0}
                    onClick={() => void handleExportPdf()}
                    className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-blue-700 disabled:opacity-50"
                  >
                    {exportedPdfBytes ? (
                      <>
                        <RefreshCw className="h-4 w-4" />
                        <span>Export Again</span>
                      </>
                    ) : (
                      <>
                        <FileDown className="h-4 w-4" />
                        <span>
                          Export PDF ({selectedSlides.length}{' '}
                          {selectedSlides.length === 1 ? 'slide' : 'slides'})
                        </span>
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
                  disabled={exporting}
                  onClick={handleResetAll}
                  className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  Clear
                </button>
              </div>

              <div className="flex items-start gap-2 text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
                <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span>
                  Slides are rendered on canvas preserving aspect ratio and visual layout. Exported PDF pages are image-based (text is not selectable).
                </span>
              </div>
            </section>

            {/* Right: Slide Thumbnails & Selection */}
            <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs lg:col-span-7 dark:border-slate-800 dark:bg-slate-900">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3 dark:border-slate-800">
                <div className="flex items-center gap-2">
                  <Presentation className="h-4 w-4 text-slate-500" />
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Slides ({selectedSlides.length} of {loadedPptx.slideCount} selected)
                  </h2>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={exporting || selectedSlides.length === loadedPptx.slideCount}
                    onClick={handleSelectAllSlides}
                    className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                  >
                    Select All
                  </button>
                  <button
                    type="button"
                    disabled={exporting || selectedSlides.length === 0}
                    onClick={handleClearSelection}
                    className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50 disabled:opacity-40 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                  >
                    Clear Selection
                  </button>
                </div>
              </div>

              {selectedSlides.length === 0 && (
                <div
                  role="alert"
                  className="flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-200"
                >
                  <AlertCircle className="h-4 w-4 shrink-0" />
                  <span>Select at least one slide to export a PDF.</span>
                </div>
              )}

              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                {Array.from({ length: loadedPptx.slideCount }, (_, slideIdx) => (
                  <SlideThumbnailCard
                    key={`${selectedFile.name}-${slideIdx}`}
                    renderer={loadedPptx.renderer}
                    slideIndex={slideIdx}
                    selected={selectedSlides.includes(slideIdx)}
                    isActivePreview={previewSlideIndex === slideIdx}
                    onSelectPreview={setPreviewSlideIndex}
                    onToggleInclude={toggleSlideSelection}
                    disabled={exporting}
                  />
                ))}
              </div>
            </section>
          </div>
        </div>
      )}

      {!selectedFile && !loadingPptx && (
        <div className="flex items-start gap-2.5 rounded-xl border border-slate-200 bg-white p-4 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-blue-600 dark:text-blue-400" />
          <span>
            Preserves slide dimensions, backgrounds, shapes, images, tables, basic charts, and text styling. Complex animations, video/audio, and legacy <code>.ppt</code> files are not supported.
          </span>
        </div>
      )}

      <RelatedToolsStrip
        links={[
          {
            label: 'Merge PDF',
            description: 'Combine your exported presentation PDF with other PDFs.',
            to: '/pdf-tools?tool=merge',
          },
          {
            label: 'Compress PDF',
            description: 'Reduce PDF file size locally in your browser.',
            to: '/pdf-tools?tool=compress',
          },
          {
            label: 'PDF to Text',
            description: 'Extract text from digital or image-based PDF documents.',
            to: '/pdf-to-text',
          },
        ]}
      />

      <PrivacyNotice compact />
    </div>
  );
}
