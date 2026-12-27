import React, { memo, useEffect, useRef, useState } from 'react';
import * as pdfjsLib from 'pdfjs-dist';
import {
  ArrowUpRight,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Circle,
  Eraser,
  FilePenLine,
  FileText,
  FileUp,
  Highlighter,
  Maximize,
  Maximize2,
  MessageSquarePlus,
  Minimize,
  Minus,
  MousePointer,
  Palette,
  PanelLeft,
  PenTool,
  Plus,
  Save,
  Search,
  Shapes,
  Square,
  StickyNote as StickyNoteIcon,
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

export type SidebarSection = 'pages' | 'outline' | 'notes';

export interface PdfTabSummary {
  id: string;
  fileName: string;
}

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
  | 'ui-theme'
  | 'pdf-theme'
  | null;

const PDF_THEME_SWATCHES: Record<ReadingTheme, string> = {
  'dark-ink': '#1b1b1e',
  midnight: '#152033',
  sepia: '#efe2c7',
  paper: '#ffffff',
};

interface ReaderOverlayChromeProps {
  visible: boolean;
  tabBarVisible: boolean;
  isFullscreen: boolean;
  onToggleFullscreen: () => void;
  isDesktopWindow: boolean;
  isWindowMaximized: boolean;
  onWindowMinimize: () => void;
  onWindowToggleMaximize: () => void;
  onWindowClose: () => void;
  sidebarOpen: boolean;
  onToggleSidebar: () => void;
  sidebarTab: SidebarSection;
  onChangeSidebarTab: (tab: SidebarSection) => void;
  pdfDoc: pdfjsLib.PDFDocumentProxy | null;
  fileName: string;
  tabs: PdfTabSummary[];
  activeTabId: string | null;
  onSelectTab: (tabId: string) => void;
  onCloseTab: (tabId: string) => void;
  onNewTab: () => void;
  currentPage: number;
  numPages: number;
  zoom: number;
  uiTheme: ReadingTheme;
  pdfTheme: ReadingTheme;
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
  onChangeUiTheme: (theme: ReadingTheme) => void;
  onChangePdfTheme: (theme: ReadingTheme) => void;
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
      const dpr = Math.min(Math.max(window.devicePixelRatio || 1, 1.5), 2);
      const scale = (140 * dpr) / base.width;
      const viewport = page.getViewport({ scale });
      const canvas = canvasRef.current;
      if (!canvas || cancelled) return;
      canvas.width = Math.round(viewport.width);
      canvas.height = Math.round(viewport.height);
      const ctx = canvas.getContext('2d', { alpha: false });
      if (!ctx) return;
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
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
  tabBarVisible,
  isFullscreen,
  onToggleFullscreen,
  isDesktopWindow,
  isWindowMaximized,
  onWindowMinimize,
  onWindowToggleMaximize,
  onWindowClose,
  sidebarOpen,
  onToggleSidebar,
  sidebarTab,
  onChangeSidebarTab,
  pdfDoc,
  fileName,
  currentPage,
  numPages,
  zoom,
  uiTheme,
  pdfTheme,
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
  onChangeUiTheme,
  onChangePdfTheme,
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
  tabs,
  activeTabId,
  onSelectTab,
  onCloseTab,
  onNewTab,
}) => {
  const [pageInput, setPageInput] = useState(String(currentPage));
  const [openMenu, setOpenMenu] = useState<OpenMenuId>(null);
  const editBarRef = useRef<HTMLDivElement>(null);
  const controlBarRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setPageInput(String(currentPage));
  }, [currentPage]);

  useEffect(() => {
    if (!visible) setOpenMenu(null);
  }, [visible]);

  useEffect(() => {
    if (!openMenu) return;
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node;
      const insideEdit = editBarRef.current?.contains(target);
      const insideControl = controlBarRef.current?.contains(target);
      if (!insideEdit && !insideControl) {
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

  const hasDoc = !!pdfDoc;

  return (
    <>
      {/* Window-Aligned Chrome-Style PDF Tab Bar (always visible except in fullscreen/presentation mode) */}
      <div
        role="tablist"
        aria-label="Open PDF tabs"
        aria-hidden={!tabBarVisible}
        data-testid="reader-tabbar"
        onClick={stop}
        onPointerDown={stop}
        onPointerUp={stop}
        className={`fixed top-0 left-0 right-0 z-40 h-[38px] liquid-glass-surface border-t-0 border-x-0 flex items-stretch justify-between transition-[opacity,transform] duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] select-none ${
          isDesktopWindow ? 'folio-titlebar-drag' : ''
        } ${
          tabBarVisible
            ? 'opacity-100 translate-y-0 pointer-events-auto'
            : 'liquid-glass-off opacity-0 -translate-y-full pointer-events-none'
        }`}
      >
        <div className="flex items-end gap-0.5 pl-1.5 pr-2 min-w-0 flex-1 overflow-x-auto">
          {tabs.map((tab) => {
            const active = tab.id === activeTabId;
            return (
              <div
                key={tab.id}
                role="tab"
                aria-selected={active}
                data-testid={`pdf-tab-${tab.id}`}
                onClick={() => onSelectTab(tab.id)}
                title={tab.fileName}
                className={`group relative flex items-center gap-2 h-[31px] min-w-[116px] max-w-[210px] pl-2.5 pr-1.5 rounded-t-xl text-[12px] cursor-pointer transition-colors shrink-0 border border-b-0 ${
                  isDesktopWindow ? 'folio-titlebar-no-drag' : ''
                } ${
                  active ? 'font-medium' : 'hover:bg-[var(--glass-control-hover)] opacity-75 hover:opacity-100'
                }`}
                style={
                  active
                    ? {
                        backgroundColor: 'var(--glass-active-tab-bg)',
                        borderColor: 'var(--glass-border)',
                        color: 'var(--glass-text)',
                        boxShadow: 'inset 0 1px 0 var(--glass-specular)',
                      }
                    : {
                        backgroundColor: 'transparent',
                        borderColor: 'transparent',
                        color: 'var(--glass-muted)',
                      }
                }
              >
                <FileText className="w-3.5 h-3.5 shrink-0 opacity-80" />
                <span className="truncate flex-1">{tab.fileName}</span>
                <button
                  type="button"
                  tabIndex={tabBarVisible ? 0 : -1}
                  aria-label={`Close ${tab.fileName}`}
                  title="Close tab"
                  onClick={(e) => {
                    e.stopPropagation();
                    onCloseTab(tab.id);
                  }}
                  className="p-0.5 rounded-md hover:bg-black/20 transition-colors shrink-0 opacity-65 hover:opacity-100"
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
            );
          })}

          <button
            type="button"
            tabIndex={tabBarVisible ? 0 : -1}
            data-testid="new-tab-button"
            onClick={onNewTab}
            aria-label="Open PDF in new tab"
            title="Open PDF in new tab (Ctrl+O)"
            className={`h-[29px] w-[29px] mb-[2px] ml-0.5 rounded-lg flex items-center justify-center hover:bg-[var(--glass-control-hover)] transition-colors shrink-0 ${
              isDesktopWindow ? 'folio-titlebar-no-drag' : ''
            }`}
            style={{ color: 'var(--glass-text)' }}
          >
            <Plus className="w-4 h-4" />
          </button>

          {tabs.length === 0 && (
            <span
              className="text-[11.5px] pl-1.5 pb-[7px] truncate"
              style={{ color: 'var(--glass-muted)' }}
            >
              No open document
            </span>
          )}
        </div>

        {/* Acrobat-style Windows Minimize / Maximize / Close controls inside top tab bar for desktop .exe */}
        {isDesktopWindow && (
          <div
            data-testid="window-controls"
            className="folio-titlebar-no-drag flex items-stretch shrink-0 h-full"
          >
            <button
              type="button"
              tabIndex={tabBarVisible ? 0 : -1}
              data-testid="window-minimize-button"
              onClick={onWindowMinimize}
              aria-label="Minimize window"
              title="Minimize"
              className="w-[46px] h-full flex items-center justify-center hover:bg-[var(--glass-control-hover)] transition-colors"
              style={{ color: 'var(--glass-text)' }}
            >
              <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true">
                <line x1="0" y1="5" x2="10" y2="5" stroke="currentColor" strokeWidth="1" />
              </svg>
            </button>

            <button
              type="button"
              tabIndex={tabBarVisible ? 0 : -1}
              data-testid="window-maximize-button"
              onClick={onWindowToggleMaximize}
              aria-label={isWindowMaximized ? 'Restore window' : 'Maximize window'}
              title={isWindowMaximized ? 'Restore Down' : 'Maximize'}
              className="w-[46px] h-full flex items-center justify-center hover:bg-[var(--glass-control-hover)] transition-colors"
              style={{ color: 'var(--glass-text)' }}
            >
              {isWindowMaximized ? (
                <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true">
                  <path
                    d="M2.5 2.5V0.5H9.5V7.5H7.5"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1"
                  />
                  <rect
                    x="0.5"
                    y="2.5"
                    width="7"
                    height="7"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1"
                  />
                </svg>
              ) : (
                <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true">
                  <rect
                    x="0.5"
                    y="0.5"
                    width="9"
                    height="9"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1"
                  />
                </svg>
              )}
            </button>

            <button
              type="button"
              tabIndex={tabBarVisible ? 0 : -1}
              data-testid="window-close-button"
              onClick={onWindowClose}
              aria-label="Close window"
              title="Close"
              className="w-[46px] h-full flex items-center justify-center hover:bg-[#e81123] hover:text-white transition-colors"
              style={{ color: 'var(--glass-text)' }}
            >
              <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true">
                <line x1="0" y1="0" x2="10" y2="10" stroke="currentColor" strokeWidth="1" />
                <line x1="10" y1="0" x2="0" y2="10" stroke="currentColor" strokeWidth="1" />
              </svg>
            </button>
          </div>
        )}
      </div>

      {/* Left Window-Aligned Vertical Editing Bar */}
      <div
        ref={editBarRef}
        aria-hidden={!visible}
        data-testid="reader-editbar"
        onClick={stop}
        onPointerDown={stop}
        onPointerUp={stop}
        className={`fixed top-[38px] left-0 bottom-0 z-40 w-[56px] liquid-glass-surface border-t-0 border-l-0 border-b-0 py-2.5 px-1.5 flex flex-col items-center gap-1.5 transition-[opacity,transform] duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] select-none ${
          visible
            ? 'opacity-100 translate-x-0 pointer-events-auto'
            : 'liquid-glass-off opacity-0 -translate-x-full pointer-events-none'
        }`}
      >
        <button
          type="button"
          tabIndex={visible ? 0 : -1}
          onClick={onToggleSidebar}
          aria-label="Toggle Pages Sidebar"
          aria-expanded={sidebarOpen}
          title="Pages & Notes Sidebar"
          className="w-10 h-9 rounded-xl flex items-center justify-center transition-colors shrink-0 hover:bg-[var(--glass-control-hover)]"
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

        <div className="h-px w-7 my-0.5 shrink-0" style={{ backgroundColor: 'var(--glass-border)' }} />

        {/* Editing Tools stacked vertically */}
        <div className="flex flex-col items-center gap-1 w-full shrink-0">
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
            className={`w-10 h-9 rounded-xl flex items-center justify-center transition-all shrink-0 ${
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
            <MousePointer className="w-4 h-4" />
          </button>

          {toolItems.map((tool) => {
            const Icon = tool.icon;
            const active = activeTool === tool.id;
            const menuOpen = openMenu === tool.id;

            return (
              <div
                key={tool.id}
                className="relative flex items-center w-full h-9 rounded-xl transition-all shrink-0"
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
                  className={`relative flex-1 h-full flex items-center justify-center rounded-l-xl transition-colors ${
                    active ? '' : 'hover:bg-[var(--glass-control-hover)]'
                  }`}
                >
                  {tool.id === 'shape' ? (
                    <ShapeIcon kind={activeShapeKind} className="w-4 h-4" />
                  ) : tool.id === 'draw' && drawEraser ? (
                    <Eraser className="w-4 h-4" />
                  ) : (
                    <Icon className="w-4 h-4" />
                  )}
                  {tool.id === 'highlight' && (
                    <span
                      aria-hidden="true"
                      className="absolute bottom-1 right-0.5 w-1.5 h-1.5 rounded-full border border-black/25 shrink-0"
                      style={{ backgroundColor: highlightColor }}
                    />
                  )}
                  {tool.id === 'text' && (
                    <span
                      aria-hidden="true"
                      className="absolute bottom-1 right-0.5 w-1.5 h-1.5 rounded-full border border-white/30 shrink-0"
                      style={{ backgroundColor: textColor }}
                    />
                  )}
                  {tool.id === 'shape' && (
                    <span
                      aria-hidden="true"
                      className="absolute bottom-1 right-0.5 w-1.5 h-1.5 rounded-full border border-white/25 shrink-0"
                      style={{ backgroundColor: shapeStrokeColor }}
                    />
                  )}
                  {tool.id === 'draw' && !drawEraser && (
                    <span
                      aria-hidden="true"
                      className="absolute bottom-1 right-0.5 w-1.5 h-1.5 rounded-full border border-white/25 shrink-0"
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
                  className={`w-3.5 h-full rounded-r-xl transition-colors flex items-center justify-center shrink-0 ${
                    active ? 'hover:bg-black/10' : 'hover:bg-[var(--glass-control-hover)]'
                  }`}
                >
                  <ChevronRight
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
                    className={`absolute left-[calc(100%+12px)] top-0 z-50 max-h-[calc(100vh-110px)] overflow-y-auto liquid-glass-menu rounded-xl p-2 flex flex-col gap-1 ${
                      tool.id === 'shape' || tool.id === 'draw'
                        ? 'min-w-[224px]'
                        : 'min-w-[168px]'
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

          <div className="h-px w-7 my-0.5" style={{ backgroundColor: 'var(--glass-border)' }} />

          <button
            type="button"
            tabIndex={visible ? 0 : -1}
            onClick={onUndo}
            disabled={!canUndo}
            aria-label="Undo"
            title="Undo (Ctrl+Z)"
            className="w-10 h-9 rounded-xl flex items-center justify-center hover:bg-[var(--glass-control-hover)] disabled:opacity-30 disabled:hover:bg-transparent transition-colors shrink-0"
            style={{ color: 'var(--glass-text)' }}
          >
            <Undo2 className="w-4 h-4" />
          </button>

          <button
            type="button"
            tabIndex={visible ? 0 : -1}
            onClick={onToggleSearch}
            aria-label="Search PDF"
            aria-pressed={searchOpen}
            title="Search PDF (Ctrl+F)"
            className="w-10 h-9 rounded-xl flex items-center justify-center hover:bg-[var(--glass-control-hover)] transition-colors shrink-0"
            style={
              searchOpen
                ? {
                    backgroundColor: 'var(--glass-active-tab-bg)',
                    color: 'var(--glass-text)',
                  }
                : { color: 'var(--glass-text)' }
            }
          >
            <Search className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Right Window-Aligned Vertical Control Options Bar */}
      <div
        ref={controlBarRef}
        aria-hidden={!visible}
        data-testid="reader-controlbar"
        onClick={stop}
        onPointerDown={stop}
        onPointerUp={stop}
        className={`fixed top-[38px] right-0 bottom-0 z-40 w-[64px] liquid-glass-surface border-t-0 border-r-0 border-b-0 py-2.5 px-1.5 flex flex-col items-center gap-2 overflow-visible transition-[opacity,transform] duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] select-none ${
          visible
            ? 'opacity-100 translate-x-0 pointer-events-auto'
            : 'liquid-glass-off opacity-0 translate-x-full pointer-events-none'
        }`}
      >
        {/* Vertical Page Stepper */}
        <div className="flex flex-col items-center gap-1 shrink-0 w-full">
          <button
            type="button"
            tabIndex={visible ? 0 : -1}
            onClick={() => onJumpToPage(Math.max(1, currentPage - 1))}
            disabled={!hasDoc || currentPage <= 1}
            aria-label="Previous Page"
            title="Previous Page"
            className="w-10 h-7 rounded-lg flex items-center justify-center hover:bg-[var(--glass-control-hover)] disabled:opacity-30 transition-colors"
            style={{ color: 'var(--glass-muted)' }}
          >
            <ChevronUp className="w-4 h-4" />
          </button>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const n = Number(pageInput);
              if (Number.isFinite(n)) onJumpToPage(n);
            }}
            className="flex flex-col items-center gap-0.5 text-[10.5px] font-mono tabular-nums"
          >
            <input
              type="text"
              tabIndex={visible ? 0 : -1}
              disabled={!hasDoc}
              aria-label="Current Page"
              value={hasDoc ? pageInput : '-'}
              onChange={(e) => setPageInput(e.target.value)}
              onBlur={() => {
                const n = Number(pageInput);
                if (hasDoc && Number.isFinite(n)) onJumpToPage(n);
              }}
              className="w-10 border rounded-md px-0.5 py-0.5 text-center outline-none disabled:opacity-40"
              style={{
                backgroundColor: 'var(--glass-input-bg)',
                borderColor: 'var(--glass-border)',
                color: 'var(--glass-text)',
              }}
            />
            <span style={{ color: 'var(--glass-muted)' }}>/ {hasDoc ? numPages || 1 : 0}</span>
          </form>
          <button
            type="button"
            tabIndex={visible ? 0 : -1}
            onClick={() => onJumpToPage(Math.min(numPages, currentPage + 1))}
            disabled={!hasDoc || currentPage >= numPages}
            aria-label="Next Page"
            title="Next Page"
            className="w-10 h-7 rounded-lg flex items-center justify-center hover:bg-[var(--glass-control-hover)] disabled:opacity-30 transition-colors"
            style={{ color: 'var(--glass-muted)' }}
          >
            <ChevronDown className="w-4 h-4" />
          </button>
        </div>

        <div className="h-px w-8 shrink-0" style={{ backgroundColor: 'var(--glass-border)' }} />

        {/* Vertical Zoom Controls */}
        <div
          className="flex flex-col items-center gap-0.5 p-1 rounded-xl border w-full shrink-0"
          style={{
            backgroundColor: 'var(--glass-control-bg)',
            borderColor: 'var(--glass-border)',
          }}
        >
          <button
            type="button"
            tabIndex={visible ? 0 : -1}
            onClick={() => onChangeZoom(zoom + 0.15)}
            aria-label="PDF Zoom In"
            title="Zoom in PDF (Ctrl++)"
            className="w-full h-7 rounded-lg flex items-center justify-center hover:bg-[var(--glass-control-hover)] transition-colors"
            style={{ color: 'var(--glass-muted)' }}
          >
            <ZoomIn className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            tabIndex={visible ? 0 : -1}
            onClick={() => onChangeZoom(1.0)}
            aria-label="Reset PDF zoom to 100%"
            title="Reset PDF zoom to 100% (Ctrl+0)"
            className="w-full text-center font-mono text-[10.5px] hover:bg-[var(--glass-control-hover)] rounded-md py-1 tabular-nums transition-colors"
            style={{ color: 'var(--glass-text)' }}
          >
            {Math.round(zoom * 100)}%
          </button>
          <button
            type="button"
            tabIndex={visible ? 0 : -1}
            onClick={() => onChangeZoom(zoom - 0.15)}
            aria-label="PDF Zoom Out"
            title="Zoom out PDF (Ctrl+-)"
            className="w-full h-7 rounded-lg flex items-center justify-center hover:bg-[var(--glass-control-hover)] transition-colors"
            style={{ color: 'var(--glass-muted)' }}
          >
            <ZoomOut className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            tabIndex={visible ? 0 : -1}
            onClick={onFitWidth}
            aria-label="Fit Page Width"
            title="Fit PDF Width"
            className="w-full h-7 rounded-lg flex items-center justify-center hover:bg-[var(--glass-control-hover)] transition-colors"
            style={{ color: 'var(--glass-muted)' }}
          >
            <Maximize2 className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="h-px w-8 shrink-0" style={{ backgroundColor: 'var(--glass-border)' }} />

        {/* Independent UI Theme Dropdown */}
        <div className="relative w-full shrink-0">
          <button
            type="button"
            tabIndex={visible ? 0 : -1}
            data-testid="ui-theme-button"
            aria-label="UI Theme"
            aria-haspopup="menu"
            aria-expanded={openMenu === 'ui-theme'}
            title={`UI theme: ${READING_THEMES[uiTheme].label}`}
            onClick={() => setOpenMenu((m) => (m === 'ui-theme' ? null : 'ui-theme'))}
            className="w-full h-10 rounded-xl border flex flex-col items-center justify-center gap-0.5 hover:bg-[var(--glass-control-hover)] transition-colors relative"
            style={{
              backgroundColor: 'var(--glass-control-bg)',
              borderColor: openMenu === 'ui-theme' ? 'var(--glass-text)' : 'var(--glass-border)',
              color: 'var(--glass-text)',
            }}
          >
            <ChevronLeft className="w-2.5 h-2.5 opacity-60 absolute left-0.5 top-1/2 -translate-y-1/2" />
            <div className="flex items-center gap-1 pl-1">
              <Palette className="w-3.5 h-3.5" />
              <span
                aria-hidden="true"
                className="w-2 h-2 rounded-full border shrink-0"
                style={{
                  backgroundColor: READING_THEMES[uiTheme].backdropBg,
                  borderColor: uiTheme === 'paper' ? 'rgba(0,0,0,0.4)' : 'rgba(255,255,255,0.45)',
                }}
              />
            </div>
            <span className="text-[9px] font-semibold uppercase tracking-wider leading-none pl-1 opacity-80">
              UI
            </span>
          </button>

          {openMenu === 'ui-theme' && (
            <div
              role="menu"
              aria-label="UI Theme"
              data-testid="ui-theme-dropdown"
              className="absolute right-[calc(100%+12px)] top-0 z-50 min-w-[172px] liquid-glass-menu rounded-xl p-1.5 flex flex-col gap-0.5"
            >
              <div
                className="px-2 py-1 text-[10.5px] font-semibold"
                style={{ color: 'var(--glass-muted)' }}
              >
                UI Theme
              </div>
              {Object.values(READING_THEMES).map((t) => {
                const selected = uiTheme === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    role="menuitemradio"
                    aria-checked={selected}
                    aria-label={`UI theme: ${t.label}`}
                    onClick={() => {
                      onChangeUiTheme(t.id);
                      setOpenMenu(null);
                    }}
                    className="w-full flex items-center justify-between gap-2 px-2 py-1.5 rounded-lg text-[12px] hover:bg-[var(--glass-control-hover)] transition-colors whitespace-nowrap"
                    style={{ color: 'var(--glass-text)' }}
                  >
                    <span className="flex items-center gap-2">
                      <span
                        className="w-3.5 h-3.5 rounded-full border shrink-0"
                        style={{
                          backgroundColor: t.backdropBg,
                          borderColor: t.id === 'paper' ? 'rgba(0,0,0,0.35)' : 'rgba(255,255,255,0.28)',
                        }}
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

        {/* Independent PDF Theme Dropdown */}
        <div className="relative w-full shrink-0">
          <button
            type="button"
            tabIndex={visible ? 0 : -1}
            data-testid="pdf-theme-button"
            aria-label="PDF Theme"
            aria-haspopup="menu"
            aria-expanded={openMenu === 'pdf-theme'}
            title={`PDF theme: ${READING_THEMES[pdfTheme].label}`}
            onClick={() => setOpenMenu((m) => (m === 'pdf-theme' ? null : 'pdf-theme'))}
            className="w-full h-10 rounded-xl border flex flex-col items-center justify-center gap-0.5 hover:bg-[var(--glass-control-hover)] transition-colors relative"
            style={{
              backgroundColor: 'var(--glass-control-bg)',
              borderColor: openMenu === 'pdf-theme' ? 'var(--glass-text)' : 'var(--glass-border)',
              color: 'var(--glass-text)',
            }}
          >
            <ChevronLeft className="w-2.5 h-2.5 opacity-60 absolute left-0.5 top-1/2 -translate-y-1/2" />
            <div className="flex items-center gap-1 pl-1">
              <FileText className="w-3.5 h-3.5" />
              <span
                aria-hidden="true"
                className="w-2 h-2 rounded-[3px] border shrink-0"
                style={{
                  backgroundColor: PDF_THEME_SWATCHES[pdfTheme],
                  borderColor:
                    pdfTheme === 'paper' || pdfTheme === 'sepia'
                      ? 'rgba(0,0,0,0.35)'
                      : 'rgba(255,255,255,0.45)',
                }}
              />
            </div>
            <span className="text-[9px] font-semibold uppercase tracking-wider leading-none pl-1 opacity-80">
              PDF
            </span>
          </button>

          {openMenu === 'pdf-theme' && (
            <div
              role="menu"
              aria-label="PDF Theme"
              data-testid="pdf-theme-dropdown"
              className="absolute right-[calc(100%+12px)] top-0 z-50 min-w-[172px] liquid-glass-menu rounded-xl p-1.5 flex flex-col gap-0.5"
            >
              <div
                className="px-2 py-1 text-[10.5px] font-semibold"
                style={{ color: 'var(--glass-muted)' }}
              >
                PDF Theme
              </div>
              {Object.values(READING_THEMES).map((t) => {
                const selected = pdfTheme === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    role="menuitemradio"
                    aria-checked={selected}
                    aria-label={`PDF theme: ${t.label}`}
                    onClick={() => {
                      onChangePdfTheme(t.id);
                      setOpenMenu(null);
                    }}
                    className="w-full flex items-center justify-between gap-2 px-2 py-1.5 rounded-lg text-[12px] hover:bg-[var(--glass-control-hover)] transition-colors whitespace-nowrap"
                    style={{ color: 'var(--glass-text)' }}
                  >
                    <span className="flex items-center gap-2">
                      <span
                        className="w-3.5 h-3.5 rounded-[4px] border shrink-0"
                        style={{
                          backgroundColor: PDF_THEME_SWATCHES[t.id],
                          borderColor:
                            t.id === 'paper' || t.id === 'sepia'
                              ? 'rgba(0,0,0,0.32)'
                              : 'rgba(255,255,255,0.28)',
                        }}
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

        {/* True Fullscreen / Presentation Mode Button */}
        <button
          type="button"
          tabIndex={visible ? 0 : -1}
          data-testid="fullscreen-button"
          onClick={() => {
            setOpenMenu(null);
            onToggleFullscreen();
          }}
          aria-label={isFullscreen ? 'Exit fullscreen presentation mode' : 'Enter fullscreen presentation mode'}
          aria-pressed={isFullscreen}
          title={isFullscreen ? 'Exit presentation mode (Esc)' : 'Presentation fullscreen (Esc to exit)'}
          className="w-10 h-9 rounded-xl border flex items-center justify-center hover:bg-[var(--glass-control-hover)] transition-colors shrink-0"
          style={
            isFullscreen
              ? {
                  backgroundColor: 'var(--glass-accent-bg)',
                  borderColor: 'var(--glass-accent-bg)',
                  color: 'var(--glass-accent-text)',
                }
              : {
                  backgroundColor: 'var(--glass-control-bg)',
                  borderColor: 'var(--glass-border)',
                  color: 'var(--glass-text)',
                }
          }
        >
          {isFullscreen ? <Minimize className="w-4 h-4" /> : <Maximize className="w-4 h-4" />}
        </button>

        <div className="h-px w-8 shrink-0" style={{ backgroundColor: 'var(--glass-border)' }} />

        {/* File Actions */}
        <div className="flex flex-col items-center gap-1.5 w-full shrink-0">
          <button
            type="button"
            tabIndex={visible ? 0 : -1}
            onClick={onOpenFilePicker}
            aria-label="Open PDF"
            title="Open PDF (Ctrl+O)"
            className="w-10 h-9 rounded-xl border flex items-center justify-center hover:bg-[var(--glass-control-hover)] transition-colors"
            style={{
              backgroundColor: 'var(--glass-control-bg)',
              borderColor: 'var(--glass-border)',
              color: 'var(--glass-text)',
            }}
          >
            <FileUp className="w-4 h-4" />
          </button>

          <button
            type="button"
            tabIndex={visible ? 0 : -1}
            onClick={onExportPdf}
            disabled={!hasDoc}
            aria-label="Save PDF"
            title="Save PDF (Ctrl+S)"
            className="w-10 h-9 rounded-xl flex items-center justify-center transition-all hover:opacity-95 disabled:opacity-35"
            style={{
              backgroundColor: 'var(--glass-accent-bg)',
              color: 'var(--glass-accent-text)',
              boxShadow: 'var(--glass-accent-shadow)',
            }}
          >
            <Save className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Search Popover anchored cleanly beside left editing rail */}
      {visible && searchOpen && (
        <div
          onClick={stop}
          onPointerDown={stop}
          onPointerUp={stop}
          className="fixed top-[48px] left-[68px] z-40 w-80 liquid-glass-menu rounded-2xl p-3 text-[12px]"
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

      {/* Window-Aligned Left Overlay Sidebar Drawer beside vertical edit rail */}
      <aside
        aria-hidden={!(visible && sidebarOpen)}
        aria-label="Document Navigation Sidebar"
        data-testid="reader-sidebar"
        onClick={stop}
        onPointerDown={stop}
        onPointerUp={stop}
        className={`fixed top-[38px] left-[56px] bottom-0 z-35 w-[256px] liquid-glass-surface border-t-0 border-l-0 border-b-0 flex flex-col overflow-hidden transition-[opacity,transform] duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] select-none ${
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
                      <PageThumbnail pdfDoc={pdfDoc} pageNumber={pg} theme={pdfTheme} />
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
                  No notes, shapes, or drawings yet. Choose a tool in the left bar to annotate any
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
