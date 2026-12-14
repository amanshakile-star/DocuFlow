import { useSearchParams } from 'react-router-dom';
import {
  ArrowUpDown,
  FileArchive,
  FileImage,
  FileOutput,
  Layers,
  RotateCw,
  Scissors,
  ShieldCheck,
  Trash2,
  type LucideIcon,
} from 'lucide-react';
import { StatusBadge } from '@/components/common/StatusBadge';
import { PrivacyNotice } from '@/components/common/PrivacyNotice';
import { RelatedToolsStrip } from '@/components/common/RelatedToolsStrip';
import { MergePdfTool } from './tools/MergePdfTool';
import { SplitPdfTool } from './tools/SplitPdfTool';
import { ExtractPagesTool } from './tools/ExtractPagesTool';
import { ReorderPagesTool } from './tools/ReorderPagesTool';
import { RotatePagesTool } from './tools/RotatePagesTool';
import { DeletePagesTool } from './tools/DeletePagesTool';
import { CompressPdfTool } from './tools/CompressPdfTool';
import { ImageToPdfTool } from './tools/ImageToPdfTool';

export type PdfToolId =
  | 'merge'
  | 'split'
  | 'extract'
  | 'reorder'
  | 'rotate'
  | 'delete'
  | 'compress'
  | 'image-to-pdf';

interface PdfToolDef {
  id: PdfToolId;
  label: string;
  description: string;
  icon: LucideIcon;
}

const PDF_TOOLS: PdfToolDef[] = [
  {
    id: 'merge',
    label: 'Merge PDF',
    description: 'Combine multiple PDF documents in any order.',
    icon: Layers,
  },
  {
    id: 'split',
    label: 'Split PDF',
    description: 'Split into individual pages or custom ranges (with ZIP export).',
    icon: Scissors,
  },
  {
    id: 'extract',
    label: 'Extract Pages',
    description: 'Export selected pages into a new PDF preserving original order.',
    icon: FileOutput,
  },
  {
    id: 'reorder',
    label: 'Reorder Pages',
    description: 'Preview page thumbnails and rearrange pages.',
    icon: ArrowUpDown,
  },
  {
    id: 'rotate',
    label: 'Rotate Pages',
    description: 'Rotate individual or all pages by 90°, 180°, or 270°.',
    icon: RotateCw,
  },
  {
    id: 'delete',
    label: 'Delete Pages',
    description: 'Remove unwanted pages while previewing remaining pages.',
    icon: Trash2,
  },
  {
    id: 'compress',
    label: 'Compress PDF',
    description: 'Optimize PDF structure or re-compress scanned page images locally.',
    icon: FileArchive,
  },
  {
    id: 'image-to-pdf',
    label: 'Image to PDF',
    description: 'Combine JPG, JPEG, PNG, and WebP images into a PDF.',
    icon: FileImage,
  },
];

export function PdfToolsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const paramTool = searchParams.get('tool') as PdfToolId | null;
  const activeToolId: PdfToolId =
    PDF_TOOLS.some((t) => t.id === paramTool) && paramTool ? paramTool : 'merge';

  const activeTool = PDF_TOOLS.find((t) => t.id === activeToolId) ?? PDF_TOOLS[0];

  const selectTool = (id: PdfToolId) => {
    setSearchParams({ tool: id });
  };

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      {/* Header */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs sm:p-6 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center gap-2">
          <StatusBadge tone="emerald" icon={<ShieldCheck className="h-3.5 w-3.5" />}>
            Local Browser Utilities
          </StatusBadge>
          <StatusBadge tone="blue">pdf-lib + PDF.js</StatusBadge>
        </div>
        <h1 className="mt-2 text-xl font-bold tracking-tight text-slate-900 sm:text-2xl dark:text-slate-50">
          {activeTool.label}
        </h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          {activeTool.description}
        </p>

        {/* Tool Selector Grid */}
        <div
          role="tablist"
          aria-label="PDF tools"
          className="mt-5 grid grid-cols-2 gap-2 sm:grid-cols-4"
        >
          {PDF_TOOLS.map((tool) => {
            const Icon = tool.icon;
            const active = tool.id === activeToolId;
            return (
              <button
                key={tool.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => selectTool(tool.id)}
                className={`flex min-h-[44px] items-center gap-2 rounded-xl border px-3 py-2 text-left text-xs font-semibold transition-colors ${
                  active
                    ? 'border-blue-600 bg-blue-50 text-blue-700 dark:border-blue-500 dark:bg-blue-950/60 dark:text-blue-300'
                    : 'border-slate-200 bg-slate-50/70 text-slate-700 hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-800/40 dark:text-slate-300 dark:hover:bg-slate-800'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span className="truncate">{tool.label}</span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Active Tool Workspace */}
      <div>
        {activeToolId === 'merge' && <MergePdfTool />}
        {activeToolId === 'split' && <SplitPdfTool />}
        {activeToolId === 'extract' && <ExtractPagesTool />}
        {activeToolId === 'reorder' && <ReorderPagesTool />}
        {activeToolId === 'rotate' && <RotatePagesTool />}
        {activeToolId === 'delete' && <DeletePagesTool />}
        {activeToolId === 'compress' && <CompressPdfTool />}
        {activeToolId === 'image-to-pdf' && <ImageToPdfTool />}
      </div>

      <RelatedToolsStrip
        links={[
          {
            label: 'PDF to Text',
            description: 'Extract text from digital PDFs or run OCR on scanned pages.',
            to: '/pdf-to-text',
          },
          {
            label: 'Image to Text (OCR)',
            description: 'Recognize text from photographs and screenshots.',
            to: '/image-to-text',
          },
          {
            label: 'PowerPoint to PDF',
            description: 'Preview PPTX slides and convert presentations to PDF.',
            to: '/pptx-to-pdf',
          },
        ]}
      />

      <PrivacyNotice compact />
    </div>
  );
}
