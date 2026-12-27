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
  minimizeWindow?: () => Promise<void>;
  toggleMaximizeWindow?: () => Promise<boolean>;
  isWindowMaximized?: () => Promise<boolean>;
  closeWindow?: () => Promise<void>;
  setFullscreen?: (enabled: boolean) => Promise<boolean>;
  isFullscreen?: () => Promise<boolean>;
  onMaximizedChange?: (callback: (maximized: boolean) => void) => () => void;
  onFullscreenChange?: (callback: (fullscreen: boolean) => void) => () => void;
}

declare global {
  interface Window {
    folioDesktop?: FolioDesktopBridge;
  }
}
