import { degrees, PDFDocument } from 'pdf-lib';
import { ZipWriter } from 'pptx-browser/zip-writer';
import { formatPageNumbersSummary, parsePageSelection } from './pageRangeParser';
import { destroyPdfDocument, loadPdfDocumentFromFile } from './pdfTextService';
import { sanitizeDownloadBaseName } from '@/services/downloads/pdfDownload';

export class PdfToolCancelledError extends Error {
  constructor(message = 'PDF operation was cancelled.') {
    super(message);
    this.name = 'PdfToolCancelledError';
  }
}

export interface PdfToolProgress {
  percent: number;
  label: string;
}

export type RotationDelta = 0 | 90 | 180 | 270;

export interface SplitPdfOutputItem {
  name: string;
  bytes: Uint8Array;
  pageCount: number;
  pagesLabel: string;
}

export interface PdfCompressionResult {
  pdfBytes: Uint8Array;
  originalSize: number;
  compressedSize: number;
  savedBytes: number;
  savedPercent: number;
  isSmaller: boolean;
  mode: 'lossless' | 'rasterize';
  pageCount: number;
}

function mapPdfLibError(err: unknown): Error {
  const msg = err instanceof Error ? err.message : String(err ?? '');
  const lower = msg.toLowerCase();
  if (lower.includes('encrypt') || lower.includes('password')) {
    return new Error(
      'This PDF is encrypted or password-protected. Unlock it before modifying pages.',
    );
  }
  if (lower.includes('failed to parse') || lower.includes('invalid pdf') || lower.includes('no pdf header')) {
    return new Error('This file appears corrupted or is not a valid PDF document.');
  }
  return new Error(msg || 'Failed to process PDF document.');
}

async function loadPdfLibDoc(source: Blob | Uint8Array): Promise<PDFDocument> {
  try {
    const bytes = ArrayBuffer.isView(source)
      ? new Uint8Array(source.buffer, source.byteOffset, source.byteLength)
      : new Uint8Array(await source.arrayBuffer());
    if (bytes.byteLength === 0) {
      throw new Error('The selected PDF file is empty.');
    }
    const doc = await PDFDocument.load(bytes);
    if (doc.getPageCount() < 1) {
      throw new Error('This PDF contains zero pages.');
    }
    return doc;
  } catch (err) {
    throw mapPdfLibError(err);
  }
}

function assertNotAborted(signal?: AbortSignal): void {
  if (signal?.aborted) {
    throw new PdfToolCancelledError();
  }
}

async function yieldToMain(): Promise<void> {
  await new Promise((resolve) => window.setTimeout(resolve, 0));
}

export async function inspectPdfPageCount(source: Blob | Uint8Array): Promise<number> {
  const doc = await loadPdfLibDoc(source);
  return doc.getPageCount();
}

export async function mergePdfFiles(params: {
  files: Array<{ name: string; bytes: Uint8Array }>;
  signal?: AbortSignal;
  onProgress?: (progress: PdfToolProgress) => void;
}): Promise<{ pdfBytes: Uint8Array; pageCount: number }> {
  const { files, signal, onProgress } = params;
  if (files.length < 2) {
    throw new Error('Select at least two PDF files to merge.');
  }
  assertNotAborted(signal);

  const merged = await PDFDocument.create();

  for (let i = 0; i < files.length; i++) {
    assertNotAborted(signal);
    const file = files[i];
    onProgress?.({
      percent: Math.max(5, Math.round((i / files.length) * 90)),
      label: `Merging ${file.name} (${i + 1} of ${files.length})...`,
    });

    const srcDoc = await loadPdfLibDoc(file.bytes);
    const indices = srcDoc.getPageIndices();
    const copied = await merged.copyPages(srcDoc, indices);
    for (const page of copied) {
      merged.addPage(page);
    }
    await yieldToMain();
  }

  assertNotAborted(signal);
  onProgress?.({ percent: 95, label: 'Writing merged PDF...' });
  const pdfBytes = await merged.save({ useObjectStreams: true });
  onProgress?.({ percent: 100, label: 'Merge complete' });

  return { pdfBytes, pageCount: merged.getPageCount() };
}

export function parseSplitRangeGroups(
  input: string,
  totalPages: number,
): { groups: number[][]; error?: string } {
  const rawSegments = input
    .split(/[\n;]+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 0);

  if (rawSegments.length === 0) {
    return {
      groups: [],
      error: 'Enter one or more page ranges separated by new lines or semicolons (e.g. 1-3; 4-6).',
    };
  }

  const groups: number[][] = [];
  for (const segment of rawSegments) {
    const parsed = parsePageSelection(segment, totalPages);
    if (parsed.error) {
      return { groups: [], error: parsed.error };
    }
    groups.push(parsed.pages);
  }

  return { groups };
}

export async function splitPdfDocument(params: {
  fileName: string;
  fileBytes: Uint8Array;
  mode: 'individual' | 'ranges';
  rangeGroupsInput?: string;
  signal?: AbortSignal;
  onProgress?: (progress: PdfToolProgress) => void;
}): Promise<{ outputs: SplitPdfOutputItem[]; zipBytes: Uint8Array | null }> {
  const { fileName, fileBytes, mode, rangeGroupsInput = '', signal, onProgress } = params;
  assertNotAborted(signal);

  const srcDoc = await loadPdfLibDoc(fileBytes);
  const totalPages = srcDoc.getPageCount();
  const baseName = sanitizeDownloadBaseName(fileName, 'document');

  let groups: number[][];
  if (mode === 'individual') {
    groups = Array.from({ length: totalPages }, (_, idx) => [idx + 1]);
  } else {
    const parsed = parseSplitRangeGroups(rangeGroupsInput, totalPages);
    if (parsed.error || parsed.groups.length === 0) {
      throw new Error(parsed.error ?? 'Enter valid split ranges.');
    }
    groups = parsed.groups;
  }

  const outputs: SplitPdfOutputItem[] = [];
  for (let i = 0; i < groups.length; i++) {
    assertNotAborted(signal);
    const pages = groups[i];
    onProgress?.({
      percent: Math.max(5, Math.round((i / groups.length) * 85)),
      label: `Creating split part ${i + 1} of ${groups.length}...`,
    });

    const outDoc = await PDFDocument.create();
    const zeroBased = pages.map((p) => p - 1);
    const copied = await outDoc.copyPages(srcDoc, zeroBased);
    for (const page of copied) {
      outDoc.addPage(page);
    }

    const bytes = await outDoc.save({ useObjectStreams: true });
    const pagesLabel = formatPageNumbersSummary(pages, totalPages);
    const partName =
      mode === 'individual'
        ? `${baseName}-page-${String(pages[0]).padStart(3, '0')}.pdf`
        : `${baseName}-part-${i + 1}-p${pagesLabel.replace(/[^0-9-]+/g, '_')}.pdf`;

    outputs.push({
      name: partName,
      bytes,
      pageCount: pages.length,
      pagesLabel,
    });
    await yieldToMain();
  }

  assertNotAborted(signal);

  let zipBytes: Uint8Array | null = null;
  if (outputs.length > 1) {
    onProgress?.({ percent: 92, label: 'Packaging ZIP archive...' });
    zipBytes = await createZipArchive(
      outputs.map((item) => ({ name: item.name, data: item.bytes })),
    );
  }

  onProgress?.({ percent: 100, label: 'Split complete' });
  return { outputs, zipBytes };
}

export async function createZipArchive(
  entries: Array<{ name: string; data: Uint8Array }>,
): Promise<Uint8Array> {
  const writer = new ZipWriter();
  for (const entry of entries) {
    await writer.addBytes(entry.name, entry.data, true);
  }
  return writer.finalize();
}

export async function extractPdfPages(params: {
  fileBytes: Uint8Array;
  pageNumbers: number[];
  signal?: AbortSignal;
  onProgress?: (progress: PdfToolProgress) => void;
}): Promise<{ pdfBytes: Uint8Array; pageCount: number }> {
  const { fileBytes, pageNumbers, signal, onProgress } = params;
  assertNotAborted(signal);

  const srcDoc = await loadPdfLibDoc(fileBytes);
  const totalPages = srcDoc.getPageCount();

  const ordered = Array.from(new Set(pageNumbers))
    .filter((p) => Number.isInteger(p) && p >= 1 && p <= totalPages)
    .sort((a, b) => a - b);

  if (ordered.length === 0) {
    throw new Error('Select at least one valid page to extract.');
  }

  onProgress?.({ percent: 35, label: `Extracting ${ordered.length} page(s)...` });

  const outDoc = await PDFDocument.create();
  const copied = await outDoc.copyPages(
    srcDoc,
    ordered.map((p) => p - 1),
  );
  for (const page of copied) {
    outDoc.addPage(page);
  }

  assertNotAborted(signal);
  onProgress?.({ percent: 85, label: 'Saving extracted PDF...' });
  const pdfBytes = await outDoc.save({ useObjectStreams: true });
  onProgress?.({ percent: 100, label: 'Extraction complete' });

  return { pdfBytes, pageCount: outDoc.getPageCount() };
}

export async function reorderPdfPages(params: {
  fileBytes: Uint8Array;
  newPageOrder: number[]; // 1-based page numbers in desired order
  signal?: AbortSignal;
  onProgress?: (progress: PdfToolProgress) => void;
}): Promise<{ pdfBytes: Uint8Array; pageCount: number }> {
  const { fileBytes, newPageOrder, signal, onProgress } = params;
  assertNotAborted(signal);

  const srcDoc = await loadPdfLibDoc(fileBytes);
  const totalPages = srcDoc.getPageCount();

  if (newPageOrder.length === 0) {
    throw new Error('Page order cannot be empty.');
  }

  for (const p of newPageOrder) {
    if (!Number.isInteger(p) || p < 1 || p > totalPages) {
      throw new Error(`Invalid page number ${p} in reorder list.`);
    }
  }

  onProgress?.({ percent: 40, label: 'Reordering pages...' });
  const outDoc = await PDFDocument.create();
  const copied = await outDoc.copyPages(
    srcDoc,
    newPageOrder.map((p) => p - 1),
  );
  for (const page of copied) {
    outDoc.addPage(page);
  }

  assertNotAborted(signal);
  onProgress?.({ percent: 85, label: 'Saving reordered PDF...' });
  const pdfBytes = await outDoc.save({ useObjectStreams: true });
  onProgress?.({ percent: 100, label: 'Reorder complete' });

  return { pdfBytes, pageCount: outDoc.getPageCount() };
}

export async function rotatePdfPages(params: {
  fileBytes: Uint8Array;
  rotationsByPage: Record<number, RotationDelta>; // 1-based pageNumber -> clockwise degrees
  signal?: AbortSignal;
  onProgress?: (progress: PdfToolProgress) => void;
}): Promise<{ pdfBytes: Uint8Array; pageCount: number }> {
  const { fileBytes, rotationsByPage, signal, onProgress } = params;
  assertNotAborted(signal);

  const doc = await loadPdfLibDoc(fileBytes);
  const totalPages = doc.getPageCount();
  const pages = doc.getPages();

  let rotatedCount = 0;
  for (let i = 0; i < totalPages; i++) {
    assertNotAborted(signal);
    const pageNum = i + 1;
    const delta = rotationsByPage[pageNum] ?? 0;
    if (delta !== 0) {
      const page = pages[i];
      const existing = page.getRotation().angle;
      const nextAngle = (((existing + delta) % 360) + 360) % 360;
      page.setRotation(degrees(nextAngle));
      rotatedCount += 1;
    }
  }

  if (rotatedCount === 0) {
    throw new Error('Rotate at least one page before exporting.');
  }

  onProgress?.({ percent: 80, label: 'Saving rotated PDF...' });
  const pdfBytes = await doc.save({ useObjectStreams: true });
  onProgress?.({ percent: 100, label: 'Rotation complete' });

  return { pdfBytes, pageCount: totalPages };
}

export async function deletePdfPages(params: {
  fileBytes: Uint8Array;
  pagesToDelete: number[];
  signal?: AbortSignal;
  onProgress?: (progress: PdfToolProgress) => void;
}): Promise<{ pdfBytes: Uint8Array; pageCount: number; remainingPages: number[] }> {
  const { fileBytes, pagesToDelete, signal, onProgress } = params;
  assertNotAborted(signal);

  const srcDoc = await loadPdfLibDoc(fileBytes);
  const totalPages = srcDoc.getPageCount();
  const deleteSet = new Set(pagesToDelete);

  const remainingPages: number[] = [];
  for (let p = 1; p <= totalPages; p++) {
    if (!deleteSet.has(p)) {
      remainingPages.push(p);
    }
  }

  if (remainingPages.length === 0) {
    throw new Error('Cannot delete all pages. At least one page must remain in the PDF.');
  }
  if (remainingPages.length === totalPages) {
    throw new Error('Select at least one page to delete.');
  }

  onProgress?.({ percent: 40, label: `Keeping ${remainingPages.length} remaining page(s)...` });

  const outDoc = await PDFDocument.create();
  const copied = await outDoc.copyPages(
    srcDoc,
    remainingPages.map((p) => p - 1),
  );
  for (const page of copied) {
    outDoc.addPage(page);
  }

  assertNotAborted(signal);
  onProgress?.({ percent: 85, label: 'Saving PDF...' });
  const pdfBytes = await outDoc.save({ useObjectStreams: true });
  onProgress?.({ percent: 100, label: 'Pages deleted' });

  return { pdfBytes, pageCount: outDoc.getPageCount(), remainingPages };
}

export async function compressPdfDocument(params: {
  fileBytes: Uint8Array;
  mode: 'lossless' | 'rasterize';
  dpi?: number;
  quality?: number;
  signal?: AbortSignal;
  onProgress?: (progress: PdfToolProgress) => void;
}): Promise<PdfCompressionResult> {
  const {
    fileBytes,
    mode,
    dpi = 120,
    quality = 0.72,
    signal,
    onProgress,
  } = params;
  assertNotAborted(signal);

  const originalSize = fileBytes.byteLength;
  if (originalSize === 0) {
    throw new Error('The selected PDF file is empty.');
  }

  let pdfBytes: Uint8Array;
  let pageCount: number;

  if (mode === 'lossless') {
    onProgress?.({ percent: 30, label: 'Optimizing PDF object streams...' });
    const srcDoc = await loadPdfLibDoc(fileBytes);
    pageCount = srcDoc.getPageCount();
    const outDoc = await PDFDocument.create();
    const copied = await outDoc.copyPages(srcDoc, srcDoc.getPageIndices());
    for (const page of copied) {
      outDoc.addPage(page);
    }
    assertNotAborted(signal);
    onProgress?.({ percent: 80, label: 'Writing optimized PDF...' });
    pdfBytes = await outDoc.save({ useObjectStreams: true, addDefaultPage: false });
  } else {
    const pdfJsDoc = await loadPdfDocumentFromFile(
      new Blob([new Uint8Array(fileBytes)], { type: 'application/pdf' }),
    );
    pageCount = pdfJsDoc.numPages;

    try {
      const outDoc = await PDFDocument.create();
      const renderScale = Math.max(0.75, dpi / 72);

      for (let pageNum = 1; pageNum <= pageCount; pageNum++) {
        assertNotAborted(signal);
        onProgress?.({
          percent: Math.max(5, Math.round(((pageNum - 1) / pageCount) * 90)),
          label: `Re-compressing page ${pageNum} of ${pageCount}...`,
        });

        const page = await pdfJsDoc.getPage(pageNum);
        const canvas = document.createElement('canvas');

        try {
          const baseViewport = page.getViewport({ scale: 1 });
          const maxScale = 2200 / Math.max(1, baseViewport.width, baseViewport.height);
          const scale = Math.min(renderScale, maxScale);
          const viewport = page.getViewport({ scale });

          canvas.width = Math.max(1, Math.round(viewport.width));
          canvas.height = Math.max(1, Math.round(viewport.height));

          const ctx = canvas.getContext('2d');
          if (!ctx) {
            throw new Error('Canvas 2D context is unavailable.');
          }
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, canvas.width, canvas.height);

          const renderTask = page.render({ canvasContext: ctx, canvas, viewport });
          await renderTask.promise;

          assertNotAborted(signal);

          const jpegBlob = await new Promise<Blob>((resolve, reject) => {
            canvas.toBlob(
              (b) => (b && b.size > 0 ? resolve(b) : reject(new Error('JPEG encoding failed.'))),
              'image/jpeg',
              quality,
            );
          });
          const jpegBytes = new Uint8Array(await jpegBlob.arrayBuffer());
          const embedded = await outDoc.embedJpg(jpegBytes);
          const outPage = outDoc.addPage([baseViewport.width, baseViewport.height]);
          outPage.drawImage(embedded, {
            x: 0,
            y: 0,
            width: baseViewport.width,
            height: baseViewport.height,
          });
        } finally {
          canvas.width = 0;
          canvas.height = 0;
          page.cleanup();
        }

        await yieldToMain();
      }

      assertNotAborted(signal);
      onProgress?.({ percent: 95, label: 'Finalizing compressed PDF...' });
      pdfBytes = await outDoc.save({ useObjectStreams: true });
    } finally {
      await destroyPdfDocument(pdfJsDoc);
    }
  }

  const compressedSize = pdfBytes.byteLength;
  const savedBytes = originalSize - compressedSize;
  const savedPercent =
    originalSize > 0 ? Math.round((savedBytes / originalSize) * 100) : 0;

  onProgress?.({ percent: 100, label: 'Optimization complete' });

  return {
    pdfBytes,
    originalSize,
    compressedSize,
    savedBytes,
    savedPercent,
    isSmaller: compressedSize < originalSize,
    mode,
    pageCount,
  };
}

