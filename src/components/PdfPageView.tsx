import React, { memo, useEffect, useRef, useState } from 'react';
import * as pdfjsLib from 'pdfjs-dist';
import { GripHorizontal, RotateCcw, Trash2 } from 'lucide-react';
import {
  clamp,
  groupPdfTextLines,
  NOTE_TINTS,
  NoteTint,
  PdfHighlight,
  PdfOriginalTextEdit,
  PdfShapeAnnotation,
  PdfStrokeAnnotation,
  PdfTextAnnotation,
  PdfTextLineBox,
  READING_THEMES,
  ReaderTool,
  ReadingTheme,
  ShapeKind,
  StickyNote,
} from '../pdf/pdfEngine';
import { PdfVectorLayer } from './PdfVectorLayer';
import { PdfAddedTextLayer } from './PdfAddedTextLayer';

interface PdfPageViewProps {
  pdfDoc: pdfjsLib.PDFDocumentProxy;
  pageNumber: number;
  zoom: number;
  theme: ReadingTheme;
  activeTool: ReaderTool;
  highlightColor: string;
  textColor: string;
  editTextFontSize: number | null;
  activeShapeKind: ShapeKind;
  shapeStrokeColor: string;
  shapeFillColor: string;
  shapeStrokeWidth: number;
  shapeOpacity: number;
  drawColor: string;
  drawStrokeWidth: number;
  drawOpacity: number;
  drawEraser: boolean;
  activeNoteTint: NoteTint;
  notes: StickyNote[];
  highlights: PdfHighlight[];
  textEdits: PdfTextAnnotation[];
  originalTextEdits: PdfOriginalTextEdit[];
  shapes: PdfShapeAnnotation[];
  strokes: PdfStrokeAnnotation[];
  onAddNote: (pageNumber: number, xPct: number, yPct: number) => void;
  onBeginNoteMutation: () => void;
  onUpdateNote: (
    noteId: string,
    patch: Partial<Omit<StickyNote, 'id' | 'pageNumber' | 'createdAt'>>,
    recordUndo?: boolean
  ) => void;
  onRemoveNote: (noteId: string) => void;
  onAddHighlight: (
    pageNumber: number,
    rects: Array<{ xPct: number; yPct: number; wPct: number; hPct: number }>,
    quote?: string
  ) => void;
  onRemoveHighlight: (highlightId: string) => void;
  onAddTextEdit: (pageNumber: number, xPct: number, yPct: number, text: string) => PdfTextAnnotation;
  onUpdateTextEdit: (
    textId: string,
    patch: Partial<Omit<PdfTextAnnotation, 'id' | 'pageNumber'>>,
    recordUndo?: boolean
  ) => void;
  onRemoveTextEdit: (textId: string) => void;
  onUpsertOriginalTextEdit: (edit: Omit<PdfOriginalTextEdit, 'id'>) => void;
  onRemoveOriginalTextEdit: (editId: string) => void;
  onAddShape: (entry: Omit<PdfShapeAnnotation, 'id'>) => PdfShapeAnnotation;
  onUpdateShape: (
    shapeId: string,
    patch: Partial<Omit<PdfShapeAnnotation, 'id' | 'pageNumber'>>,
    recordUndo?: boolean
  ) => void;
  onRemoveShape: (shapeId: string) => void;
  onAddStroke: (entry: Omit<PdfStrokeAnnotation, 'id'>) => void;
  onRemoveStroke: (strokeId: string) => void;
  registerPageElement: (pageNumber: number, el: HTMLDivElement | null) => void;
}

const MAX_CANVAS_PIXELS = 16_777_216;

export const PdfPageView: React.FC<PdfPageViewProps> = memo(({
  pdfDoc,
  pageNumber,
  zoom,
  theme,
  activeTool,
  textColor,
  editTextFontSize,
  activeShapeKind,
  shapeStrokeColor,
  shapeFillColor,
  shapeStrokeWidth,
  shapeOpacity,
  drawColor,
  drawStrokeWidth,
  drawOpacity,
  drawEraser,
  activeNoteTint,
  notes,
  highlights,
  textEdits,
  originalTextEdits,
  shapes,
  strokes,
  onAddNote,
  onBeginNoteMutation,
  onUpdateNote,
  onRemoveNote,
  onAddHighlight,
  onRemoveHighlight,
  onAddTextEdit,
  onUpdateTextEdit,
  onRemoveTextEdit,
  onUpsertOriginalTextEdit,
  onRemoveOriginalTextEdit,
  onAddShape,
  onUpdateShape,
  onRemoveShape,
  onAddStroke,
  onRemoveStroke,
  registerPageElement,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const textLayerRef = useRef<HTMLDivElement>(null);

  const [baseSize, setBaseSize] = useState<{ width: number; height: number }>({
    width: 612,
    height: 792,
  });
  const [isNearViewport, setIsNearViewport] = useState<boolean>(pageNumber <= 2);
  const [renderZoom, setRenderZoom] = useState<number>(zoom);
  const [textLines, setTextLines] = useState<PdfTextLineBox[]>([]);
  const [textDraft, setTextDraft] = useState<{ xPct: number; yPct: number; value: string } | null>(
    null
  );
  const [selectedTextId, setSelectedTextId] = useState<string | null>(null);
  const originalEditCommittedRef = useRef(false);
  const [editingOriginal, setEditingOriginal] = useState<{
    existingId?: string;
    xPct: number;
    yPct: number;
    wPct: number;
    hPct: number;
    fontSize: number;
    originalText: string;
    value: string;
  } | null>(null);

  useEffect(() => {
    if (editTextFontSize !== null) {
      setEditingOriginal((prev) => (prev ? { ...prev, fontSize: editTextFontSize } : null));
    }
  }, [editTextFontSize]);

  useEffect(() => {
    if (editingOriginal) {
      originalEditCommittedRef.current = false;
    }
  }, [editingOriginal?.xPct, editingOriginal?.yPct]);

  useEffect(() => {
    if (activeTool !== 'read' && activeTool !== 'text') {
      setSelectedTextId(null);
      setTextDraft(null);
    }
    if (activeTool !== 'edit-text') {
      setEditingOriginal(null);
    }
  }, [activeTool]);

  const dimensions = {
    width: Math.floor(baseSize.width * zoom),
    height: Math.floor(baseSize.height * zoom),
  };

  useEffect(() => {
    registerPageElement(pageNumber, containerRef.current);
    return () => registerPageElement(pageNumber, null);
  }, [pageNumber, registerPageElement]);

  // Track viewport proximity so offscreen pages skip expensive canvas/text rasterization
  useEffect(() => {
    const el = containerRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') {
      setIsNearViewport(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          setIsNearViewport(true);
        }
      },
      { rootMargin: '850px 0px' }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // Debounce crisp PDF.js canvas redraw until zoom settles so pinching runs at a silky 60fps
  useEffect(() => {
    if (Math.abs(zoom - renderZoom) < 0.005) return;
    const timer = window.setTimeout(() => {
      setRenderZoom(zoom);
    }, 110);
    return () => window.clearTimeout(timer);
  }, [zoom, renderZoom]);

  // Read base page dimensions once per page/doc
  useEffect(() => {
    let cancelled = false;
    const loadSize = async () => {
      const page = await pdfDoc.getPage(pageNumber);
      if (cancelled) return;
      const baseViewport = page.getViewport({ scale: 1 });
      setBaseSize((prev) =>
        Math.abs(prev.width - baseViewport.width) < 0.5 &&
        Math.abs(prev.height - baseViewport.height) < 0.5
          ? prev
          : { width: baseViewport.width, height: baseViewport.height }
      );
    };
    void loadSize();
    return () => {
      cancelled = true;
    };
  }, [pdfDoc, pageNumber]);

  // Extract editable original PDF text lines lazily only when Edit Text mode is active
  useEffect(() => {
    if (activeTool !== 'edit-text' || textLines.length > 0 || !isNearViewport) return;
    let cancelled = false;
    const loadLines = async () => {
      const page = await pdfDoc.getPage(pageNumber);
      if (cancelled) return;
      const baseViewport = page.getViewport({ scale: 1 });
      const content = await page.getTextContent();
      if (cancelled) return;
      const grouped = groupPdfTextLines(
        content.items as Array<{
          str?: string;
          transform?: number[];
          width?: number;
          height?: number;
        }>,
        baseViewport.width,
        baseViewport.height
      );
      setTextLines(grouped);
    };
    void loadLines();
    return () => {
      cancelled = true;
    };
  }, [pdfDoc, pageNumber, activeTool, textLines.length, isNearViewport]);

  const hasOverlayAnnotations =
    notes.length > 0 ||
    highlights.length > 0 ||
    textEdits.length > 0 ||
    originalTextEdits.length > 0 ||
    shapes.length > 0 ||
    strokes.length > 0;

  // Render persistent PDF.js TextLayer ONCE per visible page so DOM nodes & text selection survive every zoom change
  useEffect(() => {
    if (!isNearViewport) return;
    let cancelled = false;
    let textLayerInstance: pdfjsLib.TextLayer | null = null;

    const renderTextLayer = async () => {
      const page = await pdfDoc.getPage(pageNumber);
      if (cancelled) return;
      const textDiv = textLayerRef.current;
      if (!textDiv) return;
      const baseViewport = page.getViewport({ scale: 1 });
      textDiv.innerHTML = '';
      textLayerInstance = new pdfjsLib.TextLayer({
        textContentSource: page.streamTextContent(),
        container: textDiv,
        viewport: baseViewport,
      });
      try {
        await textLayerInstance.render();
        if (!cancelled) {
          const end = document.createElement('div');
          end.className = 'endOfContent';
          textDiv.appendChild(end);
        }
      } catch {
        // Ignore cancelled text layer render
      }
    };

    void renderTextLayer();

    return () => {
      cancelled = true;
      textLayerInstance?.cancel();
    };
  }, [pdfDoc, pageNumber, isNearViewport]);

  // Render crisp PDF page canvas independently at debounced renderZoom with pixel budget cap
  useEffect(() => {
    if (!isNearViewport) return;
    let cancelled = false;
    let renderTask: pdfjsLib.RenderTask | null = null;

    const renderPageCanvas = async () => {
      const page = await pdfDoc.getPage(pageNumber);
      if (cancelled) return;

      const cssViewport = page.getViewport({ scale: renderZoom });
      const cssW = Math.max(1, Math.round(cssViewport.width));
      const cssH = Math.max(1, Math.round(cssViewport.height));
      const rawDpr = Math.min(Math.max(window.devicePixelRatio || 1, 1.5), 2.5);
      const areaScale = Math.sqrt(MAX_CANVAS_PIXELS / Math.max(1, cssW * cssH * rawDpr * rawDpr));
      const effectiveDpr = Math.min(rawDpr, areaScale < 1 ? rawDpr * areaScale : rawDpr);
      const renderViewport = page.getViewport({ scale: renderZoom * effectiveDpr });

      const canvas = canvasRef.current;
      if (!canvas || cancelled) return;
      canvas.width = Math.max(1, Math.round(renderViewport.width));
      canvas.height = Math.max(1, Math.round(renderViewport.height));

      const ctx = canvas.getContext('2d', { alpha: false });
      if (!ctx) return;

      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      renderTask = page.render({
        canvasContext: ctx,
        canvas,
        viewport: renderViewport,
        annotationMode: hasOverlayAnnotations
          ? pdfjsLib.AnnotationMode.DISABLE
          : pdfjsLib.AnnotationMode.ENABLE,
      });

      try {
        await renderTask.promise;
      } catch {
        return;
      }
    };

    void renderPageCanvas();

    return () => {
      cancelled = true;
      renderTask?.cancel();
    };
  }, [pdfDoc, pageNumber, renderZoom, hasOverlayAnnotations, isNearViewport]);

  // Activate PDF.js .selecting guard while dragging inside the text layer
  useEffect(() => {
    const textDiv = textLayerRef.current;
    if (!textDiv) return;
    const onPointerDown = () => {
      textDiv.classList.add('selecting');
    };
    const onPointerUp = () => {
      textDiv.classList.remove('selecting');
    };
    textDiv.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointerup', onPointerUp);
    return () => {
      textDiv.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointerup', onPointerUp);
    };
  }, []);

  const commitOriginalEdit = () => {
    if (!editingOriginal || originalEditCommittedRef.current) return;
    originalEditCommittedRef.current = true;
    const current = editingOriginal;
    setEditingOriginal(null);
    // If restored back to identical original text, remove override cleanly
    if (current.value === current.originalText) {
      if (current.existingId) {
        onRemoveOriginalTextEdit(current.existingId);
      }
      return;
    }
    onUpsertOriginalTextEdit({
      pageNumber,
      xPct: current.xPct,
      yPct: current.yPct,
      wPct: current.wPct,
      hPct: current.hPct,
      fontSize: current.fontSize,
      originalText: current.originalText,
      newText: current.value,
    });
  };

  const handlePagePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    const target = e.target as HTMLElement | null;
    const inTextSpan = !!target?.closest(
      '.folio-text-layer span, [data-selectable-text="true"], [data-testid^="original-text-replacement-"]'
    );
    const inInteractive = !!target?.closest('input, textarea, button, [data-testid^="added-text-"], [data-testid^="sticky-note-"], [data-testid="text-adjust-bar"], [data-testid="shape-adjust-bar"]');

    if (!inTextSpan && !inInteractive) {
      // Clear active text selection immediately when tapping anywhere blank on the PDF page
      const sel = window.getSelection();
      if (sel && !sel.isCollapsed) {
        sel.removeAllRanges();
      }
      if (selectedTextId) {
        setSelectedTextId(null);
      }
    }
  };

  const handlePageClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const pageEl = containerRef.current;
    if (!pageEl) return;

    if (activeTool === 'note') {
      e.stopPropagation();
      const rect = pageEl.getBoundingClientRect();
      const xPct = (e.clientX - rect.left) / rect.width;
      const yPct = (e.clientY - rect.top) / rect.height;
      onAddNote(pageNumber, xPct, yPct);
      return;
    }

    if (activeTool === 'text') {
      e.stopPropagation();
      const target = e.target as HTMLElement | null;
      if (target?.closest('[data-testid^="added-text-"], [data-testid="text-adjust-bar"]')) {
        return;
      }
      const rect = pageEl.getBoundingClientRect();
      const xPct = clamp((e.clientX - rect.left) / rect.width, 0.03, 0.85);
      const yPct = clamp((e.clientY - rect.top) / rect.height, 0.03, 0.92);
      setSelectedTextId(null);
      setTextDraft({ xPct, yPct, value: '' });
    }
  };

  const handleMouseUpOnText = () => {
    if (activeTool !== 'highlight') return;
    const sel = window.getSelection();
    if (!sel || sel.isCollapsed || !containerRef.current) return;
    const text = sel.toString().trim();
    if (!text) return;

    const range = sel.getRangeAt(0);
    const pageRect = containerRef.current.getBoundingClientRect();
    const clientRects = Array.from(range.getClientRects()).filter(
      (r) => r.width > 2 && r.height > 2
    );
    if (clientRects.length === 0) return;

    const normalizedRects = clientRects.map((r) => ({
      xPct: clamp((r.left - pageRect.left) / pageRect.width, 0, 1),
      yPct: clamp((r.top - pageRect.top) / pageRect.height, 0, 1),
      wPct: clamp(r.width / pageRect.width, 0.005, 1),
      hPct: clamp(r.height / pageRect.height, 0.005, 1),
    }));

    onAddHighlight(pageNumber, normalizedRects, text);
    sel.removeAllRanges();
  };

  const palette = READING_THEMES[theme];
  const isInvertedTheme = theme === 'dark-ink' || theme === 'midnight';

  return (
    <div
      ref={containerRef}
      data-page-number={pageNumber}
      data-testid={`pdf-page-${pageNumber}`}
      onPointerDown={handlePagePointerDown}
      onClick={handlePageClick}
      onMouseUp={handleMouseUpOnText}
      className="folio-pdf-page relative mx-auto my-5 rounded-[4px] shadow-[0_24px_70px_rgba(0,0,0,0.62)] ring-1 ring-white/12"
      style={
        {
          width: `${dimensions.width}px`,
          height: `${dimensions.height}px`,
          '--total-scale-factor': String(zoom),
          '--scale-round-x': '1px',
          '--scale-round-y': '1px',
          cursor:
            activeTool === 'note' || activeTool === 'text' || activeTool === 'shape' || activeTool === 'draw'
              ? 'crosshair'
              : activeTool === 'highlight' || activeTool === 'edit-text'
              ? 'text'
              : 'default',
        } as React.CSSProperties
      }
    >
      {/* Rendered PDF Page Canvas with Reading Theme Filter */}
      <canvas
        ref={canvasRef}
        className="folio-pdf-canvas block w-full h-full rounded-[2px]"
        style={{ filter: palette.pageFilter }}
      />

      {/* Replaced Original PDF Text Layer (shares theme pageFilter for seamless match) */}
      {originalTextEdits.length > 0 && (
        <div
          className="absolute inset-0 pointer-events-none z-[12] overflow-hidden rounded-[2px]"
          style={{ filter: palette.pageFilter }}
        >
          {originalTextEdits.map((orig) => {
            const isBeingEditedInPlace =
              editingOriginal &&
              Math.abs(editingOriginal.xPct - orig.xPct) < 0.015 &&
              Math.abs(editingOriginal.yPct - orig.yPct) < 0.015;
            if (isBeingEditedInPlace) return null;
            return (
              <div
                key={orig.id}
                data-testid={`original-text-replacement-${orig.id}`}
                data-selectable-text="true"
                className={`absolute flex items-center whitespace-nowrap ${
                  activeTool === 'read' || activeTool === 'highlight'
                    ? 'pointer-events-auto cursor-text select-text folio-selectable-text'
                    : 'pointer-events-none'
                }`}
                style={{
                  left: `calc(${orig.xPct * 100}% - 2px)`,
                  top: `calc(${orig.yPct * 100}% - 1px)`,
                  minWidth: `calc(${orig.wPct * 100}% + 6px)`,
                  height: `calc(${orig.hPct * 100}% + 3px)`,
                  backgroundColor: '#ffffff',
                  color: '#111827',
                  fontSize: `${Math.max(8, orig.fontSize * zoom)}px`,
                  lineHeight: 1.15,
                  paddingLeft: '2px',
                  paddingRight: '4px',
                  fontFamily: 'Georgia, "Times New Roman", serif',
                }}
              >
                {orig.newText}
              </div>
            );
          })}
        </div>
      )}

      {/* Crisp Selectable PDF.js Text Layer (scales synchronously via --total-scale-factor) */}
      <div
        ref={textLayerRef}
        className="folio-text-layer"
        style={{
          zIndex: 10,
        }}
      />

      {/* Adjustable Shapes & Freehand Drawing Layer */}
      <PdfVectorLayer
        pageNumber={pageNumber}
        width={dimensions.width}
        height={dimensions.height}
        zoom={zoom}
        activeTool={activeTool}
        activeShapeKind={activeShapeKind}
        shapeStrokeColor={shapeStrokeColor}
        shapeFillColor={shapeFillColor}
        shapeStrokeWidth={shapeStrokeWidth}
        shapeOpacity={shapeOpacity}
        drawColor={drawColor}
        drawStrokeWidth={drawStrokeWidth}
        drawOpacity={drawOpacity}
        drawEraser={drawEraser}
        shapes={shapes}
        strokes={strokes}
        onBeginMutation={onBeginNoteMutation}
        onAddShape={onAddShape}
        onUpdateShape={onUpdateShape}
        onRemoveShape={onRemoveShape}
        onAddStroke={onAddStroke}
        onRemoveStroke={onRemoveStroke}
      />

      {/* Interactive Original PDF Text Edit Targets when Edit Text tool is active */}
      {activeTool === 'edit-text' && (
        <div className="absolute inset-0 z-35">
          {textLines.map((line) => {
            const matchedEdit = originalTextEdits.find(
              (e) => Math.abs(e.xPct - line.xPct) < 0.015 && Math.abs(e.yPct - line.yPct) < 0.015
            );
            const isEditingLine =
              editingOriginal &&
              Math.abs(editingOriginal.xPct - line.xPct) < 0.015 &&
              Math.abs(editingOriginal.yPct - line.yPct) < 0.015;
            if (isEditingLine) return null;
            return (
              <button
                key={line.key}
                type="button"
                data-testid="editable-pdf-line"
                aria-label={`Edit PDF text: ${matchedEdit ? matchedEdit.newText : line.text}`}
                onClick={(e) => {
                  e.stopPropagation();
                  setEditingOriginal({
                    existingId: matchedEdit?.id,
                    xPct: line.xPct,
                    yPct: line.yPct,
                    wPct: line.wPct,
                    hPct: line.hPct,
                    fontSize: editTextFontSize ?? matchedEdit?.fontSize ?? line.fontSize,
                    originalText: line.text,
                    value: matchedEdit ? matchedEdit.newText : line.text,
                  });
                }}
                className="absolute text-left rounded-[2px] border border-transparent hover:border-dashed hover:border-amber-400/75 hover:bg-amber-400/10 transition-colors cursor-text"
                style={{
                  left: `${line.xPct * 100}%`,
                  top: `${line.yPct * 100}%`,
                  width: `${Math.max(line.wPct * 100, 6)}%`,
                  height: `${Math.max(line.hPct * 100, 1.8)}%`,
                }}
              />
            );
          })}
        </div>
      )}

      {/* True In-Place Original PDF Text Editor (sits directly over the line with zero separate popover box) */}
      {editingOriginal && (
        <div
          data-testid="in-place-original-editor"
          onClick={(e) => e.stopPropagation()}
          onPointerDown={(e) => e.stopPropagation()}
          className="absolute z-45 rounded-[2px]"
          style={{
            left: `calc(${editingOriginal.xPct * 100}% - 2px)`,
            top: `calc(${editingOriginal.yPct * 100}% - 1px)`,
            minWidth: `calc(${editingOriginal.wPct * 100}% + 8px)`,
            height: `calc(${editingOriginal.hPct * 100}% + 3px)`,
            boxShadow: '0 0 0 1.5px var(--glass-accent-bg)',
          }}
        >
          <div className="w-full h-full overflow-hidden rounded-[2px]" style={{ filter: palette.pageFilter }}>
            <input
              type="text"
              autoFocus
              aria-label="Edit original PDF text in place"
              value={editingOriginal.value}
              size={Math.max(6, editingOriginal.value.length + 1)}
              onChange={(e) =>
                setEditingOriginal((prev) => (prev ? { ...prev, value: e.target.value } : null))
              }
              onBlur={commitOriginalEdit}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  commitOriginalEdit();
                }
                if (e.key === 'Escape') {
                  e.preventDefault();
                  originalEditCommittedRef.current = true;
                  setEditingOriginal(null);
                }
              }}
              className="h-full w-auto min-w-full outline-none rounded-[2px] whitespace-nowrap"
              style={{
                backgroundColor: '#ffffff',
                color: '#111827',
                fontSize: `${Math.max(8, editingOriginal.fontSize * zoom)}px`,
                lineHeight: 1.15,
                paddingLeft: '2px',
                paddingRight: '4px',
                fontFamily: 'Georgia, "Times New Roman", serif',
              }}
            />
          </div>
          {editingOriginal.existingId && (
            <button
              type="button"
              onMouseDown={(e) => {
                // Prevent blur from committing before revert clicks
                e.preventDefault();
                e.stopPropagation();
              }}
              onClick={() => {
                originalEditCommittedRef.current = true;
                if (editingOriginal.existingId) {
                  onRemoveOriginalTextEdit(editingOriginal.existingId);
                }
                setEditingOriginal(null);
              }}
              aria-label="Revert to original PDF text"
              title="Restore original PDF text"
              className="absolute -top-6 right-0 p-1 rounded-md liquid-glass-pill hover:opacity-100 opacity-90"
              style={{ color: 'var(--glass-text)' }}
            >
              <RotateCcw className="w-3 h-3" />
            </button>
          )}
        </div>
      )}

      {/* Highlights Layer */}
      <div className="absolute inset-0 pointer-events-none z-20">
        {highlights.map((hl) => (
          <div key={hl.id} className="group">
            {hl.rects.map((r, i) => (
              <div
                key={i}
                onClick={(e) => {
                  if (activeTool === 'highlight') {
                    e.stopPropagation();
                    onRemoveHighlight(hl.id);
                  }
                }}
                title={activeTool === 'highlight' ? 'Click to remove highlight' : hl.quote}
                className={`absolute rounded-[2px] ${
                  activeTool === 'highlight' ? 'pointer-events-auto cursor-pointer' : 'pointer-events-none'
                }`}
                style={{
                  left: `${r.xPct * 100}%`,
                  top: `${r.yPct * 100}%`,
                  width: `${r.wPct * 100}%`,
                  height: `${r.hPct * 100}%`,
                  backgroundColor: hl.color,
                  opacity: 0.34,
                  mixBlendMode: isInvertedTheme ? 'screen' : 'multiply',
                }}
              />
            ))}
          </div>
        ))}
      </div>

      {/* Added Text Layer (in-place placement, move, resize, rotate, double-click edit) */}
      <PdfAddedTextLayer
        pageNumber={pageNumber}
        width={dimensions.width}
        height={dimensions.height}
        zoom={zoom}
        activeTool={activeTool}
        isInvertedTheme={isInvertedTheme}
        textColor={textColor}
        textEdits={textEdits}
        draft={textDraft}
        onChangeDraft={setTextDraft}
        onAddTextEdit={onAddTextEdit}
        onBeginMutation={onBeginNoteMutation}
        onUpdateTextEdit={onUpdateTextEdit}
        onRemoveTextEdit={onRemoveTextEdit}
        selectedTextId={selectedTextId}
        onSelectTextId={setSelectedTextId}
      />

      {/* Transparent Resizable Sticky Notes Layer */}
      <div className="absolute inset-0 pointer-events-none z-30">
        {notes.map((note) => (
          <StickyNoteCard
            key={note.id}
            note={note}
            zoom={zoom}
            pageEl={containerRef.current}
            isInvertedTheme={isInvertedTheme}
            fallbackTint={activeNoteTint}
            onBeginMutation={onBeginNoteMutation}
            onUpdate={(patch, recordUndo) => onUpdateNote(note.id, patch, recordUndo)}
            onDelete={() => onRemoveNote(note.id)}
          />
        ))}
      </div>
    </div>
  );
});
PdfPageView.displayName = 'PdfPageView';

interface StickyNoteCardProps {
  note: StickyNote;
  zoom: number;
  pageEl: HTMLDivElement | null;
  isInvertedTheme: boolean;
  fallbackTint: NoteTint;
  onBeginMutation: () => void;
  onUpdate: (
    patch: Partial<Omit<StickyNote, 'id' | 'pageNumber' | 'createdAt'>>,
    recordUndo?: boolean
  ) => void;
  onDelete: () => void;
}

const StickyNoteCard: React.FC<StickyNoteCardProps> = ({
  note,
  zoom,
  pageEl,
  isInvertedTheme,
  fallbackTint,
  onBeginMutation,
  onUpdate,
  onDelete,
}) => {
  const tint = NOTE_TINTS[note.tint] ?? NOTE_TINTS[fallbackTint] ?? NOTE_TINTS.amber;
  const textSessionRecordedRef = useRef(false);

  const startDrag = (e: React.PointerEvent) => {
    e.stopPropagation();
    if (!pageEl) return;
    const rect = pageEl.getBoundingClientRect();
    const startX = e.clientX;
    const startY = e.clientY;
    const origX = note.xPct;
    const origY = note.yPct;
    let moved = false;

    const onMove = (ev: PointerEvent) => {
      if (!moved) {
        moved = true;
        onBeginMutation();
      }
      const dx = (ev.clientX - startX) / rect.width;
      const dy = (ev.clientY - startY) / rect.height;
      onUpdate(
        {
          xPct: clamp(origX + dx, 0.01, 1 - note.wPct),
          yPct: clamp(origY + dy, 0.01, 1 - note.hPct),
        },
        false
      );
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const startResize = (e: React.PointerEvent) => {
    e.stopPropagation();
    if (!pageEl) return;
    const rect = pageEl.getBoundingClientRect();
    const startX = e.clientX;
    const startY = e.clientY;
    const origW = note.wPct;
    const origH = note.hPct;
    let resized = false;

    const onMove = (ev: PointerEvent) => {
      if (!resized) {
        resized = true;
        onBeginMutation();
      }
      const dx = (ev.clientX - startX) / rect.width;
      const dy = (ev.clientY - startY) / rect.height;
      onUpdate(
        {
          wPct: clamp(origW + dx, 0.16, 0.72),
          hPct: clamp(origH + dy, 0.1, 0.55),
        },
        false
      );
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const cycleTint = () => {
    const keys = Object.keys(NOTE_TINTS) as NoteTint[];
    const idx = keys.indexOf(note.tint);
    onUpdate({ tint: keys[(idx + 1) % keys.length] }, true);
  };

  return (
    <div
      data-testid={`sticky-note-${note.id}`}
      onClick={(e) => e.stopPropagation()}
      onPointerDown={(e) => e.stopPropagation()}
      className="group pointer-events-auto absolute rounded-xl flex flex-col overflow-hidden liquid-glass-note transition-shadow"
      style={{
        left: `${note.xPct * 100}%`,
        top: `${note.yPct * 100}%`,
        width: `${note.wPct * 100}%`,
        height: `${note.hPct * 100}%`,
        backgroundColor: `rgba(${tint.bgRgb}, ${Math.max(0.15, note.opacity * 0.27)})`,
        border: `1px solid ${tint.border}`,
      }}
    >
      {/* Subtle outer edge drag strip (invisible, no heading) */}
      <div
        onPointerDown={startDrag}
        title="Drag to move note"
        className="absolute inset-x-0 top-0 h-2 cursor-grab active:cursor-grabbing z-10"
      />

      {/* Hover-only corner micro-actions (no heading bar) */}
      <div className="absolute top-1.5 right-1.5 z-20 flex items-center gap-1 opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 transition-opacity">
        <button
          type="button"
          onPointerDown={startDrag}
          aria-label="Move sticky note"
          title="Drag to move"
          className="p-1 rounded-md bg-black/40 backdrop-blur-md text-current opacity-85 hover:opacity-100 cursor-grab active:cursor-grabbing"
        >
          <GripHorizontal className="w-3 h-3" />
        </button>
        <button
          type="button"
          onClick={cycleTint}
          aria-label="Change note color"
          title="Cycle color"
          className="w-3.5 h-3.5 rounded-full border border-white/75 shadow-sm"
          style={{ backgroundColor: tint.swatch }}
        />
        <button
          type="button"
          onClick={onDelete}
          aria-label="Delete sticky note"
          title="Delete note"
          className="p-1 rounded-md bg-black/40 backdrop-blur-md text-current opacity-85 hover:opacity-100"
        >
          <Trash2 className="w-3 h-3" />
        </button>
      </div>

      <textarea
        aria-label="Sticky note text"
        value={note.text}
        onFocus={() => {
          textSessionRecordedRef.current = false;
        }}
        onChange={(e) => {
          if (!textSessionRecordedRef.current) {
            textSessionRecordedRef.current = true;
            onBeginMutation();
          }
          onUpdate({ text: e.target.value }, false);
        }}
        placeholder="Write note..."
        style={{
          fontSize: `${Math.round((note.fontSize ?? 12.5) * zoom)}px`,
        }}
        className={`flex-1 w-full h-full bg-transparent resize-none p-3 leading-snug outline-none ${
          isInvertedTheme
            ? 'text-neutral-100 placeholder:text-neutral-300/60'
            : 'text-neutral-900 placeholder:text-neutral-700/60'
        }`}
      />

      <div
        onPointerDown={startResize}
        title="Drag to resize note"
        className="absolute right-1 bottom-1 w-3.5 h-3.5 cursor-nwse-resize opacity-55 group-hover:opacity-95 flex items-end justify-end"
      >
        <svg viewBox="0 0 12 12" className="w-3 h-3 stroke-current fill-none">
          <path d="M3 11L11 3M7 11L11 7" strokeWidth="1.5" strokeLinecap="round" />
        </svg>
      </div>
    </div>
  );
};
