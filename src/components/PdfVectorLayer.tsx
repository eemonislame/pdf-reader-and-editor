import React, { useEffect, useRef, useState } from 'react';
import { Trash2 } from 'lucide-react';
import {
  clamp,
  DRAW_COLOR_OPTIONS,
  normalizeShapeBox,
  PdfShapeAnnotation,
  PdfStrokeAnnotation,
  ReaderTool,
  ShapeKind,
  STROKE_WIDTH_OPTIONS,
} from '../pdf/pdfEngine';

interface PdfVectorLayerProps {
  pageNumber: number;
  width: number;
  height: number;
  zoom: number;
  activeTool: ReaderTool;
  activeShapeKind: ShapeKind;
  shapeStrokeColor: string;
  shapeFillColor: string;
  shapeStrokeWidth: number;
  shapeOpacity: number;
  drawColor: string;
  drawStrokeWidth: number;
  drawOpacity: number;
  drawEraser: boolean;
  shapes: PdfShapeAnnotation[];
  strokes: PdfStrokeAnnotation[];
  onBeginMutation: () => void;
  onAddShape: (entry: Omit<PdfShapeAnnotation, 'id'>) => PdfShapeAnnotation;
  onUpdateShape: (
    shapeId: string,
    patch: Partial<Omit<PdfShapeAnnotation, 'id' | 'pageNumber'>>,
    recordUndo?: boolean
  ) => void;
  onRemoveShape: (shapeId: string) => void;
  onAddStroke: (entry: Omit<PdfStrokeAnnotation, 'id'>) => void;
  onRemoveStroke: (strokeId: string) => void;
}

type HandleMode = 'move' | 'nw' | 'ne' | 'sw' | 'se' | 'p1' | 'p2';

function renderSvgShapeGeometry(
  shape: Pick<PdfShapeAnnotation, 'kind' | 'x1' | 'y1' | 'x2' | 'y2' | 'strokeColor' | 'fillColor' | 'strokeWidth' | 'opacity'>,
  width: number,
  height: number,
  zoom: number
) {
  const x1 = shape.x1 * width;
  const y1 = shape.y1 * height;
  const x2 = shape.x2 * width;
  const y2 = shape.y2 * height;
  const sw = Math.max(1, shape.strokeWidth * zoom);
  const fill = shape.fillColor && shape.fillColor !== 'transparent' ? shape.fillColor : 'none';
  const fillOpacity = fill === 'none' ? 0 : shape.opacity * 0.28;

  if (shape.kind === 'rect') {
    const left = Math.min(x1, x2);
    const top = Math.min(y1, y2);
    const w = Math.max(2, Math.abs(x2 - x1));
    const h = Math.max(2, Math.abs(y2 - y1));
    return (
      <rect
        x={left}
        y={top}
        width={w}
        height={h}
        rx={2 * zoom}
        fill={fill}
        fillOpacity={fillOpacity}
        stroke={shape.strokeColor}
        strokeOpacity={shape.opacity}
        strokeWidth={sw}
        strokeLinejoin="round"
      />
    );
  }

  if (shape.kind === 'ellipse') {
    const cx = (x1 + x2) / 2;
    const cy = (y1 + y2) / 2;
    const rx = Math.max(2, Math.abs(x2 - x1) / 2);
    const ry = Math.max(2, Math.abs(y2 - y1) / 2);
    return (
      <ellipse
        cx={cx}
        cy={cy}
        rx={rx}
        ry={ry}
        fill={fill}
        fillOpacity={fillOpacity}
        stroke={shape.strokeColor}
        strokeOpacity={shape.opacity}
        strokeWidth={sw}
      />
    );
  }

  if (shape.kind === 'triangle') {
    const left = Math.min(x1, x2);
    const right = Math.max(x1, x2);
    const top = Math.min(y1, y2);
    const bottom = Math.max(y1, y2);
    const mid = (left + right) / 2;
    return (
      <polygon
        points={`${mid},${top} ${right},${bottom} ${left},${bottom}`}
        fill={fill}
        fillOpacity={fillOpacity}
        stroke={shape.strokeColor}
        strokeOpacity={shape.opacity}
        strokeWidth={sw}
        strokeLinejoin="round"
      />
    );
  }

  if (shape.kind === 'arrow') {
    const angle = Math.atan2(y2 - y1, x2 - x1);
    const headLen = Math.max(8 * zoom, sw * 3.8);
    const ax1 = x2 - headLen * Math.cos(angle - Math.PI / 6);
    const ay1 = y2 - headLen * Math.sin(angle - Math.PI / 6);
    const ax2 = x2 - headLen * Math.cos(angle + Math.PI / 6);
    const ay2 = y2 - headLen * Math.sin(angle + Math.PI / 6);
    return (
      <g stroke={shape.strokeColor} strokeOpacity={shape.opacity} strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round" fill="none">
        <line x1={x1} y1={y1} x2={x2} y2={y2} />
        <polyline points={`${ax1},${ay1} ${x2},${y2} ${ax2},${ay2}`} />
      </g>
    );
  }

  return (
    <line
      x1={x1}
      y1={y1}
      x2={x2}
      y2={y2}
      stroke={shape.strokeColor}
      strokeOpacity={shape.opacity}
      strokeWidth={sw}
      strokeLinecap="round"
    />
  );
}

function buildSmoothSvgPath(points: Array<{ xPct: number; yPct: number }>, width: number, height: number): string {
  if (points.length === 0) return '';
  if (points.length === 1) {
    const x = points[0].xPct * width;
    const y = points[0].yPct * height;
    return `M ${x.toFixed(1)} ${y.toFixed(1)} L ${x.toFixed(1)} ${y.toFixed(1)}`;
  }
  const startX = points[0].xPct * width;
  const startY = points[0].yPct * height;
  let d = `M ${startX.toFixed(1)} ${startY.toFixed(1)}`;
  for (let i = 1; i < points.length - 1; i++) {
    const cx = points[i].xPct * width;
    const cy = points[i].yPct * height;
    const mx = ((points[i].xPct + points[i + 1].xPct) / 2) * width;
    const my = ((points[i].yPct + points[i + 1].yPct) / 2) * height;
    d += ` Q ${cx.toFixed(1)} ${cy.toFixed(1)} ${mx.toFixed(1)} ${my.toFixed(1)}`;
  }
  const last = points[points.length - 1];
  d += ` L ${(last.xPct * width).toFixed(1)} ${(last.yPct * height).toFixed(1)}`;
  return d;
}

export const PdfVectorLayer: React.FC<PdfVectorLayerProps> = ({
  pageNumber,
  width,
  height,
  zoom,
  activeTool,
  activeShapeKind,
  shapeStrokeColor,
  shapeFillColor,
  shapeStrokeWidth,
  shapeOpacity,
  drawColor,
  drawStrokeWidth,
  drawOpacity,
  drawEraser,
  shapes,
  strokes,
  onBeginMutation,
  onAddShape,
  onUpdateShape,
  onRemoveShape,
  onAddStroke,
  onRemoveStroke,
}) => {
  const layerRef = useRef<HTMLDivElement>(null);
  const [selectedShapeId, setSelectedShapeId] = useState<string | null>(null);
  const [draftShape, setDraftShape] = useState<Omit<PdfShapeAnnotation, 'id'> | null>(null);
  const draftShapeRef = useRef<Omit<PdfShapeAnnotation, 'id'> | null>(null);
  const [draftStroke, setDraftStroke] = useState<Array<{ xPct: number; yPct: number }> | null>(null);
  const draftStrokeRef = useRef<Array<{ xPct: number; yPct: number }> | null>(null);
  const activePointerIdRef = useRef<number | null>(null);

  useEffect(() => {
    if (activeTool !== 'shape') {
      setSelectedShapeId(null);
      draftShapeRef.current = null;
      setDraftShape(null);
    }
    if (activeTool !== 'draw') {
      draftStrokeRef.current = null;
      setDraftStroke(null);
    }
  }, [activeTool]);

  useEffect(() => {
    if (!selectedShapeId) return;
    if (!shapes.some((s) => s.id === selectedShapeId)) {
      setSelectedShapeId(null);
    }
  }, [shapes, selectedShapeId]);

  useEffect(() => {
    if (!selectedShapeId) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName.toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
      if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault();
        onRemoveShape(selectedShapeId);
        setSelectedShapeId(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedShapeId, onRemoveShape]);

  const toNormalizedPoint = (clientX: number, clientY: number) => {
    const el = layerRef.current;
    if (!el) return { xPct: 0, yPct: 0 };
    const r = el.getBoundingClientRect();
    return {
      xPct: clamp((clientX - r.left) / r.width, 0, 1),
      yPct: clamp((clientY - r.top) / r.height, 0, 1),
    };
  };

  // Start drawing a new shape or freehand stroke
  const handleSurfacePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    if (activeTool === 'shape') {
      e.stopPropagation();
      setSelectedShapeId(null);
      const pt = toNormalizedPoint(e.clientX, e.clientY);
      const initial: Omit<PdfShapeAnnotation, 'id'> = {
        pageNumber,
        kind: activeShapeKind,
        x1: pt.xPct,
        y1: pt.yPct,
        x2: pt.xPct,
        y2: pt.yPct,
        strokeColor: shapeStrokeColor,
        fillColor: shapeFillColor,
        strokeWidth: shapeStrokeWidth,
        opacity: shapeOpacity,
      };
      draftShapeRef.current = initial;
      setDraftShape(initial);
      activePointerIdRef.current = e.pointerId;
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // Ignore when pointerId is not actively tracked (e.g. programmatic events)
      }
      return;
    }

    if (activeTool === 'draw' && !drawEraser) {
      e.stopPropagation();
      const pt = toNormalizedPoint(e.clientX, e.clientY);
      const start = [pt];
      draftStrokeRef.current = start;
      setDraftStroke(start);
      activePointerIdRef.current = e.pointerId;
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // Ignore when pointerId is not actively tracked
      }
    }
  };

  const handleSurfacePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (activePointerIdRef.current !== e.pointerId) return;

    if (activeTool === 'shape' && draftShapeRef.current) {
      e.stopPropagation();
      const pt = toNormalizedPoint(e.clientX, e.clientY);
      const updated = { ...draftShapeRef.current, x2: pt.xPct, y2: pt.yPct };
      draftShapeRef.current = updated;
      setDraftShape(updated);
      return;
    }

    if (activeTool === 'draw' && draftStrokeRef.current) {
      e.stopPropagation();
      const pt = toNormalizedPoint(e.clientX, e.clientY);
      const next = [...draftStrokeRef.current, pt];
      draftStrokeRef.current = next;
      setDraftStroke(next);
    }
  };

  const finishSurfacePointer = (e: React.PointerEvent<HTMLDivElement>) => {
    if (activePointerIdRef.current !== e.pointerId) return;
    activePointerIdRef.current = null;
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Ignore release errors
    }

    if (activeTool === 'shape' && draftShapeRef.current) {
      e.stopPropagation();
      const current = draftShapeRef.current;
      draftShapeRef.current = null;
      setDraftShape(null);
      const dx = Math.abs(current.x2 - current.x1);
      const dy = Math.abs(current.y2 - current.y1);
      if (dx > 0.012 || dy > 0.012) {
        const created = onAddShape(current);
        setSelectedShapeId(created.id);
      } else {
        // Quick click places a sensible default-size adjustable shape
        const w = 0.16;
        const h = current.kind === 'line' || current.kind === 'arrow' ? 0 : 0.1;
        const created = onAddShape({
          ...current,
          x2: clamp(current.x1 + w, 0.02, 0.98),
          y2: clamp(current.y1 + h, 0.02, 0.98),
        });
        setSelectedShapeId(created.id);
      }
      return;
    }

    if (activeTool === 'draw' && draftStrokeRef.current) {
      e.stopPropagation();
      const pts = draftStrokeRef.current;
      draftStrokeRef.current = null;
      setDraftStroke(null);
      if (pts.length >= 2) {
        onAddStroke({
          pageNumber,
          points: pts,
          color: drawColor,
          strokeWidth: drawStrokeWidth,
          opacity: drawOpacity,
        });
      }
    }
  };

  const startShapeManipulation = (
    e: React.PointerEvent,
    shape: PdfShapeAnnotation,
    mode: HandleMode
  ) => {
    e.stopPropagation();
    e.preventDefault();
    setSelectedShapeId(shape.id);

    const startPt = toNormalizedPoint(e.clientX, e.clientY);
    const orig = { x1: shape.x1, y1: shape.y1, x2: shape.x2, y2: shape.y2 };
    let mutated = false;

    const onMove = (ev: PointerEvent) => {
      const curr = toNormalizedPoint(ev.clientX, ev.clientY);
      const dx = curr.xPct - startPt.xPct;
      const dy = curr.yPct - startPt.yPct;
      if (!mutated && (Math.abs(dx) > 0.002 || Math.abs(dy) > 0.002)) {
        mutated = true;
        onBeginMutation();
      }
      if (!mutated) return;

      if (mode === 'move') {
        const minX = Math.min(orig.x1, orig.x2);
        const maxX = Math.max(orig.x1, orig.x2);
        const minY = Math.min(orig.y1, orig.y2);
        const maxY = Math.max(orig.y1, orig.y2);
        const clampedDx = clamp(dx, -minX, 1 - maxX);
        const clampedDy = clamp(dy, -minY, 1 - maxY);
        onUpdateShape(
          shape.id,
          {
            x1: orig.x1 + clampedDx,
            y1: orig.y1 + clampedDy,
            x2: orig.x2 + clampedDx,
            y2: orig.y2 + clampedDy,
          },
          false
        );
      } else if (mode === 'p1') {
        onUpdateShape(shape.id, { x1: curr.xPct, y1: curr.yPct }, false);
      } else if (mode === 'p2') {
        onUpdateShape(shape.id, { x2: curr.xPct, y2: curr.yPct }, false);
      } else {
        const box = normalizeShapeBox(orig);
        let left = box.left;
        let top = box.top;
        let right = box.left + box.width;
        let bottom = box.top + box.height;
        if (mode === 'nw' || mode === 'sw') left = clamp(curr.xPct, 0, right - 0.02);
        if (mode === 'ne' || mode === 'se') right = clamp(curr.xPct, left + 0.02, 1);
        if (mode === 'nw' || mode === 'ne') top = clamp(curr.yPct, 0, bottom - 0.015);
        if (mode === 'sw' || mode === 'se') bottom = clamp(curr.yPct, top + 0.015, 1);
        onUpdateShape(shape.id, { x1: left, y1: top, x2: right, y2: bottom }, false);
      }
    };

    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const selectedShape = shapes.find((s) => s.id === selectedShapeId) ?? null;
  const isInteractive = activeTool === 'shape' || activeTool === 'draw';

  return (
    <div
      ref={layerRef}
      data-testid={`vector-layer-${pageNumber}`}
      onPointerDown={isInteractive ? handleSurfacePointerDown : undefined}
      onPointerMove={isInteractive ? handleSurfacePointerMove : undefined}
      onPointerUp={isInteractive ? finishSurfacePointer : undefined}
      onPointerCancel={isInteractive ? finishSurfacePointer : undefined}
      onClick={(e) => {
        if (isInteractive) e.stopPropagation();
      }}
      className="absolute inset-0"
      style={{
        zIndex: isInteractive ? 36 : 24,
        pointerEvents: isInteractive ? 'auto' : 'none',
        touchAction: isInteractive ? 'none' : 'auto',
        cursor:
          activeTool === 'draw'
            ? drawEraser
              ? 'cell'
              : 'crosshair'
            : activeTool === 'shape'
            ? 'crosshair'
            : 'default',
      }}
    >
      {/* Rendered Shapes & Freehand Ink SVG */}
      <svg
        width={width}
        height={height}
        viewBox={`0 0 ${width} ${height}`}
        className="w-full h-full block overflow-visible"
      >
        {/* Freehand Ink Strokes */}
        {strokes.map((st) => {
          const d = buildSmoothSvgPath(st.points, width, height);
          const sw = Math.max(1, st.strokeWidth * zoom);
          return (
            <g key={st.id} data-testid={`ink-stroke-${st.id}`}>
              <path
                d={d}
                fill="none"
                stroke={st.color}
                strokeOpacity={st.opacity}
                strokeWidth={sw}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              {activeTool === 'draw' && drawEraser && (
                <path
                  d={d}
                  fill="none"
                  stroke="transparent"
                  strokeWidth={Math.max(14, sw + 10)}
                  strokeLinecap="round"
                  className="cursor-pointer pointer-events-stroke"
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={(e) => {
                    e.stopPropagation();
                    onRemoveStroke(st.id);
                  }}
                />
              )}
            </g>
          );
        })}

        {/* Active Freehand Draft Stroke */}
        {draftStroke && draftStroke.length > 0 && (
          <path
            d={buildSmoothSvgPath(draftStroke, width, height)}
            fill="none"
            stroke={drawColor}
            strokeOpacity={drawOpacity}
            strokeWidth={Math.max(1, drawStrokeWidth * zoom)}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        )}

        {/* Committed Shapes */}
        {shapes.map((shp) => {
          const isSelected = activeTool === 'shape' && selectedShapeId === shp.id;
          return (
            <g
              key={shp.id}
              data-testid={`shape-item-${shp.id}`}
              style={{
                cursor: activeTool === 'shape' ? 'move' : 'default',
                pointerEvents: activeTool === 'shape' ? 'auto' : 'none',
              }}
              onPointerDown={(e) => {
                if (activeTool === 'shape') {
                  startShapeManipulation(e, shp, 'move');
                }
              }}
            >
              {renderSvgShapeGeometry(shp, width, height, zoom)}
              {/* Invisible wide hit-area so thin lines/borders are easy to click and drag */}
              {activeTool === 'shape' && (
                <g opacity={0}>
                  {renderSvgShapeGeometry(
                    {
                      ...shp,
                      strokeWidth: Math.max(14, shp.strokeWidth + 10),
                      fillColor:
                        shp.kind === 'line' || shp.kind === 'arrow' ? 'transparent' : '#000000',
                    },
                    width,
                    height,
                    zoom
                  )}
                </g>
              )}
              {isSelected && (shp.kind === 'line' || shp.kind === 'arrow') && (
                <>
                  <circle
                    cx={shp.x1 * width}
                    cy={shp.y1 * height}
                    r={6}
                    fill="#ffffff"
                    stroke={shp.strokeColor}
                    strokeWidth={2}
                    style={{ cursor: 'grab' }}
                    onPointerDown={(e) => startShapeManipulation(e, shp, 'p1')}
                  />
                  <circle
                    cx={shp.x2 * width}
                    cy={shp.y2 * height}
                    r={6}
                    fill="#ffffff"
                    stroke={shp.strokeColor}
                    strokeWidth={2}
                    style={{ cursor: 'grab' }}
                    onPointerDown={(e) => startShapeManipulation(e, shp, 'p2')}
                  />
                </>
              )}
            </g>
          );
        })}

        {/* Live Draft Shape */}
        {draftShape && renderSvgShapeGeometry(draftShape, width, height, zoom)}
      </svg>

      {/* Bounding Box Resize Handles + Live Adjuster Bar for Selected Shape */}
      {activeTool === 'shape' && selectedShape && (
        <>
          {selectedShape.kind !== 'line' && selectedShape.kind !== 'arrow' && (() => {
            const box = normalizeShapeBox(selectedShape);
            const handlePositions: Array<{ mode: HandleMode; left: string; top: string; cursor: string }> = [
              { mode: 'nw', left: '0%', top: '0%', cursor: 'nwse-resize' },
              { mode: 'ne', left: '100%', top: '0%', cursor: 'nesw-resize' },
              { mode: 'sw', left: '0%', top: '100%', cursor: 'nesw-resize' },
              { mode: 'se', left: '100%', top: '100%', cursor: 'nwse-resize' },
            ];
            return (
              <div
                className="absolute border border-dashed pointer-events-none"
                style={{
                  left: `${box.left * 100}%`,
                  top: `${box.top * 100}%`,
                  width: `${box.width * 100}%`,
                  height: `${box.height * 100}%`,
                  borderColor: 'var(--glass-accent-bg)',
                }}
              >
                {handlePositions.map((h) => (
                  <button
                    key={h.mode}
                    type="button"
                    aria-label={`Resize shape ${h.mode}`}
                    onPointerDown={(e) => startShapeManipulation(e, selectedShape, h.mode)}
                    className="pointer-events-auto absolute -translate-x-1/2 -translate-y-1/2 w-3 h-3 rounded-full bg-white border-2 shadow-sm"
                    style={{
                      left: h.left,
                      top: h.top,
                      cursor: h.cursor,
                      borderColor: selectedShape.strokeColor,
                    }}
                  />
                ))}
              </div>
            );
          })()}

          {/* Compact floating shape adjuster bar */}
          {(() => {
            const box = normalizeShapeBox(selectedShape);
            const barTopPct = box.top > 0.1 ? box.top - 0.065 : Math.min(0.92, box.top + box.height + 0.015);
            return (
              <div
                data-testid="shape-adjust-bar"
                onClick={(e) => e.stopPropagation()}
                onPointerDown={(e) => e.stopPropagation()}
                className="absolute z-45 liquid-glass-menu rounded-xl px-2 py-1 flex items-center gap-1.5"
                style={{
                  left: `${clamp(box.left, 0.02, 0.56) * 100}%`,
                  top: `${clamp(barTopPct, 0.01, 0.91) * 100}%`,
                }}
              >
                {/* Stroke color dots */}
                <div className="flex items-center gap-1">
                  {DRAW_COLOR_OPTIONS.slice(0, 5).map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      aria-label={`Shape color ${c.label}`}
                      onClick={() =>
                        onUpdateShape(
                          selectedShape.id,
                          selectedShape.fillColor !== 'transparent'
                            ? { strokeColor: c.value, fillColor: c.value }
                            : { strokeColor: c.value },
                          true
                        )
                      }
                      className={`w-3.5 h-3.5 rounded-full border transition-transform ${
                        selectedShape.strokeColor === c.value ? 'scale-125 border-white' : 'border-black/25'
                      }`}
                      style={{ backgroundColor: c.value }}
                    />
                  ))}
                </div>

                {/* Fill toggle for closed shapes */}
                {selectedShape.kind !== 'line' && selectedShape.kind !== 'arrow' && (
                  <>
                    <div className="w-px h-3.5" style={{ backgroundColor: 'var(--glass-border)' }} />
                    <button
                      type="button"
                      aria-label="Toggle shape fill"
                      onClick={() =>
                        onUpdateShape(
                          selectedShape.id,
                          {
                            fillColor:
                              selectedShape.fillColor === 'transparent'
                                ? selectedShape.strokeColor
                                : 'transparent',
                          },
                          true
                        )
                      }
                      className="px-1.5 py-0.5 rounded-md text-[10.5px] font-medium hover:bg-[var(--glass-control-hover)]"
                      style={{ color: 'var(--glass-text)' }}
                    >
                      {selectedShape.fillColor === 'transparent' ? 'No Fill' : 'Filled'}
                    </button>
                  </>
                )}

                <div className="w-px h-3.5" style={{ backgroundColor: 'var(--glass-border)' }} />

                {/* Width cycle */}
                <button
                  type="button"
                  aria-label="Cycle shape thickness"
                  onClick={() => {
                    const idx = STROKE_WIDTH_OPTIONS.indexOf(selectedShape.strokeWidth);
                    const next = STROKE_WIDTH_OPTIONS[(idx + 1) % STROKE_WIDTH_OPTIONS.length];
                    onUpdateShape(selectedShape.id, { strokeWidth: next }, true);
                  }}
                  className="px-1.5 py-0.5 rounded-md font-mono text-[10.5px] tabular-nums hover:bg-[var(--glass-control-hover)]"
                  style={{ color: 'var(--glass-text)' }}
                >
                  {selectedShape.strokeWidth}px
                </button>

                <button
                  type="button"
                  aria-label="Delete selected shape"
                  onClick={() => {
                    onRemoveShape(selectedShape.id);
                    setSelectedShapeId(null);
                  }}
                  className="p-1 rounded-md hover:bg-red-500/20 text-red-400"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              </div>
            );
          })()}
        </>
      )}
    </div>
  );
};
