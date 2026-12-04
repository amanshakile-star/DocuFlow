export type ThemeMode = 'light' | 'dark' | 'system';
export type ResolvedTheme = 'light' | 'dark';

export type AppLanguage = 'en' | 'ar' | 'om' | 'am';
export type OcrLanguage = 'eng' | 'ara' | 'orm' | 'amh';

export type OperationType =
  | 'image-to-text'
  | 'pdf-to-text'
  | 'pptx-to-pdf'
  | 'pdf-tools'
  | 'image-to-pdf';

export type ProcessingStatus = 'completed' | 'failed' | 'cancelled';

export interface AppPreferences {
  theme: ThemeMode;
  language: AppLanguage;
  defaultOcrLanguage: OcrLanguage;
  updatedAt: string | null;
}

export interface ProcessingHistoryItem {
  id: string;
  operationType: OperationType;
  originalFileName: string;
  fileType: string;
  fileSize: number;
  pageCount: number;
  selectedPages: string;
  processingStatus: ProcessingStatus;
  createdAt: Date | null;
  completedAt: Date | null;
}
