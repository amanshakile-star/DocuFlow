import { PDFDocument } from 'pdf-lib';
import { loadEmbeddedFonts, PptxRenderer, type SlideSizeEmu } from 'pptx-browser';

export class PptxConversionCancelledError extends Error {
  constructor(message = 'PowerPoint to PDF conversion was cancelled.') {
    super(message);
    this.name = 'PptxConversionCancelledError';
  }
}

export interface LoadedPptxPresentation {
  renderer: PptxRenderer;
  slideCount: number;
  slideSize: SlideSizeEmu;
  aspectRatioLabel: string;
  warnings: string[];
}

export interface PptxExportProgress {
  currentIndex: number; // 1-based within selected slides
  totalSelected: number;
  slideNumber: number; // 1-based slide number in presentation
  percent: number;
  stageLabel: string;
}

export interface PptxExportResult {
  pdfBytes: Uint8Array;
  pageCount: number;
  processingTimeMs: number;
}

export function computeSlidePagePoints(slideSize: SlideSizeEmu): {
  widthPt: number;
  heightPt: number;
} {
  const cx = slideSize.cx > 0 ? slideSize.cx : 9144000;
  const cy = slideSize.cy > 0 ? slideSize.cy : 5143500;
  return {
    widthPt: Number(((cx / 914400) * 72).toFixed(3)),
    heightPt: Number(((cy / 914400) * 72).toFixed(3)),
  };
}

export function describeSlideAspectRatio(slideSize: SlideSizeEmu): string {
  const cx = slideSize.cx > 0 ? slideSize.cx : 9144000;
  const cy = slideSize.cy > 0 ? slideSize.cy : 5143500;
  const ratio = cx / cy;
  if (Math.abs(ratio - 16 / 9) < 0.05) return '16:9 Widescreen';
  if (Math.abs(ratio - 4 / 3) < 0.05) return '4:3 Standard';
  if (Math.abs(ratio - 16 / 10) < 0.05) return '16:10';
  return `${ratio.toFixed(2)}:1`;
}

export function inspectPptxCompatibilityWarnings(
  files: Record<string, Uint8Array>,
  embeddedFontsCount: number,
): string[] {
  const warnings: string[] = [];
  const paths = Object.keys(files);

  const hasMedia = paths.some((p) =>
    /\.(mp4|mov|wmv|avi|webm|mp3|wav|m4a)$/i.test(p),
  );
  if (hasMedia) {
    warnings.push(
      'Audio or video media detected: embedded media playback is not supported in static PDF output.',
    );
  }

  const hasOleEmbeddings = paths.some((p) => p.startsWith('ppt/embeddings/'));
  if (hasOleEmbeddings) {
    warnings.push(
      'Embedded OLE objects detected: external embedded objects may appear as static previews or placeholders.',
    );
  }

  if (embeddedFontsCount > 0) {
    warnings.push(
      `Presentation references ${embeddedFontsCount} embedded font(s). Fonts unavailable in the browser fall back to metric-compatible web/system fonts.`,
    );
  }

  return warnings;
}

export function mapPptxLoadError(err: unknown): Error {
  const msg = err instanceof Error ? err.message : String(err ?? '');
  const lower = msg.toLowerCase();

  if (lower.includes('eocd') || lower.includes('zip') || lower.includes('presentation.xml')) {
    return new Error(
      'This file is corrupted or not a valid .pptx presentation archive. Legacy binary .ppt files are not supported.',
    );
  }
  if (lower.includes('decompressionstream')) {
    return new Error(
      'Your browser does not support native ZIP decompression (DecompressionStream) required to open .pptx files.',
    );
  }
  return new Error(msg || 'Failed to parse the selected PowerPoint file.');
}

export async function loadPptxPresentation(
  file: Blob,
  onProgress?: (progress: number, message: string) => void,
): Promise<LoadedPptxPresentation> {
  const renderer = new PptxRenderer();
  try {
    await renderer.load(file, onProgress);

    if (renderer.slideCount < 1) {
      renderer.destroy();
      throw new Error('This presentation contains zero slides.');
    }

    if (renderer.embeddedFonts?.length > 0 && renderer._files) {
      await loadEmbeddedFonts(renderer._files, renderer.embeddedFonts).catch(() => {});
    }

    const warnings = inspectPptxCompatibilityWarnings(
      renderer._files ?? {},
      renderer.embeddedFonts?.length ?? 0,
    );

    return {
      renderer,
      slideCount: renderer.slideCount,
      slideSize: renderer.slideSize,
      aspectRatioLabel: describeSlideAspectRatio(renderer.slideSize),
      warnings,
    };
  } catch (err) {
    renderer.destroy();
    throw mapPptxLoadError(err);
  }
}

export async function renderPptxSlideToCanvas(
  renderer: PptxRenderer,
  slideIndex: number,
  canvas: HTMLCanvasElement,
  width = 360,
): Promise<void> {
  if (slideIndex < 0 || slideIndex >= renderer.slideCount) {
    throw new RangeError(`Slide index ${slideIndex} is out of bounds.`);
  }
  await renderer.renderSlide(slideIndex, canvas, width);
}

async function canvasToJpegBytes(
  canvas: HTMLCanvasElement,
  quality: number,
): Promise<Uint8Array> {
  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (result) => {
        if (result && result.size > 0) {
          resolve(result);
        } else {
          reject(new Error('Failed to encode rendered slide image.'));
        }
      },
      'image/jpeg',
      quality,
    );
  });
  return new Uint8Array(await blob.arrayBuffer());
}

export async function exportPptxSlidesToPdf(params: {
  renderer: PptxRenderer;
  slideIndices: number[];
  renderWidth?: number;
  quality?: number;
  signal?: AbortSignal;
  onProgress?: (progress: PptxExportProgress) => void;
}): Promise<PptxExportResult> {
  const {
    renderer,
    slideIndices,
    renderWidth = 1600,
    quality = 0.92,
    signal,
    onProgress,
  } = params;

  if (slideIndices.length === 0) {
    throw new Error('Select at least one slide to export.');
  }
  if (signal?.aborted) {
    throw new PptxConversionCancelledError();
  }

  const orderedIndices = Array.from(new Set(slideIndices))
    .filter((idx) => idx >= 0 && idx < renderer.slideCount)
    .sort((a, b) => a - b);

  if (orderedIndices.length === 0) {
    throw new Error('No valid slide indices selected for export.');
  }

  const startTime = performance.now();
  const pdfDoc = await PDFDocument.create();
  const { widthPt, heightPt } = computeSlidePagePoints(renderer.slideSize);

  for (let i = 0; i < orderedIndices.length; i++) {
    if (signal?.aborted) {
      throw new PptxConversionCancelledError();
    }

    const slideIndex = orderedIndices[i];
    const slideNumber = slideIndex + 1;
    const currentIndex = i + 1;

    onProgress?.({
      currentIndex,
      totalSelected: orderedIndices.length,
      slideNumber,
      percent: Math.max(2, Math.round((i / orderedIndices.length) * 95)),
      stageLabel: `Rendering slide ${slideNumber} (${currentIndex} of ${orderedIndices.length})...`,
    });

    const canvas = document.createElement('canvas');
    try {
      await renderer.renderSlide(slideIndex, canvas, renderWidth);

      if (signal?.aborted) {
        throw new PptxConversionCancelledError();
      }

      const jpegBytes = await canvasToJpegBytes(canvas, quality);
      const embeddedImage = await pdfDoc.embedJpg(jpegBytes);
      const page = pdfDoc.addPage([widthPt, heightPt]);
      page.drawImage(embeddedImage, {
        x: 0,
        y: 0,
        width: widthPt,
        height: heightPt,
      });
    } finally {
      canvas.width = 0;
      canvas.height = 0;
    }

    // Yield to browser event loop so UI progress updates & Cancel stay responsive
    await new Promise((resolve) => window.setTimeout(resolve, 0));
  }

  if (signal?.aborted) {
    throw new PptxConversionCancelledError();
  }

  onProgress?.({
    currentIndex: orderedIndices.length,
    totalSelected: orderedIndices.length,
    slideNumber: orderedIndices[orderedIndices.length - 1] + 1,
    percent: 98,
    stageLabel: 'Finalizing PDF document...',
  });

  const pdfBytes = await pdfDoc.save();

  onProgress?.({
    currentIndex: orderedIndices.length,
    totalSelected: orderedIndices.length,
    slideNumber: orderedIndices[orderedIndices.length - 1] + 1,
    percent: 100,
    stageLabel: 'PDF ready',
  });

  return {
    pdfBytes,
    pageCount: orderedIndices.length,
    processingTimeMs: Math.round(performance.now() - startTime),
  };
}

