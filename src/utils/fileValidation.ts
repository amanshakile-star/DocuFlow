export const MAX_IMAGE_SIZE_BYTES = 25 * 1024 * 1024; // 25 MB
export const MAX_PDF_SIZE_BYTES = 100 * 1024 * 1024; // 100 MB
export const MAX_PPTX_SIZE_BYTES = 50 * 1024 * 1024; // 50 MB

export const SUPPORTED_IMAGE_MIME_TYPES = [
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
] as const;

export const SUPPORTED_PDF_MIME_TYPES = ['application/pdf'] as const;

export const SUPPORTED_PPTX_MIME_TYPES = [
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
] as const;

export interface FileValidationResult {
  valid: boolean;
  error?: string;
  warning?: string;
}

export function validateFile(
  file: Pick<File, 'name' | 'size' | 'type'>,
  options: {
    allowedMimeTypes: readonly string[];
    allowedExtensions: readonly string[];
    maxSizeBytes: number;
    warnSizeBytes?: number;
  },
): FileValidationResult {
  const lowerName = file.name.toLowerCase();
  const hasValidExt = options.allowedExtensions.some((ext) => lowerName.endsWith(ext));
  const hasValidMime =
    file.type === '' || options.allowedMimeTypes.includes(file.type.toLowerCase());

  if (!hasValidExt || !hasValidMime) {
    return {
      valid: false,
      error: `Unsupported file format. Expected ${options.allowedExtensions.join(', ')}.`,
    };
  }

  if (file.size <= 0) {
    return {
      valid: false,
      error: 'The selected file is empty.',
    };
  }

  if (file.size > options.maxSizeBytes) {
    const maxMb = Math.round(options.maxSizeBytes / (1024 * 1024));
    return {
      valid: false,
      error: `File exceeds the ${maxMb} MB browser processing limit.`,
    };
  }

  if (options.warnSizeBytes && file.size > options.warnSizeBytes) {
    return {
      valid: true,
      warning: 'Large file detected. Processing may take longer on low-memory mobile devices.',
    };
  }

  return { valid: true };
}

