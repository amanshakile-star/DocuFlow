import { describe, expect, it } from 'vitest';
import { formatBytes, sanitizeFileName } from '@/utils/format';
import {
  MAX_IMAGE_SIZE_BYTES,
  SUPPORTED_IMAGE_MIME_TYPES,
  validateFile,
} from '@/utils/fileValidation';

describe('format utilities', () => {
  it('formats byte counts cleanly', () => {
    expect(formatBytes(0)).toBe('0 B');
    expect(formatBytes(512)).toBe('512 B');
    expect(formatBytes(1024)).toBe('1.0 KB');
    expect(formatBytes(2.5 * 1024 * 1024)).toBe('2.5 MB');
  });

  it('sanitizes control characters and empty filenames', () => {
    expect(sanitizeFileName('  report\u0000.pdf  ')).toBe('report.pdf');
    expect(sanitizeFileName('   ')).toBe('untitled');
  });
});

describe('file validation', () => {
  it('accepts valid image files', () => {
    const result = validateFile(
      { name: 'scan.png', size: 1024 * 500, type: 'image/png' },
      {
        allowedMimeTypes: SUPPORTED_IMAGE_MIME_TYPES,
        allowedExtensions: ['.jpg', '.jpeg', '.png', '.webp'],
        maxSizeBytes: MAX_IMAGE_SIZE_BYTES,
      },
    );
    expect(result.valid).toBe(true);
    expect(result.error).toBeUndefined();
  });

  it('rejects unsupported formats and oversized files', () => {
    const wrongExt = validateFile(
      { name: 'notes.exe', size: 1024, type: 'application/octet-stream' },
      {
        allowedMimeTypes: SUPPORTED_IMAGE_MIME_TYPES,
        allowedExtensions: ['.jpg', '.jpeg', '.png', '.webp'],
        maxSizeBytes: MAX_IMAGE_SIZE_BYTES,
      },
    );
    expect(wrongExt.valid).toBe(false);

    const tooBig = validateFile(
      { name: 'huge.jpg', size: MAX_IMAGE_SIZE_BYTES + 1, type: 'image/jpeg' },
      {
        allowedMimeTypes: SUPPORTED_IMAGE_MIME_TYPES,
        allowedExtensions: ['.jpg', '.jpeg', '.png', '.webp'],
        maxSizeBytes: MAX_IMAGE_SIZE_BYTES,
      },
    );
    expect(tooBig.valid).toBe(false);
  });

  it('emits warning for large files within limit', () => {
    const result = validateFile(
      { name: 'large.jpg', size: 15 * 1024 * 1024, type: 'image/jpeg' },
      {
        allowedMimeTypes: SUPPORTED_IMAGE_MIME_TYPES,
        allowedExtensions: ['.jpg', '.jpeg', '.png', '.webp'],
        maxSizeBytes: MAX_IMAGE_SIZE_BYTES,
        warnSizeBytes: 10 * 1024 * 1024,
      },
    );
    expect(result.valid).toBe(true);
    expect(result.warning).toBeDefined();
  });
});

