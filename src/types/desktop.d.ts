export interface DesktopPdfPayload {
  filePath: string;
  fileName: string;
  bytes: Uint8Array;
}

export interface DesktopSaveResult {
  saved: boolean;
  canceled: boolean;
  filePath?: string;
  fileName?: string;
}

export interface FolioDesktopBridge {
  isElectron: boolean;
  platform: string;
  getInitialFile: () => Promise<DesktopPdfPayload | null>;
  openPdfDialog: () => Promise<DesktopPdfPayload | null>;
  savePdfFile: (payload: {
    filePath: string | null;
    fileName: string;
    bytes: Uint8Array;
  }) => Promise<DesktopSaveResult>;
  onOpenExternalFile: (callback: (payload: DesktopPdfPayload) => void) => () => void;
}

declare global {
  interface Window {
    folioDesktop?: FolioDesktopBridge;
  }
}
