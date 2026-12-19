export type ReaderTool = 'read' | 'highlight' | 'note' | 'text' | 'edit-text' | 'shape' | 'draw';

export type ShapeKind = 'rect' | 'ellipse' | 'line' | 'arrow' | 'triangle';

export type ReadingTheme = 'dark-ink' | 'midnight' | 'sepia' | 'paper';

export type NoteTint = 'amber' | 'sky' | 'emerald' | 'rose';

export interface StickyNote {
  id: string;
  pageNumber: number;
  /** Normalized 0..1 coordinates relative to page width & height */
  xPct: number;
  yPct: number;
  wPct: number;
  hPct: number;
  text: string;
  tint: NoteTint;
  opacity: number; // 0.35 to 0.92
  fontSize?: number;
  createdAt: number;
}

export interface PdfHighlight {
  id: string;
  pageNumber: number;
  /** Array of normalized rects (0..1) so multi-line text selections highlight cleanly */
  rects: Array<{ xPct: number; yPct: number; wPct: number; hPct: number }>;
  color: string;
  quote?: string;
}

export interface PdfTextAnnotation {
  id: string;
  pageNumber: number;
  xPct: number;
  yPct: number;
  text: string;
  fontSize: number;
  color: string;
  /** Clockwise rotation angle in degrees (-180..180) */
  rotation?: number;
}

export interface PdfOriginalTextEdit {
  id: string;
  pageNumber: number;
  xPct: number;
  yPct: number;
  wPct: number;
  hPct: number;
  fontSize: number;
  originalText: string;
  newText: string;
}

export interface PdfShapeAnnotation {
  id: string;
  pageNumber: number;
  kind: ShapeKind;
  /** Normalized 0..1 coordinates; for line/arrow, (x1,y1)->(x2,y2) */
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  strokeColor: string;
  fillColor: string; // 'transparent' or hex
  strokeWidth: number; // px at zoom = 1
  opacity: number; // 0.1..1
}

export interface PdfStrokeAnnotation {
  id: string;
  pageNumber: number;
  points: Array<{ xPct: number; yPct: number }>;
  color: string;
  strokeWidth: number; // px at zoom = 1
  opacity: number; // 0.1..1
}

export interface PdfAnnotationStore {
  notes: StickyNote[];
  highlights: PdfHighlight[];
  textEdits: PdfTextAnnotation[];
  originalTextEdits: PdfOriginalTextEdit[];
  shapes: PdfShapeAnnotation[];
  strokes: PdfStrokeAnnotation[];
}

export const EMPTY_ANNOTATIONS: PdfAnnotationStore = {
  notes: [],
  highlights: [],
  textEdits: [],
  originalTextEdits: [],
  shapes: [],
  strokes: [],
};

export interface ThemePalette {
  id: ReadingTheme;
  label: string;
  backdropBg: string;
  backdropGlow: string;
  pageFilter: string;
  textContrastClass: string;
  glassSurfaceTop: string;
  glassSurfaceBottom: string;
  glassMenuBg: string;
  glassPillTop: string;
  glassPillBottom: string;
  glassBorder: string;
  glassSpecular: string;
  glassShadow: string;
  glassText: string;
  glassMuted: string;
  glassControlBg: string;
  glassControlHover: string;
  glassInputBg: string;
  glassAccentBg: string;
  glassAccentText: string;
  glassAccentShadow: string;
  glassActiveTabBg: string;
}

export const READING_THEMES: Record<ReadingTheme, ThemePalette> = {
  'dark-ink': {
    id: 'dark-ink',
    label: 'Dark Ink',
    backdropBg: '#0d0d0f',
    backdropGlow: 'radial-gradient(ellipse at 50% 14%, rgba(255, 255, 255, 0.05), transparent 64%)',
    pageFilter: 'invert(0.91) hue-rotate(180deg) contrast(0.94)',
    textContrastClass: 'dark-ink',
    glassSurfaceTop: 'rgba(34, 34, 38, 0.74)',
    glassSurfaceBottom: 'rgba(18, 18, 21, 0.66)',
    glassMenuBg: 'rgba(22, 22, 26, 0.94)',
    glassPillTop: 'rgba(42, 42, 46, 0.76)',
    glassPillBottom: 'rgba(22, 22, 25, 0.68)',
    glassBorder: 'rgba(255, 255, 255, 0.14)',
    glassSpecular: 'rgba(255, 255, 255, 0.22)',
    glassShadow: 'rgba(0, 0, 0, 0.54)',
    glassText: '#f4f4f5',
    glassMuted: '#a1a1aa',
    glassControlBg: 'rgba(255, 255, 255, 0.07)',
    glassControlHover: 'rgba(255, 255, 255, 0.14)',
    glassInputBg: 'rgba(10, 10, 12, 0.68)',
    glassAccentBg: '#e4e4e7',
    glassAccentText: '#09090b',
    glassAccentShadow: 'inset 0 1px 0 rgba(255,255,255,0.6), 0 4px 14px rgba(0,0,0,0.32)',
    glassActiveTabBg: 'rgba(255, 255, 255, 0.14)',
  },
  midnight: {
    id: 'midnight',
    label: 'Midnight Slate',
    backdropBg: '#080d17',
    backdropGlow: 'radial-gradient(ellipse at 50% 14%, rgba(59, 130, 246, 0.14), transparent 64%)',
    pageFilter: 'invert(0.9) hue-rotate(192deg) brightness(0.92) contrast(0.96)',
    textContrastClass: 'midnight',
    glassSurfaceTop: 'rgba(22, 33, 54, 0.74)',
    glassSurfaceBottom: 'rgba(11, 18, 32, 0.66)',
    glassMenuBg: 'rgba(13, 21, 37, 0.95)',
    glassPillTop: 'rgba(28, 42, 68, 0.76)',
    glassPillBottom: 'rgba(14, 22, 38, 0.68)',
    glassBorder: 'rgba(147, 197, 253, 0.18)',
    glassSpecular: 'rgba(191, 219, 254, 0.24)',
    glassShadow: 'rgba(2, 6, 18, 0.56)',
    glassText: '#f1f5f9',
    glassMuted: '#94a3b8',
    glassControlBg: 'rgba(148, 163, 184, 0.1)',
    glassControlHover: 'rgba(148, 163, 184, 0.2)',
    glassInputBg: 'rgba(9, 14, 26, 0.72)',
    glassAccentBg: '#2680eb',
    glassAccentText: '#ffffff',
    glassAccentShadow: 'inset 0 1px 0 rgba(255,255,255,0.35), 0 4px 14px rgba(38,128,235,0.38)',
    glassActiveTabBg: 'rgba(148, 163, 184, 0.18)',
  },
  sepia: {
    id: 'sepia',
    label: 'Warm Sepia',
    backdropBg: '#1b1611',
    backdropGlow: 'radial-gradient(ellipse at 50% 15%, rgba(217, 155, 82, 0.13), transparent 65%)',
    pageFilter: 'sepia(0.32) brightness(0.95) contrast(0.96)',
    textContrastClass: 'sepia',
    glassSurfaceTop: 'rgba(50, 40, 30, 0.76)',
    glassSurfaceBottom: 'rgba(29, 22, 16, 0.68)',
    glassMenuBg: 'rgba(34, 26, 19, 0.95)',
    glassPillTop: 'rgba(58, 46, 34, 0.78)',
    glassPillBottom: 'rgba(34, 26, 18, 0.7)',
    glassBorder: 'rgba(245, 208, 169, 0.18)',
    glassSpecular: 'rgba(253, 230, 196, 0.24)',
    glassShadow: 'rgba(14, 9, 4, 0.56)',
    glassText: '#faf3e8',
    glassMuted: '#c7b8a3',
    glassControlBg: 'rgba(255, 235, 205, 0.08)',
    glassControlHover: 'rgba(255, 235, 205, 0.16)',
    glassInputBg: 'rgba(24, 18, 12, 0.72)',
    glassAccentBg: '#d97706',
    glassAccentText: '#ffffff',
    glassAccentShadow: 'inset 0 1px 0 rgba(255,255,255,0.32), 0 4px 14px rgba(217,119,6,0.36)',
    glassActiveTabBg: 'rgba(255, 235, 205, 0.16)',
  },
  paper: {
    id: 'paper',
    label: 'Original Paper',
    backdropBg: '#e5e7eb',
    backdropGlow: 'radial-gradient(ellipse at 50% 14%, rgba(255, 255, 255, 0.7), transparent 68%)',
    pageFilter: 'none',
    textContrastClass: 'paper',
    glassSurfaceTop: 'rgba(255, 255, 255, 0.76)',
    glassSurfaceBottom: 'rgba(244, 245, 247, 0.66)',
    glassMenuBg: 'rgba(252, 252, 253, 0.95)',
    glassPillTop: 'rgba(255, 255, 255, 0.82)',
    glassPillBottom: 'rgba(242, 244, 247, 0.72)',
    glassBorder: 'rgba(15, 23, 42, 0.11)',
    glassSpecular: 'rgba(255, 255, 255, 0.92)',
    glassShadow: 'rgba(15, 23, 42, 0.14)',
    glassText: '#18181b',
    glassMuted: '#52525b',
    glassControlBg: 'rgba(15, 23, 42, 0.055)',
    glassControlHover: 'rgba(15, 23, 42, 0.1)',
    glassInputBg: 'rgba(255, 255, 255, 0.82)',
    glassAccentBg: '#18181b',
    glassAccentText: '#ffffff',
    glassAccentShadow: 'inset 0 1px 0 rgba(255,255,255,0.25), 0 4px 12px rgba(24,24,27,0.22)',
    glassActiveTabBg: 'rgba(255, 255, 255, 0.85)',
  },
};

export const NOTE_TINTS: Record<
  NoteTint,
  { label: string; bgRgb: string; border: string; headerBg: string; swatch: string }
> = {
  amber: {
    label: 'Amber',
    bgRgb: '245, 158, 11',
    border: 'rgba(251, 191, 36, 0.55)',
    headerBg: 'rgba(245, 158, 11, 0.25)',
    swatch: '#f59e0b',
  },
  sky: {
    label: 'Blue',
    bgRgb: '59, 130, 246',
    border: 'rgba(96, 165, 250, 0.55)',
    headerBg: 'rgba(59, 130, 246, 0.25)',
    swatch: '#3b82f6',
  },
  emerald: {
    label: 'Green',
    bgRgb: '16, 185, 129',
    border: 'rgba(52, 211, 153, 0.55)',
    headerBg: 'rgba(16, 185, 129, 0.25)',
    swatch: '#10b981',
  },
  rose: {
    label: 'Rose',
    bgRgb: '244, 63, 94',
    border: 'rgba(251, 113, 133, 0.55)',
    headerBg: 'rgba(244, 63, 94, 0.25)',
    swatch: '#f43f5e',
  },
};

export interface ColorOption {
  id: string;
  label: string;
  value: string;
}

export const HIGHLIGHT_COLORS: ColorOption[] = [
  { id: 'yellow', label: 'Yellow', value: '#eab308' },
  { id: 'green', label: 'Green', value: '#22c55e' },
  { id: 'blue', label: 'Blue', value: '#38bdf8' },
  { id: 'pink', label: 'Pink', value: '#f472b6' },
  { id: 'orange', label: 'Orange', value: '#fb923c' },
];

export const TEXT_COLOR_OPTIONS: ColorOption[] = [
  { id: 'ink', label: 'Default Ink', value: '#111827' },
  { id: 'blue', label: 'Blue', value: '#3b82f6' },
  { id: 'red', label: 'Red', value: '#ef4444' },
  { id: 'green', label: 'Green', value: '#10b981' },
  { id: 'amber', label: 'Amber', value: '#f59e0b' },
];

export const TEXT_SIZE_OPTIONS: number[] = [10, 12, 14, 16, 20, 24];

export const SHAPE_OPTIONS: Array<{ id: ShapeKind; label: string }> = [
  { id: 'rect', label: 'Rectangle' },
  { id: 'ellipse', label: 'Circle / Ellipse' },
  { id: 'line', label: 'Line' },
  { id: 'arrow', label: 'Arrow' },
  { id: 'triangle', label: 'Triangle' },
];

export const DRAW_COLOR_OPTIONS: ColorOption[] = [
  { id: 'crimson', label: 'Red', value: '#ef4444' },
  { id: 'blue', label: 'Blue', value: '#3b82f6' },
  { id: 'emerald', label: 'Green', value: '#10b981' },
  { id: 'amber', label: 'Amber', value: '#f59e0b' },
  { id: 'violet', label: 'Purple', value: '#8b5cf6' },
  { id: 'ink', label: 'Black', value: '#18181b' },
];

export const STROKE_WIDTH_OPTIONS: number[] = [1.5, 2.5, 4, 6, 9];

let idSeq = 1;
export function makeAnnotationId(prefix: string): string {
  idSeq += 1;
  return `${prefix}_${Date.now().toString(36)}_${idSeq.toString(36)}`;
}

export function clamp(val: number, min: number, max: number): number {
  if (!Number.isFinite(val)) return min;
  return Math.min(max, Math.max(min, val));
}

export function clampPageNumber(page: number, totalPages: number): number {
  if (totalPages <= 0) return 1;
  return Math.round(clamp(page, 1, totalPages));
}

export function clampZoom(zoom: number): number {
  return Math.round(clamp(zoom, 0.4, 4.0) * 100) / 100;
}

export function computePinchWheelZoom(
  currentZoom: number,
  deltaY: number,
  sensitivity = 0.0045
): number {
  if (!Number.isFinite(deltaY) || deltaY === 0) return clampZoom(currentZoom);
  // Clamp extreme single-event spikes so one wheel notch feels smooth
  const clampedDelta = clamp(deltaY, -180, 180);
  const factor = Math.exp(-clampedDelta * sensitivity);
  return clampZoom(currentZoom * factor);
}

export function computeTouchPinchZoom(
  startZoom: number,
  startDistance: number,
  currentDistance: number
): number {
  if (startDistance <= 0 || currentDistance <= 0) return clampZoom(startZoom);
  return clampZoom(startZoom * (currentDistance / startDistance));
}

export function computeAnchorScrollDelta(params: {
  pageRect: { left: number; top: number; width: number; height: number };
  relX: number;
  relY: number;
  targetClientX: number;
  targetClientY: number;
}): { deltaX: number; deltaY: number } {
  const currentX = params.pageRect.left + params.relX * params.pageRect.width;
  const currentY = params.pageRect.top + params.relY * params.pageRect.height;
  return {
    deltaX: currentX - params.targetClientX,
    deltaY: currentY - params.targetClientY,
  };
}

export function computeFocalScrollPosition(params: {
  scrollLeft: number;
  scrollTop: number;
  focalXInViewport: number;
  focalYInViewport: number;
  oldZoom: number;
  newZoom: number;
}): { scrollLeft: number; scrollTop: number } {
  if (params.oldZoom <= 0 || params.newZoom <= 0 || params.oldZoom === params.newZoom) {
    return { scrollLeft: params.scrollLeft, scrollTop: params.scrollTop };
  }
  const ratio = params.newZoom / params.oldZoom;
  const nextLeft = (params.scrollLeft + params.focalXInViewport) * ratio - params.focalXInViewport;
  const nextTop = (params.scrollTop + params.focalYInViewport) * ratio - params.focalYInViewport;
  return {
    scrollLeft: Math.max(0, nextLeft),
    scrollTop: Math.max(0, nextTop),
  };
}

export function computeFitWidthZoom(
  containerWidth: number,
  pageBaseWidth: number,
  horizontalPadding = 64
): number {
  if (pageBaseWidth <= 0) return 1;
  const available = Math.max(240, containerWidth - horizontalPadding);
  return clampZoom(available / pageBaseWidth);
}

export function isTapGesture(
  downX: number,
  downY: number,
  upX: number,
  upY: number,
  hasTextSelection: boolean,
  thresholdPx = 6
): boolean {
  if (hasTextSelection) return false;
  return Math.hypot(upX - downX, upY - downY) <= thresholdPx;
}

export function createStickyNote(params: {
  pageNumber: number;
  xPct: number;
  yPct: number;
  tint?: NoteTint;
  text?: string;
  fontSize?: number;
}): StickyNote {
  return {
    id: makeAnnotationId('note'),
    pageNumber: params.pageNumber,
    xPct: clamp(params.xPct, 0.02, 0.78),
    yPct: clamp(params.yPct, 0.02, 0.78),
    wPct: 0.28,
    hPct: 0.2,
    text: params.text ?? '',
    tint: params.tint ?? 'amber',
    opacity: 0.68,
    fontSize: params.fontSize ?? 12.5,
    createdAt: Date.now(),
  };
}

export function updateStickyNote(
  store: PdfAnnotationStore,
  noteId: string,
  patch: Partial<Omit<StickyNote, 'id' | 'pageNumber' | 'createdAt'>>
): PdfAnnotationStore {
  return {
    ...store,
    notes: store.notes.map((n) => (n.id === noteId ? { ...n, ...patch } : n)),
  };
}

export function removeStickyNote(store: PdfAnnotationStore, noteId: string): PdfAnnotationStore {
  return {
    ...store,
    notes: store.notes.filter((n) => n.id !== noteId),
  };
}

export function addHighlight(
  store: PdfAnnotationStore,
  highlight: Omit<PdfHighlight, 'id'>
): PdfAnnotationStore {
  return {
    ...store,
    highlights: [
      ...store.highlights,
      {
        ...highlight,
        id: makeAnnotationId('hl'),
      },
    ],
  };
}

export function removeHighlight(store: PdfAnnotationStore, highlightId: string): PdfAnnotationStore {
  return {
    ...store,
    highlights: store.highlights.filter((h) => h.id !== highlightId),
  };
}

export function addTextAnnotation(
  store: PdfAnnotationStore,
  entry: Omit<PdfTextAnnotation, 'id'>
): PdfAnnotationStore {
  return {
    ...store,
    textEdits: [
      ...store.textEdits,
      {
        ...entry,
        id: makeAnnotationId('txt'),
      },
    ],
  };
}

export function normalizeRotationDeg(deg: number, snap = false): number {
  if (!Number.isFinite(deg)) return 0;
  let a = ((deg + 180) % 360 + 360) % 360 - 180;
  if (a === -180) a = 180;
  if (snap) {
    const snaps = [-180, -135, -90, -45, 0, 45, 90, 135, 180];
    for (const target of snaps) {
      if (Math.abs(a - target) <= 4) {
        return target === -180 ? 180 : target;
      }
    }
  } else if (Math.abs(a) <= 2.5) {
    return 0;
  }
  return Math.round(a * 10) / 10;
}

export function updateTextAnnotation(
  store: PdfAnnotationStore,
  textId: string,
  patch: Partial<Omit<PdfTextAnnotation, 'id' | 'pageNumber'>>
): PdfAnnotationStore {
  return {
    ...store,
    textEdits: store.textEdits.map((t) => (t.id === textId ? { ...t, ...patch } : t)),
  };
}

export function removeTextAnnotation(
  store: PdfAnnotationStore,
  textId: string
): PdfAnnotationStore {
  return {
    ...store,
    textEdits: store.textEdits.filter((t) => t.id !== textId),
  };
}

export function upsertOriginalTextEdit(
  store: PdfAnnotationStore,
  entry: Omit<PdfOriginalTextEdit, 'id'>
): PdfAnnotationStore {
  const existing = store.originalTextEdits.find(
    (e) =>
      e.pageNumber === entry.pageNumber &&
      Math.abs(e.xPct - entry.xPct) < 0.015 &&
      Math.abs(e.yPct - entry.yPct) < 0.015
  );
  if (existing) {
    return {
      ...store,
      originalTextEdits: store.originalTextEdits.map((e) =>
        e.id === existing.id ? { ...e, ...entry } : e
      ),
    };
  }
  return {
    ...store,
    originalTextEdits: [
      ...store.originalTextEdits,
      {
        ...entry,
        id: makeAnnotationId('orig'),
      },
    ],
  };
}

export function removeOriginalTextEdit(
  store: PdfAnnotationStore,
  editId: string
): PdfAnnotationStore {
  return {
    ...store,
    originalTextEdits: store.originalTextEdits.filter((e) => e.id !== editId),
  };
}

export function normalizeShapeBox(shape: Pick<PdfShapeAnnotation, 'x1' | 'y1' | 'x2' | 'y2'>): {
  left: number;
  top: number;
  width: number;
  height: number;
} {
  const left = Math.min(shape.x1, shape.x2);
  const top = Math.min(shape.y1, shape.y2);
  const width = Math.max(0.008, Math.abs(shape.x2 - shape.x1));
  const height = Math.max(0.008, Math.abs(shape.y2 - shape.y1));
  return { left, top, width, height };
}

export function addShapeAnnotation(
  store: PdfAnnotationStore,
  entry: Omit<PdfShapeAnnotation, 'id'>
): { store: PdfAnnotationStore; created: PdfShapeAnnotation } {
  const created: PdfShapeAnnotation = {
    ...entry,
    id: makeAnnotationId('shp'),
  };
  return {
    store: {
      ...store,
      shapes: [...(store.shapes ?? []), created],
    },
    created,
  };
}

export function updateShapeAnnotation(
  store: PdfAnnotationStore,
  shapeId: string,
  patch: Partial<Omit<PdfShapeAnnotation, 'id' | 'pageNumber'>>
): PdfAnnotationStore {
  return {
    ...store,
    shapes: (store.shapes ?? []).map((s) => (s.id === shapeId ? { ...s, ...patch } : s)),
  };
}

export function removeShapeAnnotation(
  store: PdfAnnotationStore,
  shapeId: string
): PdfAnnotationStore {
  return {
    ...store,
    shapes: (store.shapes ?? []).filter((s) => s.id !== shapeId),
  };
}

export function simplifyStrokePoints(
  points: Array<{ xPct: number; yPct: number }>,
  minDist = 0.0022
): Array<{ xPct: number; yPct: number }> {
  if (points.length <= 2) return points;
  const out: Array<{ xPct: number; yPct: number }> = [points[0]];
  for (let i = 1; i < points.length - 1; i++) {
    const prev = out[out.length - 1];
    const curr = points[i];
    if (Math.hypot(curr.xPct - prev.xPct, curr.yPct - prev.yPct) >= minDist) {
      out.push(curr);
    }
  }
  out.push(points[points.length - 1]);
  return out;
}

export function addStrokeAnnotation(
  store: PdfAnnotationStore,
  entry: Omit<PdfStrokeAnnotation, 'id'>
): PdfAnnotationStore {
  const simplified = simplifyStrokePoints(entry.points);
  if (simplified.length < 2) return store;
  return {
    ...store,
    strokes: [
      ...(store.strokes ?? []),
      {
        ...entry,
        points: simplified,
        id: makeAnnotationId('ink'),
      },
    ],
  };
}

export function removeStrokeAnnotation(
  store: PdfAnnotationStore,
  strokeId: string
): PdfAnnotationStore {
  return {
    ...store,
    strokes: (store.strokes ?? []).filter((s) => s.id !== strokeId),
  };
}

export interface PdfTextLineBox {
  key: string;
  text: string;
  xPct: number;
  yPct: number;
  wPct: number;
  hPct: number;
  fontSize: number;
}

export function groupPdfTextLines(
  rawItems: Array<{
    str?: string;
    transform?: number[];
    width?: number;
    height?: number;
  }>,
  pageWidth: number,
  pageHeight: number
): PdfTextLineBox[] {
  if (pageWidth <= 0 || pageHeight <= 0) return [];

  interface SpanRun {
    text: string;
    x: number;
    baselineY: number;
    w: number;
    h: number;
    fontSize: number;
  }

  const spans: SpanRun[] = [];
  for (const item of rawItems) {
    if (!item.str || !item.str.trim() || !Array.isArray(item.transform) || item.transform.length < 6) {
      continue;
    }
    const [a, b, c, d, tx, ty] = item.transform;
    const fontSize = Math.max(7, Math.hypot(c, d) || Math.hypot(a, b) || item.height || 12);
    const h = Math.max(fontSize * 1.15, item.height || fontSize * 1.15);
    const w = Math.max(4, item.width || item.str.length * fontSize * 0.5);
    spans.push({
      text: item.str,
      x: tx,
      baselineY: ty,
      w,
      h,
      fontSize,
    });
  }

  spans.sort((a, b) => {
    if (Math.abs(b.baselineY - a.baselineY) > 3) return b.baselineY - a.baselineY;
    return a.x - b.x;
  });

  const lines: Array<{
    baselineY: number;
    minX: number;
    maxX: number;
    maxH: number;
    fontSize: number;
    parts: string[];
  }> = [];

  for (const s of spans) {
    const prev = lines[lines.length - 1];
    const sameBaseline =
      prev && Math.abs(prev.baselineY - s.baselineY) <= Math.max(3, prev.fontSize * 0.35);
    const closeHorizontally = prev && s.x - prev.maxX <= Math.max(18, prev.fontSize * 1.9);

    if (prev && sameBaseline && closeHorizontally) {
      const gap = s.x - prev.maxX;
      prev.parts.push(gap > prev.fontSize * 0.18 ? ` ${s.text}` : s.text);
      prev.maxX = Math.max(prev.maxX, s.x + s.w);
      prev.minX = Math.min(prev.minX, s.x);
      prev.maxH = Math.max(prev.maxH, s.h);
    } else {
      lines.push({
        baselineY: s.baselineY,
        minX: s.x,
        maxX: s.x + s.w,
        maxH: s.h,
        fontSize: s.fontSize,
        parts: [s.text],
      });
    }
  }

  return lines.map((line, idx) => {
    const text = line.parts.join('').replace(/\s+/g, ' ').trim();
    // PDF coordinates originate at bottom-left; top of line is roughly baselineY + 0.85 * fontSize
    const topPdfY = line.baselineY + line.fontSize * 0.88;
    const topCssY = pageHeight - topPdfY;
    const boxH = Math.max(line.maxH, line.fontSize * 1.2);
    return {
      key: `line_${idx}_${Math.round(line.minX)}_${Math.round(line.baselineY)}`,
      text,
      xPct: clamp(line.minX / pageWidth, 0, 0.96),
      yPct: clamp(topCssY / pageHeight, 0, 0.98),
      wPct: clamp((line.maxX - line.minX) / pageWidth, 0.02, 0.98),
      hPct: clamp(boxH / pageHeight, 0.012, 0.25),
      fontSize: Math.round(line.fontSize * 10) / 10,
    };
  });
}

export interface AnnotationHistory {
  past: PdfAnnotationStore[];
  present: PdfAnnotationStore;
}

const MAX_UNDO_HISTORY = 60;

export function createAnnotationHistory(
  initial: PdfAnnotationStore = EMPTY_ANNOTATIONS
): AnnotationHistory {
  return {
    past: [],
    present: initial,
  };
}

export function resetAnnotationHistory(next: PdfAnnotationStore): AnnotationHistory {
  return {
    past: [],
    present: next,
  };
}

export function commitAnnotationState(
  history: AnnotationHistory,
  updater: (current: PdfAnnotationStore) => PdfAnnotationStore,
  recordUndo = true
): AnnotationHistory {
  const next = updater(history.present);
  if (next === history.present) return history;
  if (!recordUndo) {
    return {
      past: history.past,
      present: next,
    };
  }
  const nextPast = [...history.past, history.present];
  if (nextPast.length > MAX_UNDO_HISTORY) {
    nextPast.shift();
  }
  return {
    past: nextPast,
    present: next,
  };
}

export function undoAnnotationHistory(history: AnnotationHistory): AnnotationHistory {
  if (history.past.length === 0) return history;
  const previous = history.past[history.past.length - 1];
  return {
    past: history.past.slice(0, -1),
    present: previous,
  };
}

export function countAnnotationsForPage(
  store: PdfAnnotationStore,
  pageNumber: number
): number {
  const n = store.notes.filter((x) => x.pageNumber === pageNumber).length;
  const h = store.highlights.filter((x) => x.pageNumber === pageNumber).length;
  const t = store.textEdits.filter((x) => x.pageNumber === pageNumber).length;
  const o = (store.originalTextEdits ?? []).filter((x) => x.pageNumber === pageNumber).length;
  const sh = (store.shapes ?? []).filter((x) => x.pageNumber === pageNumber).length;
  const st = (store.strokes ?? []).filter((x) => x.pageNumber === pageNumber).length;
  return n + h + t + o + sh + st;
}

export interface SearchHit {
  pageNumber: number;
  snippet: string;
}

export function searchExtractedPages(
  pagesText: Array<{ pageNumber: number; text: string }>,
  query: string
): SearchHit[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  const hits: SearchHit[] = [];
  for (const page of pagesText) {
    const lower = page.text.toLowerCase();
    let idx = lower.indexOf(q);
    while (idx !== -1) {
      const start = Math.max(0, idx - 28);
      const end = Math.min(page.text.length, idx + q.length + 36);
      const prefix = start > 0 ? '…' : '';
      const suffix = end < page.text.length ? '…' : '';
      hits.push({
        pageNumber: page.pageNumber,
        snippet: `${prefix}${page.text.slice(start, end).trim()}${suffix}`,
      });
      idx = lower.indexOf(q, idx + q.length);
      if (hits.length >= 60) return hits;
    }
  }
  return hits;
}
