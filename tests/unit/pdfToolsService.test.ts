import zlib from 'node:zlib';
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { PDFDocument, StandardFonts } from 'pdf-lib';
import {
  compressPdfDocument,
  deletePdfPages,
  extractPdfPages,
  mergePdfFiles,
  parseSplitRangeGroups,
  PdfToolCancelledError,
  reorderPdfPages,
  rotatePdfPages,
  splitPdfDocument,
} from '@/services/pdf/pdfToolsService';
import {
  computeImagePlacementOnPage,
  convertImagesToPdf,
} from '@/services/pdf/imageToPdfService';

async function createSamplePdf(
  pageLabels: string[],
  dimensions?: Array<[number, number]>,
): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);

  for (let i = 0; i < pageLabels.length; i++) {
    const [w, h] = dimensions?.[i] ?? [400 + i * 20, 600];
    const page = doc.addPage([w, h]);
    page.drawText(pageLabels[i], { x: 40, y: h - 60, size: 18, font });
  }

  return doc.save();
}

// Valid 1x1 PNG (RGBA)
const MINIMAL_PNG_BYTES = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
  0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01, 0x08, 0x06, 0x00, 0x00, 0x00, 0x1f, 0x15, 0xc4,
  0x89, 0x00, 0x00, 0x00, 0x0b, 0x49, 0x44, 0x41, 0x54, 0x78, 0x9c, 0x63, 0x60, 0x00, 0x02, 0x00,
  0x00, 0x05, 0x00, 0x01, 0x0d, 0x0a, 0x2d, 0xb4, 0x00, 0x00, 0x00, 0x00, 0x49, 0x45, 0x4e, 0x44,
  0xae, 0x42, 0x60, 0x82,
]);

// Valid 1x1 JPEG
const MINIMAL_JPEG_BYTES = new Uint8Array([
  0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x00, 0x00, 0x01,
  0x00, 0x01, 0x00, 0x00, 0xff, 0xdb, 0x00, 0x43, 0x00, 0x03, 0x02, 0x02, 0x03, 0x02, 0x02, 0x03,
  0x03, 0x03, 0x03, 0x04, 0x03, 0x03, 0x04, 0x05, 0x08, 0x05, 0x05, 0x04, 0x04, 0x05, 0x0a, 0x07,
  0x07, 0x06, 0x08, 0x0c, 0x0a, 0x0c, 0x0c, 0x0b, 0x0a, 0x0b, 0x0b, 0x0d, 0x0e, 0x12, 0x10, 0x0d,
  0x0e, 0x11, 0x0e, 0x0b, 0x0b, 0x10, 0x16, 0x10, 0x11, 0x13, 0x14, 0x15, 0x15, 0x15, 0x0c, 0x0f,
  0x17, 0x18, 0x16, 0x14, 0x18, 0x12, 0x14, 0x15, 0x14, 0xff, 0xc0, 0x00, 0x0b, 0x08, 0x00, 0x01,
  0x00, 0x01, 0x01, 0x01, 0x11, 0x00, 0xff, 0xc4, 0x00, 0x14, 0x00, 0x01, 0x00, 0x00, 0x00, 0x00,
  0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x03, 0xff, 0xc4, 0x00, 0x14,
  0x10, 0x01, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00,
  0x00, 0x00, 0xff, 0xda, 0x00, 0x08, 0x01, 0x01, 0x00, 0x00, 0x3f, 0x00, 0x37, 0xff, 0xd9,
]);

async function readZipEntries(zipBytes: Uint8Array): Promise<Record<string, Uint8Array>> {
  const view = new DataView(zipBytes.buffer, zipBytes.byteOffset, zipBytes.byteLength);
  let eocdOff = -1;
  for (let i = zipBytes.length - 22; i >= 0; i--) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocdOff = i;
      break;
    }
  }
  if (eocdOff === -1) throw new Error('Invalid ZIP: missing EOCD');
  const cdOffset = view.getUint32(eocdOff + 16, true);
  const cdCount = view.getUint16(eocdOff + 8, true);
  const entries: Record<string, Uint8Array> = {};
  let pos = cdOffset;
  const dec = new TextDecoder();

  for (let i = 0; i < cdCount; i++) {
    const method = view.getUint16(pos + 10, true);
    const compSize = view.getUint32(pos + 20, true);
    const nameLen = view.getUint16(pos + 28, true);
    const extraLen = view.getUint16(pos + 30, true);
    const commentLen = view.getUint16(pos + 32, true);
    const localOff = view.getUint32(pos + 42, true);
    const name = dec.decode(zipBytes.subarray(pos + 46, pos + 46 + nameLen));
    pos += 46 + nameLen + extraLen + commentLen;

    const lhNameLen = view.getUint16(localOff + 26, true);
    const lhExtraLen = view.getUint16(localOff + 28, true);
    const dataStart = localOff + 30 + lhNameLen + lhExtraLen;
    const comp = zipBytes.subarray(dataStart, dataStart + compSize);
    entries[name] = method === 0 ? comp : new Uint8Array(zlib.inflateRawSync(comp));
  }
  return entries;
}

describe('Phase 5 PDF Tools services (real pdf-lib verification)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('1. merges multiple PDFs and preserves page order & dimensions', async () => {
    const pdfA = await createSamplePdf(['A1', 'A2'], [
      [300, 500],
      [320, 500],
    ]);
    const pdfB = await createSamplePdf(['B1'], [[450, 700]]);

    const merged = await mergePdfFiles({
      files: [
        { name: 'a.pdf', bytes: pdfA },
        { name: 'b.pdf', bytes: pdfB },
      ],
    });

    expect(merged.pageCount).toBe(3);

    const reopened = await PDFDocument.load(merged.pdfBytes);
    expect(reopened.getPageCount()).toBe(3);
    expect(reopened.getPage(0).getSize().width).toBe(300);
    expect(reopened.getPage(1).getSize().width).toBe(320);
    expect(reopened.getPage(2).getSize().width).toBe(450);
  });

  it('2. splits a PDF into individual pages and custom ranges and packages a valid ZIP', async () => {
    const src = await createSamplePdf(['P1', 'P2', 'P3', 'P4']);

    const splitIndiv = await splitPdfDocument({
      fileName: 'deck.pdf',
      fileBytes: src,
      mode: 'individual',
    });

    expect(splitIndiv.outputs).toHaveLength(4);
    expect(splitIndiv.zipBytes).not.toBeNull();

    // Verify ZIP archive contents by unpacking and reopening each split PDF
    const unpacked = await readZipEntries(splitIndiv.zipBytes!);
    const entryNames = Object.keys(unpacked);
    expect(entryNames).toHaveLength(4);
    const firstSplitPdf = await PDFDocument.load(unpacked[entryNames[0]]);
    expect(firstSplitPdf.getPageCount()).toBe(1);

    // Custom ranges
    const splitRanges = await splitPdfDocument({
      fileName: 'deck.pdf',
      fileBytes: src,
      mode: 'ranges',
      rangeGroupsInput: '1-2; 3-4',
    });
    expect(splitRanges.outputs).toHaveLength(2);
    const part1 = await PDFDocument.load(splitRanges.outputs[0].bytes);
    const part2 = await PDFDocument.load(splitRanges.outputs[1].bytes);
    expect(part1.getPageCount()).toBe(2);
    expect(part2.getPageCount()).toBe(2);

    expect(parseSplitRangeGroups('1-2; 5-6', 4).error).toMatch(/out of bounds/i);
  });

  it('3. extracts selected pages while preserving ascending original order', async () => {
    const src = await createSamplePdf(['P1', 'P2', 'P3'], [
      [300, 500],
      [350, 500],
      [400, 500],
    ]);

    const res = await extractPdfPages({
      fileBytes: src,
      pageNumbers: [3, 1, 3], // unsorted + duplicate
    });

    expect(res.pageCount).toBe(2);
    const reopened = await PDFDocument.load(res.pdfBytes);
    expect(reopened.getPage(0).getSize().width).toBe(300); // Page 1 first
    expect(reopened.getPage(1).getSize().width).toBe(400); // Page 3 second
  });

  it('4. reorders PDF pages in exact requested sequence', async () => {
    const src = await createSamplePdf(['P1', 'P2', 'P3'], [
      [300, 500],
      [350, 500],
      [400, 500],
    ]);

    const res = await reorderPdfPages({
      fileBytes: src,
      newPageOrder: [3, 1, 2],
    });

    const reopened = await PDFDocument.load(res.pdfBytes);
    expect(reopened.getPageCount()).toBe(3);
    expect(reopened.getPage(0).getSize().width).toBe(400);
    expect(reopened.getPage(1).getSize().width).toBe(300);
    expect(reopened.getPage(2).getSize().width).toBe(350);
  });

  it('5. rotates individual and multiple PDF pages cleanly', async () => {
    const src = await createSamplePdf(['P1', 'P2']);

    const res = await rotatePdfPages({
      fileBytes: src,
      rotationsByPage: { 1: 90, 2: 270 },
    });

    const reopened = await PDFDocument.load(res.pdfBytes);
    expect(reopened.getPage(0).getRotation().angle).toBe(90);
    expect(reopened.getPage(1).getRotation().angle).toBe(270);

    await expect(
      rotatePdfPages({ fileBytes: src, rotationsByPage: { 1: 0 } }),
    ).rejects.toThrow(/rotate at least one page/i);
  });

  it('6. deletes selected pages and prevents exporting an empty PDF', async () => {
    const src = await createSamplePdf(['P1', 'P2', 'P3'], [
      [300, 500],
      [350, 500],
      [400, 500],
    ]);

    const res = await deletePdfPages({
      fileBytes: src,
      pagesToDelete: [2],
    });

    expect(res.remainingPages).toEqual([1, 3]);
    const reopened = await PDFDocument.load(res.pdfBytes);
    expect(reopened.getPageCount()).toBe(2);
    expect(reopened.getPage(0).getSize().width).toBe(300);
    expect(reopened.getPage(1).getSize().width).toBe(400);

    await expect(
      deletePdfPages({ fileBytes: src, pagesToDelete: [1, 2, 3] }),
    ).rejects.toThrow(/cannot delete all pages/i);
  });

  it('7. runs lossless compression and reports honest before/after file sizes', async () => {
    const src = await createSamplePdf(['Compact PDF']);
    const res = await compressPdfDocument({
      fileBytes: src,
      mode: 'lossless',
    });

    expect(res.originalSize).toBe(src.byteLength);
    expect(res.compressedSize).toBe(res.pdfBytes.byteLength);
    expect(res.isSmaller).toBe(res.compressedSize < res.originalSize);

    const reopened = await PDFDocument.load(res.pdfBytes);
    expect(reopened.getPageCount()).toBe(1);
  });

  it('8. converts PNG, JPEG, and WebP images to a multi-page PDF with page sizing', async () => {
    // Mock canvas + Image for WebP conversion inside jsdom
    const mockCtx = {
      fillStyle: '#fff',
      fillRect: vi.fn(),
      drawImage: vi.fn(),
    } as unknown as CanvasRenderingContext2D;
    const origCreateElement = document.createElement.bind(document);
    vi.spyOn(document, 'createElement').mockImplementation((tagName: string) => {
      const el = origCreateElement(tagName);
      if (tagName.toLowerCase() === 'canvas') {
        Object.assign(el, {
          getContext: () => mockCtx,
          toBlob: (cb: (b: Blob | null) => void) =>
            cb(new Blob([MINIMAL_JPEG_BYTES], { type: 'image/jpeg' })),
        });
      }
      return el;
    });

    vi.stubGlobal(
      'createImageBitmap',
      vi.fn().mockResolvedValue({ width: 800, height: 600, close: vi.fn() }),
    );

    const pngFile = new File([MINIMAL_PNG_BYTES], 'one.png', { type: 'image/png' });
    const jpgFile = new File([MINIMAL_JPEG_BYTES], 'two.jpg', { type: 'image/jpeg' });
    const webpFile = new File(['webp'], 'three.webp', { type: 'image/webp' });

    const res = await convertImagesToPdf({
      items: [
        { id: '1', file: pngFile },
        { id: '2', file: jpgFile },
        { id: '3', file: webpFile },
      ],
      pageSize: 'a4-portrait',
    });

    expect(res.pageCount).toBe(3);
    const reopened = await PDFDocument.load(res.pdfBytes);
    expect(reopened.getPageCount()).toBe(3);
    expect(reopened.getPage(0).getSize().width).toBeCloseTo(595.28, 1);

    expect(computeImagePlacementOnPage(1200, 800, 'fit')).toEqual({
      pageWidth: 1200,
      pageHeight: 800,
      x: 0,
      y: 0,
      drawWidth: 1200,
      drawHeight: 800,
    });

    vi.unstubAllGlobals();
  });

  it('rejects corrupted PDFs and supports AbortSignal cancellation', async () => {
    const controller = new AbortController();
    controller.abort();

    await expect(
      mergePdfFiles({
        files: [
          { name: 'a.pdf', bytes: new Uint8Array([1]) },
          { name: 'b.pdf', bytes: new Uint8Array([2]) },
        ],
        signal: controller.signal,
      }),
    ).rejects.toBeInstanceOf(PdfToolCancelledError);

    await expect(
      extractPdfPages({
        fileBytes: new TextEncoder().encode('invalid pdf data'),
        pageNumbers: [1],
      }),
    ).rejects.toThrow(/corrupted|valid pdf/i);
  });
});

