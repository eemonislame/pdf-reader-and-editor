import React, {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { Eye, EyeOff, FileText, FileUp, Minimize } from 'lucide-react';
import {
  addHighlight,
  addStrokeAnnotation,
  AnnotationHistory,
  clampPageNumber,
  clampZoom,
  commitAnnotationState,
  computeAnchorScrollDelta,
  computeFitWidthZoom,
  computePinchWheelZoom,
  computeTouchPinchZoom,
  createAnnotationHistory,
  createStickyNote,
  EMPTY_ANNOTATIONS,
  makeAnnotationId,
  NoteTint,
  PdfAnnotationStore,
  PdfOriginalTextEdit,
  PdfShapeAnnotation,
  PdfStrokeAnnotation,
  PdfTextAnnotation,
  READING_THEMES,
  ReaderTool,
  ReadingTheme,
  removeHighlight,
  removeOriginalTextEdit,
  removeShapeAnnotation,
  removeStickyNote,
  removeStrokeAnnotation,
  removeTextAnnotation,
  resetAnnotationHistory,
  searchExtractedPages,
  ShapeKind,
  StickyNote,
  undoAnnotationHistory,
  updateShapeAnnotation,
  updateStickyNote,
  updateTextAnnotation,
  upsertOriginalTextEdit,
} from './pdf/pdfEngine';
import {
  exportAnnotatedPdf,
  FOLIO_ATTACHMENT_NAME,
  parseAttachedAnnotations,
} from './pdf/pdfExport';
import {
  deleteTabPdfBytes,
  loadWorkspaceState,
  saveTabPdfBytes,
  saveTabsMeta,
} from './pdf/pdfStorage';
import { PdfPageView } from './components/PdfPageView';
import {
  PdfOutlineItem,
  PdfTabSummary,
  ReaderOverlayChrome,
  SidebarSection,
} from './components/ReaderOverlayChrome';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

interface ZoomAnchor {
  pageNumber: number;
  relX: number;
  relY: number;
  clientX: number;
  clientY: number;
}

interface PdfTabItem {
  id: string;
  fileName: string;
  pdfBytes: Uint8Array;
  currentPage: number;
  zoom: number;
  annotationHistory: AnnotationHistory;
  fileHandle: FileSystemFileHandle | null;
  desktopFilePath: string | null;
  scrollTop: number;
}

function makeTabId(): string {
  return `tab_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

export default function App() {
  const [tabs, setTabs] = useState<PdfTabItem[]>([]);
  const [activeTabId, setActiveTabId] = useState<string | null>(null);
  const [pdfDoc, setPdfDoc] = useState<pdfjsLib.PDFDocumentProxy | null>(null);
  const [numPages, setNumPages] = useState<number>(0);
  const [showZoomHud, setShowZoomHud] = useState<boolean>(false);
  const [uiTheme, setUiTheme] = useState<ReadingTheme>('dark-ink');
  const [pdfTheme, setPdfTheme] = useState<ReadingTheme>('dark-ink');

  // Sidebars are visible on launch; top tab bar stays visible except in fullscreen presentation mode
  const [chromeVisible, setChromeVisible] = useState<boolean>(true);
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);
  const isDesktopWindow = Boolean(window.folioDesktop?.isElectron);
  const [isWindowMaximized, setIsWindowMaximized] = useState<boolean>(false);
  const [sidebarOpen, setSidebarOpen] = useState<boolean>(false);
  const [sidebarTab, setSidebarTab] = useState<SidebarSection>('pages');
  const [activeTool, setActiveTool] = useState<ReaderTool>('read');
  const [highlightColor, setHighlightColor] = useState<string>('#eab308');
  const [noteFontSize, setNoteFontSize] = useState<number>(12);
  const [textColor, setTextColor] = useState<string>('#111827');
  const [editTextFontSize, setEditTextFontSize] = useState<number | null>(null);
  const [activeShapeKind, setActiveShapeKind] = useState<ShapeKind>('rect');
  const [shapeStrokeColor, setShapeStrokeColor] = useState<string>('#ef4444');
  const [shapeFillColor, setShapeFillColor] = useState<string>('transparent');
  const [shapeStrokeWidth, setShapeStrokeWidth] = useState<number>(2.5);
  const [shapeOpacity, setShapeOpacity] = useState<number>(1);
  const [drawColor, setDrawColor] = useState<string>('#3b82f6');
  const [drawStrokeWidth, setDrawStrokeWidth] = useState<number>(2.5);
  const [drawOpacity, setDrawOpacity] = useState<number>(1);
  const [drawEraser, setDrawEraser] = useState<boolean>(false);
  const [activeNoteTint] = useState<NoteTint>('amber');

  const [outline, setOutline] = useState<PdfOutlineItem[]>([]);
  const [pagesText, setPagesText] = useState<Array<{ pageNumber: number; text: string }>>([]);
  const [searchOpen, setSearchOpen] = useState<boolean>(false);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [saveNotice, setSaveNotice] = useState<string | null>(null);
  const [isDraggingFile, setIsDraggingFile] = useState<boolean>(false);
  const [hydrated, setHydrated] = useState<boolean>(false);

  const viewportRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const pageElementsRef = useRef<Map<number, HTMLDivElement>>(new Map());
  const zoomRef = useRef<number>(1.15);
  const pinchTargetRef = useRef<{ zoom: number; clientX?: number; clientY?: number }>({
    zoom: 1.15,
  });
  const pinchRafRef = useRef<number | null>(null);
  const scrollRafRef = useRef<number | null>(null);
  const pendingAnchorRef = useRef<ZoomAnchor | null>(null);
  const pendingScrollTopRef = useRef<number | null>(null);
  const zoomHudTimerRef = useRef<number | null>(null);
  const touchPinchRef = useRef<{ startDist: number; startZoom: number } | null>(null);
  const activeTabIdRef = useRef<string | null>(null);
  const tabsRef = useRef<PdfTabItem[]>([]);

  activeTabIdRef.current = activeTabId;
  tabsRef.current = tabs;

  const activeTab = useMemo(
    () => (activeTabId ? tabs.find((t) => t.id === activeTabId) ?? null : null),
    [tabs, activeTabId]
  );

  const fileName = activeTab?.fileName ?? '';
  const pdfBytes = activeTab?.pdfBytes ?? null;
  const currentPage = activeTab?.currentPage ?? 1;
  const zoom = activeTab?.zoom ?? 1.15;
  const annotationHistory = activeTab?.annotationHistory ?? createAnnotationHistory(EMPTY_ANNOTATIONS);
  const annotations = annotationHistory.present;
  const canUndo = annotationHistory.past.length > 0;

  zoomRef.current = zoom;

  const updateActiveTab = useCallback((updater: (tab: PdfTabItem) => PdfTabItem) => {
    const id = activeTabIdRef.current;
    if (!id) return;
    setTabs((prev) => prev.map((t) => (t.id === id ? updater(t) : t)));
  }, []);

  const openPdfInNewTab = useCallback(
    (payload: {
      fileName: string;
      bytes: Uint8Array;
      fileHandle?: FileSystemFileHandle | null;
      desktopFilePath?: string | null;
    }) => {
      const existing =
        payload.desktopFilePath &&
        tabsRef.current.find((t) => t.desktopFilePath === payload.desktopFilePath);

      if (existing) {
        if (viewportRef.current && activeTabIdRef.current) {
          const outgoingId = activeTabIdRef.current;
          const outScroll = viewportRef.current.scrollTop;
          setTabs((prev) =>
            prev.map((t) => (t.id === outgoingId ? { ...t, scrollTop: outScroll } : t))
          );
        }
        pendingScrollTopRef.current = existing.scrollTop;
        setActiveTabId(existing.id);
        setActiveTool('read');
        return;
      }

      const outgoingId = activeTabIdRef.current;
      const outScroll = viewportRef.current?.scrollTop ?? 0;

      const newTab: PdfTabItem = {
        id: makeTabId(),
        fileName: payload.fileName,
        pdfBytes: payload.bytes,
        currentPage: 1,
        zoom: 1.15,
        annotationHistory: resetAnnotationHistory(EMPTY_ANNOTATIONS),
        fileHandle: payload.fileHandle ?? null,
        desktopFilePath: payload.desktopFilePath ?? null,
        scrollTop: 0,
      };

      setTabs((prev) => {
        const savedPrev = outgoingId
          ? prev.map((t) => (t.id === outgoingId ? { ...t, scrollTop: outScroll } : t))
          : prev;
        return [...savedPrev, newTab];
      });
      setActiveTabId(newTab.id);
      setActiveTool('read');
      setSearchQuery('');
      setSearchOpen(false);
      pendingScrollTopRef.current = 0;
      zoomRef.current = 1.15;
      pinchTargetRef.current.zoom = 1.15;
      void saveTabPdfBytes(newTab.id, newTab.pdfBytes);
    },
    []
  );

  const handleSelectTab = useCallback((nextId: string) => {
    if (nextId === activeTabIdRef.current) return;
    const outgoingId = activeTabIdRef.current;
    const outScroll = viewportRef.current?.scrollTop ?? 0;
    const nextTab = tabsRef.current.find((t) => t.id === nextId);
    if (!nextTab) return;

    if (outgoingId) {
      setTabs((prev) =>
        prev.map((t) => (t.id === outgoingId ? { ...t, scrollTop: outScroll } : t))
      );
    }
    pendingScrollTopRef.current = nextTab.scrollTop;
    zoomRef.current = nextTab.zoom;
    pinchTargetRef.current.zoom = nextTab.zoom;
    setActiveTabId(nextId);
    setActiveTool('read');
    setSearchQuery('');
    setSearchOpen(false);
  }, []);

  const handleCloseTab = useCallback((tabId: string) => {
    void deleteTabPdfBytes(tabId);
    setTabs((prev) => {
      const idx = prev.findIndex((t) => t.id === tabId);
      if (idx === -1) return prev;
      const nextList = prev.filter((t) => t.id !== tabId);

      if (activeTabIdRef.current === tabId) {
        const fallback = nextList[idx] ?? nextList[idx - 1] ?? null;
        setActiveTabId(fallback?.id ?? null);
        if (fallback) {
          pendingScrollTopRef.current = fallback.scrollTop;
          zoomRef.current = fallback.zoom;
          pinchTargetRef.current.zoom = fallback.zoom;
        } else {
          setPdfDoc(null);
          setNumPages(0);
          setOutline([]);
          setPagesText([]);
          setSearchOpen(false);
          setSearchQuery('');
          setSidebarOpen(false);
        }
      }
      return nextList;
    });
  }, []);

  // Load saved user-opened tabs on startup (never loads any default built-in PDF)
  useEffect(() => {
    let cancelled = false;
    const init = async () => {
      const saved = await loadWorkspaceState();
      if (cancelled) return;
      setUiTheme(saved.uiTheme || 'dark-ink');
      setPdfTheme(saved.pdfTheme || 'dark-ink');

      const restoredTabs: PdfTabItem[] = saved.tabs.map((t) => ({
        id: t.id,
        fileName: t.fileName,
        pdfBytes: t.pdfBytes,
        currentPage: t.currentPage || 1,
        zoom: clampZoom(t.zoom || 1.15),
        annotationHistory: resetAnnotationHistory({
          notes: t.annotations?.notes ?? [],
          highlights: t.annotations?.highlights ?? [],
          textEdits: t.annotations?.textEdits ?? [],
          originalTextEdits: t.annotations?.originalTextEdits ?? [],
          shapes: t.annotations?.shapes ?? [],
          strokes: t.annotations?.strokes ?? [],
        }),
        fileHandle: null,
        desktopFilePath: null,
        scrollTop: 0,
      }));

      // Check if Windows launched Folio by double-clicking a .pdf file
      if (window.folioDesktop?.isElectron) {
        try {
          const external = await window.folioDesktop.getInitialFile();
          if (!cancelled && external?.bytes) {
            const extTab: PdfTabItem = {
              id: makeTabId(),
              fileName: external.fileName,
              pdfBytes: new Uint8Array(external.bytes),
              currentPage: 1,
              zoom: 1.15,
              annotationHistory: resetAnnotationHistory(EMPTY_ANNOTATIONS),
              fileHandle: null,
              desktopFilePath: external.filePath,
              scrollTop: 0,
            };
            const merged = [...restoredTabs, extTab];
            setTabs(merged);
            setActiveTabId(extTab.id);
            void saveTabPdfBytes(extTab.id, extTab.pdfBytes);
            setHydrated(true);
            return;
          }
        } catch {
          // Ignore unreadable initial arg
        }
      }

      if (restoredTabs.length > 0) {
        const active =
          (saved.activeTabId && restoredTabs.find((t) => t.id === saved.activeTabId)) ||
          restoredTabs[0];
        setTabs(restoredTabs);
        setActiveTabId(active.id);
        zoomRef.current = active.zoom;
        pinchTargetRef.current.zoom = active.zoom;
      }
      setHydrated(true);
    };
    void init();
    return () => {
      cancelled = true;
    };
  }, []);

  // Sync Electron frameless window maximize/fullscreen state and browser Fullscreen API state
  useEffect(() => {
    const cleanups: Array<() => void> = [];

    if (window.folioDesktop?.isElectron) {
      if (typeof window.folioDesktop.isWindowMaximized === 'function') {
        void window.folioDesktop.isWindowMaximized().then((m) => setIsWindowMaximized(Boolean(m)));
      }
      if (typeof window.folioDesktop.onMaximizedChange === 'function') {
        cleanups.push(window.folioDesktop.onMaximizedChange((m) => setIsWindowMaximized(Boolean(m))));
      }
      if (typeof window.folioDesktop.isFullscreen === 'function') {
        void window.folioDesktop.isFullscreen().then((f) => setIsFullscreen(Boolean(f)));
      }
      if (typeof window.folioDesktop.onFullscreenChange === 'function') {
        cleanups.push(window.folioDesktop.onFullscreenChange((f) => setIsFullscreen(Boolean(f))));
      }
    }

    const onBrowserFullscreenChange = () => {
      if (!window.folioDesktop?.isElectron) {
        setIsFullscreen(Boolean(document.fullscreenElement));
      }
    };
    document.addEventListener('fullscreenchange', onBrowserFullscreenChange);
    cleanups.push(() => document.removeEventListener('fullscreenchange', onBrowserFullscreenChange));

    return () => {
      for (const fn of cleanups) fn();
    };
  }, []);

  const setPresentationFullscreen = useCallback(async (enable: boolean) => {
    setSearchOpen(false);
    if (window.folioDesktop?.isElectron && typeof window.folioDesktop.setFullscreen === 'function') {
      try {
        const result = await window.folioDesktop.setFullscreen(enable);
        setIsFullscreen(Boolean(result));
      } catch {
        setIsFullscreen(enable);
      }
      return;
    }

    try {
      if (enable) {
        if (!document.fullscreenElement && document.documentElement.requestFullscreen) {
          await document.documentElement.requestFullscreen();
        }
        setIsFullscreen(true);
      } else {
        if (document.fullscreenElement && document.exitFullscreen) {
          await document.exitFullscreen();
        }
        setIsFullscreen(false);
      }
    } catch {
      // Fallback presentation mode even if browser iframe blocks Fullscreen API
      setIsFullscreen(enable);
    }
  }, []);

  const handleToggleFullscreen = useCallback(() => {
    void setPresentationFullscreen(!isFullscreen);
  }, [isFullscreen, setPresentationFullscreen]);

  const handleWindowMinimize = useCallback(() => {
    void window.folioDesktop?.minimizeWindow?.();
  }, []);

  const handleWindowToggleMaximize = useCallback(() => {
    if (!window.folioDesktop?.toggleMaximizeWindow) return;
    void window.folioDesktop.toggleMaximizeWindow().then((m) => setIsWindowMaximized(Boolean(m)));
  }, []);

  const handleWindowClose = useCallback(() => {
    void window.folioDesktop?.closeWindow?.();
  }, []);

  // Load PDFDocumentProxy whenever active tab or its bytes change
  const activeTabBytes = activeTab?.pdfBytes ?? null;
  const activeTabKey = activeTab?.id ?? null;

  useEffect(() => {
    if (!activeTabBytes || !activeTabKey) {
      setPdfDoc(null);
      setNumPages(0);
      setOutline([]);
      setPagesText([]);
      return;
    }
    let cancelled = false;
    let loadingTask: pdfjsLib.PDFDocumentLoadingTask | null = null;
    let activeProxy: pdfjsLib.PDFDocumentProxy | null = null;

    const loadPdf = async () => {
      const copy = new Uint8Array(activeTabBytes);
      loadingTask = pdfjsLib.getDocument({ data: copy });
      const proxy = await loadingTask.promise;
      if (cancelled) {
        await loadingTask?.destroy();
        return;
      }
      activeProxy = proxy;

      // Restore attached Folio annotations if embedded inside the PDF
      try {
        const attachments = await proxy.getAttachments();
        const folioAttachment =
          attachments instanceof Map
            ? attachments.get(FOLIO_ATTACHMENT_NAME)
            : (attachments as Record<string, { content?: Uint8Array | null }> | null)?.[
                FOLIO_ATTACHMENT_NAME
              ];
        let rawContent = folioAttachment?.content ?? null;
        if (!rawContent && folioAttachment) {
          rawContent = await proxy.getAttachmentContent(FOLIO_ATTACHMENT_NAME);
        }
        if (!cancelled && rawContent) {
          const restored = parseAttachedAnnotations(rawContent);
          if (restored) {
            setTabs((prev) =>
              prev.map((t) =>
                t.id === activeTabKey
                  ? { ...t, annotationHistory: resetAnnotationHistory(restored) }
                  : t
              )
            );
          }
        }
      } catch {
        // Ignore missing attachments
      }

      if (cancelled) return;
      pageElementsRef.current.clear();
      setPdfDoc(proxy);
      setNumPages(proxy.numPages);
      setTabs((prev) =>
        prev.map((t) =>
          t.id === activeTabKey
            ? { ...t, currentPage: clampPageNumber(t.currentPage, proxy.numPages) }
            : t
        )
      );

      // Restore scroll offset when switching tabs
      if (pendingScrollTopRef.current !== null && viewportRef.current) {
        const nextTop = pendingScrollTopRef.current;
        pendingScrollTopRef.current = null;
        window.requestAnimationFrame(() => {
          if (viewportRef.current) viewportRef.current.scrollTop = nextTop;
        });
      }

      // Extract outline
      try {
        const rawOutline = await proxy.getOutline();
        if (!cancelled && rawOutline) {
          const items: PdfOutlineItem[] = [];
          for (const entry of rawOutline) {
            let pageNum: number | null = null;
            if (typeof entry.dest === 'string') {
              const dest = await proxy.getDestination(entry.dest);
              if (dest && dest[0]) {
                pageNum = (await proxy.getPageIndex(dest[0])) + 1;
              }
            } else if (Array.isArray(entry.dest) && entry.dest[0]) {
              pageNum = (await proxy.getPageIndex(entry.dest[0])) + 1;
            }
            items.push({ title: entry.title, pageNumber: pageNum });
          }
          setOutline(items);
        } else if (!cancelled) {
          setOutline([]);
        }
      } catch {
        if (!cancelled) setOutline([]);
      }

      // Extract text for instant search
      try {
        const extracted: Array<{ pageNumber: number; text: string }> = [];
        for (let i = 1; i <= proxy.numPages; i++) {
          if (cancelled) return;
          const pg = await proxy.getPage(i);
          const content = await pg.getTextContent();
          const str = content.items
            .map((item) => ('str' in item ? item.str : ''))
            .join(' ');
          extracted.push({ pageNumber: i, text: str });
        }
        if (!cancelled) setPagesText(extracted);
      } catch {
        // Ignore text extraction failure
      }
    };

    void loadPdf();

    return () => {
      cancelled = true;
      void loadingTask?.destroy();
      if (activeProxy) {
        void activeProxy.cleanup();
      }
    };
  }, [activeTabKey, activeTabBytes]);

  // Persist tiny tab metadata separately so zooming/scrolling never rewrites multi-MB PDF bytes
  useEffect(() => {
    if (!hydrated) return;
    const timer = window.setTimeout(() => {
      void saveTabsMeta({
        activeTabId,
        uiTheme,
        pdfTheme,
        tabs: tabs.map((t) => ({
          id: t.id,
          fileName: t.fileName,
          currentPage: t.currentPage,
          zoom: t.zoom,
          annotations: t.annotationHistory.present,
        })),
      });
    }, 650);
    return () => window.clearTimeout(timer);
  }, [hydrated, activeTabId, uiTheme, pdfTheme, tabs]);

  useEffect(() => {
    return () => {
      if (scrollRafRef.current !== null) {
        window.cancelAnimationFrame(scrollRafRef.current);
      }
    };
  }, []);

  const registerPageElement = useCallback(
    (pageNumber: number, el: HTMLDivElement | null) => {
      if (el) pageElementsRef.current.set(pageNumber, el);
      else pageElementsRef.current.delete(pageNumber);
    },
    []
  );

  const jumpToPage = useCallback(
    (target: number) => {
      if (!activeTabIdRef.current || numPages <= 0) return;
      const clamped = clampPageNumber(target, numPages);
      updateActiveTab((t) => ({ ...t, currentPage: clamped }));
      const el = pageElementsRef.current.get(clamped);
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    },
    [numPages, updateActiveTab]
  );

  // Throttle scroll tracking with requestAnimationFrame so scrolling never stalls on layout reads
  const handleScroll = useCallback(() => {
    if (scrollRafRef.current !== null) return;
    scrollRafRef.current = window.requestAnimationFrame(() => {
      scrollRafRef.current = null;
      const vp = viewportRef.current;
      const tabId = activeTabIdRef.current;
      if (!vp || !tabId) return;
      const active = tabsRef.current.find((t) => t.id === tabId);
      if (!active) return;

      const midY = vp.getBoundingClientRect().top + vp.clientHeight * 0.38;
      let closestPage = active.currentPage;
      let bestDist = Infinity;

      for (const [pgNum, el] of pageElementsRef.current.entries()) {
        const r = el.getBoundingClientRect();
        const dist = Math.abs(r.top + r.height * 0.3 - midY);
        if (dist < bestDist) {
          bestDist = dist;
          closestPage = pgNum;
        }
      }

      if (closestPage !== active.currentPage) {
        setTabs((prev) =>
          prev.map((t) => (t.id === tabId ? { ...t, currentPage: closestPage } : t))
        );
      }
    });
  }, []);

  const handleOpenPdfFile = useCallback(
    async (file: File, handle: FileSystemFileHandle | null = null) => {
      if (!file.name.toLowerCase().endsWith('.pdf') && file.type !== 'application/pdf') {
        return;
      }
      const buf = await file.arrayBuffer();
      openPdfInNewTab({
        fileName: file.name,
        bytes: new Uint8Array(buf),
        fileHandle: handle,
        desktopFilePath: null,
      });
    },
    [openPdfInNewTab]
  );

  // Listen for PDFs opened from Windows Explorer while Folio is already running
  useEffect(() => {
    if (!window.folioDesktop?.isElectron) return;
    return window.folioDesktop.onOpenExternalFile((payload) => {
      if (!payload?.bytes) return;
      openPdfInNewTab({
        fileName: payload.fileName,
        bytes: new Uint8Array(payload.bytes),
        desktopFilePath: payload.filePath,
      });
    });
  }, [openPdfInNewTab]);

  const triggerOpenFilePicker = useCallback(async () => {
    if (window.folioDesktop?.isElectron) {
      const selected = await window.folioDesktop.openPdfDialog();
      if (selected?.bytes) {
        openPdfInNewTab({
          fileName: selected.fileName,
          bytes: new Uint8Array(selected.bytes),
          desktopFilePath: selected.filePath,
        });
      }
      return;
    }

    const win = window as unknown as {
      showOpenFilePicker?: (opts?: unknown) => Promise<FileSystemFileHandle[]>;
    };
    if (typeof win.showOpenFilePicker === 'function') {
      try {
        const handles = await win.showOpenFilePicker({
          multiple: true,
          types: [
            {
              description: 'PDF Documents',
              accept: { 'application/pdf': ['.pdf'] },
            },
          ],
        });
        for (const handle of handles) {
          const file = await handle.getFile();
          await handleOpenPdfFile(file, handle);
        }
        return;
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return;
      }
    }
    fileInputRef.current?.click();
  }, [handleOpenPdfFile, openPdfInNewTab]);

  const showSavedToast = useCallback((msg: string) => {
    setSaveNotice(msg);
    window.setTimeout(() => {
      setSaveNotice((prev) => (prev === msg ? null : prev));
    }, 2600);
  }, []);

  const handleExportPdf = useCallback(async () => {
    const tabId = activeTabIdRef.current;
    const current = tabId ? tabsRef.current.find((t) => t.id === tabId) : null;
    if (!current) return;

    const exported = await exportAnnotatedPdf(current.pdfBytes, current.annotationHistory.present);
    const updatedBytes = new Uint8Array(exported);
    setTabs((prev) => prev.map((t) => (t.id === current.id ? { ...t, pdfBytes: updatedBytes } : t)));
    void saveTabPdfBytes(current.id, updatedBytes);

    // Native Windows desktop direct in-place save (zero download prompt)
    if (window.folioDesktop?.isElectron) {
      const result = await window.folioDesktop.savePdfFile({
        filePath: current.desktopFilePath,
        fileName: current.fileName,
        bytes: updatedBytes,
      });
      if (result.saved) {
        setTabs((prev) =>
          prev.map((t) =>
            t.id === current.id
              ? {
                  ...t,
                  desktopFilePath: result.filePath ?? t.desktopFilePath,
                  fileName: result.fileName ?? t.fileName,
                }
              : t
          )
        );
        showSavedToast(`Saved changes into ${result.fileName || current.fileName}`);
      }
      return;
    }

    // Rewrite the original .pdf file in place if we hold a FileSystemFileHandle
    const handle = current.fileHandle;
    if (handle && typeof handle.createWritable === 'function') {
      try {
        const writable = await handle.createWritable();
        await writable.write(updatedBytes);
        await writable.close();
        showSavedToast(`Saved changes into ${current.fileName}`);
        return;
      } catch {
        // Fall through to standard download with exact original filename
      }
    }

    const blob = new Blob([updatedBytes], { type: 'application/pdf' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = current.fileName.toLowerCase().endsWith('.pdf')
      ? current.fileName
      : `${current.fileName}.pdf`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    showSavedToast(`Saved ${a.download}`);
  }, [showSavedToast]);

  const revealZoomHudBriefly = useCallback(() => {
    setShowZoomHud(true);
    if (zoomHudTimerRef.current) window.clearTimeout(zoomHudTimerRef.current);
    zoomHudTimerRef.current = window.setTimeout(() => {
      setShowZoomHud(false);
    }, 1150);
  }, []);

  // Capture exact normalized (relX, relY) on the PDF page under the focal point before changing zoom
  const captureZoomAnchor = useCallback((focalClientX?: number, focalClientY?: number) => {
    if (pendingAnchorRef.current) return;
    const vp = viewportRef.current;
    if (!vp) return;

    const vpRect = vp.getBoundingClientRect();
    const clientX =
      typeof focalClientX === 'number' ? focalClientX : vpRect.left + vp.clientWidth / 2;
    const clientY =
      typeof focalClientY === 'number' ? focalClientY : vpRect.top + vp.clientHeight / 2;

    let bestPage: { pageNumber: number; rect: DOMRect; dist: number } | null = null;
    for (const [pageNumber, el] of pageElementsRef.current.entries()) {
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) continue;
      const dist =
        clientY < rect.top
          ? rect.top - clientY
          : clientY > rect.bottom
          ? clientY - rect.bottom
          : 0;
      if (!bestPage || dist < bestPage.dist) {
        bestPage = { pageNumber, rect, dist };
      }
    }

    if (!bestPage) return;
    const { pageNumber, rect } = bestPage;
    pendingAnchorRef.current = {
      pageNumber,
      relX: (clientX - rect.left) / rect.width,
      relY: (clientY - rect.top) / rect.height,
      clientX,
      clientY,
    };
  }, []);

  // Synchronously restore exact focal scroll offset after zoom layout updates, before browser paint
  useLayoutEffect(() => {
    const anchor = pendingAnchorRef.current;
    pendingAnchorRef.current = null;
    const vp = viewportRef.current;
    if (!anchor || !vp) return;

    const pageEl = pageElementsRef.current.get(anchor.pageNumber);
    if (!pageEl) return;

    const rect = pageEl.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    const { deltaX, deltaY } = computeAnchorScrollDelta({
      pageRect: { left: rect.left, top: rect.top, width: rect.width, height: rect.height },
      relX: anchor.relX,
      relY: anchor.relY,
      targetClientX: anchor.clientX,
      targetClientY: anchor.clientY,
    });

    vp.scrollTop = Math.max(0, vp.scrollTop + deltaY);
    if (vp.scrollWidth > vp.clientWidth + 1 || vp.scrollLeft > 0) {
      vp.scrollLeft = Math.max(0, vp.scrollLeft + deltaX);
    }
  }, [zoom]);

  const applyZoomImmediate = useCallback(
    (targetZoom: number, focalClientX?: number, focalClientY?: number) => {
      if (!activeTabIdRef.current) return;
      if (pinchRafRef.current !== null) {
        window.cancelAnimationFrame(pinchRafRef.current);
        pinchRafRef.current = null;
      }
      const clamped = clampZoom(targetZoom);
      pinchTargetRef.current = { zoom: clamped, clientX: focalClientX, clientY: focalClientY };
      revealZoomHudBriefly();
      if (clamped === zoomRef.current) return;
      captureZoomAnchor(focalClientX, focalClientY);
      zoomRef.current = clamped;
      updateActiveTab((t) => ({ ...t, zoom: clamped }));
    },
    [captureZoomAnchor, revealZoomHudBriefly, updateActiveTab]
  );

  const applyPinchZoom = useCallback(
    (nextZoom: number, focalClientX?: number, focalClientY?: number) => {
      if (!activeTabIdRef.current) return;
      const clamped = clampZoom(nextZoom);
      pinchTargetRef.current = { zoom: clamped, clientX: focalClientX, clientY: focalClientY };
      revealZoomHudBriefly();

      if (pinchRafRef.current !== null) return;
      pinchRafRef.current = window.requestAnimationFrame(() => {
        pinchRafRef.current = null;
        const target = pinchTargetRef.current;
        if (target.zoom === zoomRef.current) return;
        captureZoomAnchor(target.clientX, target.clientY);
        zoomRef.current = target.zoom;
        updateActiveTab((t) => ({ ...t, zoom: target.zoom }));
      });
    },
    [captureZoomAnchor, revealZoomHudBriefly, updateActiveTab]
  );

  const handleFitWidth = useCallback(async () => {
    if (!pdfDoc || !viewportRef.current) return;
    const page = await pdfDoc.getPage(currentPage);
    const base = page.getViewport({ scale: 1 });
    const next = computeFitWidthZoom(viewportRef.current.clientWidth, base.width, 64);
    applyZoomImmediate(next);
  }, [pdfDoc, currentPage, applyZoomImmediate]);

  const handleUndo = useCallback(() => {
    updateActiveTab((t) => ({
      ...t,
      annotationHistory: undoAnnotationHistory(t.annotationHistory),
    }));
  }, [updateActiveTab]);

  const beginNoteMutation = useCallback(() => {
    updateActiveTab((t) => ({
      ...t,
      annotationHistory: {
        past: [...t.annotationHistory.past.slice(-59), t.annotationHistory.present],
        present: t.annotationHistory.present,
      },
    }));
  }, [updateActiveTab]);

  const updateAnnotations = useCallback(
    (updater: (current: PdfAnnotationStore) => PdfAnnotationStore, recordUndo = true) => {
      updateActiveTab((t) => ({
        ...t,
        annotationHistory: commitAnnotationState(t.annotationHistory, updater, recordUndo),
      }));
    },
    [updateActiveTab]
  );

  // Stable per-page callbacks so memoized PdfPageView skips unnecessary re-renders on zoom & scroll
  const handleAddNote = useCallback(
    (pg: number, xPct: number, yPct: number) => {
      const created = createStickyNote({
        pageNumber: pg,
        xPct,
        yPct,
        tint: activeNoteTint,
        fontSize: noteFontSize,
      });
      updateAnnotations((s) => ({ ...s, notes: [...s.notes, created] }));
    },
    [activeNoteTint, noteFontSize, updateAnnotations]
  );

  const handleUpdateNote = useCallback(
    (noteId: string, patch: Partial<StickyNote>, recordUndo = false) =>
      updateAnnotations((s) => updateStickyNote(s, noteId, patch), recordUndo),
    [updateAnnotations]
  );

  const handleRemoveNote = useCallback(
    (noteId: string) => updateAnnotations((s) => removeStickyNote(s, noteId)),
    [updateAnnotations]
  );

  const handleAddHighlight = useCallback(
    (
      pg: number,
      rects: Array<{ xPct: number; yPct: number; wPct: number; hPct: number }>,
      quote?: string
    ) =>
      updateAnnotations((s) =>
        addHighlight(s, { pageNumber: pg, rects, color: highlightColor, quote })
      ),
    [highlightColor, updateAnnotations]
  );

  const handleRemoveHighlight = useCallback(
    (id: string) => updateAnnotations((s) => removeHighlight(s, id)),
    [updateAnnotations]
  );

  const handleAddTextEdit = useCallback(
    (pg: number, xPct: number, yPct: number, text: string): PdfTextAnnotation => {
      const created: PdfTextAnnotation = {
        id: makeAnnotationId('txt'),
        pageNumber: pg,
        xPct,
        yPct,
        text,
        fontSize: 14,
        color: textColor,
        rotation: 0,
      };
      updateAnnotations((s) => ({ ...s, textEdits: [...s.textEdits, created] }));
      return created;
    },
    [textColor, updateAnnotations]
  );

  const handleUpdateTextEdit = useCallback(
    (
      textId: string,
      patch: Partial<Omit<PdfTextAnnotation, 'id' | 'pageNumber'>>,
      recordUndo = false
    ) => updateAnnotations((s) => updateTextAnnotation(s, textId, patch), recordUndo),
    [updateAnnotations]
  );

  const handleRemoveTextEdit = useCallback(
    (id: string) => updateAnnotations((s) => removeTextAnnotation(s, id)),
    [updateAnnotations]
  );

  const handleUpsertOriginalTextEdit = useCallback(
    (edit: Omit<PdfOriginalTextEdit, 'id'>) =>
      updateAnnotations((s) => upsertOriginalTextEdit(s, edit)),
    [updateAnnotations]
  );

  const handleRemoveOriginalTextEdit = useCallback(
    (id: string) => updateAnnotations((s) => removeOriginalTextEdit(s, id)),
    [updateAnnotations]
  );

  const handleAddShape = useCallback(
    (entry: Omit<PdfShapeAnnotation, 'id'>): PdfShapeAnnotation => {
      const created: PdfShapeAnnotation = { ...entry, id: makeAnnotationId('shp') };
      updateAnnotations((s) => ({ ...s, shapes: [...(s.shapes ?? []), created] }));
      return created;
    },
    [updateAnnotations]
  );

  const handleUpdateShape = useCallback(
    (
      shapeId: string,
      patch: Partial<Omit<PdfShapeAnnotation, 'id' | 'pageNumber'>>,
      recordUndo = false
    ) => updateAnnotations((s) => updateShapeAnnotation(s, shapeId, patch), recordUndo),
    [updateAnnotations]
  );

  const handleRemoveShape = useCallback(
    (id: string) => updateAnnotations((s) => removeShapeAnnotation(s, id)),
    [updateAnnotations]
  );

  const handleAddStroke = useCallback(
    (entry: Omit<PdfStrokeAnnotation, 'id'>) =>
      updateAnnotations((s) => addStrokeAnnotation(s, entry)),
    [updateAnnotations]
  );

  const handleRemoveStroke = useCallback(
    (id: string) => updateAnnotations((s) => removeStrokeAnnotation(s, id)),
    [updateAnnotations]
  );

  const handleToggleSidebar = useCallback(() => setSidebarOpen((s) => !s), []);
  const handleToggleSearch = useCallback(() => setSearchOpen((o) => !o), []);
  const handleZoomImmediateCb = useCallback((z: number) => applyZoomImmediate(z), [applyZoomImmediate]);
  const handleFitWidthCb = useCallback(() => void handleFitWidth(), [handleFitWidth]);
  const handleOpenPickerCb = useCallback(() => void triggerOpenFilePicker(), [triggerOpenFilePicker]);
  const handleExportPdfCb = useCallback(() => void handleExportPdf(), [handleExportPdf]);

  // Pre-group annotations by pageNumber once per annotation change instead of filtering per page every render
  const emptyListRef = useRef<never[]>([]);
  const groupedAnnotations = useMemo(() => {
    const group = <T extends { pageNumber: number }>(items: T[]) => {
      const map = new Map<number, T[]>();
      for (const item of items) {
        const list = map.get(item.pageNumber);
        if (list) list.push(item);
        else map.set(item.pageNumber, [item]);
      }
      return map;
    };
    return {
      notes: group(annotations.notes),
      highlights: group(annotations.highlights),
      textEdits: group(annotations.textEdits),
      originalTextEdits: group(annotations.originalTextEdits),
      shapes: group(annotations.shapes ?? []),
      strokes: group(annotations.strokes ?? []),
    };
  }, [annotations]);

  const tabSummaries = useMemo<PdfTabSummary[]>(
    () => tabs.map((t) => ({ id: t.id, fileName: t.fileName })),
    [tabs]
  );

  // Block whole-app browser zoom on trackpad pinch (Ctrl+Wheel) & touch pinch, zooming ONLY the PDF
  useEffect(() => {
    const onWheel = (e: WheelEvent) => {
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
        const next = computePinchWheelZoom(pinchTargetRef.current.zoom, e.deltaY);
        applyPinchZoom(next, e.clientX, e.clientY);
      }
    };

    const onGesture = (e: Event) => {
      e.preventDefault();
    };

    window.addEventListener('wheel', onWheel, { passive: false });
    window.addEventListener('gesturestart', onGesture, { passive: false });
    window.addEventListener('gesturechange', onGesture, { passive: false });
    return () => {
      window.removeEventListener('wheel', onWheel);
      window.removeEventListener('gesturestart', onGesture);
      window.removeEventListener('gesturechange', onGesture);
    };
  }, [applyPinchZoom]);

  useEffect(() => {
    const vp = viewportRef.current;
    if (!vp) return;

    const getTouchDist = (t1: Touch, t2: Touch) =>
      Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY);

    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length === 2) {
        e.preventDefault();
        touchPinchRef.current = {
          startDist: getTouchDist(e.touches[0], e.touches[1]),
          startZoom: pinchTargetRef.current.zoom,
        };
      }
    };

    const onTouchMove = (e: TouchEvent) => {
      if (e.touches.length === 2 && touchPinchRef.current) {
        e.preventDefault();
        const dist = getTouchDist(e.touches[0], e.touches[1]);
        const midX = (e.touches[0].clientX + e.touches[1].clientX) / 2;
        const midY = (e.touches[0].clientY + e.touches[1].clientY) / 2;
        const next = computeTouchPinchZoom(
          touchPinchRef.current.startZoom,
          touchPinchRef.current.startDist,
          dist
        );
        applyPinchZoom(next, midX, midY);
      }
    };

    const onTouchEnd = (e: TouchEvent) => {
      if (e.touches.length < 2) {
        touchPinchRef.current = null;
      }
    };

    vp.addEventListener('touchstart', onTouchStart, { passive: false });
    vp.addEventListener('touchmove', onTouchMove, { passive: false });
    vp.addEventListener('touchend', onTouchEnd);
    vp.addEventListener('touchcancel', onTouchEnd);
    return () => {
      vp.removeEventListener('touchstart', onTouchStart);
      vp.removeEventListener('touchmove', onTouchMove);
      vp.removeEventListener('touchend', onTouchEnd);
      vp.removeEventListener('touchcancel', onTouchEnd);
    };
  }, [applyPinchZoom]);

  // Global keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const targetEl = e.target as HTMLElement | null;
      const tag = targetEl?.tagName?.toLowerCase();
      const inInput = tag === 'input' || tag === 'textarea' || tag === 'select';
      const mod = e.ctrlKey || e.metaKey;

      if (e.key === 'Escape') {
        if (searchOpen) {
          setSearchOpen(false);
          return;
        }
        if (isFullscreen) {
          void setPresentationFullscreen(false);
          return;
        }
        if (activeTool !== 'read') {
          setActiveTool('read');
          return;
        }
        setChromeVisible(false);
        return;
      }

      if (mod && !e.shiftKey && e.key.toLowerCase() === 'z') {
        const isEmptyTextarea =
          tag === 'textarea' && (targetEl as HTMLTextAreaElement).value.length === 0;
        if (!inInput || isEmptyTextarea) {
          e.preventDefault();
          handleUndo();
          return;
        }
      }

      if (mod && (e.key === '=' || e.key === '+')) {
        e.preventDefault();
        applyZoomImmediate(zoomRef.current + 0.15);
        return;
      }
      if (mod && e.key === '-') {
        e.preventDefault();
        applyZoomImmediate(zoomRef.current - 0.15);
        return;
      }
      if (mod && e.key === '0') {
        e.preventDefault();
        applyZoomImmediate(1.0);
        return;
      }

      if (mod && e.key.toLowerCase() === 'f') {
        e.preventDefault();
        setChromeVisible(true);
        setSearchOpen(true);
        return;
      }
      if (mod && e.key.toLowerCase() === 'o') {
        e.preventDefault();
        void triggerOpenFilePicker();
        return;
      }
      if (mod && e.key.toLowerCase() === 's') {
        e.preventDefault();
        void handleExportPdf();
        return;
      }

      if (inInput) return;

      if (e.key === 'ArrowRight' || e.key === 'PageDown') {
        e.preventDefault();
        jumpToPage(currentPage + 1);
      } else if (e.key === 'ArrowLeft' || e.key === 'PageUp') {
        e.preventDefault();
        jumpToPage(currentPage - 1);
      } else if (e.key === '=' || e.key === '+') {
        applyZoomImmediate(zoomRef.current + 0.15);
      } else if (e.key === '-') {
        applyZoomImmediate(zoomRef.current - 0.15);
      } else if (e.key === '0') {
        applyZoomImmediate(1.0);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    searchOpen,
    isFullscreen,
    setPresentationFullscreen,
    activeTool,
    currentPage,
    jumpToPage,
    triggerOpenFilePicker,
    handleExportPdf,
    handleUndo,
    applyZoomImmediate,
  ]);

  const searchHits = useMemo(
    () => searchExtractedPages(pagesText, searchQuery),
    [pagesText, searchQuery]
  );

  // Tap-to-clear-selection on blank reading surface (controls only toggle via the dedicated button)
  const handleViewportPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    const sel = window.getSelection();
    const hadSel = !!sel && !sel.isCollapsed && sel.toString().trim().length > 0;
    if (hadSel) {
      const target = e.target as HTMLElement | null;
      const onSpan = !!target?.closest(
        '.folio-text-layer span, [data-selectable-text="true"], [data-testid^="original-text-replacement-"]'
      );
      const onInteractive = !!target?.closest(
        'input, textarea, button, [data-testid^="added-text-"], [data-testid^="sticky-note-"], [data-testid="text-adjust-bar"], [data-testid="shape-adjust-bar"]'
      );
      if (!onSpan && !onInteractive) {
        sel?.removeAllRanges();
      }
    }
  };

  const activePalette = READING_THEMES[uiTheme];
  const shellThemeStyle = {
    backgroundColor: activePalette.backdropBg,
    backgroundImage: activePalette.backdropGlow,
    '--glass-surface-top': activePalette.glassSurfaceTop,
    '--glass-surface-bottom': activePalette.glassSurfaceBottom,
    '--glass-menu-bg': activePalette.glassMenuBg,
    '--glass-pill-top': activePalette.glassPillTop,
    '--glass-pill-bottom': activePalette.glassPillBottom,
    '--glass-border': activePalette.glassBorder,
    '--glass-specular': activePalette.glassSpecular,
    '--glass-shadow': activePalette.glassShadow,
    '--glass-text': activePalette.glassText,
    '--glass-muted': activePalette.glassMuted,
    '--glass-control-bg': activePalette.glassControlBg,
    '--glass-control-hover': activePalette.glassControlHover,
    '--glass-input-bg': activePalette.glassInputBg,
    '--glass-accent-bg': activePalette.glassAccentBg,
    '--glass-accent-text': activePalette.glassAccentText,
    '--glass-accent-shadow': activePalette.glassAccentShadow,
    '--glass-active-tab-bg': activePalette.glassActiveTabBg,
  } as React.CSSProperties;

  const tabBarVisible = !isFullscreen;
  const sideBarsVisible = chromeVisible && !isFullscreen;

  return (
    <div
      data-testid="pdf-reader-shell"
      data-chrome-visible={sideBarsVisible ? 'true' : 'false'}
      data-tabbar-visible={tabBarVisible ? 'true' : 'false'}
      data-fullscreen={isFullscreen ? 'true' : 'false'}
      data-theme={uiTheme}
      data-ui-theme={uiTheme}
      data-pdf-theme={pdfTheme}
      onDragOver={(e) => {
        e.preventDefault();
        setIsDraggingFile(true);
      }}
      onDragLeave={() => setIsDraggingFile(false)}
      onDrop={(e) => {
        e.preventDefault();
        setIsDraggingFile(false);
        const files = Array.from(e.dataTransfer.files || []);
        void (async () => {
          for (const f of files) {
            await handleOpenPdfFile(f);
          }
        })();
      }}
      className="relative h-screen w-screen overflow-hidden transition-colors duration-200"
      style={shellThemeStyle}
    >
      {/* Hidden Multi-PDF File Picker */}
      <input
        ref={fileInputRef}
        type="file"
        accept="application/pdf,.pdf"
        multiple
        className="hidden"
        onChange={(e) => {
          const files = Array.from(e.target.files || []);
          void (async () => {
            for (const f of files) {
              await handleOpenPdfFile(f);
            }
          })();
          e.target.value = '';
        }}
      />

      {/* Window-Aligned Chrome Tab Bar, Left Vertical Edit Rail, Right Vertical Control Rail & Left Sidebar */}
      <ReaderOverlayChrome
        visible={sideBarsVisible}
        tabBarVisible={tabBarVisible}
        isFullscreen={isFullscreen}
        onToggleFullscreen={handleToggleFullscreen}
        isDesktopWindow={isDesktopWindow}
        isWindowMaximized={isWindowMaximized}
        onWindowMinimize={handleWindowMinimize}
        onWindowToggleMaximize={handleWindowToggleMaximize}
        onWindowClose={handleWindowClose}
        sidebarOpen={sidebarOpen}
        onToggleSidebar={handleToggleSidebar}
        sidebarTab={sidebarTab}
        onChangeSidebarTab={setSidebarTab}
        pdfDoc={pdfDoc}
        fileName={fileName}
        tabs={tabSummaries}
        activeTabId={activeTabId}
        onSelectTab={handleSelectTab}
        onCloseTab={handleCloseTab}
        onNewTab={handleOpenPickerCb}
        currentPage={currentPage}
        numPages={numPages}
        zoom={zoom}
        uiTheme={uiTheme}
        pdfTheme={pdfTheme}
        activeTool={activeTool}
        highlightColor={highlightColor}
        onChangeHighlightColor={setHighlightColor}
        noteFontSize={noteFontSize}
        onChangeNoteFontSize={setNoteFontSize}
        textColor={textColor}
        onChangeTextColor={setTextColor}
        editTextFontSize={editTextFontSize}
        onChangeEditTextFontSize={setEditTextFontSize}
        activeShapeKind={activeShapeKind}
        onChangeShapeKind={setActiveShapeKind}
        shapeStrokeColor={shapeStrokeColor}
        onChangeShapeStrokeColor={setShapeStrokeColor}
        shapeFillColor={shapeFillColor}
        onChangeShapeFillColor={setShapeFillColor}
        shapeStrokeWidth={shapeStrokeWidth}
        onChangeShapeStrokeWidth={setShapeStrokeWidth}
        shapeOpacity={shapeOpacity}
        onChangeShapeOpacity={setShapeOpacity}
        drawColor={drawColor}
        onChangeDrawColor={setDrawColor}
        drawStrokeWidth={drawStrokeWidth}
        onChangeDrawStrokeWidth={setDrawStrokeWidth}
        drawOpacity={drawOpacity}
        onChangeDrawOpacity={setDrawOpacity}
        drawEraser={drawEraser}
        onChangeDrawEraser={setDrawEraser}
        annotations={annotations}
        outline={outline}
        searchOpen={searchOpen}
        searchQuery={searchQuery}
        searchHits={searchHits}
        onToggleSearch={handleToggleSearch}
        onChangeSearchQuery={setSearchQuery}
        onJumpToPage={jumpToPage}
        onChangeZoom={handleZoomImmediateCb}
        onFitWidth={handleFitWidthCb}
        onChangeUiTheme={setUiTheme}
        onChangePdfTheme={setPdfTheme}
        onChangeTool={setActiveTool}
        onOpenFilePicker={handleOpenPickerCb}
        onExportPdf={handleExportPdfCb}
        onDeleteNote={handleRemoveNote}
        onDeleteHighlight={handleRemoveHighlight}
        onDeleteTextEdit={handleRemoveTextEdit}
        onDeleteOriginalTextEdit={handleRemoveOriginalTextEdit}
        onDeleteShape={handleRemoveShape}
        onDeleteStroke={handleRemoveStroke}
        canUndo={canUndo}
        onUndo={handleUndo}
      />

      {/* PDF Reading Viewport / Clean Empty Launch State */}
      <main
        ref={viewportRef}
        data-testid="pdf-reading-viewport"
        data-pdf-zoom={zoom.toFixed(2)}
        data-committed-zoom={zoom.toFixed(2)}
        onScroll={handleScroll}
        onPointerDown={handleViewportPointerDown}
        style={{ touchAction: 'pan-x pan-y' }}
        className={`h-full w-full overflow-y-auto overflow-x-auto transition-[padding] duration-200 ${
          isFullscreen
            ? 'py-6 px-4'
            : sideBarsVisible
            ? 'pt-[54px] pb-8 pl-[72px] pr-[80px]'
            : 'pt-[54px] pb-6 px-4'
        }`}
      >
        {pdfDoc && activeTab ? (
          <div className="min-h-full flex flex-col items-center">
            {Array.from({ length: numPages }, (_, i) => i + 1).map((pageNum) => (
              <PdfPageView
                key={`${activeTab.id}_${pageNum}`}
                pdfDoc={pdfDoc}
                pageNumber={pageNum}
                zoom={zoom}
                theme={pdfTheme}
                activeTool={activeTool}
                highlightColor={highlightColor}
                textColor={textColor}
                editTextFontSize={editTextFontSize}
                activeShapeKind={activeShapeKind}
                shapeStrokeColor={shapeStrokeColor}
                shapeFillColor={shapeFillColor}
                shapeStrokeWidth={shapeStrokeWidth}
                shapeOpacity={shapeOpacity}
                drawColor={drawColor}
                drawStrokeWidth={drawStrokeWidth}
                drawOpacity={drawOpacity}
                drawEraser={drawEraser}
                activeNoteTint={activeNoteTint}
                notes={groupedAnnotations.notes.get(pageNum) ?? emptyListRef.current}
                highlights={groupedAnnotations.highlights.get(pageNum) ?? emptyListRef.current}
                textEdits={groupedAnnotations.textEdits.get(pageNum) ?? emptyListRef.current}
                originalTextEdits={
                  groupedAnnotations.originalTextEdits.get(pageNum) ?? emptyListRef.current
                }
                shapes={groupedAnnotations.shapes.get(pageNum) ?? emptyListRef.current}
                strokes={groupedAnnotations.strokes.get(pageNum) ?? emptyListRef.current}
                onAddNote={handleAddNote}
                onBeginNoteMutation={beginNoteMutation}
                onUpdateNote={handleUpdateNote}
                onRemoveNote={handleRemoveNote}
                onAddHighlight={handleAddHighlight}
                onRemoveHighlight={handleRemoveHighlight}
                onAddTextEdit={handleAddTextEdit}
                onUpdateTextEdit={handleUpdateTextEdit}
                onRemoveTextEdit={handleRemoveTextEdit}
                onUpsertOriginalTextEdit={handleUpsertOriginalTextEdit}
                onRemoveOriginalTextEdit={handleRemoveOriginalTextEdit}
                onAddShape={handleAddShape}
                onUpdateShape={handleUpdateShape}
                onRemoveShape={handleRemoveShape}
                onAddStroke={handleAddStroke}
                onRemoveStroke={handleRemoveStroke}
                registerPageElement={registerPageElement}
              />
            ))}
          </div>
        ) : activeTab ? (
          <div
            className="h-full w-full flex items-center justify-center text-sm"
            style={{ color: 'var(--glass-muted)' }}
          >
            Loading PDF document...
          </div>
        ) : (
          <div className="h-full w-full flex items-center justify-center">
            <div
              data-testid="empty-pdf-state"
              className="liquid-glass-surface rounded-2xl px-10 py-9 flex flex-col items-center gap-4 text-center max-w-sm"
            >
              <div
                className="w-12 h-12 rounded-2xl border flex items-center justify-center"
                style={{
                  backgroundColor: 'var(--glass-control-bg)',
                  borderColor: 'var(--glass-border)',
                  color: 'var(--glass-text)',
                }}
              >
                <FileText className="w-6 h-6 opacity-85" />
              </div>
              <div className="flex flex-col gap-1">
                <h1 className="text-[16px] font-semibold" style={{ color: 'var(--glass-text)' }}>
                  No PDF open
                </h1>
                <p className="text-[12.5px]" style={{ color: 'var(--glass-muted)' }}>
                  Open a file or drop PDFs anywhere to start reading.
                </p>
              </div>
              <button
                type="button"
                data-testid="empty-open-pdf-button"
                onClick={handleOpenPickerCb}
                className="mt-1 px-4 py-2 rounded-xl text-[12.5px] font-medium flex items-center gap-2 transition-opacity hover:opacity-92"
                style={{
                  backgroundColor: 'var(--glass-accent-bg)',
                  color: 'var(--glass-accent-text)',
                  boxShadow: 'var(--glass-accent-shadow)',
                }}
              >
                <FileUp className="w-4 h-4" />
                <span>Open PDF</span>
              </button>
            </div>
          </div>
        )}
      </main>

      {/* Transient Liquid Glass PDF Zoom Pill during pinch / zoom when sidebars are hidden */}
      {showZoomHud && !sideBarsVisible && pdfBytes && (
        <div
          data-testid="pdf-zoom-hud"
          className="pointer-events-none fixed bottom-5 left-1/2 -translate-x-1/2 z-40 liquid-glass-pill rounded-full px-4 py-1.5 text-[12px] font-mono tabular-nums"
        >
          PDF {Math.round(zoom * 100)}%
        </div>
      )}

      {/* Dedicated Liquid Glass Toggle Button (Hide/Show Sidebars in normal mode, Exit Fullscreen in presentation mode) */}
      {isFullscreen ? (
        <button
          type="button"
          data-testid="exit-fullscreen-button"
          onClick={(e) => {
            e.stopPropagation();
            void setPresentationFullscreen(false);
          }}
          onPointerDown={(e) => e.stopPropagation()}
          onPointerUp={(e) => e.stopPropagation()}
          aria-label="Exit fullscreen presentation mode"
          title="Exit fullscreen presentation mode (Esc)"
          className="fixed bottom-4 right-5 z-45 liquid-glass-pill rounded-full px-4 py-2.5 flex items-center gap-2 text-[12px] font-medium transition-all duration-200 opacity-75 hover:opacity-100 hover:scale-[1.03] active:scale-[0.98] whitespace-nowrap"
        >
          <Minimize className="w-3.5 h-3.5" style={{ color: 'var(--glass-text)' }} />
          <span>Exit fullscreen</span>
        </button>
      ) : (
        <button
          type="button"
          data-testid="toggle-controls-button"
          onClick={(e) => {
            e.stopPropagation();
            setChromeVisible((v) => !v);
          }}
          onPointerDown={(e) => e.stopPropagation()}
          onPointerUp={(e) => e.stopPropagation()}
          aria-label={sideBarsVisible ? 'Hide side bars' : 'Show side bars'}
          aria-pressed={sideBarsVisible}
          title={sideBarsVisible ? 'Hide side bars' : 'Show side bars'}
          className={`fixed bottom-4 z-45 liquid-glass-pill rounded-full px-4 py-2.5 flex items-center gap-2 text-[12px] font-medium transition-all duration-200 hover:scale-[1.03] active:scale-[0.98] whitespace-nowrap ${
            sideBarsVisible ? 'right-[78px] opacity-95' : 'right-5 opacity-78 hover:opacity-100'
          }`}
        >
          {sideBarsVisible ? (
            <>
              <EyeOff className="w-3.5 h-3.5" style={{ color: 'var(--glass-text)' }} />
              <span>Hide controls</span>
            </>
          ) : (
            <>
              <Eye className="w-3.5 h-3.5" style={{ color: 'var(--glass-text)' }} />
              <span>Show controls</span>
            </>
          )}
        </button>
      )}

      {/* Brief save confirmation */}
      {saveNotice && (
        <div
          role="status"
          className={`pointer-events-none fixed bottom-[64px] z-50 text-[12px] liquid-glass-pill px-4 py-2 rounded-full transition-[right] duration-200 ${
            sideBarsVisible ? 'right-[78px]' : 'right-5'
          }`}
        >
          {saveNotice}
        </div>
      )}

      {/* Drag & Drop PDF Overlay */}
      {isDraggingFile && (
        <div
          className="fixed inset-0 z-50 backdrop-blur-md border-2 border-dashed m-4 rounded-2xl flex items-center justify-center pointer-events-none"
          style={{
            backgroundColor: 'var(--glass-surface-bottom)',
            borderColor: 'var(--glass-accent-bg)',
            color: 'var(--glass-text)',
          }}
        >
          <div className="text-[16px] font-medium">Drop PDF file(s) to open in new tab</div>
        </div>
      )}
    </div>
  );
}
