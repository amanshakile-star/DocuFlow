import { PDFDocument, type PDFImage } from 'pdf-lib';
import { PdfToolCancelledError, type PdfToolProgress } from './pdfToolsService';

export type ImagePdfPageSize =
  | 'fit'
  | 'a4-portrait'
  | 'a4-landscape'
  | 'letter-portrait'
  | 'letter-landscape';

const PAGE_DIMENSIONS_PT: Record<Exclude<ImagePdfPageSize, 'fit'>, [number, number]> = {
  'a4-portrait': [595.28, 841.89],
  'a4-landscape': [841.89, 595.28],
  'letter-portrait': [612, 792],
  'letter-landscape': [792, 612],
};

const MAX_IMAGE_PDF_DIM = 2800;
const PAGE_MARGIN_PT = 24;

export interface ImageToPdfInputItem {
  id: string;
  file: File;
}

async function convertImageToEmbeddableFormat(
  file: File,
): Promise<{ bytes: Uint8Array; format: 'png' | 'jpeg' }> {
  const lowerType = file.type.toLowerCase();
  const lowerName = file.name.toLowerCase();

  // Direct fast-path for PNG and JPEG
  if (lowerType === 'image/png' || lowerName.endsWith('.png')) {
    return { bytes: new Uint8Array(await file.arrayBuffer()), format: 'png' };
  }
  if (
    lowerType === 'image/jpeg' ||
    lowerType === 'image/jpg' ||
    lowerName.endsWith('.jpg') ||
    lowerName.endsWith('.jpeg')
  ) {
    return { bytes: new Uint8Array(await file.arrayBuffer()), format: 'jpeg' };
  }

  // WebP (and fallback): decode and re-encode as JPEG/PNG via canvas
  const bitmap =
    typeof createImageBitmap === 'function' ? await createImageBitmap(file) : null;
  let width = bitmap?.width ?? 0;
  let height = bitmap?.height ?? 0;

  let objectUrl: string | null = null;
  let imgEl: HTMLImageElement | null = null;

  try {
    if (!bitmap) {
      objectUrl = URL.createObjectURL(file);
      imgEl = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error(`Could not decode image "${file.name}".`));
        el.src = objectUrl!;
      });
      width = imgEl.naturalWidth || imgEl.width;
      height = imgEl.naturalHeight || imgEl.height;
    }

    if (width <= 0 || height <= 0) {
      throw new Error(`Image "${file.name}" has invalid dimensions.`);
    }

    const scale = Math.min(1, MAX_IMAGE_PDF_DIM / Math.max(width, height));
    const targetW = Math.max(1, Math.round(width * scale));
    const targetH = Math.max(1, Math.round(height * scale));

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;

    try {
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Browser canvas context is unavailable.');
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, targetW, targetH);
      ctx.drawImage(bitmap ?? imgEl!, 0, 0, targetW, targetH);

      const blob = await new Promise<Blob>((resolve, reject) => {
        canvas.toBlob(
          (b) => (b && b.size > 0 ? resolve(b) : reject(new Error('Image conversion failed.'))),
          'image/jpeg',
          0.92,
        );
      });
      return { bytes: new Uint8Array(await blob.arrayBuffer()), format: 'jpeg' };
    } finally {
      canvas.width = 0;
      canvas.height = 0;
    }
  } finally {
    bitmap?.close();
    if (objectUrl) URL.revokeObjectURL(objectUrl);
  }
}

export function computeImagePlacementOnPage(
  imgWidth: number,
  imgHeight: number,
  pageSize: ImagePdfPageSize,
): { pageWidth: number; pageHeight: number; x: number; y: number; drawWidth: number; drawHeight: number } {
  if (pageSize === 'fit') {
    const safeScale = Math.min(1, 14400 / Math.max(1, imgWidth, imgHeight));
    const w = Math.max(1, imgWidth * safeScale);
    const h = Math.max(1, imgHeight * safeScale);
    return { pageWidth: w, pageHeight: h, x: 0, y: 0, drawWidth: w, drawHeight: h };
  }

  const [pageWidth, pageHeight] = PAGE_DIMENSIONS_PT[pageSize];
  const availW = Math.max(1, pageWidth - PAGE_MARGIN_PT * 2);
  const availH = Math.max(1, pageHeight - PAGE_MARGIN_PT * 2);
  const scale = Math.min(availW / Math.max(1, imgWidth), availH / Math.max(1, imgHeight));
  const drawWidth = imgWidth * scale;
  const drawHeight = imgHeight * scale;
  const x = (pageWidth - drawWidth) / 2;
  const y = (pageHeight - drawHeight) / 2;

  return { pageWidth, pageHeight, x, y, drawWidth, drawHeight };
}

export async function convertImagesToPdf(params: {
  items: ImageToPdfInputItem[];
  pageSize: ImagePdfPageSize;
  signal?: AbortSignal;
  onProgress?: (progress: PdfToolProgress) => void;
}): Promise<{ pdfBytes: Uint8Array; pageCount: number }> {
  const { items, pageSize, signal, onProgress } = params;
  if (items.length === 0) {
    throw new Error('Add at least one image to create a PDF.');
  }
  if (signal?.aborted) {
    throw new PdfToolCancelledError();
  }

  const pdfDoc = await PDFDocument.create();

  for (let i = 0; i < items.length; i++) {
    if (signal?.aborted) {
      throw new PdfToolCancelledError();
    }

    const { file } = items[i];
    onProgress?.({
      percent: Math.max(5, Math.round((i / items.length) * 90)),
      label: `Adding image ${i + 1} of ${items.length}: ${file.name}...`,
    });

    const converted = await convertImageToEmbeddableFormat(file);
    let embedded: PDFImage;
    try {
      embedded =
        converted.format === 'png'
          ? await pdfDoc.embedPng(converted.bytes)
          : await pdfDoc.embedJpg(converted.bytes);
    } catch {
      // If a file had a mismatched extension (e.g. JPEG saved as .png), retry with the other codec
      embedded =
        converted.format === 'png'
          ? await pdfDoc.embedJpg(converted.bytes)
          : await pdfDoc.embedPng(converted.bytes);
    }

    const placement = computeImagePlacementOnPage(
      embedded.width,
      embedded.height,
      pageSize,
    );
    const page = pdfDoc.addPage([placement.pageWidth, placement.pageHeight]);
    page.drawImage(embedded, {
      x: placement.x,
      y: placement.y,
      width: placement.drawWidth,
      height: placement.drawHeight,
    });

    await new Promise((resolve) => window.setTimeout(resolve, 0));
  }

  if (signal?.aborted) {
    throw new PdfToolCancelledError();
  }

  onProgress?.({ percent: 95, label: 'Generating PDF...' });
  const pdfBytes = await pdfDoc.save({ useObjectStreams: true });
  onProgress?.({ percent: 100, label: 'PDF created' });

  return { pdfBytes, pageCount: pdfDoc.getPageCount() };
}

