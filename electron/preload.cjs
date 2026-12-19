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
});
