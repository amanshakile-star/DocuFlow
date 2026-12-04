declare module 'pptx-browser' {
  export interface SlideSizeEmu {
    cx: number;
    cy: number;
  }

  export interface EmbeddedFontInfo {
    family: string;
  }

  export class PptxRenderer {
    slideSize: SlideSizeEmu;
    slidePaths: string[];
    slideCount: number;
    embeddedFonts: EmbeddedFontInfo[];
    _files: Record<string, Uint8Array>;

    load(
      source: File | Blob | ArrayBuffer | Uint8Array,
      onProgress?: (progress: number, message: string) => void,
    ): Promise<void>;

    renderSlide(
      slideIndex: number,
      canvas: HTMLCanvasElement,
      width?: number,
    ): Promise<void>;

    renderAllSlides(width?: number): Promise<HTMLCanvasElement[]>;

    toBlob(slideIndex: number, width?: number, format?: string): Promise<Blob>;

    destroy(): void;
  }

  export function loadEmbeddedFonts(
    files: Record<string, Uint8Array>,
    embeddedFonts: EmbeddedFontInfo[],
  ): Promise<void>;
}

declare module 'pptx-browser/zip-writer' {
  export class ZipWriter {
    addText(name: string, text: string): Promise<void>;
    addBytes(name: string, data: Uint8Array, compress?: boolean): Promise<void>;
    finalize(): Promise<Uint8Array>;
  }
}
