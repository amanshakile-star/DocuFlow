import {
  getDocument,
  GlobalWorkerOptions,
  InvalidPDFException,
  PasswordException,
  VerbosityLevel,
  type PDFDocumentProxy,
  type RenderTask,
} from 'pdfjs-dist/legacy/build/pdf.mjs';
import type { TextContent, TextItem } from 'pdfjs-dist/types/src/display/api';
import {
  DEFAULT_MAX_OCR_DIMENSION,
  normalizeOcrText,
} from '@/services/ocr/imagePreprocessor';
import {
  OcrCancelledError,
  runImageOcr,
} from '@/services/ocr/tesseractOcrService';
import type { OcrLanguage } from '@/types';

if (typeof window !== 'undefined' && !GlobalWorkerOptions.workerSrc) {
  GlobalWorkerOptions.workerSrc = '/pdfjs/pdf.worker.min.mjs';
}

export class PdfExtractionCancelledError extends Error {
  constructor(message = 'PDF extraction was cancelled.') {
    super(message);
    this.name = 'PdfExtractionCancelledError';
  }
}

export type PageExtractionMethod = 'pdf-text' | 'ocr' | 'no-text';

export interface ExtractedPdfPageResult {
  pageNumber: number;
  text: string;
  method: PageExtractionMethod;
  ocrConfidence?: number;
}

export interface PdfExtractionProgress {
  currentPageIndex: number; // 1-based index within selected pages
  totalSelectedPages: number;
  currentPageNumber: number;
  stage: 'reading-text' | 'rendering-ocr' | 'running-ocr';
  stageLabel: string;
  overallPercent: number;
}

export interface PdfExtractionResult {
  combinedText: string;
  pages: ExtractedPdfPageResult[];
  digitalPages: number[];
  ocrPages: number[];
  emptyPages: number[];
  processingTimeMs: number;
}

function isTextItem(item: unknown): item is TextItem {
  return typeof item === 'object' && item !== null && 'str' in item;
}

export function extractTextFromPdfItems(textContent: Pick<TextContent, 'items'>): string {
  const items = textContent.items.filter(isTextItem);
  if (items.length === 0) return '';

  const lines: string[] = [];
  let currentLine = '';
  let prevY: number | null = null;
  let prevLineHeight = 12;

  for (const item of items) {
    const str = item.str;
    const transform = Array.isArray(item.transform) ? item.transform : [];
    const y: number | null = typeof transform[5] === 'number' ? transform[5] : prevY;
    const height: number =
      typeof item.height === 'number' && item.height > 0 ? item.height : prevLineHeight;

    if (prevY !== null && y !== null) {
      const deltaY = Math.abs(y - prevY);
      const lineThreshold = Math.max(4, prevLineHeight * 0.55);

      if (deltaY > lineThreshold) {
        if (currentLine.trim().length > 0) {
          lines.push(currentLine.trimEnd());
        } else {
          lines.push('');
        }
        currentLine = '';

        // Larger vertical gap indicates a paragraph break
        if (deltaY > prevLineHeight * 1.65 && lines[lines.length - 1] !== '') {
          lines.push('');
        }
      }
    }

    if (str) {
      if (currentLine && !currentLine.endsWith(' ') && !str.startsWith(' ')) {
        currentLine += str;
      } else {
        currentLine += str;
      }
    }

    if (item.hasEOL) {
      lines.push(currentLine.trimEnd());
      currentLine = '';
    }

    if (y !== null) {
      prevY = y;
    }
    prevLineHeight = height;
  }

  if (currentLine.trim().length > 0) {
    lines.push(currentLine.trimEnd());
  }

  return normalizeOcrText(lines.join('\n'));
}

export function hasMeaningfulEmbeddedText(text: string): boolean {
  const nonWhitespace = text.replace(/\s+/g, '');
  return nonWhitespace.length >= 3;
}

export function formatPdfExtractionOutput(pages: ExtractedPdfPageResult[]): string {
  if (pages.length === 0) return '';

  return pages
    .map((page) => {
      const header =
        page.method === 'ocr'
          ? `--- Page ${page.pageNumber} (OCR) ---`
          : `--- Page ${page.pageNumber} ---`;

      if (!page.text.trim()) {
        return `${header}\n[No text detected on this page]`;
      }
      return `${header}\n${page.text.trim()}`;
    })
    .join('\n\n');
}

export function mapPdfLoadError(err: unknown): Error {
  if (err instanceof PasswordException) {
    return new Error(
      'This PDF is encrypted or password-protected. Please provide an unlocked PDF.',
    );
  }
  if (err instanceof InvalidPDFException) {
    return new Error('This file appears corrupted or is not a valid PDF document.');
  }
  const msg = err instanceof Error ? err.message : String(err ?? '');
  const lower = msg.toLowerCase();
  if (lower.includes('password')) {
    return new Error(
      'This PDF is encrypted or password-protected. Please provide an unlocked PDF.',
    );
  }
  if (lower.includes('invalid pdf') || lower.includes('missing pdf')) {
    return new Error('This file appears corrupted or is not a valid PDF document.');
  }
  return new Error(msg || 'Failed to open PDF document.');
}

export async function destroyPdfDocument(
  pdfDoc: PDFDocumentProxy | null,
): Promise<void> {
  if (!pdfDoc) return;
  try {
    await pdfDoc.cleanup?.(false);
    await pdfDoc.loadingTask?.destroy?.();
  } catch {
    // Ignore cleanup errors
  }
}

export async function loadPdfDocumentFromFile(
  file: Blob,
): Promise<PDFDocumentProxy> {
  try {
    const buffer = await file.arrayBuffer();
    if (buffer.byteLength === 0) {
      throw new Error('The selected PDF file is empty.');
    }
    const data = new Uint8Array(buffer);
    const loadingTask = getDocument({
      data,
      verbosity: VerbosityLevel.ERRORS,
    });
    const pdfDoc = await loadingTask.promise;
    if (pdfDoc.numPages < 1) {
      await loadingTask.destroy();
      throw new Error('This PDF contains zero pages.');
    }
    return pdfDoc;
  } catch (err) {
    throw mapPdfLoadError(err);
  }
}

export async function renderPdfPageToCanvas(params: {
  pdfDoc: PDFDocumentProxy;
  pageNumber: number;
  canvas: HTMLCanvasElement;
  targetWidth?: number;
  maxDimension?: number;
}): Promise<{ width: number; height: number; cancel: () => void }> {
  const {
    pdfDoc,
    pageNumber,
    canvas,
    targetWidth = 640,
    maxDimension = DEFAULT_MAX_OCR_DIMENSION,
  } = params;

  const page = await pdfDoc.getPage(pageNumber);
  let renderTask: RenderTask | null = null;

  try {
    const baseViewport = page.getViewport({ scale: 1 });
    const rawScale = targetWidth / Math.max(1, baseViewport.width);
    const maxScale =
      maxDimension / Math.max(1, baseViewport.width, baseViewport.height);
    const scale = Math.min(rawScale, maxScale);
    const viewport = page.getViewport({ scale });

    canvas.width = Math.max(1, Math.round(viewport.width));
    canvas.height = Math.max(1, Math.round(viewport.height));

    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Canvas 2D context is unavailable.');
    }

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    renderTask = page.render({
      canvasContext: ctx,
      canvas,
      viewport,
    });

    await renderTask.promise;

    return {
      width: canvas.width,
      height: canvas.height,
      cancel: () => renderTask?.cancel(),
    };
  } finally {
    page.cleanup();
  }
}

async function renderPageToOcrBlob(
  pdfDoc: PDFDocumentProxy,
  pageNumber: number,
  signal?: AbortSignal,
): Promise<Blob> {
  if (signal?.aborted) {
    throw new PdfExtractionCancelledError();
  }

  const page = await pdfDoc.getPage(pageNumber);
  const canvas = document.createElement('canvas');

  try {
    const baseViewport = page.getViewport({ scale: 1 });
    // Render at ~2x for crisp OCR while capping max side to protect device memory
    const desiredScale = 2.0;
    const maxScale =
      DEFAULT_MAX_OCR_DIMENSION / Math.max(1, baseViewport.width, baseViewport.height);
    const scale = Math.min(desiredScale, maxScale);
    const viewport = page.getViewport({ scale });

    canvas.width = Math.max(1, Math.round(viewport.width));
    canvas.height = Math.max(1, Math.round(viewport.height));

    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Browser canvas context is unavailable for OCR rendering.');
    }

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    const renderTask = page.render({
      canvasContext: ctx,
      canvas,
      viewport,
    });

    if (signal) {
      const onAbort = () => renderTask.cancel();
      signal.addEventListener('abort', onAbort, { once: true });
      try {
        await renderTask.promise;
      } finally {
        signal.removeEventListener('abort', onAbort);
      }
    } else {
      await renderTask.promise;
    }

    if (signal?.aborted) {
      throw new PdfExtractionCancelledError();
    }

    return await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((blob) => {
        if (blob && blob.size > 0) {
          resolve(blob);
        } else {
          reject(new Error(`Failed to render page ${pageNumber} for OCR.`));
        }
      }, 'image/png');
    });
  } catch (err) {
    if (signal?.aborted || (err instanceof Error && err.name === 'RenderingCancelledException')) {
      throw new PdfExtractionCancelledError();
    }
    throw err;
  } finally {
    canvas.width = 0;
    canvas.height = 0;
    page.cleanup();
  }
}

export async function extractPagesFromPdf(params: {
  pdfDoc: PDFDocumentProxy;
  pageNumbers: number[];
  enableOcrFallback: boolean;
  ocrLanguage: OcrLanguage;
  signal?: AbortSignal;
  onProgress?: (progress: PdfExtractionProgress) => void;
}): Promise<PdfExtractionResult> {
  const { pdfDoc, pageNumbers, enableOcrFallback, ocrLanguage, signal, onProgress } = params;

  if (pageNumbers.length === 0) {
    throw new Error('Select at least one page to extract.');
  }
  if (signal?.aborted) {
    throw new PdfExtractionCancelledError();
  }

  const startTime = performance.now();
  const results: ExtractedPdfPageResult[] = [];
  const digitalPages: number[] = [];
  const ocrPages: number[] = [];
  const emptyPages: number[] = [];

  for (let i = 0; i < pageNumbers.length; i++) {
    if (signal?.aborted) {
      throw new PdfExtractionCancelledError();
    }

    const pageNumber = pageNumbers[i];
    const pageIndex = i + 1;
    const basePercent = Math.round((i / pageNumbers.length) * 100);
    const pageSpan = 100 / pageNumbers.length;

    onProgress?.({
      currentPageIndex: pageIndex,
      totalSelectedPages: pageNumbers.length,
      currentPageNumber: pageNumber,
      stage: 'reading-text',
      stageLabel: `Reading page ${pageNumber} (${pageIndex} of ${pageNumbers.length})...`,
      overallPercent: Math.max(1, basePercent),
    });

    const page = await pdfDoc.getPage(pageNumber);
    let embeddedText = '';
    try {
      const content = await page.getTextContent();
      embeddedText = extractTextFromPdfItems(content);
    } finally {
      page.cleanup();
    }

    if (signal?.aborted) {
      throw new PdfExtractionCancelledError();
    }

    if (hasMeaningfulEmbeddedText(embeddedText)) {
      digitalPages.push(pageNumber);
      results.push({
        pageNumber,
        text: embeddedText,
        method: 'pdf-text',
      });
    } else if (enableOcrFallback) {
      onProgress?.({
        currentPageIndex: pageIndex,
        totalSelectedPages: pageNumbers.length,
        currentPageNumber: pageNumber,
        stage: 'rendering-ocr',
        stageLabel: `Rendering scanned page ${pageNumber} for OCR (${pageIndex} of ${pageNumbers.length})...`,
        overallPercent: Math.min(99, Math.round(basePercent + pageSpan * 0.2)),
      });

      const pageBlob = await renderPageToOcrBlob(pdfDoc, pageNumber, signal);

      try {
        const ocrResult = await runImageOcr({
          image: pageBlob,
          language: ocrLanguage,
          signal,
          onProgress: (ocrProgress) => {
            onProgress?.({
              currentPageIndex: pageIndex,
              totalSelectedPages: pageNumbers.length,
              currentPageNumber: pageNumber,
              stage: 'running-ocr',
              stageLabel: `OCR on page ${pageNumber} (${pageIndex} of ${pageNumbers.length}): ${ocrProgress.status}`,
              overallPercent: Math.min(
                99,
                Math.round(basePercent + pageSpan * (0.25 + (ocrProgress.progress / 100) * 0.75)),
              ),
            });
          },
        });

        ocrPages.push(pageNumber);
        if (!ocrResult.text.trim()) {
          emptyPages.push(pageNumber);
        }
        results.push({
          pageNumber,
          text: ocrResult.text,
          method: 'ocr',
          ocrConfidence: ocrResult.confidence,
        });
      } catch (err) {
        if (err instanceof OcrCancelledError || signal?.aborted) {
          throw new PdfExtractionCancelledError();
        }
        throw err;
      }
    } else {
      emptyPages.push(pageNumber);
      results.push({
        pageNumber,
        text: '',
        method: 'no-text',
      });
    }

    // Yield briefly to keep UI responsive between heavy pages
    await new Promise((resolve) => window.setTimeout(resolve, 0));
  }

  return {
    combinedText: formatPdfExtractionOutput(results),
    pages: results,
    digitalPages,
    ocrPages,
    emptyPages,
    processingTimeMs: Math.round(performance.now() - startTime),
  };
}
