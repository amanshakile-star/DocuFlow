# DocuFlow

Privacy-first, 100% client-side, offline-capable document productivity platform built with React, TypeScript, Vite, Tailwind CSS, and Workbox PWA.

## Architecture Principles

- **Completely frontend-only**: No backend server, no user accounts, no cloud database, and no external processing APIs.
- **Local document processing**: Document operations run locally inside the user's browser (using Web Workers, Tesseract.js, PDF.js, and PDF-lib in upcoming phases) so files never leave the device.
- **Zero paid dependencies**: Built strictly on free, open-source client-side technologies and free static hosting on the Vercel Hobby plan.
- **Local browser storage**: User preferences and recent processing metadata are persisted locally in `localStorage`.

## Development Setup

1. Install dependencies:
   ```bash
   npm install
   ```

2. Start the development server:
   ```bash
   npm run dev
   ```

3. Run typecheck, unit tests, and production build:
   ```bash
   npm run typecheck
   npm run test:run
   npm run build
   ```

## Vercel Deployment (Hobby Plan)

1. Push this repository to GitHub.
2. Import the repository in Vercel (Framework Preset: **Vite**).
3. Deploy — `vercel.json` handles SPA rewrites, security headers, and `sw.js` no-cache headers automatically with no backend or environment variables required.
