import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  CheckCircle2,
  Languages,
  Loader2,
  Play,
  RefreshCw,
  RotateCcw,
  RotateCw,
  ShieldCheck,
  Sparkles,
  Trash2,
  XCircle,
} from 'lucide-react';
import { ImageDropzone, ImageValidationBanner } from '@/components/upload/ImageDropzone';
import { ExtractedTextEditor } from '@/components/editor/ExtractedTextEditor';
import { StatusBadge } from '@/components/common/StatusBadge';
import { PrivacyNotice } from '@/components/common/PrivacyNotice';
import { RelatedToolsStrip } from '@/components/common/RelatedToolsStrip';
import { usePreferences } from '@/hooks/usePreferences';
import { useProcessingHistory } from '@/hooks/useProcessingHistory';
import { preprocessImageForOcr } from '@/services/ocr/imagePreprocessor';
import {
  OCR_LANGUAGE_OPTIONS,
  OcrCancelledError,
  runImageOcr,
} from '@/services/ocr/tesseractOcrService';
import { buildTextDownloadName, downloadTextFile } from '@/services/downloads/textDownload';
import { formatBytes, sanitizeFileName } from '@/utils/format';
import type { OcrLanguage } from '@/types';

type RotationAngle = 0 | 90 | 180 | 270;

export function ImageToTextPage() {
  const { preferences } = usePreferences();
  const { addItem } = useProcessingHistory();

  const initialLang = useMemo<OcrLanguage>(() => {
    const found = OCR_LANGUAGE_OPTIONS.find(
      (opt) => opt.code === preferences.defaultOcrLanguage && opt.available,
    );
    return found ? found.code : 'eng';
  }, [preferences.defaultOcrLanguage]);

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [imageDimensions, setImageDimensions] = useState<{
    width: number;
    height: number;
    downscaled?: boolean;
  } | null>(null);

  const [language, setLanguage] = useState<OcrLanguage>(initialLang);
  const [rotation, setRotation] = useState<RotationAngle>(0);
  const [enhanceContrast, setEnhanceContrast] = useState(false);

  const [validationWarning, setValidationWarning] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);

  const [processing, setProcessing] = useState(false);
  const [progress, setProgress] = useState(0);
  const [progressLabel, setProgressLabel] = useState('');

  const [extractedText, setExtractedText] = useState('');
  const [hasCompletedRun, setHasCompletedRun] = useState(false);
  const [confidence, setConfidence] = useState<number | null>(null);
  const [processingTimeMs, setProcessingTimeMs] = useState<number | null>(null);

  const abortControllerRef = useRef<AbortController | null>(null);

  // Manage preview object URL lifecycle cleanly
  useEffect(() => {
    if (!selectedFile) {
      setPreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(selectedFile);
    setPreviewUrl(url);
    return () => {
      URL.revokeObjectURL(url);
    };
  }, [selectedFile]);

  // Cancel any active OCR worker on unmount
  useEffect(() => {
    return () => {
      abortControllerRef.current?.abort();
    };
  }, []);

  const selectedLangMeta =
    OCR_LANGUAGE_OPTIONS.find((opt) => opt.code === language) ?? OCR_LANGUAGE_OPTIONS[0];

  const handleImageSelected = (file: File, warning?: string) => {
    abortControllerRef.current?.abort();
    setSelectedFile(file);
    setImageDimensions(null);
    setRotation(0);
    setEnhanceContrast(false);
    setValidationWarning(warning ?? null);
    setError(null);
    setStatusNotice(null);
    setExtractedText('');
    setHasCompletedRun(false);
    setConfidence(null);
    setProcessingTimeMs(null);
    setProgress(0);
    setProgressLabel('');
  };

  const handleResetAll = () => {
    abortControllerRef.current?.abort();
    setSelectedFile(null);
    setImageDimensions(null);
    setRotation(0);
    setEnhanceContrast(false);
    setValidationWarning(null);
    setError(null);
    setStatusNotice(null);
    setExtractedText('');
    setHasCompletedRun(false);
    setConfidence(null);
    setProcessingTimeMs(null);
    setProgress(0);
    setProgressLabel('');
    setProcessing(false);
  };

  const handleRotate = (delta: 90 | -90) => {
    setRotation((prev) => (((prev + delta + 360) % 360) as RotationAngle));
  };

  const handleCancelOcr = () => {
    abortControllerRef.current?.abort();
  };

  const handleRunOcr = async () => {
    if (!selectedFile || processing) return;

    abortControllerRef.current?.abort();
    const controller = new AbortController();
    abortControllerRef.current = controller;

    setProcessing(true);
    setError(null);
    setStatusNotice(null);
    setProgress(2);
    setProgressLabel('Preparing image...');

    try {
      const preprocessed = await preprocessImageForOcr(selectedFile, {
        rotationDegrees: rotation,
        enhanceContrast,
      });

      if (controller.signal.aborted) {
        throw new OcrCancelledError();
      }

      setImageDimensions({
        width: preprocessed.originalWidth,
        height: preprocessed.originalHeight,
        downscaled: preprocessed.wasDownscaled,
      });

      const result = await runImageOcr({
        image: preprocessed.blob,
        language,
        signal: controller.signal,
        onProgress: (update) => {
          setProgress(update.progress);
          setProgressLabel(update.status);
        },
      });

      setExtractedText(result.text);
      setConfidence(result.confidence);
      setProcessingTimeMs(result.processingTimeMs);
      setHasCompletedRun(true);

      if (!result.text.trim()) {
        setStatusNotice(
          'No readable text was detected. Try rotating the image, enabling contrast enhancement, or using a clearer photo.',
        );
      } else {
        setStatusNotice('Text extraction complete. Review or edit the result below.');
      }

      addItem({
        operationType: 'image-to-text',
        originalFileName: sanitizeFileName(selectedFile.name),
        fileType: selectedFile.type || 'image/*',
        fileSize: selectedFile.size,
        pageCount: 1,
        selectedPages: '1',
        processingStatus: 'completed',
        createdAt: new Date(),
        completedAt: new Date(),
      });
    } catch (err) {
      if (err instanceof OcrCancelledError) {
        setStatusNotice('OCR processing was cancelled.');
        addItem({
          operationType: 'image-to-text',
          originalFileName: sanitizeFileName(selectedFile.name),
          fileType: selectedFile.type || 'image/*',
          fileSize: selectedFile.size,
          pageCount: 1,
          selectedPages: '1',
          processingStatus: 'cancelled',
          createdAt: new Date(),
          completedAt: null,
        });
      } else {
        const message =
          err instanceof Error ? err.message : 'An unexpected error occurred during OCR.';
        setError(message);
        addItem({
          operationType: 'image-to-text',
          originalFileName: sanitizeFileName(selectedFile.name),
          fileType: selectedFile.type || 'image/*',
          fileSize: selectedFile.size,
          pageCount: 1,
          selectedPages: '1',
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
    const downloadName = buildTextDownloadName(selectedFile?.name ?? 'image', '-ocr');
    downloadTextFile(extractedText, downloadName);
  };

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      {/* Header */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs sm:p-6 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge tone="emerald" icon={<ShieldCheck className="h-3.5 w-3.5" />}>
                Local Browser OCR
              </StatusBadge>
              <StatusBadge tone="blue">Tesseract.js Web Worker</StatusBadge>
            </div>
            <h1 className="mt-2 text-xl font-bold tracking-tight text-slate-900 sm:text-2xl dark:text-slate-50">
              Image to Text (OCR)
            </h1>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
              Extract text from photographs, screenshots, and scanned pages directly on your device.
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

      {/* Upload / Camera Capture */}
      {!selectedFile && (
        <ImageDropzone
          disabled={processing}
          onImageSelected={handleImageSelected}
          onValidationError={(msg) => {
            setError(msg);
            setValidationWarning(null);
          }}
        />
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

      {/* Selected Image Workspace */}
      {selectedFile && (
        <div className="grid gap-6 lg:grid-cols-12">
          {/* Left column: Image Preview & Preprocessing Controls */}
          <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs lg:col-span-5 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-start justify-between gap-2 border-b border-slate-100 pb-3 dark:border-slate-800">
              <div className="min-w-0">
                <h2 className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {selectedFile.name}
                </h2>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  {selectedFile.type || 'image'} · {formatBytes(selectedFile.size)}
                  {imageDimensions
                    ? ` · ${imageDimensions.width}×${imageDimensions.height}px${
                        imageDimensions.downscaled ? ' (scaled for OCR)' : ''
                      }`
                    : ''}
                </p>
              </div>
              <button
                type="button"
                disabled={processing}
                onClick={handleResetAll}
                aria-label="Clear selected image"
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-50 dark:hover:bg-slate-800 dark:hover:text-slate-200"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </div>

            {/* Preview Frame */}
            <div className="flex min-h-[220px] items-center justify-center overflow-hidden rounded-xl border border-slate-200 bg-slate-100 p-3 dark:border-slate-800 dark:bg-slate-950">
              {previewUrl ? (
                <img
                  src={previewUrl}
                  alt={`Preview of ${selectedFile.name}`}
                  onLoad={(e) => {
                    const img = e.currentTarget;
                    if (img.naturalWidth > 0 && img.naturalHeight > 0 && !imageDimensions) {
                      setImageDimensions({
                        width: img.naturalWidth,
                        height: img.naturalHeight,
                      });
                    }
                  }}
                  style={{
                    transform: `rotate(${rotation}deg)`,
                    filter: enhanceContrast ? 'grayscale(1) contrast(1.35)' : undefined,
                  }}
                  className="max-h-72 max-w-full rounded-lg object-contain transition-transform duration-200"
                />
              ) : null}
            </div>

            {/* Preprocessing & Language Controls */}
            <div className="space-y-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Orientation ({rotation}°)
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={processing}
                    onClick={() => handleRotate(-90)}
                    className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    Left
                  </button>
                  <button
                    type="button"
                    disabled={processing}
                    onClick={() => handleRotate(90)}
                    className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                  >
                    <RotateCw className="h-3.5 w-3.5" />
                    Right
                  </button>
                </div>
              </div>

              <label className="flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 dark:border-slate-800 dark:bg-slate-800/50">
                <span className="flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-200">
                  <Sparkles className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
                  Enhance contrast (grayscale)
                </span>
                <input
                  type="checkbox"
                  checked={enhanceContrast}
                  disabled={processing}
                  onChange={(e) => setEnhanceContrast(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                />
              </label>

              <div>
                <label
                  htmlFor="ocr-language-select"
                  className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300"
                >
                  <Languages className="h-3.5 w-3.5 text-slate-500" />
                  OCR Language
                </label>
                <select
                  id="ocr-language-select"
                  value={language}
                  disabled={processing}
                  onChange={(e) => setLanguage(e.target.value as OcrLanguage)}
                  className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-900 focus:border-blue-500 focus:outline-none disabled:opacity-60 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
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

              {/* Progress Indicator */}
              {processing && (
                <div
                  role="progressbar"
                  aria-valuenow={progress}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  className="space-y-1.5 rounded-xl border border-blue-200 bg-blue-50/70 p-3 dark:border-blue-900/60 dark:bg-blue-950/30"
                >
                  <div className="flex items-center justify-between text-xs font-medium text-blue-900 dark:text-blue-200">
                    <span className="flex items-center gap-1.5">
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      {progressLabel || 'Processing...'}
                    </span>
                    <span className="font-mono">{progress}%</span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-blue-200/70 dark:bg-blue-900/50">
                    <div
                      className="h-full rounded-full bg-blue-600 transition-all duration-200"
                      style={{ width: `${progress}%` }}
                    />
                  </div>
                </div>
              )}

              {/* Primary Action Buttons */}
              <div className="flex flex-wrap gap-2 pt-1">
                {!processing ? (
                  <button
                    type="button"
                    onClick={() => void handleRunOcr()}
                    className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-blue-700"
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
                    onClick={handleCancelOcr}
                    className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-xl border border-rose-300 bg-rose-50 px-4 py-2.5 text-sm font-semibold text-rose-700 transition-colors hover:bg-rose-100 dark:border-rose-800 dark:bg-rose-950/50 dark:text-rose-200"
                  >
                    <XCircle className="h-4 w-4" />
                    <span>Cancel OCR</span>
                  </button>
                )}

                <button
                  type="button"
                  disabled={processing}
                  onClick={handleResetAll}
                  className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  Clear
                </button>
              </div>
            </div>
          </section>

          {/* Right column: Extracted Text Editor */}
          <div className="lg:col-span-7">
            <ExtractedTextEditor
              text={extractedText}
              onChange={setExtractedText}
              onDownload={handleDownloadTxt}
              onClearText={() => {
                setExtractedText('');
                setStatusNotice(null);
              }}
              direction={selectedLangMeta.direction}
              confidence={confidence}
              processingTimeMs={processingTimeMs}
              disabled={processing}
            />
          </div>
        </div>
      )}

      {!selectedFile && (
        <div className="flex items-start gap-2.5 rounded-xl border border-slate-200 bg-white p-4 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-blue-600 dark:text-blue-400" />
          <span>
            First-time OCR downloads the selected language model (~2–15 MB depending on language) once and caches it locally in your browser for future offline use. You can configure your default OCR language in{' '}
            <Link to="/settings" className="font-semibold text-blue-600 hover:underline dark:text-blue-400">
              Workspace Settings
            </Link>
            .
          </span>
        </div>
      )}

      <RelatedToolsStrip
        links={[
          {
            label: 'PDF to Text',
            description: 'Extract text from digital or scanned PDF pages with OCR.',
            to: '/pdf-to-text',
          },
          {
            label: 'Image to PDF',
            description: 'Combine JPG, PNG, and WebP images into a multi-page PDF.',
            to: '/pdf-tools?tool=image-to-pdf',
          },
          {
            label: 'Recent Activity',
            description: 'Review local metadata for your completed document runs.',
            to: '/recent-activity',
          },
        ]}
      />

      <PrivacyNotice compact />
    </div>
  );
}
