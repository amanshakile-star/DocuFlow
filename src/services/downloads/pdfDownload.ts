export function sanitizeDownloadBaseName(originalFileName: string, fallback = 'document'): string {
  const trimmed = originalFileName.trim();
  if (!trimmed) return fallback;
  const lastDot = trimmed.lastIndexOf('.');
  const baseName = lastDot > 0 ? trimmed.slice(0, lastDot) : trimmed;
  return baseName.replace(/[^a-zA-Z0-9._-]+/g, '-').replace(/^-+|-+$/g, '') || fallback;
}

export function buildPdfDownloadName(originalFileName: string, suffix = ''): string {
  const base = sanitizeDownloadBaseName(originalFileName, 'presentation');
  return `${base}${suffix}.pdf`;
}

export function buildZipDownloadName(originalFileName: string, suffix = '-split'): string {
  const base = sanitizeDownloadBaseName(originalFileName, 'documents');
  return `${base}${suffix}.zip`;
}

function triggerBlobDownload(bytes: Uint8Array, mimeType: string, filename: string): void {
  const copy = new Uint8Array(bytes);
  const blob = new Blob([copy], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function downloadPdfFile(pdfBytes: Uint8Array, filename: string): void {
  triggerBlobDownload(pdfBytes, 'application/pdf', filename);
}

export function downloadZipFile(zipBytes: Uint8Array, filename: string): void {
  triggerBlobDownload(zipBytes, 'application/zip', filename);
}
