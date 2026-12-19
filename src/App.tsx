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
import { Eye, EyeOff } from 'lucide-react';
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
import { generateSamplePdfBytes } from './pdf/samplePdf';
import {
  exportAnnotatedPdf,
  FOLIO_ATTACHMENT_NAME,
  parseAttachedAnnotations,
} from './pdf/pdfExport';
import { loadReaderState, saveReaderMeta, saveReaderPdfBytes } from './pdf/pdfStorage';
import { PdfPageView } from './components/PdfPageView';
import {
  DesktopInstallModal,
  PdfOutlineItem,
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

export default function App() {
  const [pdfBytes, setPdfBytes] = useState<Uint8Array | null>(null);
  const [pdfDoc, setPdfDoc] = useState<pdfjsLib.PDFDocumentProxy | null>(null);
  const [fileName, setFileName] = useState<string>('Folio_Reader_Guide.pdf');
  const [numPages, setNumPages] = useState<number>(0);
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [zoom, setZoom] = useState<number>(1.15);
  const [showZoomHud, setShowZoomHud] = useState<boolean>(false);
  const [theme, setTheme] = useState<ReadingTheme>('dark-ink');
  const [annotationHistory, setAnnotationHistory] = useState<AnnotationHistory>(() =>
    createAnnotationHistory(EMPTY_ANNOTATIONS)
  );
  const annotations = annotationHistory.present;
  const canUndo = annotationHistory.past.length > 0;

  // Tap-to-reveal overlay state: invisible by default
  const [chromeVisible, setChromeVisible] = useState<boolean>(false);
  const [sidebarOpen, setSidebarOpen] = useState<boolean>(true);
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
  const [showDesktopModal, setShowDesktopModal] = useState<boolean>(false);
  const [saveNotice, setSaveNotice] = useState<string | null>(null);
  const [isDraggingFile, setIsDraggingFile] = useState<boolean>(false);
  const [hydrated, setHydrated] = useState<boolean>(false);

  const viewportRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const fileHandleRef = useRef<FileSystemFileHandle | null>(null);
  const desktopFilePathRef = useRef<string | null>(null);
  const pageElementsRef = useRef<Map<number, HTMLDivElement>>(new Map());
  const zoomRef = useRef<number>(1.15);
  const pinchTargetRef = useRef<{ zoom: number; clientX?: number; clientY?: number }>({
    zoom: 1.15,
  });
  const pinchRafRef = useRef<number | null>(null);
  const scrollRafRef = useRef<number | null>(null);
  const pendingAnchorRef = useRef<ZoomAnchor | null>(null);
  const zoomHudTimerRef = useRef<number | null>(null);
  const touchPinchRef = useRef<{ startDist: number; startZoom: number } | null>(null);

  zoomRef.current = zoom;

  // Load saved PDF from IndexedDB or generate sample PDF on startup
  useEffect(() => {
    let cancelled = false;
    const init = async () => {
      // If launched via Windows Explorer double-click / "Open with Folio PDF Reader"
      if (window.folioDesktop?.isElectron) {
        try {
          const external = await window.folioDesktop.getInitialFile();
          if (!cancelled && external?.bytes) {
            desktopFilePathRef.current = external.filePath;
            fileHandleRef.current = null;
            setFileName(external.fileName);
            setCurrentPage(1);
            setAnnotationHistory(resetAnnotationHistory(EMPTY_ANNOTATIONS));
            setPdfBytes(new Uint8Array(external.bytes));
            setHydrated(true);
            return;
          }
        } catch {
          // Fall back to saved session
        }
      }
      const saved = await loadReaderState();
      if (cancelled) return;
      if (saved) {
        setFileName(saved.fileName || 'Document.pdf');
        setCurrentPage(saved.currentPage || 1);
        const restoredZoom = clampZoom(saved.zoom || 1.15);
        setZoom(restoredZoom);
        zoomRef.current = restoredZoom;
        pinchTargetRef.current.zoom = restoredZoom;
        setTheme(saved.theme || 'dark-ink');
        setAnnotationHistory(
          resetAnnotationHistory({
            notes: saved.annotations?.notes ?? [],
            highlights: saved.annotations?.highlights ?? [],
            textEdits: saved.annotations?.textEdits ?? [],
            originalTextEdits: saved.annotations?.originalTextEdits ?? [],
            shapes: saved.annotations?.shapes ?? [],
            strokes: saved.annotations?.strokes ?? [],
          })
        );
        setPdfBytes(saved.pdfBytes);
      } else {
        const sample = await generateSamplePdfBytes();
        if (cancelled) return;
        setFileName('Folio_Reader_Guide.pdf');
        setPdfBytes(sample);
      }
      setHydrated(true);
    };
    void init();
    return () => {
      cancelled = true;
    };
  }, []);

  // Load PDFDocumentProxy whenever pdfBytes changes
  useEffect(() => {
    if (!pdfBytes) return;
    let cancelled = false;
    let loadingTask: pdfjsLib.PDFDocumentLoadingTask | null = null;
    let activeProxy: pdfjsLib.PDFDocumentProxy | null = null;

    const loadPdf = async () => {
      const copy = new Uint8Array(pdfBytes);
      loadingTask = pdfjsLib.getDocument({ data: copy });
      const proxy = await loadingTask.promise;
      if (cancelled) {
        await loadingTask?.destroy();
        return;
      }
      activeProxy = proxy;

      // Restore attached Folio annotations if embedded inside the PDF before rendering pages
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
            setAnnotationHistory(resetAnnotationHistory(restored));
          }
        }
      } catch {
        // Ignore missing attachments
      }

      if (cancelled) return;
      setPdfDoc(proxy);
      setNumPages(proxy.numPages);
      setCurrentPage((p) => clampPageNumber(p, proxy.numPages));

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
  }, [pdfBytes]);

  // Persist heavy PDF binary bytes ONLY when opening or saving a new PDF file
  useEffect(() => {
    if (!hydrated || !pdfBytes) return;
    void saveReaderPdfBytes(pdfBytes);
  }, [hydrated, pdfBytes]);

  // Persist tiny reader metadata separately so zooming/scrolling never serializes the PDF blob
  useEffect(() => {
    if (!hydrated) return;
    const timer = window.setTimeout(() => {
      void saveReaderMeta({
        fileName,
        currentPage,
        zoom,
        theme,
        annotations,
      });
    }, 650);
    return () => window.clearTimeout(timer);
  }, [hydrated, fileName, currentPage, zoom, theme, annotations]);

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
      const clamped = clampPageNumber(target, numPages);
      setCurrentPage(clamped);
      const el = pageElementsRef.current.get(clamped);
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    },
    [numPages]
  );

  // Throttle scroll tracking with requestAnimationFrame so scrolling never stalls on layout reads
  const handleScroll = useCallback(() => {
    if (scrollRafRef.current !== null) return;
    scrollRafRef.current = window.requestAnimationFrame(() => {
      scrollRafRef.current = null;
      const vp = viewportRef.current;
      if (!vp) return;
      const midY = vp.getBoundingClientRect().top + vp.clientHeight * 0.38;
      let closestPage = currentPage;
      let bestDist = Infinity;

      for (const [pgNum, el] of pageElementsRef.current.entries()) {
        const r = el.getBoundingClientRect();
        const dist = Math.abs(r.top + r.height * 0.3 - midY);
        if (dist < bestDist) {
          bestDist = dist;
          closestPage = pgNum;
        }
      }

      if (closestPage !== currentPage) {
        setCurrentPage(closestPage);
      }
    });
  }, [currentPage]);

  const handleOpenPdfFile = useCallback(
    async (file: File, handle: FileSystemFileHandle | null = null) => {
      if (!file.name.toLowerCase().endsWith('.pdf') && file.type !== 'application/pdf') {
        return;
      }
      const buf = await file.arrayBuffer();
      const bytes = new Uint8Array(buf);
      fileHandleRef.current = handle;
      desktopFilePathRef.current = null;
      setFileName(file.name);
      setCurrentPage(1);
      setAnnotationHistory(resetAnnotationHistory(EMPTY_ANNOTATIONS));
      setPdfBytes(bytes);
      setActiveTool('read');
      if (viewportRef.current) {
        viewportRef.current.scrollTop = 0;
      }
    },
    []
  );

  // Listen for PDFs opened from Windows Explorer while Folio is already running
  useEffect(() => {
    if (!window.folioDesktop?.isElectron) return;
    return window.folioDesktop.onOpenExternalFile((payload) => {
      if (!payload?.bytes) return;
      fileHandleRef.current = null;
      desktopFilePathRef.current = payload.filePath;
      setFileName(payload.fileName);
      setCurrentPage(1);
      setAnnotationHistory(resetAnnotationHistory(EMPTY_ANNOTATIONS));
      setPdfBytes(new Uint8Array(payload.bytes));
      setActiveTool('read');
      if (viewportRef.current) {
        viewportRef.current.scrollTop = 0;
      }
    });
  }, []);

  const triggerOpenFilePicker = useCallback(async () => {
    if (window.folioDesktop?.isElectron) {
      const selected = await window.folioDesktop.openPdfDialog();
      if (selected?.bytes) {
        fileHandleRef.current = null;
        desktopFilePathRef.current = selected.filePath;
        setFileName(selected.fileName);
        setCurrentPage(1);
        setAnnotationHistory(resetAnnotationHistory(EMPTY_ANNOTATIONS));
        setPdfBytes(new Uint8Array(selected.bytes));
        setActiveTool('read');
        if (viewportRef.current) {
          viewportRef.current.scrollTop = 0;
        }
      }
      return;
    }

    const win = window as unknown as {
      showOpenFilePicker?: (opts?: unknown) => Promise<FileSystemFileHandle[]>;
    };
    if (typeof win.showOpenFilePicker === 'function') {
      try {
        const [handle] = await win.showOpenFilePicker({
          multiple: false,
          types: [
            {
              description: 'PDF Documents',
              accept: { 'application/pdf': ['.pdf'] },
            },
          ],
        });
        if (handle) {
          const file = await handle.getFile();
          await handleOpenPdfFile(file, handle);
          return;
        }
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return;
      }
    }
    fileInputRef.current?.click();
  }, [handleOpenPdfFile]);

  const showSavedToast = useCallback((msg: string) => {
    setSaveNotice(msg);
    window.setTimeout(() => {
      setSaveNotice((prev) => (prev === msg ? null : prev));
    }, 2600);
  }, []);

  const handleExportPdf = useCallback(async () => {
    if (!pdfBytes) return;
    const exported = await exportAnnotatedPdf(pdfBytes, annotations);
    const updatedBytes = new Uint8Array(exported);
    setPdfBytes(updatedBytes);

    // Native Windows desktop direct in-place save (zero download prompt)
    if (window.folioDesktop?.isElectron) {
      const result = await window.folioDesktop.savePdfFile({
        filePath: desktopFilePathRef.current,
        fileName,
        bytes: updatedBytes,
      });
      if (result.saved) {
        if (result.filePath) desktopFilePathRef.current = result.filePath;
        if (result.fileName) setFileName(result.fileName);
        showSavedToast(`Saved changes into ${result.fileName || fileName}`);
      }
      return;
    }

    // Rewrite the original .pdf file in place if we hold a FileSystemFileHandle
    const handle = fileHandleRef.current;
    if (handle && typeof handle.createWritable === 'function') {
      try {
        const writable = await handle.createWritable();
        await writable.write(updatedBytes);
        await writable.close();
        showSavedToast(`Saved changes into ${fileName}`);
        return;
      } catch {
        // Fall through to standard download with exact original filename
      }
    }

    const blob = new Blob([updatedBytes], { type: 'application/pdf' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName.toLowerCase().endsWith('.pdf') ? fileName : `${fileName}.pdf`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    showSavedToast(`Saved ${a.download}`);
  }, [pdfBytes, annotations, fileName, showSavedToast]);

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
      setZoom(clamped);
    },
    [captureZoomAnchor, revealZoomHudBriefly]
  );

  const applyPinchZoom = useCallback(
    (nextZoom: number, focalClientX?: number, focalClientY?: number) => {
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
        setZoom(target.zoom);
      });
    },
    [captureZoomAnchor, revealZoomHudBriefly]
  );

  const handleFitWidth = useCallback(async () => {
    if (!pdfDoc || !viewportRef.current) return;
    const page = await pdfDoc.getPage(currentPage);
    const base = page.getViewport({ scale: 1 });
    const next = computeFitWidthZoom(viewportRef.current.clientWidth, base.width, 64);
    applyZoomImmediate(next);
  }, [pdfDoc, currentPage, applyZoomImmediate]);

  const handleUndo = useCallback(() => {
    setAnnotationHistory((prev) => undoAnnotationHistory(prev));
  }, []);

  const beginNoteMutation = useCallback(() => {
    setAnnotationHistory((prev) => ({
      past: [...prev.past.slice(-59), prev.present],
      present: prev.present,
    }));
  }, []);

  const updateAnnotations = useCallback(
    (updater: (current: PdfAnnotationStore) => PdfAnnotationStore, recordUndo = true) => {
      setAnnotationHistory((prev) => commitAnnotationState(prev, updater, recordUndo));
    },
    []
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
  const handleOpenDesktopModal = useCallback(() => setShowDesktopModal(true), []);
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
        if (showDesktopModal) {
          setShowDesktopModal(false);
          return;
        }
        if (searchOpen) {
          setSearchOpen(false);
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
    showDesktopModal,
    searchOpen,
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

  const activePalette = READING_THEMES[theme];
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

  return (
    <div
      data-testid="pdf-reader-shell"
      data-chrome-visible={chromeVisible ? 'true' : 'false'}
      data-theme={theme}
      onDragOver={(e) => {
        e.preventDefault();
        setIsDraggingFile(true);
      }}
      onDragLeave={() => setIsDraggingFile(false)}
      onDrop={(e) => {
        e.preventDefault();
        setIsDraggingFile(false);
        const f = e.dataTransfer.files?.[0];
        if (f) void handleOpenPdfFile(f);
      }}
      className="relative h-screen w-screen overflow-hidden transition-colors duration-200"
      style={shellThemeStyle}
    >
      {/* Hidden PDF File Picker */}
      <input
        ref={fileInputRef}
        type="file"
        accept="application/pdf,.pdf"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void handleOpenPdfFile(f);
          e.target.value = '';
        }}
      />

      {/* Tap-Revealed Floating Liquid Glass Top Bar & Left Sidebar */}
      <ReaderOverlayChrome
        visible={chromeVisible}
        sidebarOpen={sidebarOpen}
        onToggleSidebar={handleToggleSidebar}
        sidebarTab={sidebarTab}
        onChangeSidebarTab={setSidebarTab}
        pdfDoc={pdfDoc}
        fileName={fileName}
        currentPage={currentPage}
        numPages={numPages}
        zoom={zoom}
        theme={theme}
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
        onChangeTheme={setTheme}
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
        onOpenDesktopModal={handleOpenDesktopModal}
      />

      {/* Pure Distraction-Free PDF Reading Viewport */}
      <main
        ref={viewportRef}
        data-testid="pdf-reading-viewport"
        data-pdf-zoom={zoom.toFixed(2)}
        data-committed-zoom={zoom.toFixed(2)}
        onScroll={handleScroll}
        onPointerDown={handleViewportPointerDown}
        style={{ touchAction: 'pan-x pan-y' }}
        className="h-full w-full overflow-y-auto overflow-x-auto px-4 py-6"
      >
        {pdfDoc ? (
          <div className="min-h-full flex flex-col items-center">
            {Array.from({ length: numPages }, (_, i) => i + 1).map((pageNum) => (
              <PdfPageView
                key={`${fileName}_${pageNum}`}
                pdfDoc={pdfDoc}
                pageNumber={pageNum}
                zoom={zoom}
                theme={theme}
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
        ) : (
          <div
            className="h-full w-full flex items-center justify-center text-sm"
            style={{ color: 'var(--glass-muted)' }}
          >
            Loading PDF document...
          </div>
        )}
      </main>

      {/* Transient Liquid Glass PDF Zoom Pill during pinch / zoom when controls are hidden */}
      {showZoomHud && !chromeVisible && (
        <div
          data-testid="pdf-zoom-hud"
          className="pointer-events-none fixed bottom-5 left-1/2 -translate-x-1/2 z-40 liquid-glass-pill rounded-full px-4 py-1.5 text-[12px] font-mono tabular-nums"
        >
          PDF {Math.round(zoom * 100)}%
        </div>
      )}

      {/* Dedicated Liquid Glass Hide / Unhide All Controls Toggle Button */}
      <button
        type="button"
        data-testid="toggle-controls-button"
        onClick={(e) => {
          e.stopPropagation();
          setChromeVisible((v) => !v);
        }}
        onPointerDown={(e) => e.stopPropagation()}
        onPointerUp={(e) => e.stopPropagation()}
        aria-label={chromeVisible ? 'Hide all controls' : 'Show all controls'}
        aria-pressed={chromeVisible}
        title={chromeVisible ? 'Hide all controls' : 'Show all controls'}
        className={`fixed bottom-5 right-5 z-45 liquid-glass-pill rounded-full px-4 py-2.5 flex items-center gap-2 text-[12px] font-medium transition-all duration-200 hover:scale-[1.03] active:scale-[0.98] whitespace-nowrap ${
          chromeVisible ? 'opacity-95' : 'opacity-78 hover:opacity-100'
        }`}
      >
        {chromeVisible ? (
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

      {/* Brief save confirmation */}
      {saveNotice && (
        <div
          role="status"
          className="pointer-events-none fixed bottom-[68px] right-5 z-50 text-[12px] liquid-glass-pill px-4 py-2 rounded-full"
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
          <div className="text-[16px] font-medium">Drop PDF file to open in Folio</div>
        </div>
      )}

      {showDesktopModal && <DesktopInstallModal onClose={() => setShowDesktopModal(false)} />}
    </div>
  );
}
