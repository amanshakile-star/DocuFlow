export interface PreprocessedImageResult {
  blob: Blob;
  originalWidth: number;
  originalHeight: number;
  processedWidth: number;
  processedHeight: number;
  wasDownscaled: boolean;
}

export interface PreprocessOptions {
  rotationDegrees?: 0 | 90 | 180 | 270;
  enhanceContrast?: boolean;
  maxDimension?: number;
}

export const DEFAULT_MAX_OCR_DIMENSION = 2400;

export function normalizeOcrText(raw: string): string {
  if (!raw) return '';
  return raw
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .split('\n')
    .map((line) => line.replace(/[ \t]+$/g, ''))
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function computeScaledDimensions(
  width: number,
  height: number,
  maxDimension = DEFAULT_MAX_OCR_DIMENSION,
): { width: number; height: number; wasDownscaled: boolean } {
  if (width <= 0 || height <= 0) {
    throw new Error('Image has invalid or empty dimensions.');
  }
  const largestSide = Math.max(width, height);
  if (largestSide <= maxDimension) {
    return { width, height, wasDownscaled: false };
  }
  const scale = maxDimension / largestSide;
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
    wasDownscaled: true,
  };
}

function applyContrastAndGrayscale(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
): void {
  const imageData = ctx.getImageData(0, 0, width, height);
  const data = imageData.data;
  const contrastFactor = 1.35;

  for (let i = 0; i < data.length; i += 4) {
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    // Perceptual luminance
    const gray = 0.299 * r + 0.587 * g + 0.114 * b;
    const adjusted = Math.min(255, Math.max(0, (gray - 128) * contrastFactor + 128));
    data[i] = adjusted;
    data[i + 1] = adjusted;
    data[i + 2] = adjusted;
  }

  ctx.putImageData(imageData, 0, 0);
}

async function loadImageSource(file: Blob): Promise<{
  source: ImageBitmap | HTMLImageElement;
  width: number;
  height: number;
  cleanup: () => void;
}> {
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(file);
      return {
        source: bitmap,
        width: bitmap.width,
        height: bitmap.height,
        cleanup: () => bitmap.close(),
      };
    } catch {
      // Fallback to HTMLImageElement if createImageBitmap fails
    }
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Failed to decode image file.'));
      el.src = objectUrl;
    });
    return {
      source: img,
      width: img.naturalWidth || img.width,
      height: img.naturalHeight || img.height,
      cleanup: () => URL.revokeObjectURL(objectUrl),
    };
  } catch (err) {
    URL.revokeObjectURL(objectUrl);
    throw err;
  }
}

export async function preprocessImageForOcr(
  file: Blob,
  options: PreprocessOptions = {},
): Promise<PreprocessedImageResult> {
  const rotation = options.rotationDegrees ?? 0;
  const enhanceContrast = options.enhanceContrast ?? false;
  const maxDimension = options.maxDimension ?? DEFAULT_MAX_OCR_DIMENSION;

  const loaded = await loadImageSource(file);

  try {
    const { width: origW, height: origH } = loaded;
    if (origW <= 0 || origH <= 0) {
      throw new Error('The selected image has zero dimensions.');
    }

    const scaled = computeScaledDimensions(origW, origH, maxDimension);
    const swapAxes = rotation === 90 || rotation === 270;
    const canvasWidth = swapAxes ? scaled.height : scaled.width;
    const canvasHeight = swapAxes ? scaled.width : scaled.height;

    // Fast path: no scaling, no rotation, no contrast filter
    if (!scaled.wasDownscaled && rotation === 0 && !enhanceContrast) {
      return {
        blob: file,
        originalWidth: origW,
        originalHeight: origH,
        processedWidth: origW,
        processedHeight: origH,
        wasDownscaled: false,
      };
    }

    const canvas = document.createElement('canvas');
    canvas.width = canvasWidth;
    canvas.height = canvasHeight;
    const ctx = canvas.getContext('2d', { willReadFrequently: enhanceContrast });
    if (!ctx) {
      throw new Error('Browser canvas context is unavailable.');
    }

    ctx.save();
    ctx.translate(canvasWidth / 2, canvasHeight / 2);
    if (rotation !== 0) {
      ctx.rotate((rotation * Math.PI) / 180);
    }
    ctx.drawImage(
      loaded.source,
      -scaled.width / 2,
      -scaled.height / 2,
      scaled.width,
      scaled.height,
    );
    ctx.restore();

    if (enhanceContrast) {
      applyContrastAndGrayscale(ctx, canvasWidth, canvasHeight);
    }

    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (result) => {
          if (result && result.size > 0) {
            resolve(result);
          } else {
            reject(new Error('Failed to encode preprocessed image.'));
          }
        },
        'image/png',
      );
    });

    // Release canvas backing memory promptly
    canvas.width = 0;
    canvas.height = 0;

    return {
      blob,
      originalWidth: origW,
      originalHeight: origH,
      processedWidth: canvasWidth,
      processedHeight: canvasHeight,
      wasDownscaled: scaled.wasDownscaled,
    };
  } finally {
    loaded.cleanup();
  }
}

