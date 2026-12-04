import { createWorker, OEM, type LoggerMessage, type Page, type Worker } from 'tesseract.js';
import { normalizeOcrText } from './imagePreprocessor';
import type { OcrLanguage } from '@/types';

export interface OcrLanguageOption {
  code: OcrLanguage;
  label: string;
  direction: 'ltr' | 'rtl';
  available: boolean;
  note?: string;
}

export const OCR_LANGUAGE_OPTIONS: OcrLanguageOption[] = [
  {
    code: 'eng',
    label: 'English',
    direction: 'ltr',
    available: true,
  },
  {
    code: 'ara',
    label: 'Arabic (العربية)',
    direction: 'rtl',
    available: true,
    note: 'Right-to-left text direction',
  },
  {
    code: 'amh',
    label: 'Amharic (አማርኛ)',
    direction: 'ltr',
    available: true,
  },
  {
    code: 'orm',
    label: 'Afaan Oromo',
    direction: 'ltr',
    available: false,
    note: 'Upstream Tesseract 4.0 traineddata is unavailable; use English for Latin script.',
  },
];

export interface OcrProgressUpdate {
  status: string;
  progress: number; // 0 to 100
}

export interface OcrRecognitionResult {
  text: string;
  confidence: number;
  language: OcrLanguage;
  processingTimeMs: number;
}

export class OcrCancelledError extends Error {
  constructor(message = 'OCR processing was cancelled.') {
    super(message);
    this.name = 'OcrCancelledError';
  }
}

export function mapTesseractStatusLabel(rawStatus: string): string {
  switch (rawStatus) {
    case 'loading tesseract core':
      return 'Loading OCR engine...';
    case 'initializing tesseract':
      return 'Initializing OCR engine...';
    case 'loading language traineddata':
      return 'Loading language model...';
    case 'initializing api':
      return 'Preparing recognition...';
    case 'recognizing text':
      return 'Recognizing text...';
    default:
      return rawStatus ? rawStatus.charAt(0).toUpperCase() + rawStatus.slice(1) : 'Processing...';
  }
}

export function extractStructuredOcrText(page: Pick<Page, 'text' | 'blocks'>): string {
  if (page.blocks && page.blocks.length > 0) {
    const paragraphs: string[] = [];

    for (const block of page.blocks) {
      if (!block.paragraphs || block.paragraphs.length === 0) {
        const blockText = normalizeOcrText(block.text);
        if (blockText) paragraphs.push(blockText);
        continue;
      }

      for (const paragraph of block.paragraphs) {
        if (paragraph.lines && paragraph.lines.length > 0) {
          const lineTexts = paragraph.lines
            .map((line) => line.text.replace(/\r?\n/g, '').trimEnd())
            .filter((line) => line.trim().length > 0);
          if (lineTexts.length > 0) {
            paragraphs.push(lineTexts.join('\n'));
          }
        } else {
          const pText = normalizeOcrText(paragraph.text);
          if (pText) paragraphs.push(pText);
        }
      }
    }

    const combined = normalizeOcrText(paragraphs.join('\n\n'));
    if (combined) return combined;
  }

  return normalizeOcrText(page.text);
}

function formatOcrError(err: unknown, language: OcrLanguage): Error {
  const rawMessage = err instanceof Error ? err.message : String(err ?? 'Unknown OCR error');
  const lower = rawMessage.toLowerCase();

  if (
    lower.includes('network') ||
    lower.includes('fetch') ||
    lower.includes('failed to load') ||
    lower.includes('err_internet_disconnected')
  ) {
    return new Error(
      `Unable to download OCR resources for "${language}". An internet connection is required the first time a language model is cached.`,
    );
  }

  return new Error(rawMessage || 'Failed to recognize text from image.');
}

export async function runImageOcr(params: {
  image: Blob;
  language: OcrLanguage;
  signal?: AbortSignal;
  onProgress?: (update: OcrProgressUpdate) => void;
}): Promise<OcrRecognitionResult> {
  const { image, language, signal, onProgress } = params;

  const langMeta = OCR_LANGUAGE_OPTIONS.find((opt) => opt.code === language);
  if (langMeta && !langMeta.available) {
    throw new Error(
      langMeta.note ?? `OCR language "${language}" is not available in this build.`,
    );
  }

  if (signal?.aborted) {
    throw new OcrCancelledError();
  }

  const startTime = performance.now();
  const workerRef: { current: Worker | null } = { current: null };
  let cancelled = false;

  const abortPromise = new Promise<never>((_, reject) => {
    if (!signal) return;
    const onAbort = () => {
      cancelled = true;
      if (workerRef.current) {
        const activeWorker = workerRef.current;
        workerRef.current = null;
        void activeWorker.terminate();
      }
      reject(new OcrCancelledError());
    };
    signal.addEventListener('abort', onAbort, { once: true });
  });

  const workPromise = (async (): Promise<OcrRecognitionResult> => {
    onProgress?.({ status: 'Starting OCR worker...', progress: 5 });

    let lastPercent = 5;
    const handleLogger = (msg: LoggerMessage) => {
      if (cancelled) return;
      const rawProgress = Number.isFinite(msg.progress) ? msg.progress : 0;
      let percent = Math.round(rawProgress * 100);
      if (msg.status === 'recognizing text') {
        percent = Math.max(25, Math.min(99, 25 + Math.round(rawProgress * 74)));
      } else {
        percent = Math.max(lastPercent, Math.min(24, Math.round(rawProgress * 24)));
      }
      lastPercent = Math.max(lastPercent, percent);
      onProgress?.({
        status: mapTesseractStatusLabel(msg.status),
        progress: percent,
      });
    };

    const createdWorker = await createWorker(language, OEM.LSTM_ONLY, {
      workerPath: '/tesseract/worker.min.js',
      workerBlobURL: false,
      logger: handleLogger,
    });

    if (cancelled || signal?.aborted) {
      await createdWorker.terminate();
      throw new OcrCancelledError();
    }

    workerRef.current = createdWorker;
    const result = await createdWorker.recognize(image, {}, { text: true, blocks: true });

    if (cancelled || signal?.aborted) {
      throw new OcrCancelledError();
    }

    onProgress?.({ status: 'Completed', progress: 100 });

    const text = extractStructuredOcrText(result.data);
    return {
      text,
      confidence: Math.round(result.data.confidence ?? 0),
      language,
      processingTimeMs: Math.round(performance.now() - startTime),
    };
  })();

  try {
    return await (signal ? Promise.race([workPromise, abortPromise]) : workPromise);
  } catch (err) {
    if (err instanceof OcrCancelledError || cancelled || signal?.aborted) {
      throw new OcrCancelledError();
    }
    throw formatOcrError(err, language);
  } finally {
    if (workerRef.current) {
      const toTerminate = workerRef.current;
      workerRef.current = null;
      await toTerminate.terminate().catch(() => {});
    }
  }
}
