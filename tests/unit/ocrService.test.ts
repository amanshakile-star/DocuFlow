import { describe, expect, it } from 'vitest';
import {
  computeScaledDimensions,
  normalizeOcrText,
} from '@/services/ocr/imagePreprocessor';
import {
  extractStructuredOcrText,
  mapTesseractStatusLabel,
  OcrCancelledError,
  runImageOcr,
} from '@/services/ocr/tesseractOcrService';
import { buildTextDownloadName } from '@/services/downloads/textDownload';

describe('OCR preprocessing & text formatting helpers', () => {
  it('preserves paragraph breaks while normalizing line endings and trailing spaces', () => {
    const input = 'First line   \r\nSecond line\t\r\n\r\n\r\nThird paragraph  ';
    expect(normalizeOcrText(input)).toBe('First line\nSecond line\n\nThird paragraph');
  });

  it('downscales oversized images while preserving aspect ratio', () => {
    const small = computeScaledDimensions(1200, 800, 2400);
    expect(small).toEqual({ width: 1200, height: 800, wasDownscaled: false });

    const large = computeScaledDimensions(4800, 3600, 2400);
    expect(large).toEqual({ width: 2400, height: 1800, wasDownscaled: true });
  });

  it('throws on zero or negative image dimensions', () => {
    expect(() => computeScaledDimensions(0, 500)).toThrow(/invalid or empty/i);
    expect(() => computeScaledDimensions(500, 0)).toThrow(/invalid or empty/i);
  });

  it('reconstructs paragraphs and lines from Tesseract block structure', () => {
    const structured = extractStructuredOcrText({
      text: 'fallback',
      blocks: [
        {
          text: '',
          confidence: 95,
          blocktype: 'TEXT',
          bbox: { x0: 0, y0: 0, x1: 100, y1: 100 },
          page: {} as never,
          paragraphs: [
            {
              text: '',
              confidence: 95,
              bbox: { x0: 0, y0: 0, x1: 100, y1: 50 },
              is_ltr: true,
              lines: [
                { text: 'Hello world\n', confidence: 95 } as never,
                { text: 'Second line\n', confidence: 94 } as never,
              ],
            },
            {
              text: '',
              confidence: 93,
              bbox: { x0: 0, y0: 60, x1: 100, y1: 100 },
              is_ltr: true,
              lines: [{ text: 'Next paragraph\n', confidence: 93 } as never],
            },
          ],
        },
      ],
    });

    expect(structured).toBe('Hello world\nSecond line\n\nNext paragraph');
  });

  it('falls back to raw page text when blocks are absent', () => {
    expect(extractStructuredOcrText({ text: 'Line 1\r\n\r\nLine 2', blocks: null })).toBe(
      'Line 1\n\nLine 2',
    );
  });

  it('maps Tesseract status labels and download filenames cleanly', () => {
    expect(mapTesseractStatusLabel('recognizing text')).toBe('Recognizing text...');
    expect(buildTextDownloadName('invoice_scan.webp')).toBe('invoice_scan-ocr.txt');
    expect(buildTextDownloadName('my photo (1).jpeg')).toBe('my-photo-1-ocr.txt');
  });
});

describe('OCR service guards', () => {
  it('rejects immediately when AbortSignal is already aborted', async () => {
    const controller = new AbortController();
    controller.abort();

    await expect(
      runImageOcr({
        image: new Blob(['test'], { type: 'image/png' }),
        language: 'eng',
        signal: controller.signal,
      }),
    ).rejects.toBeInstanceOf(OcrCancelledError);
  });

  it('rejects unsupported upstream language code cleanly', async () => {
    await expect(
      runImageOcr({
        image: new Blob(['test'], { type: 'image/png' }),
        language: 'orm',
      }),
    ).rejects.toThrow(/unavailable/i);
  });
});

