const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('folioDesktop', {
  isElectron: true,
  platform: process.platform,
  getInitialFile: () => ipcRenderer.invoke('folio:get-initial-file'),
  openPdfDialog: () => ipcRenderer.invoke('folio:open-pdf-dialog'),
  savePdfFile: (payload) => ipcRenderer.invoke('folio:save-pdf-file', payload),
  onOpenExternalFile: (callback) => {
    const listener = (_event, filePayload) => callback(filePayload);
    ipcRenderer.on('folio:open-external-file', listener);
    return () => ipcRenderer.removeListener('folio:open-external-file', listener);
  },
  minimizeWindow: () => ipcRenderer.invoke('folio:window-minimize'),
  toggleMaximizeWindow: () => ipcRenderer.invoke('folio:window-toggle-maximize'),
  isWindowMaximized: () => ipcRenderer.invoke('folio:window-is-maximized'),
  closeWindow: () => ipcRenderer.invoke('folio:window-close'),
  setFullscreen: (enabled) => ipcRenderer.invoke('folio:window-set-fullscreen', Boolean(enabled)),
  isFullscreen: () => ipcRenderer.invoke('folio:window-is-fullscreen'),
  onMaximizedChange: (callback) => {
    const listener = (_event, maximized) => callback(Boolean(maximized));
    ipcRenderer.on('folio:window-maximized-changed', listener);
    return () => ipcRenderer.removeListener('folio:window-maximized-changed', listener);
  },
  onFullscreenChange: (callback) => {
    const listener = (_event, fullscreen) => callback(Boolean(fullscreen));
    ipcRenderer.on('folio:window-fullscreen-changed', listener);
    return () => ipcRenderer.removeListener('folio:window-fullscreen-changed', listener);
  },
});
