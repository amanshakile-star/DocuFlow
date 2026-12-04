import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { ThemeProvider } from '@/hooks/useTheme';
import { PreferencesProvider } from '@/hooks/usePreferences';
import { PptxToPdfPage } from '@/features/pptx-to-pdf/PptxToPdfPage';
import * as pptxService from '@/services/powerpoint/pptxToPdfService';
import * as pdfDownload from '@/services/downloads/pdfDownload';

function renderPptxPage() {
  return render(
    <MemoryRouter>
      <ThemeProvider>
        <PreferencesProvider>
          <PptxToPdfPage />
        </PreferencesProvider>
      </ThemeProvider>
    </MemoryRouter>,
  );
}

describe('PptxToPdfPage workflow & edge cases', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
    vi.spyOn(pptxService, 'renderPptxSlideToCanvas').mockResolvedValue(undefined);
  });

  it('rejects legacy .ppt, unsupported files, and empty files gracefully', async () => {
    renderPptxPage();

    const input = screen.getByLabelText(/choose powerpoint pptx file/i);

    fireEvent.change(input, {
      target: { files: [new File(['old'], 'legacy.ppt', { type: 'application/vnd.ms-powerpoint' })] },
    });
    expect(await screen.findByRole('alert')).toHaveTextContent(/legacy binary \.ppt/i);

    fireEvent.change(input, {
      target: { files: [new File(['pdf'], 'doc.pdf', { type: 'application/pdf' })] },
    });
    expect(await screen.findByRole('alert')).toHaveTextContent(/unsupported file format/i);

    fireEvent.change(input, {
      target: { files: [new File([], 'empty.pptx', { type: 'application/vnd.openxmlformats-officedocument.presentationml.presentation' })] },
    });
    expect(await screen.findByRole('alert')).toHaveTextContent(/empty/i);
  });

  it('supports slide preview navigation, selection controls, PDF export, local history, and cleanup', async () => {
    const downloadSpy = vi
      .spyOn(pdfDownload, 'downloadPdfFile')
      .mockImplementation(() => {});

    const destroyMock = vi.fn();
    const mockRenderer = {
      slideCount: 3,
      slideSize: { cx: 12192000, cy: 6858000 },
      destroy: destroyMock,
    } as unknown as pptxService.LoadedPptxPresentation['renderer'];

    vi.spyOn(pptxService, 'loadPptxPresentation').mockResolvedValue({
      renderer: mockRenderer,
      slideCount: 3,
      slideSize: { cx: 12192000, cy: 6858000 },
      aspectRatioLabel: '16:9 Widescreen',
      warnings: ['Audio or video media detected: embedded media playback is not supported in static PDF output.'],
    });

    const exportSpy = vi.spyOn(pptxService, 'exportPptxSlidesToPdf').mockResolvedValue({
      pdfBytes: new Uint8Array([37, 80, 68, 70]),
      pageCount: 2,
      processingTimeMs: 250,
    });

    renderPptxPage();

    const input = screen.getByLabelText(/choose powerpoint pptx file/i);
    fireEvent.change(input, {
      target: {
        files: [
          new File(['zip'], 'lecture-slides.pptx', {
            type: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
          }),
        ],
      },
    });

    expect(await screen.findByText('lecture-slides.pptx')).toBeInTheDocument();
    expect(screen.getByText(/3 slides · 16:9 Widescreen/i)).toBeInTheDocument();
    expect(screen.getByText(/audio or video media detected/i)).toBeInTheDocument();

    // Navigate active slide preview
    fireEvent.click(screen.getByRole('button', { name: /next slide/i }));
    expect(screen.getByText('Slide 2 of 3')).toBeInTheDocument();

    // Clear selection disables export and shows alert
    fireEvent.click(screen.getByRole('button', { name: /clear selection/i }));
    expect(screen.getByText(/select at least one slide to export/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /export pdf/i })).toBeDisabled();

    // Select All then deselect Slide 2 -> exports slides [0, 2]
    fireEvent.click(screen.getByRole('button', { name: /select all/i }));
    fireEvent.click(screen.getByRole('button', { name: /deselect slide 2/i }));
    expect(screen.getByText('Slides (2 of 3 selected)')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /export pdf \(2 slides\)/i }));

    await waitFor(() => {
      expect(exportSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          slideIndices: [0, 2],
        }),
      );
    });

    expect(downloadSpy).toHaveBeenCalledWith(expect.any(Uint8Array), 'lecture-slides.pdf');
    expect(await screen.findByText(/exported 2 slide\(s\) to lecture-slides\.pdf/i)).toBeInTheDocument();

    // Local metadata stored
    const history = JSON.parse(localStorage.getItem('docuflow:local_history') || '[]') as Array<{
      operationType: string;
      originalFileName: string;
      selectedPages: string;
    }>;
    expect(history[0]?.operationType).toBe('pptx-to-pdf');
    expect(history[0]?.originalFileName).toBe('lecture-slides.pptx');
    expect(history[0]?.selectedPages).toBe('1, 3');

    // Clear releases renderer
    fireEvent.click(screen.getByRole('button', { name: /^clear$/i }));
    expect(destroyMock).toHaveBeenCalled();
  });

  it('handles conversion cancellation and load errors gracefully', async () => {
    vi.spyOn(pptxService, 'loadPptxPresentation').mockRejectedValueOnce(
      new Error('This file is corrupted or not a valid .pptx presentation archive.'),
    );

    renderPptxPage();
    const input = screen.getByLabelText(/choose powerpoint pptx file/i);
    fireEvent.change(input, {
      target: {
        files: [
          new File(['bad'], 'broken.pptx', {
            type: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
          }),
        ],
      },
    });

    expect(await screen.findByRole('alert')).toHaveTextContent(/corrupted/i);

    // Load valid deck and cancel during export
    const mockRenderer = {
      slideCount: 2,
      slideSize: { cx: 9144000, cy: 5143500 },
      destroy: vi.fn(),
    } as unknown as pptxService.LoadedPptxPresentation['renderer'];

    vi.spyOn(pptxService, 'loadPptxPresentation').mockResolvedValueOnce({
      renderer: mockRenderer,
      slideCount: 2,
      slideSize: { cx: 9144000, cy: 5143500 },
      aspectRatioLabel: '4:3 Standard',
      warnings: [],
    });

    vi.spyOn(pptxService, 'exportPptxSlidesToPdf').mockImplementationOnce(
      ({ signal }) =>
        new Promise((_resolve, reject) => {
          signal?.addEventListener('abort', () => {
            reject(new pptxService.PptxConversionCancelledError());
          });
        }),
    );

    const nextInput = await screen.findByLabelText(/choose powerpoint pptx file/i);
    fireEvent.change(nextInput, {
      target: {
        files: [
          new File(['zip'], 'deck.pptx', {
            type: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
          }),
        ],
      },
    });

    expect(await screen.findByText('deck.pptx')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /export pdf/i }));
    const cancelBtn = await screen.findByRole('button', { name: /^cancel$/i });
    fireEvent.click(cancelBtn);

    expect(await screen.findByText(/powerpoint to pdf conversion was cancelled/i)).toBeInTheDocument();
  });
});

