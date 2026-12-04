import { useCallback, useEffect, useRef, useState } from 'react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import {
  destroyPdfDocument,
  loadPdfDocumentFromFile,
} from '@/services/pdf/pdfTextService';
import { inspectPdfPageCount } from '@/services/pdf/pdfToolsService';

export interface LoadedSinglePdf {
  file: File;
  bytes: Uint8Array;
  pageCount: number;
  pdfDoc: PDFDocumentProxy | null;
}

export function useSinglePdfLoader(options?: { withPreviewDoc?: boolean }) {
  const withPreviewDoc = options?.withPreviewDoc ?? true;
  const [loaded, setLoaded] = useState<LoadedSinglePdf | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [warning, setWarning] = useState<string | null>(null);

  const pdfDocRef = useRef<PDFDocumentProxy | null>(null);

  useEffect(() => {
    return () => {
      void destroyPdfDocument(pdfDocRef.current);
      pdfDocRef.current = null;
    };
  }, []);

  const reset = useCallback(() => {
    const oldDoc = pdfDocRef.current;
    pdfDocRef.current = null;
    void destroyPdfDocument(oldDoc);
    setLoaded(null);
    setError(null);
    setWarning(null);
    setLoading(false);
  }, []);

  const selectFile = useCallback(
    async (file: File, fileWarning?: string) => {
      const oldDoc = pdfDocRef.current;
      pdfDocRef.current = null;
      void destroyPdfDocument(oldDoc);

      setLoaded(null);
      setError(null);
      setWarning(fileWarning ?? null);
      setLoading(true);

      try {
        const bytes = new Uint8Array(await file.arrayBuffer());
        if (bytes.byteLength === 0) {
          throw new Error('The selected PDF file is empty.');
        }

        // Validate editability with pdf-lib upfront (detects encrypted/corrupted PDFs cleanly)
        const pageCount = await inspectPdfPageCount(bytes);

        let pdfDoc: PDFDocumentProxy | null = null;
        if (withPreviewDoc) {
          try {
            pdfDoc = await loadPdfDocumentFromFile(
              new Blob([new Uint8Array(bytes)], { type: 'application/pdf' }),
            );
            pdfDocRef.current = pdfDoc;
          } catch {
            // Allow pdf-lib tools to proceed even if preview renderer fails in headless/test env
            pdfDoc = null;
          }
        }

        setLoaded({ file, bytes, pageCount, pdfDoc });
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to open PDF file.');
      } finally {
        setLoading(false);
      }
    },
    [withPreviewDoc],
  );

  return {
    loaded,
    loading,
    error,
    warning,
    setError,
    setWarning,
    selectFile,
    reset,
  };
}

