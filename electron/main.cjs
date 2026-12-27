const { app, BrowserWindow, Menu, dialog, ipcMain, protocol } = require('electron');
const fs = require('fs');
const path = require('path');

const APP_SCHEME = 'folio';
const APP_HOST = 'app';
const DIST_DIR = path.resolve(__dirname, '..', 'dist');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.wasm': 'application/wasm',
  '.map': 'application/json; charset=utf-8',
};

// Register a secure privileged scheme so PDF.js ES module workers and IndexedDB work identically offline
protocol.registerSchemesAsPrivileged([
  {
    scheme: APP_SCHEME,
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      stream: true,
      corsEnabled: true,
    },
  },
]);

let mainWindow = null;
let pendingOpenPath = null;

function extractPdfPathFromArgv(argv) {
  if (!Array.isArray(argv)) return null;
  for (let i = 1; i < argv.length; i += 1) {
    const arg = argv[i];
    if (!arg || arg.startsWith('-')) continue;
    const resolved = path.resolve(arg);
    if (resolved.toLowerCase().endsWith('.pdf') && fs.existsSync(resolved)) {
      try {
        if (fs.statSync(resolved).isFile()) return resolved;
      } catch {
        // Ignore unreadable arg
      }
    }
  }
  return null;
}

function readPdfPayload(filePath) {
  const resolved = path.resolve(filePath);
  if (!resolved.toLowerCase().endsWith('.pdf')) {
    throw new Error('Only PDF files are supported.');
  }
  const stat = fs.statSync(resolved);
  if (!stat.isFile()) {
    throw new Error('Selected path is not a file.');
  }
  const buffer = fs.readFileSync(resolved);
  return {
    filePath: resolved,
    fileName: path.basename(resolved),
    bytes: new Uint8Array(buffer.buffer, buffer.byteOffset, buffer.byteLength),
  };
}

function registerAppProtocol() {
  protocol.handle(APP_SCHEME, async (request) => {
    try {
      const reqUrl = new URL(request.url);
      let relPath = decodeURIComponent(reqUrl.pathname || '/');
      if (relPath === '/' || relPath === '') {
        relPath = '/index.html';
      }

      const candidate = path.resolve(DIST_DIR, `.${relPath}`);
      if (candidate !== DIST_DIR && !candidate.startsWith(`${DIST_DIR}${path.sep}`)) {
        return new Response('Forbidden', { status: 403 });
      }

      let targetFile = candidate;
      if (!fs.existsSync(targetFile) || fs.statSync(targetFile).isDirectory()) {
        targetFile = path.join(DIST_DIR, 'index.html');
      }

      const ext = path.extname(targetFile).toLowerCase();
      const contentType = MIME_TYPES[ext] || 'application/octet-stream';
      const data = await fs.promises.readFile(targetFile);
      return new Response(data, {
        status: 200,
        headers: { 'Content-Type': contentType },
      });
    } catch {
      return new Response('Not Found', { status: 404 });
    }
  });
}

function sendExternalPdfToWindow(filePath) {
  if (!filePath) return;
  try {
    const payload = readPdfPayload(filePath);
    if (mainWindow && !mainWindow.isDestroyed() && !mainWindow.webContents.isLoading()) {
      mainWindow.webContents.send('folio:open-external-file', payload);
    } else {
      pendingOpenPath = filePath;
    }
  } catch {
    // Ignore unreadable file path
  }
}

function createMainWindow() {
  mainWindow = new BrowserWindow({
    width: 1360,
    height: 900,
    minWidth: 820,
    minHeight: 600,
    backgroundColor: '#0e1015',
    title: 'Folio PDF Reader',
    icon: path.join(__dirname, '..', 'public', 'pwa-512x512.png'),
    frame: false,
    autoHideMenuBar: true,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  Menu.setApplicationMenu(null);

  mainWindow.once('ready-to-show', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.show();
    }
  });

  mainWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  mainWindow.webContents.on('will-navigate', (event, targetUrl) => {
    const devUrl = process.env.FOLIO_DEV_URL;
    if (devUrl && targetUrl.startsWith(devUrl)) return;
    if (targetUrl.startsWith(`${APP_SCHEME}://${APP_HOST}`)) return;
    event.preventDefault();
  });

  mainWindow.on('maximize', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('folio:window-maximized-changed', true);
    }
  });

  mainWindow.on('unmaximize', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('folio:window-maximized-changed', false);
    }
  });

  mainWindow.on('enter-full-screen', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('folio:window-fullscreen-changed', true);
    }
  });

  mainWindow.on('leave-full-screen', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('folio:window-fullscreen-changed', false);
    }
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  const devUrl = process.env.FOLIO_DEV_URL;
  if (devUrl) {
    mainWindow.loadURL(devUrl);
  } else {
    mainWindow.loadURL(`${APP_SCHEME}://${APP_HOST}/index.html`);
  }
}

function registerIpcHandlers() {
  ipcMain.handle('folio:get-initial-file', () => {
    if (!pendingOpenPath) return null;
    const filePath = pendingOpenPath;
    pendingOpenPath = null;
    try {
      return readPdfPayload(filePath);
    } catch {
      return null;
    }
  });

  ipcMain.handle('folio:open-pdf-dialog', async () => {
    const result = await dialog.showOpenDialog(mainWindow || undefined, {
      title: 'Open PDF Document',
      properties: ['openFile'],
      filters: [{ name: 'PDF Documents', extensions: ['pdf'] }],
    });
    if (result.canceled || !result.filePaths || result.filePaths.length === 0) {
      return null;
    }
    return readPdfPayload(result.filePaths[0]);
  });

  ipcMain.handle('folio:save-pdf-file', async (_event, payload) => {
    const { filePath, fileName, bytes } = payload || {};
    if (!bytes) {
      return { saved: false, canceled: true };
    }
    const buffer = Buffer.from(bytes);

    let targetPath = typeof filePath === 'string' && filePath.length > 0 ? path.resolve(filePath) : null;
    if (!targetPath || !targetPath.toLowerCase().endsWith('.pdf')) {
      const safeName =
        typeof fileName === 'string' && fileName.trim().length > 0
          ? fileName.toLowerCase().endsWith('.pdf')
            ? fileName.trim()
            : `${fileName.trim()}.pdf`
          : 'document.pdf';
      const saveResult = await dialog.showSaveDialog(mainWindow || undefined, {
        title: 'Save PDF Document',
        defaultPath: safeName,
        filters: [{ name: 'PDF Documents', extensions: ['pdf'] }],
      });
      if (saveResult.canceled || !saveResult.filePath) {
        return { saved: false, canceled: true };
      }
      targetPath = path.resolve(saveResult.filePath);
    }

    await fs.promises.writeFile(targetPath, buffer);
    return {
      saved: true,
      canceled: false,
      filePath: targetPath,
      fileName: path.basename(targetPath),
    };
  });

  ipcMain.handle('folio:window-minimize', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.minimize();
    }
  });

  ipcMain.handle('folio:window-toggle-maximize', () => {
    if (!mainWindow || mainWindow.isDestroyed()) return false;
    if (mainWindow.isMaximized()) {
      mainWindow.unmaximize();
    } else {
      mainWindow.maximize();
    }
    return mainWindow.isMaximized();
  });

  ipcMain.handle('folio:window-is-maximized', () => {
    if (!mainWindow || mainWindow.isDestroyed()) return false;
    return mainWindow.isMaximized();
  });

  ipcMain.handle('folio:window-close', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.close();
    }
  });

  ipcMain.handle('folio:window-set-fullscreen', (_event, enabled) => {
    if (!mainWindow || mainWindow.isDestroyed()) return false;
    const next = Boolean(enabled);
    mainWindow.setFullScreen(next);
    return mainWindow.isFullScreen();
  });

  ipcMain.handle('folio:window-is-fullscreen', () => {
    if (!mainWindow || mainWindow.isDestroyed()) return false;
    return mainWindow.isFullScreen();
  });
}

// Enforce single-instance behavior like Office / Adobe Acrobat on Windows
const gotSingleInstanceLock = app.requestSingleInstanceLock();
if (!gotSingleInstanceLock) {
  app.quit();
} else {
  pendingOpenPath = extractPdfPathFromArgv(process.argv);

  app.on('second-instance', (_event, commandLine) => {
    const externalPdf = extractPdfPathFromArgv(commandLine);
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
    if (externalPdf) {
      sendExternalPdfToWindow(externalPdf);
    }
  });

  app.on('open-file', (event, filePath) => {
    event.preventDefault();
    if (filePath && filePath.toLowerCase().endsWith('.pdf')) {
      sendExternalPdfToWindow(filePath);
    }
  });

  app.whenReady().then(() => {
    if (process.platform === 'win32') {
      app.setAppUserModelId('com.foliopdf.reader');
    }
    registerAppProtocol();
    registerIpcHandlers();
    createMainWindow();

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createMainWindow();
    });
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
  });
}
