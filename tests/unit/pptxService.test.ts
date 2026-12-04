import { describe, expect, it, vi, beforeEach } from 'vitest';
import { PDFDocument } from 'pdf-lib';
import {
  computeSlidePagePoints,
  describeSlideAspectRatio,
  exportPptxSlidesToPdf,
  inspectPptxCompatibilityWarnings,
  loadPptxPresentation,
  mapPptxLoadError,
  PptxConversionCancelledError,
} from '@/services/powerpoint/pptxToPdfService';
import { buildPdfDownloadName } from '@/services/downloads/pdfDownload';

/**
 * Builds a minimal valid STORED ZIP archive (method 0) so we can construct real .pptx
 * presentations in tests without external dependencies.
 */
function buildStoredZip(entries: Record<string, string>): Uint8Array {
  const enc = new TextEncoder();
  const localParts: Uint8Array[] = [];
  const cdParts: Uint8Array[] = [];
  let offset = 0;

  for (const [name, content] of Object.entries(entries)) {
    const nameBytes = enc.encode(name);
    const dataBytes = enc.encode(content);

    const localHeader = new Uint8Array(30 + nameBytes.length);
    const lhView = new DataView(localHeader.buffer);
    lhView.setUint32(0, 0x04034b50, true);
    lhView.setUint16(4, 20, true);
    lhView.setUint16(8, 0, true); // STORED
    lhView.setUint32(18, dataBytes.length, true);
    lhView.setUint32(22, dataBytes.length, true);
    lhView.setUint16(26, nameBytes.length, true);
    localHeader.set(nameBytes, 30);

    localParts.push(localHeader, dataBytes);

    const cdHeader = new Uint8Array(46 + nameBytes.length);
    const cdView = new DataView(cdHeader.buffer);
    cdView.setUint32(0, 0x02014b50, true);
    cdView.setUint16(4, 20, true);
    cdView.setUint16(6, 20, true);
    cdView.setUint16(10, 0, true); // STORED
    cdView.setUint32(20, dataBytes.length, true);
    cdView.setUint32(24, dataBytes.length, true);
    cdView.setUint16(28, nameBytes.length, true);
    cdView.setUint32(42, offset, true);
    cdHeader.set(nameBytes, 46);

    cdParts.push(cdHeader);
    offset += localHeader.length + dataBytes.length;
  }

  const cdSize = cdParts.reduce((sum, p) => sum + p.length, 0);
  const eocd = new Uint8Array(22);
  const eocdView = new DataView(eocd.buffer);
  eocdView.setUint32(0, 0x06054b50, true);
  eocdView.setUint16(8, cdParts.length, true);
  eocdView.setUint16(10, cdParts.length, true);
  eocdView.setUint32(12, cdSize, true);
  eocdView.setUint32(16, offset, true);

  const totalLen = offset + cdSize + eocd.length;
  const out = new Uint8Array(totalLen);
  let pos = 0;
  for (const part of [...localParts, ...cdParts, eocd]) {
    out.set(part, pos);
    pos += part.length;
  }
  return out;
}

function buildMinimalPptxBytes(slideTexts: string[]): Uint8Array {
  const slideRelsXml = slideTexts
    .map(
      (_, i) =>
        `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slides/slide${i + 1}.xml"/>`,
    )
    .join('');

  const sldIdsXml = slideTexts
    .map((_, i) => `<p:sldId id="${256 + i}" r:id="rId${i + 1}"/>`)
    .join('');

  const entries: Record<string, string> = {
    '[Content_Types].xml': `<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/></Types>`,
    '_rels/.rels': `<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="ppt/presentation.xml"/></Relationships>`,
    'ppt/presentation.xml': `<?xml version="1.0" encoding="UTF-8"?><p:presentation xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><p:sldSz cx="12192000" cy="6858000"/><p:sldIdLst>${sldIdsXml}</p:sldIdLst></p:presentation>`,
    'ppt/_rels/presentation.xml.rels': `<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${slideRelsXml}</Relationships>`,
  };

  slideTexts.forEach((text, idx) => {
    entries[`ppt/slides/slide${idx + 1}.xml`] =
      `<?xml version="1.0" encoding="UTF-8"?><p:sld xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><p:cSld><p:spTree><p:sp><p:txBody><a:p><a:r><a:t>${text}</a:t></a:r></a:p></p:txBody></p:sp></p:spTree></p:cSld></p:sld>`;
  });

  return buildStoredZip(entries);
}

// Valid minimal 1x1 JPEG bytes for testing PDF image embedding in jsdom
const MINIMAL_JPEG_BYTES = new Uint8Array([
  0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x00, 0x00, 0x01,
  0x00, 0x01, 0x00, 0x00, 0xff, 0xdb, 0x00, 0x43, 0x00, 0x03, 0x02, 0x02, 0x03, 0x02, 0x02, 0x03,
  0x03, 0x03, 0x03, 0x04, 0x03, 0x03, 0x04, 0x05, 0x08, 0x05, 0x05, 0x04, 0x04, 0x05, 0x0a, 0x07,
  0x07, 0x06, 0x08, 0x0c, 0x0a, 0x0c, 0x0c, 0x0b, 0x0a, 0x0b, 0x0b, 0x0d, 0x0e, 0x12, 0x10, 0x0d,
  0x0e, 0x11, 0x0e, 0x0b, 0x0b, 0x10, 0x16, 0x10, 0x11, 0x13, 0x14, 0x15, 0x15, 0x15, 0x0c, 0x0f,
  0x17, 0x18, 0x16, 0x14, 0x18, 0x12, 0x14, 0x15, 0x14, 0xff, 0xc0, 0x00, 0x0b, 0x08, 0x00, 0x01,
  0x00, 0x01, 0x01, 0x01, 0x11, 0x00, 0xff, 0xc4, 0x00, 0x14, 0x00, 0x01, 0x00, 0x00, 0x00, 0x00,
  0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x03, 0xff, 0xc4, 0x00, 0x14,
  0x10, 0x01, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00,
  0x00, 0x00, 0xff, 0xda, 0x00, 0x08, 0x01, 0x01, 0x00, 0x00, 0x3f, 0x00, 0x37, 0xff, 0xd9,
]);

describe('pptxToPdfService helpers & compatibility', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('calculates exact PDF point dimensions and aspect ratios from EMU', () => {
    expect(computeSlidePagePoints({ cx: 12192000, cy: 6858000 })).toEqual({
      widthPt: 960,
      heightPt: 540,
    });
    expect(computeSlidePagePoints({ cx: 9144000, cy: 6858000 })).toEqual({
      widthPt: 720,
      heightPt: 540,
    });
    expect(describeSlideAspectRatio({ cx: 12192000, cy: 6858000 })).toBe('16:9 Widescreen');
    expect(describeSlideAspectRatio({ cx: 9144000, cy: 6858000 })).toBe('4:3 Standard');
  });

  it('detects unsupported media, OLE embeddings, and embedded fonts honestly', () => {
    const warnings = inspectPptxCompatibilityWarnings(
      {
        'ppt/media/clip.mp4': new Uint8Array([1]),
        'ppt/embeddings/sheet1.xlsx': new Uint8Array([1]),
      },
      2,
    );

    expect(warnings).toHaveLength(3);
    expect(warnings[0]).toMatch(/audio or video/i);
    expect(warnings[1]).toMatch(/ole objects/i);
    expect(warnings[2]).toMatch(/2 embedded font/i);
  });

  it('formats PDF export filenames and maps corrupted PPTX errors', () => {
    expect(buildPdfDownloadName('Quarterly Deck.pptx')).toBe('Quarterly-Deck.pdf');
    expect(mapPptxLoadError(new Error('Not a valid ZIP file: EOCD not found')).message).toMatch(
      /not a valid \.pptx/i,
    );
  });
});

describe('pptxToPdfService live pptx-browser load & pdf-lib export', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('loads a real 3-slide PPTX archive via pptx-browser and exports selected slides preserving slide order and dimensions', async () => {
    const pptxBytes = buildMinimalPptxBytes(['Slide One', 'Slide Two', 'Slide Three']);
    const loaded = await loadPptxPresentation(
      new Blob([new Uint8Array(pptxBytes)], {
        type: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
      }),
    );

    try {
      expect(loaded.slideCount).toBe(3);
      expect(loaded.aspectRatioLabel).toBe('16:9 Widescreen');
      expect(loaded.slideSize).toEqual({ cx: 12192000, cy: 6858000 });

      // Mock canvas.toBlob and renderer.renderSlide for jsdom environment
      const origCreateElement = document.createElement.bind(document);
      vi.spyOn(document, 'createElement').mockImplementation((tagName: string) => {
        const el = origCreateElement(tagName);
        if (tagName.toLowerCase() === 'canvas') {
          Object.assign(el, {
            toBlob: (cb: (b: Blob | null) => void) =>
              cb(new Blob([MINIMAL_JPEG_BYTES], { type: 'image/jpeg' })),
          });
        }
        return el;
      });

      const renderedIndices: number[] = [];
      vi.spyOn(loaded.renderer, 'renderSlide').mockImplementation(async (idx) => {
        renderedIndices.push(idx);
      });

      // Pass out-of-order indices [2, 0] -> should export in ascending slide order [0, 2]
      const result = await exportPptxSlidesToPdf({
        renderer: loaded.renderer,
        slideIndices: [2, 0],
        renderWidth: 1280,
      });

      expect(renderedIndices).toEqual([0, 2]);
      expect(result.pageCount).toBe(2);

      // Verify actual generated PDF binary with pdf-lib
      const exportedPdf = await PDFDocument.load(result.pdfBytes);
      expect(exportedPdf.getPageCount()).toBe(2);
      const page0Size = exportedPdf.getPage(0).getSize();
      expect(page0Size.width).toBeCloseTo(960, 1);
      expect(page0Size.height).toBeCloseTo(540, 1);
    } finally {
      loaded.renderer.destroy();
    }
  });

  it('rejects corrupted PPTX bytes and handles abort cancellation cleanly', async () => {
    await expect(
      loadPptxPresentation(new Blob(['not a pptx zip'], { type: 'application/octet-stream' })),
    ).rejects.toThrow(/corrupted|not a valid \.pptx/i);

    const controller = new AbortController();
    controller.abort();

    const dummyRenderer = { slideCount: 2, slideSize: { cx: 9144000, cy: 5143500 } } as never;
    await expect(
      exportPptxSlidesToPdf({
        renderer: dummyRenderer,
        slideIndices: [0, 1],
        signal: controller.signal,
      }),
    ).rejects.toBeInstanceOf(PptxConversionCancelledError);
  });
});

