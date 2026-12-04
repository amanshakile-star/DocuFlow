import { describe, expect, it, vi, beforeEach } from 'vitest';
import { GlobalWorkerOptions } from 'pdfjs-dist/legacy/build/pdf.mjs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  formatPageNumbersSummary,
  parsePageSelection,
} from '@/services/pdf/pageRangeParser';
import {
  destroyPdfDocument,
  extractPagesFromPdf,
  extractTextFromPdfItems,
  formatPdfExtractionOutput,
  hasMeaningfulEmbeddedText,
  loadPdfDocumentFromFile,
  mapPdfLoadError,
  PdfExtractionCancelledError,
} from '@/services/pdf/pdfTextService';
import * as ocrService from '@/services/ocr/tesseractOcrService';

/**
 * Generates a valid multi-page digital PDF buffer containing plain Helvetica text.
 * Passing `null` for a page's text produces an empty/scanned-style page with no embedded text.
 */
function buildMinimalPdfBytes(pages: Array<string | null>): Uint8Array {
  const objects: string[] = [];
  const pageCount = pages.length;
  // Obj 1: Catalog, Obj 2: Pages, Obj 3: Font
  // For each page i: Obj (4 + i*2) = Page, Obj (5 + i*2) = Content stream
  const fontObjNum = 3;
  const kidsRefs: string[] = [];

  for (let i = 0; i < pageCount; i++) {
    const pageObjNum = 4 + i * 2;
    kidsRefs.push(`${pageObjNum} 0 R`);
  }

  objects.push(`1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n`);
  objects.push(
    `2 0 obj\n<< /Type /Pages /Kids [${kidsRefs.join(' ')}] /Count ${pageCount} >>\nendobj\n`,
  );
  objects.push(
    `3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n`,
  );

  for (let i = 0; i < pageCount; i++) {
    const pageObjNum = 4 + i * 2;
    const contentObjNum = 5 + i * 2;
    const text = pages[i];
    const streamBody = text
      ? `BT /F1 12 Tf 72 720 Td (${text.replace(/[()\\]/g, '\\$&')}) Tj ET`
      : '';

    objects.push(
      `${pageObjNum} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 ${fontObjNum} 0 R >> >> /Contents ${contentObjNum} 0 R >>\nendobj\n`,
    );
    objects.push(
      `${contentObjNum} 0 obj\n<< /Length ${streamBody.length} >>\nstream\n${streamBody}\nendstream\nendobj\n`,
    );
  }

  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [0];
  for (const obj of objects) {
    offsets.push(pdf.length);
    pdf += obj;
  }

  const xrefStart = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n`;
  pdf += '0000000000 65535 f \n';
  for (let i = 1; i <= objects.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`;

  return new TextEncoder().encode(pdf);
}

describe('pageRangeParser', () => {
  it('parses single pages, ranges, duplicates, and whitespace cleanly', () => {
    expect(parsePageSelection('2-5, 8, 10-12', 15)).toEqual({
      pages: [2, 3, 4, 5, 8, 10, 11, 12],
    });
    expect(parsePageSelection('8, 2-4, 3', 10)).toEqual({
      pages: [2, 3, 4, 8],
    });
  });

  it('returns clear validation errors for invalid, reversed, or out-of-bounds selections', () => {
    expect(parsePageSelection('', 10).error).toBeDefined();
    expect(parsePageSelection('0, 2', 10).error).toMatch(/out of range/i);
    expect(parsePageSelection('11', 10).error).toMatch(/out of range/i);
    expect(parsePageSelection('5-2', 10).error).toMatch(/invalid range/i);
    expect(parsePageSelection('2-5, , 8', 10).error).toMatch(/comma/i);
    expect(parsePageSelection('abc', 10).error).toMatch(/invalid page token/i);
  });

  it('formats page selection summaries compactly', () => {
    expect(formatPageNumbersSummary([1, 2, 3, 4], 4)).toBe('all');
    expect(formatPageNumbersSummary([2, 3, 4, 5, 8, 10, 11, 12], 15)).toBe('2-5, 8, 10-12');
    expect(formatPageNumbersSummary([], 10)).toBe('none');
  });
});

describe('pdfTextService digital & scanned extraction', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    const workerAbs = path.resolve(
      process.cwd(),
      'node_modules/pdfjs-dist/legacy/build/pdf.worker.min.mjs',
    );
    GlobalWorkerOptions.workerSrc = pathToFileURL(workerAbs).href;
  });

  it('extracts embedded text from a real multi-page digital PDF via PDF.js without running OCR', async () => {
    const ocrSpy = vi.spyOn(ocrService, 'runImageOcr');
    const pdfBytes = buildMinimalPdfBytes([
      'Page one digital text',
      'Page two digital text',
      'Page three digital text',
    ]);
    const pdfBlob = new Blob([pdfBytes], { type: 'application/pdf' });
    const pdfDoc = await loadPdfDocumentFromFile(pdfBlob);

    try {
      expect(pdfDoc.numPages).toBe(3);

      const result = await extractPagesFromPdf({
        pdfDoc,
        pageNumbers: [1, 3],
        enableOcrFallback: true,
        ocrLanguage: 'eng',
      });

      expect(ocrSpy).not.toHaveBeenCalled();
      expect(result.digitalPages).toEqual([1, 3]);
      expect(result.ocrPages).toEqual([]);
      expect(result.combinedText).toContain('--- Page 1 ---');
      expect(result.combinedText).toContain('Page one digital text');
      expect(result.combinedText).toContain('--- Page 3 ---');
      expect(result.combinedText).toContain('Page three digital text');
      expect(result.combinedText).not.toContain('Page two digital text');
    } finally {
      await destroyPdfDocument(pdfDoc);
    }
  }, 15000);

  it('triggers OCR fallback only on scanned pages without meaningful embedded text', async () => {
    // Mock canvas rendering and runImageOcr for jsdom where HTMLCanvasElement.getContext is absent
    const mockCtx = {
      fillStyle: '#fff',
      fillRect: vi.fn(),
    } as unknown as CanvasRenderingContext2D;

    const origCreateElement = document.createElement.bind(document);
    vi.spyOn(document, 'createElement').mockImplementation((tagName: string) => {
      const el = origCreateElement(tagName);
      if (tagName.toLowerCase() === 'canvas') {
        Object.assign(el, {
          getContext: () => mockCtx,
          toBlob: (cb: (b: Blob | null) => void) =>
            cb(new Blob(['png'], { type: 'image/png' })),
        });
      }
      return el;
    });

    const runOcrSpy = vi.spyOn(ocrService, 'runImageOcr').mockResolvedValue({
      text: 'Scanned page OCR text',
      confidence: 89,
      language: 'eng',
      processingTimeMs: 120,
    });

    // Page 1 is digital; Page 2 has no embedded text (simulates scanned page)
    const fakePdfDoc = {
      numPages: 2,
      getPage: vi.fn(async (pageNum: number) => ({
        getViewport: () => ({ width: 400, height: 600 }),
        render: () => ({ promise: Promise.resolve(), cancel: vi.fn() }),
        getTextContent: async () => ({
          items:
            pageNum === 1
              ? [{ str: 'Digital cover page', transform: [1, 0, 0, 1, 0, 700], height: 12, hasEOL: true }]
              : [],
        }),
        cleanup: vi.fn(),
      })),
    } as unknown as Parameters<typeof extractPagesFromPdf>[0]['pdfDoc'];

    const result = await extractPagesFromPdf({
      pdfDoc: fakePdfDoc,
      pageNumbers: [1, 2],
      enableOcrFallback: true,
      ocrLanguage: 'eng',
    });

    expect(runOcrSpy).toHaveBeenCalledTimes(1);
    expect(result.digitalPages).toEqual([1]);
    expect(result.ocrPages).toEqual([2]);
    expect(result.combinedText).toContain('--- Page 1 ---\nDigital cover page');
    expect(result.combinedText).toContain('--- Page 2 (OCR) ---\nScanned page OCR text');
  });

  it('handles cancellation, corrupted PDFs, and password errors cleanly', async () => {
    const controller = new AbortController();
    controller.abort();

    const dummyDoc = {
      numPages: 1,
    } as unknown as Parameters<typeof extractPagesFromPdf>[0]['pdfDoc'];

    await expect(
      extractPagesFromPdf({
        pdfDoc: dummyDoc,
        pageNumbers: [1],
        enableOcrFallback: true,
        ocrLanguage: 'eng',
        signal: controller.signal,
      }),
    ).rejects.toBeInstanceOf(PdfExtractionCancelledError);

    await expect(
      loadPdfDocumentFromFile(new Blob(['not a valid pdf'], { type: 'application/pdf' })),
    ).rejects.toThrow(/corrupted|valid pdf/i);

    expect(mapPdfLoadError(new Error('No password given')).message).toMatch(
      /encrypted or password-protected/i,
    );
  });

  it('reconstructs paragraph breaks and detects meaningful embedded text', () => {
    expect(hasMeaningfulEmbeddedText('   \n\t  ')).toBe(false);
    expect(hasMeaningfulEmbeddedText('ab')).toBe(false);
    expect(hasMeaningfulEmbeddedText('Hello')).toBe(true);

    const text = extractTextFromPdfItems({
      items: [
        { str: 'First line', transform: [1, 0, 0, 1, 72, 700], height: 12, hasEOL: true } as never,
        { str: 'Second paragraph', transform: [1, 0, 0, 1, 72, 660], height: 12, hasEOL: true } as never,
      ],
    });
    expect(text).toBe('First line\n\nSecond paragraph');

    const formatted = formatPdfExtractionOutput([
      { pageNumber: 1, text: 'Alpha', method: 'pdf-text' },
      { pageNumber: 2, text: '', method: 'no-text' },
    ]);
    expect(formatted).toContain('--- Page 1 ---\nAlpha');
    expect(formatted).toContain('[No text detected on this page]');
  });
});
