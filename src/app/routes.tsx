import { lazy, Suspense } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { AppLayout } from '@/components/layout/AppLayout';

const DashboardPage = lazy(() =>
  import('@/features/dashboard/DashboardPage').then((m) => ({ default: m.DashboardPage })),
);
const ImageToTextPage = lazy(() =>
  import('@/features/image-to-text/ImageToTextPage').then((m) => ({ default: m.ImageToTextPage })),
);
const PdfToTextPage = lazy(() =>
  import('@/features/pdf-to-text/PdfToTextPage').then((m) => ({ default: m.PdfToTextPage })),
);
const PptxToPdfPage = lazy(() =>
  import('@/features/pptx-to-pdf/PptxToPdfPage').then((m) => ({ default: m.PptxToPdfPage })),
);
const PdfToolsPage = lazy(() =>
  import('@/features/pdf-tools/PdfToolsPage').then((m) => ({ default: m.PdfToolsPage })),
);
const RecentActivityPage = lazy(() =>
  import('@/features/activity/RecentActivityPage').then((m) => ({
    default: m.RecentActivityPage,
  })),
);
const SettingsPage = lazy(() =>
  import('@/features/settings/SettingsPage').then((m) => ({ default: m.SettingsPage })),
);

function RouteFallback() {
  return (
    <div className="flex min-h-[40vh] items-center justify-center">
      <Loader2 className="h-6 w-6 animate-spin text-blue-600" />
    </div>
  );
}

export function AppRoutes() {
  return (
    <BrowserRouter>
      <Suspense fallback={<RouteFallback />}>
        <Routes>
          <Route element={<AppLayout />}>
            <Route path="/" element={<DashboardPage />} />
            <Route path="/image-to-text" element={<ImageToTextPage />} />
            <Route path="/pdf-to-text" element={<PdfToTextPage />} />
            <Route path="/pptx-to-pdf" element={<PptxToPdfPage />} />
            <Route path="/pdf-tools" element={<PdfToolsPage />} />
            <Route path="/recent-activity" element={<RecentActivityPage />} />
            <Route path="/settings" element={<SettingsPage />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Route>
        </Routes>
      </Suspense>
    </BrowserRouter>
  );
}
