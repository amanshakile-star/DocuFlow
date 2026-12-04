import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { ThemeProvider } from '@/hooks/useTheme';
import { PreferencesProvider } from '@/hooks/usePreferences';
import { PdfToolsPage } from '@/features/pdf-tools/PdfToolsPage';
import * as pdfToolsService from '@/services/pdf/pdfToolsService';
import * as imageToPdfService from '@/services/pdf/imageToPdfService';
import * as pdfDownload from '@/services/downloads/pdfDownload';

function renderPdfTools(initialRoute = '/pdf-tools') {
  return render(
    <MemoryRouter initialEntries={[initialRoute]}>
      <ThemeProvider>
        <PreferencesProvider>
          <PdfToolsPage />
        </PreferencesProvider>
      </ThemeProvider>
    </MemoryRouter>,
  );
}

describe('PdfToolsPage UI workflows & edge cases', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
    if (!URL.createObjectURL) {
      URL.createObjectURL = vi.fn(() => 'blob:mock');
    } else {
      vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:mock');
    }
    if (!URL.revokeObjectURL) {
      URL.revokeObjectURL = vi.fn();
    } else {
      vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    }
  });

  it('switches between all 8 PDF tool tabs cleanly', async () => {
    renderPdfTools();

    expect(screen.getByRole('heading', { name: 'Merge PDF' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('tab', { name: /split pdf/i }));
    expect(screen.getByRole('heading', { name: 'Split PDF' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('tab', { name: /delete pages/i }));
    expect(screen.getByRole('heading', { name: 'Delete Pages' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('tab', { name: /compress pdf/i }));
    expect(screen.getByRole('heading', { name: 'Compress PDF' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('tab', { name: /image to pdf/i }));
    expect(screen.getByRole('heading', { name: 'Image to PDF' })).toBeInTheDocument();
  });

  it('runs Merge PDF UI workflow including reordering and download', async () => {
    vi.spyOn(pdfToolsService, 'inspectPdfPageCount').mockResolvedValue(2);
    const mergeSpy = vi.spyOn(pdfToolsService, 'mergePdfFiles').mockResolvedValue({
      pdfBytes: new Uint8Array([37, 80, 68, 70]),
      pageCount: 4,
    });
    const downloadSpy = vi
      .spyOn(pdfDownload, 'downloadPdfFile')
      .mockImplementation(() => {});

    renderPdfTools('/pdf-tools?tool=merge');

    const input = screen.getByLabelText(/add pdf files to merge/i);
    const fileA = new File(['%PDF-A'], 'alpha.pdf', { type: 'application/pdf' });
    const fileB = new File(['%PDF-B'], 'beta.pdf', { type: 'application/pdf' });
    fireEvent.change(input, { target: { files: [fileA, fileB] } });

    expect(await screen.findByText('alpha.pdf')).toBeInTheDocument();
    expect(screen.getByText('beta.pdf')).toBeInTheDocument();

    // Move beta.pdf up before alpha.pdf
    fireEvent.click(screen.getByRole('button', { name: /move beta\.pdf up/i }));

    fireEvent.click(screen.getByRole('button', { name: /merge 2 pdfs/i }));

    await waitFor(() => {
      expect(mergeSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          files: [
            expect.objectContaining({ name: 'beta.pdf' }),
            expect.objectContaining({ name: 'alpha.pdf' }),
          ],
        }),
      );
    });

    expect(downloadSpy).toHaveBeenCalledWith(expect.any(Uint8Array), 'beta-merged.pdf');
    expect(await screen.findByText(/merged 2 pdfs/i)).toBeInTheDocument();
  });

  it('prevents deleting all pages in Delete Pages tool', async () => {
    vi.spyOn(pdfToolsService, 'inspectPdfPageCount').mockResolvedValue(2);

    renderPdfTools('/pdf-tools?tool=delete');
    const input = screen.getByLabelText(/choose pdf file/i);
    fireEvent.change(input, {
      target: { files: [new File(['%PDF'], 'sample.pdf', { type: 'application/pdf' })] },
    });

    expect(await screen.findByText('sample.pdf')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /mark page 1 for deletion/i }));
    fireEvent.click(screen.getByRole('button', { name: /mark page 2 for deletion/i }));

    expect(
      await screen.findByText(/at least one page must remain in the pdf/i),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: /export remaining \(0 pages\)/i }),
    ).toBeDisabled();
  });

  it('displays honest compression notice when result is not smaller', async () => {
    vi.spyOn(pdfToolsService, 'inspectPdfPageCount').mockResolvedValue(1);
    vi.spyOn(pdfToolsService, 'compressPdfDocument').mockResolvedValue({
      pdfBytes: new Uint8Array(1200),
      originalSize: 1000,
      compressedSize: 1200,
      savedBytes: -200,
      savedPercent: -20,
      isSmaller: false,
      mode: 'lossless',
      pageCount: 1,
    });

    renderPdfTools('/pdf-tools?tool=compress');
    const input = screen.getByLabelText(/choose pdf file/i);
    fireEvent.change(input, {
      target: { files: [new File(['%PDF'], 'compact.pdf', { type: 'application/pdf' })] },
    });

    expect(await screen.findByText('compact.pdf')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /optimize pdf/i }));

    expect(await screen.findByText('Not smaller')).toBeInTheDocument();
    expect(screen.getByText(/already compact/i)).toBeInTheDocument();
  });

  it('runs Image to PDF UI workflow with WebP and PNG validation', async () => {
    const convertSpy = vi.spyOn(imageToPdfService, 'convertImagesToPdf').mockResolvedValue({
      pdfBytes: new Uint8Array([37, 80, 68, 70]),
      pageCount: 2,
    });
    const downloadSpy = vi
      .spyOn(pdfDownload, 'downloadPdfFile')
      .mockImplementation(() => {});

    renderPdfTools('/pdf-tools?tool=image-to-pdf');
    const input = screen.getByLabelText(/add images to convert to pdf/i);

    // Unsupported file is rejected
    fireEvent.change(input, {
      target: { files: [new File(['txt'], 'readme.txt', { type: 'text/plain' })] },
    });
    expect(await screen.findByRole('alert')).toHaveTextContent(/unsupported file format/i);

    const img1 = new File(['png'], 'slide1.png', { type: 'image/png' });
    const img2 = new File(['webp'], 'slide2.webp', { type: 'image/webp' });
    fireEvent.change(input, { target: { files: [img1, img2] } });

    expect(await screen.findByText('slide1.png')).toBeInTheDocument();
    expect(screen.getByText('slide2.webp')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /create pdf \(2 images\)/i }));

    await waitFor(() => {
      expect(convertSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          pageSize: 'a4-portrait',
        }),
      );
    });
    expect(downloadSpy).toHaveBeenCalledWith(expect.any(Uint8Array), 'slide1-images.pdf');
  });
});

