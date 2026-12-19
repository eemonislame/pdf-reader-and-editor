import React, { memo, useEffect, useRef, useState } from 'react';
import * as pdfjsLib from 'pdfjs-dist';
import {
  ArrowUpRight,
  BookOpen,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Circle,
  Download,
  Eraser,
  FilePenLine,
  FileUp,
  FolderCode,
  Highlighter,
  Maximize2,
  MessageSquarePlus,
  Minus,
  Monitor,
  MousePointer,
  PanelLeft,
  PenTool,
  Save,
  Search,
  Shapes,
  Square,
  StickyNote as StickyNoteIcon,
  SunMoon,
  Trash2,
  Triangle,
  Type,
  Undo2,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  countAnnotationsForPage,
  DRAW_COLOR_OPTIONS,
  HIGHLIGHT_COLORS,
  PdfAnnotationStore,
  READING_THEMES,
  ReaderTool,
  ReadingTheme,
  SearchHit,
  SHAPE_OPTIONS,
  ShapeKind,
  STROKE_WIDTH_OPTIONS,
  TEXT_COLOR_OPTIONS,
  TEXT_SIZE_OPTIONS,
} from '../pdf/pdfEngine';
import { usePWAInstall } from '../hooks/usePWAInstall';

export type SidebarSection = 'pages' | 'outline' | 'notes';

export interface PdfOutlineItem {
  title: string;
  pageNumber: number | null;
}

type OpenMenuId =
  | 'highlight'
  | 'note'
  | 'text'
  | 'edit-text'
  | 'shape'
  | 'draw'
  | 'theme'
  | null;

interface ReaderOverlayChromeProps {
  visible: boolean;
  sidebarOpen: boolean;
  onToggleSidebar: () => void;
  sidebarTab: SidebarSection;
  onChangeSidebarTab: (tab: SidebarSection) => void;
  pdfDoc: pdfjsLib.PDFDocumentProxy | null;
  fileName: string;
  currentPage: number;
  numPages: number;
  zoom: number;
  theme: ReadingTheme;
  activeTool: ReaderTool;
  highlightColor: string;
  onChangeHighlightColor: (color: string) => void;
  noteFontSize: number;
  onChangeNoteFontSize: (size: number) => void;
  textColor: string;
  onChangeTextColor: (color: string) => void;
  editTextFontSize: number | null;
  onChangeEditTextFontSize: (size: number | null) => void;
  activeShapeKind: ShapeKind;
  onChangeShapeKind: (kind: ShapeKind) => void;
  shapeStrokeColor: string;
  onChangeShapeStrokeColor: (color: string) => void;
  shapeFillColor: string;
  onChangeShapeFillColor: (color: string) => void;
  shapeStrokeWidth: number;
  onChangeShapeStrokeWidth: (w: number) => void;
  shapeOpacity: number;
  onChangeShapeOpacity: (opacity: number) => void;
  drawColor: string;
  onChangeDrawColor: (color: string) => void;
  drawStrokeWidth: number;
  onChangeDrawStrokeWidth: (w: number) => void;
  drawOpacity: number;
  onChangeDrawOpacity: (opacity: number) => void;
  drawEraser: boolean;
  onChangeDrawEraser: (eraser: boolean) => void;
  annotations: PdfAnnotationStore;
  outline: PdfOutlineItem[];
  searchOpen: boolean;
  searchQuery: string;
  searchHits: SearchHit[];
  onToggleSearch: () => void;
  onChangeSearchQuery: (q: string) => void;
  onJumpToPage: (page: number) => void;
  onChangeZoom: (zoom: number) => void;
  onFitWidth: () => void;
  onChangeTheme: (theme: ReadingTheme) => void;
  onChangeTool: (tool: ReaderTool) => void;
  onOpenFilePicker: () => void;
  onExportPdf: () => void;
  onDeleteNote: (id: string) => void;
  onDeleteHighlight: (id: string) => void;
  onDeleteTextEdit: (id: string) => void;
  onDeleteOriginalTextEdit: (id: string) => void;
  onDeleteShape: (id: string) => void;
  onDeleteStroke: (id: string) => void;
  canUndo: boolean;
  onUndo: () => void;
  onOpenDesktopModal: () => void;
}

const ShapeIcon: React.FC<{ kind: ShapeKind; className?: string }> = ({ kind, className }) => {
  switch (kind) {
    case 'rect':
      return <Square className={className} />;
    case 'ellipse':
      return <Circle className={className} />;
    case 'line':
      return <Minus className={`${className ?? ''} -rotate-45`} />;
    case 'arrow':
      return <ArrowUpRight className={className} />;
    case 'triangle':
      return <Triangle className={className} />;
  }
};

const PageThumbnail: React.FC<{
  pdfDoc: pdfjsLib.PDFDocumentProxy;
  pageNumber: number;
  theme: ReadingTheme;
}> = memo(({ pdfDoc, pageNumber, theme }) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    let cancelled = false;
    let task: pdfjsLib.RenderTask | null = null;
    const renderThumb = async () => {
      const page = await pdfDoc.getPage(pageNumber);
      if (cancelled) return;
      const base = page.getViewport({ scale: 1 });
      const scale = 140 / base.width;
      const viewport = page.getViewport({ scale });
      const canvas = canvasRef.current;
      if (!canvas || cancelled) return;
      canvas.width = Math.floor(viewport.width);
      canvas.height = Math.floor(viewport.height);
      const ctx = canvas.getContext('2d', { alpha: false });
      if (!ctx) return;
      task = page.render({ canvasContext: ctx, canvas, viewport });
      try {
        await task.promise;
      } catch {
        // Ignore cancelled thumbnail render
      }
    };
    void renderThumb();
    return () => {
      cancelled = true;
      task?.cancel();
    };
  }, [pdfDoc, pageNumber]);

  return (
    <canvas
      ref={canvasRef}
      className="folio-pdf-canvas w-full h-auto block rounded-[2px] bg-white"
      style={{ filter: READING_THEMES[theme].pageFilter }}
    />
  );
});
PageThumbnail.displayName = 'PageThumbnail';

export const ReaderOverlayChrome: React.FC<ReaderOverlayChromeProps> = memo(({
  visible,
  sidebarOpen,
  onToggleSidebar,
  sidebarTab,
  onChangeSidebarTab,
  pdfDoc,
  fileName,
  currentPage,
  numPages,
  zoom,
  theme,
  activeTool,
  highlightColor,
  onChangeHighlightColor,
  noteFontSize,
  onChangeNoteFontSize,
  textColor,
  onChangeTextColor,
  editTextFontSize,
  onChangeEditTextFontSize,
  activeShapeKind,
  onChangeShapeKind,
  shapeStrokeColor,
  onChangeShapeStrokeColor,
  shapeFillColor,
  onChangeShapeFillColor,
  shapeStrokeWidth,
  onChangeShapeStrokeWidth,
  shapeOpacity,
  onChangeShapeOpacity,
  drawColor,
  onChangeDrawColor,
  drawStrokeWidth,
  onChangeDrawStrokeWidth,
  drawOpacity,
  onChangeDrawOpacity,
  drawEraser,
  onChangeDrawEraser,
  annotations,
  outline,
  searchOpen,
  searchQuery,
  searchHits,
  onToggleSearch,
  onChangeSearchQuery,
  onJumpToPage,
  onChangeZoom,
  onFitWidth,
  onChangeTheme,
  onChangeTool,
  onOpenFilePicker,
  onExportPdf,
  onDeleteNote,
  onDeleteHighlight,
  onDeleteTextEdit,
  onDeleteOriginalTextEdit,
  onDeleteShape,
  onDeleteStroke,
  canUndo,
  onUndo,
  onOpenDesktopModal,
}) => {
  const [pageInput, setPageInput] = useState(String(currentPage));
  const [openMenu, setOpenMenu] = useState<OpenMenuId>(null);
  const headerRef = useRef<HTMLElement>(null);
  const { isInstallable, isInstalled, install } = usePWAInstall();

  useEffect(() => {
    setPageInput(String(currentPage));
  }, [currentPage]);

  useEffect(() => {
    if (!visible) setOpenMenu(null);
  }, [visible]);

  useEffect(() => {
    if (!openMenu) return;
    const onPointerDown = (e: PointerEvent) => {
      if (headerRef.current && !headerRef.current.contains(e.target as Node)) {
        setOpenMenu(null);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpenMenu(null);
      }
    };
    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [openMenu]);

  const stop = (e: React.SyntheticEvent) => e.stopPropagation();

  const shapesList = annotations.shapes ?? [];
  const strokesList = annotations.strokes ?? [];
  const totalNoteCount =
    annotations.notes.length +
    annotations.highlights.length +
    annotations.textEdits.length +
    annotations.originalTextEdits.length +
    shapesList.length +
    strokesList.length;

  const toolItems: Array<{
    id: 'highlight' | 'note' | 'text' | 'edit-text' | 'shape' | 'draw';
    label: string;
    optionsLabel: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    { id: 'highlight', label: 'Highlight', optionsLabel: 'Highlight color options', icon: Highlighter },
    { id: 'note', label: 'Sticky Note', optionsLabel: 'Sticky note text size options', icon: MessageSquarePlus },
    { id: 'text', label: 'Add Text', optionsLabel: 'Add text color options', icon: Type },
    { id: 'edit-text', label: 'Edit Text', optionsLabel: 'Edit text size options', icon: FilePenLine },
    { id: 'shape', label: 'Shapes', optionsLabel: 'Shape options', icon: Shapes },
    { id: 'draw', label: 'Free Draw', optionsLabel: 'Drawing options', icon: PenTool },
  ];

  return (
    <>
      {/* Sleek Icon-First Liquid Glass Top Toolbar — zero overlap across desktop & compact widths */}
      <header
        ref={headerRef}
        aria-hidden={!visible}
        data-testid="reader-topbar"
        onClick={stop}
        onPointerDown={stop}
        onPointerUp={stop}
        className={`fixed top-3 left-3 right-3 z-40 h-12 rounded-2xl liquid-glass-surface px-2.5 flex items-center justify-between gap-2 transition-[opacity,transform] duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] select-none ${
          visible
            ? 'opacity-100 translate-y-0 scale-100 pointer-events-auto'
            : 'liquid-glass-off opacity-0 -translate-y-4 scale-[0.985] pointer-events-none'
        }`}
      >
        {/* Left Zone: Sidebar Toggle + Compact Title + Page Stepper */}
        <div className="flex items-center gap-1.5 min-w-0 shrink">
          <button
            type="button"
            tabIndex={visible ? 0 : -1}
            onClick={onToggleSidebar}
            aria-label="Toggle Pages Sidebar"
            aria-expanded={sidebarOpen}
            title="Pages & Notes Sidebar"
            className="p-2 rounded-lg transition-colors shrink-0 hover:bg-[var(--glass-control-hover)]"
            style={
              sidebarOpen
                ? {
                    backgroundColor: 'var(--glass-accent-bg)',
                    color: 'var(--glass-accent-text)',
                    boxShadow: 'var(--glass-accent-shadow)',
                  }
                : { color: 'var(--glass-muted)' }
            }
          >
            <PanelLeft className="w-4 h-4" />
          </button>

          <span
            className="hidden md:block text-[12.5px] font-medium truncate max-w-[125px] pr-2 border-r"
            style={{ color: 'var(--glass-text)', borderColor: 'var(--glass-border)' }}
            title={fileName}
          >
            {fileName}
          </span>

          <div className="flex items-center gap-0.5 shrink-0">
            <button
              type="button"
              tabIndex={visible ? 0 : -1}
              onClick={() => onJumpToPage(Math.max(1, currentPage - 1))}
              disabled={currentPage <= 1}
              aria-label="Previous Page"
              title="Previous Page"
              className="p-1.5 rounded-lg hover:bg-[var(--glass-control-hover)] disabled:opacity-30 transition-colors"
              style={{ color: 'var(--glass-muted)' }}
            >
              <ChevronLeft className="w-3.5 h-3.5" />
            </button>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const n = Number(pageInput);
                if (Number.isFinite(n)) onJumpToPage(n);
              }}
              className="flex items-center gap-1 text-[11.5px] font-mono tabular-nums"
            >
              <input
                type="text"
                tabIndex={visible ? 0 : -1}
                aria-label="Current Page"
                value={pageInput}
                onChange={(e) => setPageInput(e.target.value)}
                onBlur={() => {
                  const n = Number(pageInput);
                  if (Number.isFinite(n)) onJumpToPage(n);
                }}
                className="w-8 border rounded-md px-1 py-0.5 text-center outline-none"
                style={{
                  backgroundColor: 'var(--glass-input-bg)',
                  borderColor: 'var(--glass-border)',
                  color: 'var(--glass-text)',
                }}
              />
              <span style={{ color: 'var(--glass-muted)' }}>/ {numPages || 1}</span>
            </form>
            <button
              type="button"
              tabIndex={visible ? 0 : -1}
              onClick={() => onJumpToPage(Math.min(numPages, currentPage + 1))}
              disabled={currentPage >= numPages}
              aria-label="Next Page"
              title="Next Page"
              className="p-1.5 rounded-lg hover:bg-[var(--glass-control-hover)] disabled:opacity-30 transition-colors"
              style={{ color: 'var(--glass-muted)' }}
            >
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Center Zone: Icon-Only Annotation, Edit, Shape, Free Draw, Undo & Search */}
        <div
          className="flex items-center gap-0.5 p-1 rounded-xl border shrink-0"
          style={{
            backgroundColor: 'var(--glass-control-bg)',
            borderColor: 'var(--glass-border)',
          }}
        >
          <button
            type="button"
            tabIndex={visible ? 0 : -1}
            onClick={() => {
              onChangeTool('read');
              setOpenMenu(null);
            }}
            aria-label="Read"
            aria-pressed={activeTool === 'read'}
            title="Read & Select Text"
            className={`p-1.5 rounded-lg transition-all shrink-0 ${
              activeTool === 'read' ? '' : 'hover:bg-[var(--glass-control-hover)]'
            }`}
            style={
              activeTool === 'read'
                ? {
                    backgroundColor: 'var(--glass-accent-bg)',
                    color: 'var(--glass-accent-text)',
                    boxShadow: 'var(--glass-accent-shadow)',
                  }
                : { color: 'var(--glass-text)' }
            }
          >
            <MousePointer className="w-3.5 h-3.5" />
          </button>

          {toolItems.map((tool) => {
            const Icon = tool.icon;
            const active = activeTool === tool.id;
            const menuOpen = openMenu === tool.id;

            return (
              <div
                key={tool.id}
                className="relative flex items-center rounded-lg transition-all shrink-0"
                style={
                  active
                    ? {
                        backgroundColor: 'var(--glass-accent-bg)',
                        color: 'var(--glass-accent-text)',
                        boxShadow: 'var(--glass-accent-shadow)',
                      }
                    : { color: 'var(--glass-text)' }
                }
              >
                <button
                  type="button"
                  tabIndex={visible ? 0 : -1}
                  onClick={() => {
                    onChangeTool(tool.id);
                    setOpenMenu(null);
                  }}
                  aria-label={tool.label}
                  aria-pressed={active}
                  title={tool.label}
                  className={`flex items-center gap-1 pl-1.5 pr-0.5 py-1.5 rounded-l-lg transition-colors ${
                    active ? '' : 'hover:bg-[var(--glass-control-hover)]'
                  }`}
                >
                  {tool.id === 'shape' ? (
                    <ShapeIcon kind={activeShapeKind} className="w-3.5 h-3.5" />
                  ) : tool.id === 'draw' && drawEraser ? (
                    <Eraser className="w-3.5 h-3.5" />
                  ) : (
                    <Icon className="w-3.5 h-3.5" />
                  )}
                  {tool.id === 'highlight' && (
                    <span
                      aria-hidden="true"
                      className="w-1.5 h-1.5 rounded-full border border-black/25 shrink-0"
                      style={{ backgroundColor: highlightColor }}
                    />
                  )}
                  {tool.id === 'text' && (
                    <span
                      aria-hidden="true"
                      className="w-1.5 h-1.5 rounded-full border border-white/30 shrink-0"
                      style={{ backgroundColor: textColor }}
                    />
                  )}
                  {tool.id === 'shape' && (
                    <span
                      aria-hidden="true"
                      className="w-1.5 h-1.5 rounded-full border border-white/25 shrink-0"
                      style={{ backgroundColor: shapeStrokeColor }}
                    />
                  )}
                  {tool.id === 'draw' && !drawEraser && (
                    <span
                      aria-hidden="true"
                      className="w-1.5 h-1.5 rounded-full border border-white/25 shrink-0"
                      style={{ backgroundColor: drawColor }}
                    />
                  )}
                </button>

                <button
                  type="button"
                  tabIndex={visible ? 0 : -1}
                  aria-label={tool.optionsLabel}
                  aria-haspopup="menu"
                  aria-expanded={menuOpen}
                  title={tool.optionsLabel}
                  onClick={() => setOpenMenu((m) => (m === tool.id ? null : tool.id))}
                  className={`px-0.5 py-1.5 rounded-r-lg transition-colors flex items-center justify-center ${
                    active ? 'hover:bg-black/10' : 'hover:bg-[var(--glass-control-hover)]'
                  }`}
                >
                  <ChevronDown
                    className={`w-2.5 h-2.5 transition-transform duration-150 ${
                      menuOpen ? 'rotate-180' : ''
                    }`}
                  />
                </button>

                {menuOpen && (
                  <div
                    role="menu"
                    aria-label={tool.optionsLabel}
                    data-testid={`tool-dropdown-${tool.id}`}
                    className={`absolute top-[calc(100%+10px)] z-50 liquid-glass-menu rounded-xl p-2 flex flex-col gap-1 ${
                      tool.id === 'shape' || tool.id === 'draw'
                        ? 'right-0 sm:left-0 sm:right-auto min-w-[224px]'
                        : 'left-0 min-w-[168px]'
                    }`}
                  >
                    {tool.id === 'highlight' && (
                      <>
                        <div
                          className="px-1.5 py-0.5 text-[10.5px] font-semibold"
                          style={{ color: 'var(--glass-muted)' }}
                        >
                          Highlighter Color
                        </div>
                        {HIGHLIGHT_COLORS.map((c) => {
                          const selected = highlightColor === c.value;
                          return (
                            <button
                              key={c.id}
                              type="button"
                              role="menuitemradio"
                              aria-checked={selected}
                              onClick={() => {
                                onChangeHighlightColor(c.value);
                                onChangeTool('highlight');
                                setOpenMenu(null);
                              }}
                              className="w-full flex items-center justify-between gap-2 px-2 py-1.5 rounded-lg text-[12px] hover:bg-[var(--glass-control-hover)] transition-colors whitespace-nowrap"
                              style={{ color: 'var(--glass-text)' }}
                            >
                              <span className="flex items-center gap-2">
                                <span
                                  className="w-3.5 h-3.5 rounded-full border border-black/20 shrink-0"
                                  style={{ backgroundColor: c.value }}
                                />
                                <span>{c.label}</span>
                              </span>
                              {selected && <Check className="w-3.5 h-3.5" />}
                            </button>
                          );
                        })}
                      </>
                    )}

                    {tool.id === 'text' && (
                      <>
                        <div
                          className="px-1.5 py-0.5 text-[10.5px] font-semibold"
                          style={{ color: 'var(--glass-muted)' }}
                        >
                          Text Color
                        </div>
                        {TEXT_COLOR_OPTIONS.map((c) => {
                          const selected = textColor === c.value;
                          return (
                            <button
                              key={c.id}
                              type="button"
                              role="menuitemradio"
                              aria-checked={selected}
                              onClick={() => {
                                onChangeTextColor(c.value);
                                onChangeTool('text');
                                setOpenMenu(null);
                              }}
                              className="w-full flex items-center justify-between gap-2 px-2 py-1.5 rounded-lg text-[12px] hover:bg-[var(--glass-control-hover)] transition-colors whitespace-nowrap"
                              style={{ color: 'var(--glass-text)' }}
                            >
                              <span className="flex items-center gap-2">
                                <span
                                  className="w-3.5 h-3.5 rounded-full border border-white/25 shrink-0"
                                  style={{ backgroundColor: c.value }}
                                />
                                <span>{c.label}</span>
                              </span>
                              {selected && <Check className="w-3.5 h-3.5" />}
                            </button>
                          );
                        })}
                      </>
                    )}

                    {tool.id === 'note' && (
                      <>
                        <div
                          className="px-1.5 py-0.5 text-[10.5px] font-semibold"
                          style={{ color: 'var(--glass-muted)' }}
                        >
                          Note Text Size
                        </div>
                        {TEXT_SIZE_OPTIONS.map((size) => {
                          const selected = noteFontSize === size;
                          return (
                            <button
                              key={size}
                              type="button"
                              role="menuitemradio"
                              aria-checked={selected}
                              onClick={() => {
                                onChangeNoteFontSize(size);
                                onChangeTool('note');
                                setOpenMenu(null);
                              }}
                              className="w-full flex items-center justify-between gap-2 px-2 py-1.5 rounded-lg text-[12px] hover:bg-[var(--glass-control-hover)] transition-colors whitespace-nowrap"
                              style={{ color: 'var(--glass-text)' }}
                            >
                              <span className="font-mono tabular-nums">{size} px</span>
                              {selected && <Check className="w-3.5 h-3.5" />}
                            </button>
                          );
                        })}
                      </>
                    )}

                    {tool.id === 'edit-text' && (
                      <>
                        <div
                          className="px-1.5 py-0.5 text-[10.5px] font-semibold"
                          style={{ color: 'var(--glass-muted)' }}
                        >
                          Edit Text Size
                        </div>
                        <button
                          type="button"
                          role="menuitemradio"
                          aria-checked={editTextFontSize === null}
                          onClick={() => {
                            onChangeEditTextFontSize(null);
                            onChangeTool('edit-text');
                            setOpenMenu(null);
                          }}
                          className="w-full flex items-center justify-between gap-2 px-2 py-1.5 rounded-lg text-[12px] hover:bg-[var(--glass-control-hover)] transition-colors whitespace-nowrap"
                          style={{ color: 'var(--glass-text)' }}
                        >
                          <span>Match Original</span>
                          {editTextFontSize === null && <Check className="w-3.5 h-3.5" />}
                        </button>
                        {TEXT_SIZE_OPTIONS.map((size) => {
                          const selected = editTextFontSize === size;
                          return (
                            <button
                              key={size}
                              type="button"
                              role="menuitemradio"
                              aria-checked={selected}
                              onClick={() => {
                                onChangeEditTextFontSize(size);
                                onChangeTool('edit-text');
                                setOpenMenu(null);
                              }}
                              className="w-full flex items-center justify-between gap-2 px-2 py-1.5 rounded-lg text-[12px] hover:bg-[var(--glass-control-hover)] transition-colors whitespace-nowrap"
                              style={{ color: 'var(--glass-text)' }}
                            >
                              <span className="font-mono tabular-nums">{size} px</span>
                              {selected && <Check className="w-3.5 h-3.5" />}
                            </button>
                          );
                        })}
                      </>
                    )}

                    {tool.id === 'shape' && (
                      <div className="flex flex-col gap-2">
                        <div>
                          <div
                            className="px-1 py-0.5 text-[10.5px] font-semibold mb-1"
                            style={{ color: 'var(--glass-muted)' }}
                          >
                            Shape
                          </div>
                          <div className="grid grid-cols-5 gap-1">
                            {SHAPE_OPTIONS.map((s) => {
                              const selected = activeShapeKind === s.id;
                              return (
                                <button
                                  key={s.id}
                                  type="button"
                                  role="menuitemradio"
                                  aria-label={s.label}
                                  aria-checked={selected}
                                  title={s.label}
                                  onClick={() => {
                                    onChangeShapeKind(s.id);
                                    onChangeTool('shape');
                                  }}
                                  className="p-2 rounded-lg flex items-center justify-center transition-colors hover:bg-[var(--glass-control-hover)]"
                                  style={
                                    selected
                                      ? {
                                          backgroundColor: 'var(--glass-accent-bg)',
                                          color: 'var(--glass-accent-text)',
                                        }
                                      : { color: 'var(--glass-text)' }
                                  }
                                >
                                  <ShapeIcon kind={s.id} className="w-4 h-4" />
                                </button>
                              );
                            })}
                          </div>
                        </div>

                        <div>
                          <div
                            className="px-1 py-0.5 text-[10.5px] font-semibold mb-1"
                            style={{ color: 'var(--glass-muted)' }}
                          >
                            Color
                          </div>
                          <div className="flex items-center gap-1.5 px-1">
                            {DRAW_COLOR_OPTIONS.map((c) => {
                              const selected = shapeStrokeColor === c.value;
                              return (
                                <button
                                  key={c.id}
                                  type="button"
                                  aria-label={`Shape stroke ${c.label}`}
                                  onClick={() => {
                                    onChangeShapeStrokeColor(c.value);
                                    if (shapeFillColor !== 'transparent') {
                                      onChangeShapeFillColor(c.value);
                                    }
                                    onChangeTool('shape');
                                  }}
                                  className={`w-5 h-5 rounded-full border transition-transform ${
                                    selected ? 'scale-115 border-white ring-1 ring-black/30' : ''
                                  }`}
                                  style={{
                                    backgroundColor: c.value,
                                    borderColor: selected
                                      ? undefined
                                      : c.value === '#18181b'
                                      ? 'var(--glass-muted)'
                                      : 'rgba(255,255,255,0.2)',
                                  }}
                                />
                              );
                            })}
                          </div>
                        </div>

                        <div className="flex items-center justify-between gap-2 px-1">
                          <span className="text-[11px]" style={{ color: 'var(--glass-muted)' }}>
                            Fill
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              onChangeShapeFillColor(
                                shapeFillColor === 'transparent' ? shapeStrokeColor : 'transparent'
                              );
                              onChangeTool('shape');
                            }}
                            className="px-2 py-0.5 rounded-md border text-[11px] font-medium hover:bg-[var(--glass-control-hover)]"
                            style={{
                              borderColor: 'var(--glass-border)',
                              backgroundColor:
                                shapeFillColor === 'transparent'
                                  ? 'transparent'
                                  : 'var(--glass-active-tab-bg)',
                              color: 'var(--glass-text)',
                            }}
                          >
                            {shapeFillColor === 'transparent' ? 'Off' : 'On'}
                          </button>
                        </div>

                        <div className="px-1">
                          <div
                            className="flex items-center justify-between text-[11px] mb-1"
                            style={{ color: 'var(--glass-muted)' }}
                          >
                            <span>Thickness</span>
                            <span className="font-mono tabular-nums">{shapeStrokeWidth} px</span>
                          </div>
                          <div className="flex items-center gap-1">
                            {STROKE_WIDTH_OPTIONS.map((w) => (
                              <button
                                key={w}
                                type="button"
                                onClick={() => {
                                  onChangeShapeStrokeWidth(w);
                                  onChangeTool('shape');
                                }}
                                className="flex-1 py-1 rounded-md text-[10.5px] font-mono tabular-nums hover:bg-[var(--glass-control-hover)]"
                                style={
                                  shapeStrokeWidth === w
                                    ? {
                                        backgroundColor: 'var(--glass-accent-bg)',
                                        color: 'var(--glass-accent-text)',
                                      }
                                    : { color: 'var(--glass-text)' }
                                }
                              >
                                {w}
                              </button>
                            ))}
                          </div>
                        </div>

                        <div className="px-1">
                          <div
                            className="flex items-center justify-between text-[11px] mb-1"
                            style={{ color: 'var(--glass-muted)' }}
                          >
                            <span>Opacity</span>
                            <span className="font-mono tabular-nums">
                              {Math.round(shapeOpacity * 100)}%
                            </span>
                          </div>
                          <input
                            type="range"
                            min={0.2}
                            max={1}
                            step={0.05}
                            value={shapeOpacity}
                            onChange={(e) => onChangeShapeOpacity(Number(e.target.value))}
                            className="w-full accent-current"
                            style={{ color: 'var(--glass-text)' }}
                          />
                        </div>
                      </div>
                    )}

                    {tool.id === 'draw' && (
                      <div className="flex flex-col gap-2">
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => {
                              onChangeDrawEraser(false);
                              onChangeTool('draw');
                            }}
                            className="flex-1 flex items-center justify-center gap-1.5 py-1.5 rounded-lg text-[11.5px] font-medium hover:bg-[var(--glass-control-hover)]"
                            style={
                              !drawEraser
                                ? {
                                    backgroundColor: 'var(--glass-accent-bg)',
                                    color: 'var(--glass-accent-text)',
                                  }
                                : { color: 'var(--glass-text)' }
                            }
                          >
                            <PenTool className="w-3.5 h-3.5" />
                            <span>Pen</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              onChangeDrawEraser(true);
                              onChangeTool('draw');
                            }}
                            className="flex-1 flex items-center justify-center gap-1.5 py-1.5 rounded-lg text-[11.5px] font-medium hover:bg-[var(--glass-control-hover)]"
                            style={
                              drawEraser
                                ? {
                                    backgroundColor: 'var(--glass-accent-bg)',
                                    color: 'var(--glass-accent-text)',
                                  }
                                : { color: 'var(--glass-text)' }
                            }
                          >
                            <Eraser className="w-3.5 h-3.5" />
                            <span>Eraser</span>
                          </button>
                        </div>

                        <div>
                          <div
                            className="px-1 py-0.5 text-[10.5px] font-semibold mb-1"
                            style={{ color: 'var(--glass-muted)' }}
                          >
                            Ink Color
                          </div>
                          <div className="flex items-center gap-1.5 px-1">
                            {DRAW_COLOR_OPTIONS.map((c) => {
                              const selected = drawColor === c.value;
                              return (
                                <button
                                  key={c.id}
                                  type="button"
                                  aria-label={`Draw ink ${c.label}`}
                                  onClick={() => {
                                    onChangeDrawColor(c.value);
                                    onChangeDrawEraser(false);
                                    onChangeTool('draw');
                                  }}
                                  className={`w-5 h-5 rounded-full border transition-transform ${
                                    selected ? 'scale-115 border-white ring-1 ring-black/30' : ''
                                  }`}
                                  style={{
                                    backgroundColor: c.value,
                                    borderColor: selected
                                      ? undefined
                                      : c.value === '#18181b'
                                      ? 'var(--glass-muted)'
                                      : 'rgba(255,255,255,0.2)',
                                  }}
                                />
                              );
                            })}
                          </div>
                        </div>

                        <div className="px-1">
                          <div
                            className="flex items-center justify-between text-[11px] mb-1"
                            style={{ color: 'var(--glass-muted)' }}
                          >
                            <span>Brush Size</span>
                            <span className="font-mono tabular-nums">{drawStrokeWidth} px</span>
                          </div>
                          <div className="flex items-center gap-1">
                            {STROKE_WIDTH_OPTIONS.map((w) => (
                              <button
                                key={w}
                                type="button"
                                onClick={() => {
                                  onChangeDrawStrokeWidth(w);
                                  onChangeDrawEraser(false);
                                  onChangeTool('draw');
                                }}
                                className="flex-1 py-1 rounded-md text-[10.5px] font-mono tabular-nums hover:bg-[var(--glass-control-hover)]"
                                style={
                                  drawStrokeWidth === w
                                    ? {
                                        backgroundColor: 'var(--glass-accent-bg)',
                                        color: 'var(--glass-accent-text)',
                                      }
                                    : { color: 'var(--glass-text)' }
                                }
                              >
                                {w}
                              </button>
                            ))}
                          </div>
                        </div>

                        <div className="px-1">
                          <div
                            className="flex items-center justify-between text-[11px] mb-1"
                            style={{ color: 'var(--glass-muted)' }}
                          >
                            <span>Opacity</span>
                            <span className="font-mono tabular-nums">
                              {Math.round(drawOpacity * 100)}%
                            </span>
                          </div>
                          <input
                            type="range"
                            min={0.25}
                            max={1}
                            step={0.05}
                            value={drawOpacity}
                            onChange={(e) => onChangeDrawOpacity(Number(e.target.value))}
                            className="w-full accent-current"
                            style={{ color: 'var(--glass-text)' }}
                          />
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}

          <div className="w-px h-4 mx-0.5" style={{ backgroundColor: 'var(--glass-border)' }} />

          <button
            type="button"
            tabIndex={visible ? 0 : -1}
            onClick={onUndo}
            disabled={!canUndo}
            aria-label="Undo"
            title="Undo (Ctrl+Z)"
            className="p-1.5 rounded-lg hover:bg-[var(--glass-control-hover)] disabled:opacity-30 disabled:hover:bg-transparent transition-colors shrink-0"
            style={{ color: 'var(--glass-text)' }}
          >
            <Undo2 className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            tabIndex={visible ? 0 : -1}
            onClick={onToggleSearch}
            aria-label="Search PDF"
            aria-pressed={searchOpen}
            title="Search PDF (Ctrl+F)"
            className="p-1.5 rounded-lg hover:bg-[var(--glass-control-hover)] transition-colors shrink-0"
            style={
              searchOpen
                ? {
                    backgroundColor: 'var(--glass-active-tab-bg)',
                    color: 'var(--glass-text)',
                  }
                : { color: 'var(--glass-text)' }
            }
          >
            <Search className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Right Zone: Compact Zoom, Icon-Only Theme Dropdown, Open, Save & Desktop */}
        <div className="flex items-center gap-1 shrink-0">
          <div
            className="flex items-center gap-0.5 px-1 py-0.5 rounded-xl border"
            style={{
              backgroundColor: 'var(--glass-control-bg)',
              borderColor: 'var(--glass-border)',
            }}
          >
            <button
              type="button"
              tabIndex={visible ? 0 : -1}
              onClick={() => onChangeZoom(zoom - 0.15)}
              aria-label="PDF Zoom Out"
              title="Zoom out PDF (Ctrl+-)"
              className="p-1 rounded-lg hover:bg-[var(--glass-control-hover)] transition-colors"
              style={{ color: 'var(--glass-muted)' }}
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              tabIndex={visible ? 0 : -1}
              onClick={() => onChangeZoom(1.0)}
              aria-label="Reset PDF zoom to 100%"
              title="Reset PDF zoom to 100% (Ctrl+0)"
              className="w-10 text-center font-mono text-[11px] hover:bg-[var(--glass-control-hover)] rounded-md py-0.5 tabular-nums transition-colors"
              style={{ color: 'var(--glass-text)' }}
            >
              {Math.round(zoom * 100)}%
            </button>
            <button
              type="button"
              tabIndex={visible ? 0 : -1}
              onClick={() => onChangeZoom(zoom + 0.15)}
              aria-label="PDF Zoom In"
              title="Zoom in PDF (Ctrl++)"
              className="p-1 rounded-lg hover:bg-[var(--glass-control-hover)] transition-colors"
              style={{ color: 'var(--glass-muted)' }}
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              tabIndex={visible ? 0 : -1}
              onClick={onFitWidth}
              aria-label="Fit Page Width"
              title="Fit PDF Width"
              className="p-1 rounded-lg hover:bg-[var(--glass-control-hover)] transition-colors"
              style={{ color: 'var(--glass-muted)' }}
            >
              <Maximize2 className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Icon-Only Theme Selector Dropdown */}
          <div className="relative">
            <button
              type="button"
              tabIndex={visible ? 0 : -1}
              aria-label="Reading Theme"
              aria-haspopup="menu"
              aria-expanded={openMenu === 'theme'}
              title={`Theme: ${READING_THEMES[theme].label}`}
              onClick={() => setOpenMenu((m) => (m === 'theme' ? null : 'theme'))}
              className="p-2 rounded-lg border hover:bg-[var(--glass-control-hover)] transition-colors flex items-center gap-1"
              style={{
                backgroundColor: 'var(--glass-control-bg)',
                borderColor: 'var(--glass-border)',
                color: 'var(--glass-text)',
              }}
            >
              <SunMoon className="w-3.5 h-3.5" />
            </button>

            {openMenu === 'theme' && (
              <div
                role="menu"
                aria-label="Reading Theme"
                data-testid="theme-dropdown"
                className="absolute right-0 top-[calc(100%+10px)] z-50 min-w-[164px] liquid-glass-menu rounded-xl p-1.5 flex flex-col gap-0.5"
              >
                <div
                  className="px-2 py-1 text-[10.5px] font-semibold"
                  style={{ color: 'var(--glass-muted)' }}
                >
                  Reading Theme
                </div>
                {Object.values(READING_THEMES).map((t) => {
                  const selected = theme === t.id;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      role="menuitemradio"
                      aria-checked={selected}
                      onClick={() => {
                        onChangeTheme(t.id);
                        setOpenMenu(null);
                      }}
                      className="w-full flex items-center justify-between gap-2 px-2 py-1.5 rounded-lg text-[12px] hover:bg-[var(--glass-control-hover)] transition-colors whitespace-nowrap"
                      style={{ color: 'var(--glass-text)' }}
                    >
                      <span className="flex items-center gap-2">
                        <span
                          className="w-3.5 h-3.5 rounded-full border border-white/25 shrink-0"
                          style={{ backgroundColor: t.backdropBg }}
                        />
                        <span>{t.label}</span>
                      </span>
                      {selected && <Check className="w-3.5 h-3.5" />}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <button
            type="button"
            tabIndex={visible ? 0 : -1}
            onClick={onOpenFilePicker}
            aria-label="Open PDF"
            title="Open PDF (Ctrl+O)"
            className="p-2 rounded-lg border hover:bg-[var(--glass-control-hover)] transition-colors"
            style={{
              backgroundColor: 'var(--glass-control-bg)',
              borderColor: 'var(--glass-border)',
              color: 'var(--glass-text)',
            }}
          >
            <FileUp className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            tabIndex={visible ? 0 : -1}
            onClick={onExportPdf}
            aria-label="Save PDF"
            title="Save PDF (Ctrl+S)"
            className="p-2 rounded-lg transition-all hover:opacity-95"
            style={{
              backgroundColor: 'var(--glass-accent-bg)',
              color: 'var(--glass-accent-text)',
              boxShadow: 'var(--glass-accent-shadow)',
            }}
          >
            <Save className="w-3.5 h-3.5" />
          </button>

          {isInstallable && !isInstalled ? (
            <button
              type="button"
              tabIndex={visible ? 0 : -1}
              onClick={() => void install()}
              aria-label="Install Desktop App"
              className="p-2 rounded-lg border hover:bg-[var(--glass-control-hover)] transition-colors"
              style={{
                backgroundColor: 'var(--glass-control-bg)',
                borderColor: 'var(--glass-border)',
                color: 'var(--glass-text)',
              }}
              title="Install Standalone Desktop App"
            >
              <Download className="w-3.5 h-3.5" />
            </button>
          ) : (
            <button
              type="button"
              tabIndex={visible ? 0 : -1}
              onClick={onOpenDesktopModal}
              aria-label="Desktop App Setup"
              className="p-2 rounded-lg border hover:bg-[var(--glass-control-hover)] transition-colors"
              style={{
                backgroundColor: 'var(--glass-control-bg)',
                borderColor: 'var(--glass-border)',
                color: 'var(--glass-text)',
              }}
              title="Standalone Desktop App & Shortcuts"
            >
              <Monitor className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </header>

      {/* Search Popover when Search is toggled inside Top Bar */}
      {visible && searchOpen && (
        <div
          onClick={stop}
          onPointerDown={stop}
          onPointerUp={stop}
          className="fixed top-[68px] right-3 z-40 w-80 liquid-glass-menu rounded-2xl p-3 text-[12px]"
        >
          <div className="flex items-center gap-2">
            <Search className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--glass-muted)' }} />
            <input
              type="text"
              autoFocus
              value={searchQuery}
              onChange={(e) => onChangeSearchQuery(e.target.value)}
              placeholder="Find text in document..."
              className="flex-1 border rounded-lg px-2 py-1 outline-none"
              style={{
                backgroundColor: 'var(--glass-input-bg)',
                borderColor: 'var(--glass-border)',
                color: 'var(--glass-text)',
              }}
            />
            <button
              type="button"
              onClick={onToggleSearch}
              aria-label="Close Search"
              className="p-1 rounded-md hover:bg-[var(--glass-control-hover)]"
              style={{ color: 'var(--glass-muted)' }}
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          {searchQuery.trim() && (
            <div className="mt-2.5 max-h-56 overflow-y-auto flex flex-col gap-1">
              {searchHits.length === 0 ? (
                <div className="py-2 text-center" style={{ color: 'var(--glass-muted)' }}>
                  No matches found
                </div>
              ) : (
                searchHits.map((hit, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => onJumpToPage(hit.pageNumber)}
                    className="w-full text-left px-2 py-1.5 rounded-lg hover:bg-[var(--glass-control-hover)] transition-colors"
                  >
                    <div
                      className="font-mono text-[10.5px] font-semibold"
                      style={{ color: 'var(--glass-text)' }}
                    >
                      Page {hit.pageNumber}
                    </div>
                    <div className="line-clamp-2" style={{ color: 'var(--glass-muted)' }}>
                      {hit.snippet}
                    </div>
                  </button>
                ))
              )}
            </div>
          )}
        </div>
      )}

      {/* Floating Liquid Glass Left Overlay Sidebar Drawer */}
      <aside
        aria-hidden={!(visible && sidebarOpen)}
        aria-label="Document Navigation Sidebar"
        data-testid="reader-sidebar"
        onClick={stop}
        onPointerDown={stop}
        onPointerUp={stop}
        className={`fixed top-[68px] left-3 bottom-3 z-35 w-[256px] rounded-2xl liquid-glass-surface flex flex-col overflow-hidden transition-[opacity,transform] duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] select-none ${
          visible && sidebarOpen
            ? 'opacity-100 translate-x-0 scale-100 pointer-events-auto'
            : 'liquid-glass-off opacity-0 -translate-x-5 scale-[0.985] pointer-events-none'
        }`}
      >
        <div
          className="flex items-center border-b p-2 gap-1"
          style={{ borderColor: 'var(--glass-border)' }}
        >
          {(
            [
              { id: 'pages', label: 'Pages' },
              { id: 'outline', label: 'Outline' },
              { id: 'notes', label: 'Notes' },
            ] as { id: SidebarSection; label: string }[]
          ).map((tab) => {
            const active = sidebarTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                tabIndex={visible && sidebarOpen ? 0 : -1}
                onClick={() => onChangeSidebarTab(tab.id)}
                className="flex-1 py-1.5 text-[11.5px] font-medium rounded-lg transition-all hover:bg-[var(--glass-control-hover)]"
                style={
                  active
                    ? {
                        backgroundColor: 'var(--glass-active-tab-bg)',
                        color: 'var(--glass-text)',
                        boxShadow: 'inset 0 1px 0 var(--glass-specular)',
                      }
                    : { color: 'var(--glass-muted)' }
                }
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        <div className="flex-1 overflow-y-auto p-3">
          {sidebarTab === 'pages' && pdfDoc && (
            <div className="flex flex-col gap-3">
              {Array.from({ length: numPages }, (_, i) => i + 1).map((pg) => {
                const isCurrent = pg === currentPage;
                const annCount = countAnnotationsForPage(annotations, pg);
                return (
                  <button
                    key={pg}
                    type="button"
                    tabIndex={visible && sidebarOpen ? 0 : -1}
                    onClick={() => onJumpToPage(pg)}
                    className="w-full p-2 rounded-xl border text-left transition-all hover:bg-[var(--glass-control-hover)]"
                    style={
                      isCurrent
                        ? {
                            backgroundColor: 'var(--glass-active-tab-bg)',
                            borderColor: 'var(--glass-accent-bg)',
                            color: 'var(--glass-text)',
                          }
                        : {
                            backgroundColor: 'var(--glass-control-bg)',
                            borderColor: 'var(--glass-border)',
                            color: 'var(--glass-muted)',
                          }
                    }
                  >
                    <div
                      className="overflow-hidden rounded-lg border"
                      style={{ borderColor: 'var(--glass-border)' }}
                    >
                      <PageThumbnail pdfDoc={pdfDoc} pageNumber={pg} theme={theme} />
                    </div>
                    <div className="mt-1.5 flex items-center justify-between text-[11px] font-mono tabular-nums">
                      <span>Page {pg}</span>
                      {annCount > 0 && <span className="text-amber-500">{annCount} edits</span>}
                    </div>
                  </button>
                );
              })}
            </div>
          )}

          {sidebarTab === 'outline' && (
            <div className="flex flex-col gap-1 text-[12px]">
              {outline.length === 0 ? (
                <div className="py-6 text-center" style={{ color: 'var(--glass-muted)' }}>
                  No embedded bookmarks in this PDF.
                </div>
              ) : (
                outline.map((item, idx) => (
                  <button
                    key={idx}
                    type="button"
                    disabled={!item.pageNumber}
                    onClick={() => item.pageNumber && onJumpToPage(item.pageNumber)}
                    className="w-full text-left px-2.5 py-2 rounded-lg hover:bg-[var(--glass-control-hover)] flex items-center justify-between gap-2 transition-colors"
                    style={{ color: 'var(--glass-text)' }}
                  >
                    <span className="truncate">{item.title}</span>
                    {item.pageNumber && (
                      <span
                        className="font-mono text-[10.5px] tabular-nums shrink-0"
                        style={{ color: 'var(--glass-muted)' }}
                      >
                        p.{item.pageNumber}
                      </span>
                    )}
                  </button>
                ))
              )}
            </div>
          )}

          {sidebarTab === 'notes' && (
            <div className="flex flex-col gap-2 text-[12px]">
              {totalNoteCount === 0 ? (
                <div
                  className="py-6 text-center leading-relaxed"
                  style={{ color: 'var(--glass-muted)' }}
                >
                  No notes, shapes, or drawings yet. Choose a tool in the top bar to annotate any
                  page.
                </div>
              ) : (
                <>
                  {annotations.notes.map((n) => (
                    <div
                      key={n.id}
                      className="p-2.5 rounded-xl border flex flex-col gap-1"
                      style={{
                        backgroundColor: 'var(--glass-control-bg)',
                        borderColor: 'var(--glass-border)',
                      }}
                    >
                      <div className="flex items-center justify-between">
                        <button
                          type="button"
                          onClick={() => onJumpToPage(n.pageNumber)}
                          className="flex items-center gap-1.5 text-[11px] font-mono text-amber-500 hover:underline"
                        >
                          <StickyNoteIcon className="w-3 h-3" />
                          Note · Page {n.pageNumber}
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteNote(n.id)}
                          aria-label="Remove note"
                          className="hover:text-red-400"
                          style={{ color: 'var(--glass-muted)' }}
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                      <div className="line-clamp-3" style={{ color: 'var(--glass-text)' }}>
                        {n.text.trim() || '(Empty note)'}
                      </div>
                    </div>
                  ))}

                  {annotations.highlights.map((h) => (
                    <div
                      key={h.id}
                      className="p-2.5 rounded-xl border flex flex-col gap-1"
                      style={{
                        backgroundColor: 'var(--glass-control-bg)',
                        borderColor: 'var(--glass-border)',
                      }}
                    >
                      <div className="flex items-center justify-between">
                        <button
                          type="button"
                          onClick={() => onJumpToPage(h.pageNumber)}
                          className="flex items-center gap-1.5 text-[11px] font-mono text-amber-400 hover:underline"
                        >
                          <Highlighter className="w-3 h-3" />
                          Highlight · Page {h.pageNumber}
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteHighlight(h.id)}
                          aria-label="Remove highlight"
                          className="hover:text-red-400"
                          style={{ color: 'var(--glass-muted)' }}
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                      {h.quote && (
                        <div className="italic line-clamp-2" style={{ color: 'var(--glass-muted)' }}>
                          “{h.quote}”
                        </div>
                      )}
                    </div>
                  ))}

                  {annotations.textEdits.map((t) => (
                    <div
                      key={t.id}
                      className="p-2.5 rounded-xl border flex flex-col gap-1"
                      style={{
                        backgroundColor: 'var(--glass-control-bg)',
                        borderColor: 'var(--glass-border)',
                      }}
                    >
                      <div className="flex items-center justify-between">
                        <button
                          type="button"
                          onClick={() => onJumpToPage(t.pageNumber)}
                          className="flex items-center gap-1.5 text-[11px] font-mono hover:underline"
                          style={{ color: 'var(--glass-text)' }}
                        >
                          <Type className="w-3 h-3" />
                          Text · Page {t.pageNumber}
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteTextEdit(t.id)}
                          aria-label="Remove text edit"
                          className="hover:text-red-400"
                          style={{ color: 'var(--glass-muted)' }}
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                      <div className="line-clamp-2" style={{ color: 'var(--glass-text)' }}>
                        {t.text}
                      </div>
                    </div>
                  ))}

                  {annotations.originalTextEdits.map((orig) => (
                    <div
                      key={orig.id}
                      className="p-2.5 rounded-xl border flex flex-col gap-1"
                      style={{
                        backgroundColor: 'var(--glass-control-bg)',
                        borderColor: 'var(--glass-border)',
                      }}
                    >
                      <div className="flex items-center justify-between">
                        <button
                          type="button"
                          onClick={() => onJumpToPage(orig.pageNumber)}
                          className="flex items-center gap-1.5 text-[11px] font-mono text-emerald-500 hover:underline"
                        >
                          <FilePenLine className="w-3 h-3" />
                          Edited Text · Page {orig.pageNumber}
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteOriginalTextEdit(orig.id)}
                          aria-label="Revert original PDF text"
                          className="hover:text-red-400"
                          style={{ color: 'var(--glass-muted)' }}
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                      <div className="line-clamp-2" style={{ color: 'var(--glass-text)' }}>
                        {orig.newText}
                      </div>
                      <div
                        className="text-[11px] line-through line-clamp-1"
                        style={{ color: 'var(--glass-muted)' }}
                      >
                        {orig.originalText}
                      </div>
                    </div>
                  ))}

                  {shapesList.map((shp) => (
                    <div
                      key={shp.id}
                      className="p-2.5 rounded-xl border flex items-center justify-between"
                      style={{
                        backgroundColor: 'var(--glass-control-bg)',
                        borderColor: 'var(--glass-border)',
                      }}
                    >
                      <button
                        type="button"
                        onClick={() => onJumpToPage(shp.pageNumber)}
                        className="flex items-center gap-1.5 text-[11px] font-mono hover:underline"
                        style={{ color: 'var(--glass-text)' }}
                      >
                        <ShapeIcon kind={shp.kind} className="w-3 h-3" />
                        <span className="capitalize">
                          {shp.kind} · Page {shp.pageNumber}
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteShape(shp.id)}
                        aria-label="Remove shape"
                        className="hover:text-red-400"
                        style={{ color: 'var(--glass-muted)' }}
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  ))}

                  {strokesList.map((st) => (
                    <div
                      key={st.id}
                      className="p-2.5 rounded-xl border flex items-center justify-between"
                      style={{
                        backgroundColor: 'var(--glass-control-bg)',
                        borderColor: 'var(--glass-border)',
                      }}
                    >
                      <button
                        type="button"
                        onClick={() => onJumpToPage(st.pageNumber)}
                        className="flex items-center gap-1.5 text-[11px] font-mono hover:underline"
                        style={{ color: 'var(--glass-text)' }}
                      >
                        <PenTool className="w-3 h-3" />
                        <span>Drawing · Page {st.pageNumber}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteStroke(st.id)}
                        aria-label="Remove drawing"
                        className="hover:text-red-400"
                        style={{ color: 'var(--glass-muted)' }}
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  ))}
                </>
              )}
            </div>
          )}
        </div>
      </aside>
    </>
  );
});
ReaderOverlayChrome.displayName = 'ReaderOverlayChrome';

export const DesktopInstallModal: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Standalone Desktop PDF App"
      onClick={(e) => e.stopPropagation()}
      onPointerDown={(e) => e.stopPropagation()}
      className="fixed inset-0 z-50 bg-black/55 backdrop-blur-sm flex items-center justify-center p-4"
    >
      <div className="w-full max-w-lg liquid-glass-surface rounded-2xl overflow-hidden">
        <div
          className="px-4 py-3 border-b flex items-center justify-between"
          style={{ borderColor: 'var(--glass-border)' }}
        >
          <div className="flex items-center gap-2">
            <BookOpen className="w-4 h-4" style={{ color: 'var(--glass-text)' }} />
            <h2 className="text-[13.5px] font-semibold" style={{ color: 'var(--glass-text)' }}>
              Folio Standalone Desktop Reader
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Desktop Setup"
            className="p-1 rounded-lg hover:bg-[var(--glass-control-hover)]"
            style={{ color: 'var(--glass-muted)' }}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 flex flex-col gap-3.5 text-[12px] max-h-[75vh] overflow-y-auto">
          <div
            className="p-3 rounded-xl border flex flex-col gap-2"
            style={{
              backgroundColor: 'var(--glass-control-bg)',
              borderColor: 'var(--glass-border)',
            }}
          >
            <div className="font-semibold" style={{ color: 'var(--glass-text)' }}>
              1. Install as Borderless Standalone Window
            </div>
            <p className="leading-relaxed" style={{ color: 'var(--glass-muted)' }}>
              Install Folio from your browser to launch it offline in its own standalone desktop
              window with zero browser address bar or tabs.
            </p>
            {isInstalled ? (
              <div className="text-[11.5px] text-emerald-500 font-medium">
                Currently running in standalone desktop window mode.
              </div>
            ) : isInstallable ? (
              <button
                type="button"
                onClick={() => void install()}
                className="self-start flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-medium"
                style={{
                  backgroundColor: 'var(--glass-accent-bg)',
                  color: 'var(--glass-accent-text)',
                }}
              >
                <Download className="w-3.5 h-3.5" />
                Install Desktop App
              </button>
            ) : isIOS ? (
              <div className="text-[11.5px]" style={{ color: 'var(--glass-muted)' }}>
                On iPad/iPhone: tap Share and choose Add to Home Screen.
              </div>
            ) : (
              <div className="text-[11.5px]" style={{ color: 'var(--glass-muted)' }}>
                In Chrome or Edge: open the browser menu and select Save and share → Install Folio
                PDF.
              </div>
            )}
          </div>

          <div
            className="p-3 rounded-xl border flex flex-col gap-2"
            style={{
              backgroundColor: 'var(--glass-control-bg)',
              borderColor: 'var(--glass-border)',
            }}
          >
            <div
              className="flex items-center gap-1.5 font-semibold"
              style={{ color: 'var(--glass-text)' }}
            >
              <FolderCode className="w-3.5 h-3.5" />
              2. Build Windows Installer (.exe)
            </div>
            <p className="leading-relaxed" style={{ color: 'var(--glass-muted)' }}>
              Double-click <code className="font-mono">build-windows.bat</code> on Windows (or push
              to GitHub to trigger <code className="font-mono">build-windows-exe.yml</code>) to
              generate both <code className="font-mono">Folio-PDF-Reader-Setup-1.0.0.exe</code> and{' '}
              <code className="font-mono">Folio-PDF-Reader-Portable-1.0.0.exe</code> with .pdf
              file association, Start Menu/Desktop shortcuts, and direct in-place saving.
            </p>
            <pre
              className="border rounded-lg p-2.5 font-mono text-[11px] overflow-x-auto"
              style={{
                backgroundColor: 'var(--glass-input-bg)',
                borderColor: 'var(--glass-border)',
                color: 'var(--glass-text)',
              }}
            >
{`npm install
npm install --no-save electron electron-builder
npm run dist:win`}
            </pre>
          </div>

          <div>
            <div className="font-semibold mb-2" style={{ color: 'var(--glass-text)' }}>
              Reader Shortcuts
            </div>
            <div className="grid grid-cols-2 gap-x-4 gap-y-1.5 text-[11.5px]">
              {[
                ['Eye button', 'Toggle Controls'],
                ['← / →', 'Prev / Next Page'],
                ['Ctrl + Z', 'Undo Last Annotation'],
                ['Ctrl + F', 'Search PDF Text'],
                ['Ctrl + O / S', 'Open PDF / Save PDF'],
                ['Ctrl + Wheel / +/-', 'Zoom PDF Only'],
              ].map(([key, desc]) => (
                <div
                  key={key}
                  className="flex items-center justify-between border-b pb-1"
                  style={{ borderColor: 'var(--glass-border)' }}
                >
                  <span style={{ color: 'var(--glass-muted)' }}>{desc}</span>
                  <span className="font-mono text-[11px]" style={{ color: 'var(--glass-text)' }}>
                    {key}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>

        <div
          className="px-4 py-3 border-t flex justify-end"
          style={{ borderColor: 'var(--glass-border)' }}
        >
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 rounded-lg text-[12px] font-medium"
            style={{
              backgroundColor: 'var(--glass-accent-bg)',
              color: 'var(--glass-accent-text)',
            }}
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
