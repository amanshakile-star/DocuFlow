import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { ThemeProvider } from '@/hooks/useTheme';
import { PreferencesProvider } from '@/hooks/usePreferences';
import { PdfToTextPage } from '@/features/pdf-to-text/PdfToTextPage';
import * as pdfService from '@/services/pdf/pdfTextService';
import * as textDownload from '@/services/downloads/textDownload';

function renderPdfToText() {
  return render(
    <MemoryRouter>
      <ThemeProvider>
        <PreferencesProvider>
          <PdfToTextPage />
        </PreferencesProvider>
      </ThemeProvider>
    </MemoryRouter>,
  );
}

describe('PdfToTextPage workflow & edge cases', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
    vi.spyOn(pdfService, 'renderPdfPageToCanvas').mockResolvedValue({
      width: 400,
      height: 550,
      cancel: vi.fn(),
    });
  });

  it('rejects non-PDF files and empty PDFs gracefully', async () => {
    renderPdfToText();

    const input = screen.getByLabelText(/choose pdf file/i);
    fireEvent.change(input, {
      target: { files: [new File(['img'], 'photo.png', { type: 'image/png' })] },
    });
    expect(await screen.findByRole('alert')).toHaveTextContent(/unsupported file format/i);

    fireEvent.change(input, {
      target: { files: [new File([], 'empty.pdf', { type: 'application/pdf' })] },
    });
    expect(await screen.findByRole('alert')).toHaveTextContent(/empty/i);
  });

  it('supports preview navigation, custom page range validation, extraction, edit, copy, download, and local history', async () => {
    const writeTextMock = vi.fn().mockResolvedValue(undefined);
    Object.assign(navigator, { clipboard: { writeText: writeTextMock } });
    const downloadSpy = vi
      .spyOn(textDownload, 'downloadTextFile')
      .mockImplementation(() => {});

    const destroyMock = vi.fn().mockResolvedValue(undefined);
    const cleanupMock = vi.fn().mockResolvedValue(undefined);
    const mockDoc = {
      numPages: 5,
      cleanup: cleanupMock,
      loadingTask: { destroy: destroyMock },
    } as unknown as Awaited<ReturnType<typeof pdfService.loadPdfDocumentFromFile>>;

    vi.spyOn(pdfService, 'loadPdfDocumentFromFile').mockResolvedValue(mockDoc);
    const extractSpy = vi.spyOn(pdfService, 'extractPagesFromPdf').mockResolvedValue({
      combinedText: '--- Page 2 ---\nDigital text\n\n--- Page 4 (OCR) ---\nScanned text',
      pages: [
        { pageNumber: 2, text: 'Digital text', method: 'pdf-text' },
        { pageNumber: 4, text: 'Scanned text', method: 'ocr', ocrConfidence: 91 },
      ],
      digitalPages: [2],
      ocrPages: [4],
      emptyPages: [],
      processingTimeMs: 310,
    });

    renderPdfToText();

    const input = screen.getByLabelText(/choose pdf file/i);
    fireEvent.change(input, {
      target: { files: [new File(['%PDF-1.4'], 'textbook.pdf', { type: 'application/pdf' })] },
    });

    expect(await screen.findByText('textbook.pdf')).toBeInTheDocument();
    expect(screen.getByText(/5 pages/i)).toBeInTheDocument();

    // Navigate preview to page 2
    fireEvent.click(screen.getByRole('button', { name: /next page/i }));
    expect(screen.getByLabelText(/preview page number/i)).toHaveValue(2);

    // Switch to Custom Range and enter an invalid range first
    fireEvent.click(screen.getByRole('button', { name: /custom range/i }));
    const rangeInput = screen.getByLabelText(/enter pages or ranges/i);
    fireEvent.change(rangeInput, { target: { value: '2-9' } });
    expect(screen.getByRole('alert')).toHaveTextContent(/out of bounds/i);

    // Enter valid range "2, 4"
    fireEvent.change(rangeInput, { target: { value: '2, 4' } });
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /extract text/i }));

    await waitFor(() => {
      expect(extractSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          pageNumbers: [2, 4],
          enableOcrFallback: true,
          ocrLanguage: 'eng',
        }),
      );
    });

    const editor = (await screen.findByLabelText(/editable extracted text/i)) as HTMLTextAreaElement;
    expect(editor.value).toContain('--- Page 4 (OCR) ---');
    expect(screen.getByText(/Processed via OCR: 4/i)).toBeInTheDocument();

    // Copy and Download TXT
    fireEvent.click(screen.getByRole('button', { name: /copy text/i }));
    await waitFor(() => {
      expect(writeTextMock).toHaveBeenCalledWith(editor.value);
    });

    fireEvent.click(screen.getByRole('button', { name: /download txt/i }));
    expect(downloadSpy).toHaveBeenCalledWith(editor.value, 'textbook-extracted.txt');

    // Local metadata recorded without PDF contents
    const history = JSON.parse(localStorage.getItem('docuflow:local_history') || '[]') as Array<{
      originalFileName: string;
      selectedPages: string;
      pageCount: number;
    }>;
    expect(history[0]?.originalFileName).toBe('textbook.pdf');
    expect(history[0]?.selectedPages).toBe('2, 4');
    expect(history[0]?.pageCount).toBe(5);

    // Clear destroys PDF.js document
    fireEvent.click(screen.getByRole('button', { name: /^clear$/i }));
    await waitFor(() => {
      expect(cleanupMock).toHaveBeenCalled();
      expect(destroyMock).toHaveBeenCalled();
    });
  });

  it('handles cancellation and encrypted/corrupted PDF loading errors gracefully', async () => {
    vi.spyOn(pdfService, 'loadPdfDocumentFromFile').mockRejectedValueOnce(
      new Error('This PDF is encrypted or password-protected.'),
    );

    renderPdfToText();
    const input = screen.getByLabelText(/choose pdf file/i);
    fireEvent.change(input, {
      target: { files: [new File(['enc'], 'locked.pdf', { type: 'application/pdf' })] },
    });

    expect(await screen.findByRole('alert')).toHaveTextContent(/password-protected/i);

    // Now test cancellation during extraction
    const mockDoc = {
      numPages: 2,
      cleanup: vi.fn().mockResolvedValue(undefined),
      loadingTask: { destroy: vi.fn().mockResolvedValue(undefined) },
    } as unknown as Awaited<ReturnType<typeof pdfService.loadPdfDocumentFromFile>>;
    vi.spyOn(pdfService, 'loadPdfDocumentFromFile').mockResolvedValueOnce(mockDoc);
    vi.spyOn(pdfService, 'extractPagesFromPdf').mockImplementationOnce(
      ({ signal }) =>
        new Promise((_resolve, reject) => {
          signal?.addEventListener('abort', () => {
            reject(new pdfService.PdfExtractionCancelledError());
          });
        }),
    );

    const nextInput = await screen.findByLabelText(/choose pdf file/i);
    fireEvent.change(nextInput, {
      target: { files: [new File(['%PDF'], 'scan.pdf', { type: 'application/pdf' })] },
    });
    expect(await screen.findByText('scan.pdf')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /extract text/i }));
    const cancelBtn = await screen.findByRole('button', { name: /^cancel$/i });
    fireEvent.click(cancelBtn);

    expect(await screen.findByText(/pdf text extraction was cancelled/i)).toBeInTheDocument();
  });
});
