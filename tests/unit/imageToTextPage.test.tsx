import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { ThemeProvider } from '@/hooks/useTheme';
import { PreferencesProvider } from '@/hooks/usePreferences';
import { ImageToTextPage } from '@/features/image-to-text/ImageToTextPage';
import * as preprocessor from '@/services/ocr/imagePreprocessor';
import * as ocrService from '@/services/ocr/tesseractOcrService';
import * as textDownload from '@/services/downloads/textDownload';

function renderImageToText() {
  return render(
    <MemoryRouter>
      <ThemeProvider>
        <PreferencesProvider>
          <ImageToTextPage />
        </PreferencesProvider>
      </ThemeProvider>
    </MemoryRouter>,
  );
}

describe('ImageToTextPage OCR workflow & edge cases', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
    if (!URL.createObjectURL) {
      URL.createObjectURL = vi.fn(() => 'blob:mock-preview');
    } else {
      vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:mock-preview');
    }
    if (!URL.revokeObjectURL) {
      URL.revokeObjectURL = vi.fn();
    } else {
      vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    }
  });

  it('rejects unsupported file types and empty image files gracefully', async () => {
    renderImageToText();

    const fileInput = screen.getByLabelText(/choose image file/i);

    const badFile = new File(['hello'], 'notes.pdf', { type: 'application/pdf' });
    fireEvent.change(fileInput, { target: { files: [badFile] } });
    expect(await screen.findByRole('alert')).toHaveTextContent(/unsupported file format/i);

    const emptyFile = new File([], 'blank.png', { type: 'image/png' });
    fireEvent.change(fileInput, { target: { files: [emptyFile] } });
    expect(await screen.findByRole('alert')).toHaveTextContent(/empty/i);
  });

  it('runs OCR workflow end-to-end: upload, preview, progress, edit, copy, download, process again, clear', async () => {
    const writeTextMock = vi.fn().mockResolvedValue(undefined);
    Object.assign(navigator, { clipboard: { writeText: writeTextMock } });

    const downloadSpy = vi
      .spyOn(textDownload, 'downloadTextFile')
      .mockImplementation(() => {});

    vi.spyOn(preprocessor, 'preprocessImageForOcr').mockResolvedValue({
      blob: new Blob(['img'], { type: 'image/png' }),
      originalWidth: 1600,
      originalHeight: 1200,
      processedWidth: 1600,
      processedHeight: 1200,
      wasDownscaled: false,
    });

    const runOcrSpy = vi
      .spyOn(ocrService, 'runImageOcr')
      .mockImplementation(async ({ onProgress }) => {
        onProgress?.({ status: 'Recognizing text...', progress: 65 });
        return {
          text: 'Paragraph one.\n\nParagraph two.',
          confidence: 92,
          language: 'eng',
          processingTimeMs: 420,
        };
      });

    renderImageToText();

    const fileInput = screen.getByLabelText(/choose image file/i);
    const validFile = new File(['fake-png-bytes'], 'receipt.png', { type: 'image/png' });
    fireEvent.change(fileInput, { target: { files: [validFile] } });

    expect(await screen.findByText('receipt.png')).toBeInTheDocument();
    expect(screen.getByAltText('Preview of receipt.png')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /extract text/i }));

    const editor = (await screen.findByLabelText(/editable extracted text/i)) as HTMLTextAreaElement;
    await waitFor(() => {
      expect(editor.value).toBe('Paragraph one.\n\nParagraph two.');
    });

    // Edit extracted text
    fireEvent.change(editor, { target: { value: 'Edited paragraph.' } });
    expect(editor.value).toBe('Edited paragraph.');

    // Copy text
    fireEvent.click(screen.getByRole('button', { name: /copy text/i }));
    await waitFor(() => {
      expect(writeTextMock).toHaveBeenCalledWith('Edited paragraph.');
    });

    // Download TXT
    fireEvent.click(screen.getByRole('button', { name: /download txt/i }));
    expect(downloadSpy).toHaveBeenCalledWith('Edited paragraph.', 'receipt-ocr.txt');

    // Process Again button appears after completion
    const processAgainBtn = screen.getByRole('button', { name: /process again/i });
    fireEvent.click(processAgainBtn);
    await waitFor(() => {
      expect(runOcrSpy).toHaveBeenCalledTimes(2);
    });

    // Recorded local history metadata
    const savedHistory = JSON.parse(localStorage.getItem('docuflow:local_history') || '[]') as Array<{
      originalFileName: string;
      processingStatus: string;
    }>;
    expect(savedHistory[0]?.originalFileName).toBe('receipt.png');
    expect(savedHistory[0]?.processingStatus).toBe('completed');

    // Clear workspace
    fireEvent.click(screen.getByRole('button', { name: /^clear$/i }));
    expect(screen.queryByText('receipt.png')).not.toBeInTheDocument();
  });

  it('supports Arabic RTL text direction and handles cancellation & errors gracefully', async () => {
    vi.spyOn(preprocessor, 'preprocessImageForOcr').mockResolvedValue({
      blob: new Blob(['img'], { type: 'image/webp' }),
      originalWidth: 800,
      originalHeight: 600,
      processedWidth: 800,
      processedHeight: 600,
      wasDownscaled: false,
    });

    // First run rejects with OcrCancelledError when aborted
    vi.spyOn(ocrService, 'runImageOcr').mockImplementation(
      ({ signal }) =>
        new Promise((_resolve, reject) => {
          signal?.addEventListener('abort', () => {
            reject(new ocrService.OcrCancelledError());
          });
        }),
    );

    renderImageToText();

    const fileInput = screen.getByLabelText(/choose image file/i);
    fireEvent.change(fileInput, {
      target: { files: [new File(['bytes'], 'arabic.webp', { type: 'image/webp' })] },
    });

    const langSelect = await screen.findByLabelText(/ocr language/i);
    fireEvent.change(langSelect, { target: { value: 'ara' } });

    const editor = screen.getByLabelText(/editable extracted text/i);
    expect(editor).toHaveAttribute('dir', 'rtl');

    fireEvent.click(screen.getByRole('button', { name: /extract text/i }));
    const cancelBtn = await screen.findByRole('button', { name: /cancel ocr/i });
    fireEvent.click(cancelBtn);

    expect(await screen.findByText(/ocr processing was cancelled/i)).toBeInTheDocument();

    // Next run simulates OCR failure
    vi.spyOn(ocrService, 'runImageOcr').mockRejectedValueOnce(new Error('Model download failed'));
    fireEvent.click(screen.getByRole('button', { name: /extract text/i }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Model download failed');
  });
});

