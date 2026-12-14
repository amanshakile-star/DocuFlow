import { beforeEach, describe, expect, it } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { App } from '@/app/App';

describe('DocuFlow Phase 1 frontend-only foundation', () => {
  beforeEach(() => {
    localStorage.clear();
    document.documentElement.classList.remove('dark');
    window.history.pushState({}, '', '/');
  });

  it('renders dashboard with semantic heading hierarchy, FAQ, footer links, and privacy notice', async () => {
    render(<App />);

    expect(
      await screen.findByText('Welcome to DocuFlow', {}, { timeout: 5000 }),
    ).toBeInTheDocument();

    const h1s = screen.getAllByRole('heading', { level: 1 });
    expect(h1s).toHaveLength(1);
    expect(h1s[0]).toHaveTextContent(/private browser ocr, pdf & powerpoint tools/i);

    expect(
      screen.getByRole('heading', { level: 2, name: /core document workspaces/i }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { level: 2, name: /frequently asked questions/i }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { level: 2, name: /privacy architecture: 100% local browser processing/i }),
    ).toBeInTheDocument();

    expect(screen.getAllByText('Image to Text (OCR)').length).toBeGreaterThan(0);
    expect(screen.getAllByText('PDF to Text').length).toBeGreaterThan(0);
    expect(screen.getAllByText('PowerPoint to PDF').length).toBeGreaterThan(0);
    expect(screen.getByText('No recent operations yet')).toBeInTheDocument();
    expect(screen.getByText('Local Browser Only')).toBeInTheDocument();
    expect(screen.getByRole('contentinfo')).toBeInTheDocument();
    expect(screen.queryByText(/sign in/i)).not.toBeInTheDocument();
  });

  it('toggles dark/light theme and persists preference locally', async () => {
    render(<App />);

    const toggleBtn = await screen.findByRole('button', { name: /switch to dark theme/i });
    fireEvent.click(toggleBtn);

    expect(document.documentElement.classList.contains('dark')).toBe(true);
    expect(localStorage.getItem('docuflow:theme')).toBe('dark');

    const lightBtn = screen.getByRole('button', { name: /switch to light theme/i });
    fireEvent.click(lightBtn);

    expect(document.documentElement.classList.contains('dark')).toBe(false);
    expect(localStorage.getItem('docuflow:theme')).toBe('light');
  });

  it('persists language and OCR preferences in localStorage on Settings page', async () => {
    window.history.pushState({}, '', '/settings');
    render(<App />);

    const appLangSelect = await screen.findByLabelText(
      /preferred interface language/i,
      {},
      { timeout: 5000 },
    );
    fireEvent.change(appLangSelect, { target: { value: 'ar' } });

    const ocrLangSelect = screen.getByLabelText(/default ocr language/i);
    fireEvent.change(ocrLangSelect, { target: { value: 'ara' } });

    const stored = JSON.parse(localStorage.getItem('docuflow:preferences') || '{}') as {
      language?: string;
      defaultOcrLanguage?: string;
    };
    expect(stored.language).toBe('ar');
    expect(stored.defaultOcrLanguage).toBe('ara');
  });

  it('displays and clears local recent activity metadata from localStorage', async () => {
    localStorage.setItem(
      'docuflow:local_history',
      JSON.stringify([
        {
          id: 'item-1',
          operationType: 'pdf-to-text',
          originalFileName: 'lecture-notes.pdf',
          fileType: 'application/pdf',
          fileSize: 204800,
          pageCount: 12,
          selectedPages: '1-5',
          processingStatus: 'completed',
          createdAt: new Date().toISOString(),
          completedAt: new Date().toISOString(),
        },
      ]),
    );

    window.history.pushState({}, '', '/recent-activity');
    render(<App />);

    expect(
      await screen.findByText('lecture-notes.pdf', {}, { timeout: 5000 }),
    ).toBeInTheDocument();
    expect(screen.getByText('Local Browser Storage')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /clear history/i }));
    fireEvent.click(screen.getByRole('button', { name: /confirm clear/i }));

    expect(screen.getByText('No processing activity recorded')).toBeInTheDocument();
    expect(localStorage.getItem('docuflow:local_history')).toBeNull();
  });

  it('redirects unknown or removed auth routes back to dashboard', async () => {
    window.history.pushState({}, '', '/login');
    render(<App />);

    expect(
      await screen.findByText('Welcome to DocuFlow', {}, { timeout: 5000 }),
    ).toBeInTheDocument();
  });
});
