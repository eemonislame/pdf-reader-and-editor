import React, { useEffect, useRef, useState } from 'react';
import { GripHorizontal, Minus, Pencil, Plus, RotateCw, Trash2 } from 'lucide-react';
import {
  clamp,
  normalizeRotationDeg,
  PdfTextAnnotation,
  ReaderTool,
  TEXT_COLOR_OPTIONS,
} from '../pdf/pdfEngine';

interface PdfAddedTextLayerProps {
  pageNumber: number;
  width: number;
  height: number;
  zoom: number;
  activeTool: ReaderTool;
  isInvertedTheme: boolean;
  textColor: string;
  textEdits: PdfTextAnnotation[];
  draft: { xPct: number; yPct: number; value: string } | null;
  onChangeDraft: (draft: { xPct: number; yPct: number; value: string } | null) => void;
  onAddTextEdit: (pageNumber: number, xPct: number, yPct: number, text: string) => PdfTextAnnotation;
  onBeginMutation: () => void;
  onUpdateTextEdit: (
    textId: string,
    patch: Partial<Omit<PdfTextAnnotation, 'id' | 'pageNumber'>>,
    recordUndo?: boolean
  ) => void;
  onRemoveTextEdit: (textId: string) => void;
  selectedTextId: string | null;
  onSelectTextId: (id: string | null) => void;
}

export const PdfAddedTextLayer: React.FC<PdfAddedTextLayerProps> = ({
  pageNumber,
  width,
  height,
  zoom,
  activeTool,
  isInvertedTheme,
  textColor,
  textEdits,
  draft,
  onChangeDraft,
  onAddTextEdit,
  onBeginMutation,
  onUpdateTextEdit,
  onRemoveTextEdit,
  selectedTextId,
  onSelectTextId,
}) => {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingValue, setEditingValue] = useState<string>('');
  const [liveAngle, setLiveAngle] = useState<{ id: string; angle: number } | null>(null);
  const draftCommittedRef = useRef(false);
  const inlineEditDoneRef = useRef(false);

  // Clear selection when deleted
  useEffect(() => {
    if (selectedTextId && !textEdits.some((t) => t.id === selectedTextId)) {
      onSelectTextId(null);
    }
    if (editingId && !textEdits.some((t) => t.id === editingId)) {
      setEditingId(null);
    }
  }, [textEdits, selectedTextId, editingId, onSelectTextId]);

  // Reset commit guard whenever a fresh draft appears
  useEffect(() => {
    if (draft) {
      draftCommittedRef.current = false;
    }
  }, [draft?.xPct, draft?.yPct]);

  // Support Delete/Backspace to remove selected added text object
  useEffect(() => {
    if (!selectedTextId || editingId) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName.toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
      if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault();
        onRemoveTextEdit(selectedTextId);
        onSelectTextId(null);
      } else if (e.key === 'Escape') {
        onSelectTextId(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedTextId, editingId, onRemoveTextEdit, onSelectTextId]);

  const commitDraft = () => {
    if (!draft || draftCommittedRef.current) return;
    draftCommittedRef.current = true;
    const trimmed = draft.value.trim();
    const { xPct, yPct } = draft;
    onChangeDraft(null);
    if (trimmed) {
      const created = onAddTextEdit(pageNumber, xPct, yPct, trimmed);
      onSelectTextId(created.id);
    }
  };

  const commitInlineEdit = (txt: PdfTextAnnotation) => {
    if (inlineEditDoneRef.current) return;
    inlineEditDoneRef.current = true;
    const trimmed = editingValue.trim();
    setEditingId(null);
    if (!trimmed) {
      onRemoveTextEdit(txt.id);
      onSelectTextId(null);
      return;
    }
    if (trimmed !== txt.text) {
      onUpdateTextEdit(txt.id, { text: trimmed }, true);
    }
  };

  const resolveDisplayColor = (color: string) =>
    isInvertedTheme && color.toLowerCase() === '#111827' ? '#f8fafc' : color;

  const isClickable = activeTool === 'read' || activeTool === 'text' || activeTool === 'highlight';

  return (
    <div className="absolute inset-0 pointer-events-none z-[31]">
      {textEdits.map((txt) => {
        const isSelected = selectedTextId === txt.id;
        const isEditing = editingId === txt.id;
        const rotation = txt.rotation ?? 0;
        const displayColor = resolveDisplayColor(txt.color);

        const beginMoveDrag = (e: React.PointerEvent<HTMLElement>) => {
          if (isEditing || e.button !== 0) return;
          e.stopPropagation();
          e.preventDefault();
          onSelectTextId(txt.id);
          window.getSelection()?.removeAllRanges();

          const startX = e.clientX;
          const startY = e.clientY;
          const origX = txt.xPct;
          const origY = txt.yPct;
          let moved = false;

          const onMove = (ev: PointerEvent) => {
            const dxPx = ev.clientX - startX;
            const dyPx = ev.clientY - startY;
            if (!moved && Math.hypot(dxPx, dyPx) < 3) return;
            if (!moved) {
              moved = true;
              onBeginMutation();
            }
            const nextX = clamp(origX + dxPx / Math.max(1, width), 0.01, 0.94);
            const nextY = clamp(origY + dyPx / Math.max(1, height), 0.01, 0.96);
            onUpdateTextEdit(txt.id, { xPct: nextX, yPct: nextY }, false);
          };

          const onUp = () => {
            window.removeEventListener('pointermove', onMove);
            window.removeEventListener('pointerup', onUp);
          };

          window.addEventListener('pointermove', onMove);
          window.addEventListener('pointerup', onUp);
        };

        const startMove = (e: React.PointerEvent<HTMLDivElement>) => {
          if (isEditing || e.button !== 0) return;
          const target = e.target as HTMLElement | null;
          // Clicking or dragging directly on the text characters lets native browser text selection & copy work
          if (target?.closest('[data-selectable-text="true"]')) {
            e.stopPropagation();
            return;
          }
          beginMoveDrag(e);
        };

        const startResize = (e: React.PointerEvent<HTMLButtonElement>, hostEl: HTMLDivElement | null) => {
          e.stopPropagation();
          e.preventDefault();
          if (!hostEl) return;
          onBeginMutation();

          const rect = hostEl.getBoundingClientRect();
          const cx = rect.left + rect.width / 2;
          const cy = rect.top + rect.height / 2;
          const startDist = Math.max(12, Math.hypot(e.clientX - cx, e.clientY - cy));
          const startSize = txt.fontSize || 13;

          const onMove = (ev: PointerEvent) => {
            const dist = Math.max(10, Math.hypot(ev.clientX - cx, ev.clientY - cy));
            const scaled = Math.round(clamp(startSize * (dist / startDist), 8, 72) * 10) / 10;
            onUpdateTextEdit(txt.id, { fontSize: scaled }, false);
          };

          const onUp = () => {
            window.removeEventListener('pointermove', onMove);
            window.removeEventListener('pointerup', onUp);
          };

          window.addEventListener('pointermove', onMove);
          window.addEventListener('pointerup', onUp);
        };

        const startRotate = (e: React.PointerEvent<HTMLButtonElement>, hostEl: HTMLDivElement | null) => {
          e.stopPropagation();
          e.preventDefault();
          if (!hostEl) return;
          onBeginMutation();

          const rect = hostEl.getBoundingClientRect();
          const cx = rect.left + rect.width / 2;
          const cy = rect.top + rect.height / 2;

          const onMove = (ev: PointerEvent) => {
            const rawDeg = (Math.atan2(ev.clientY - cy, ev.clientX - cx) * 180) / Math.PI + 90;
            const next = normalizeRotationDeg(rawDeg, ev.shiftKey);
            setLiveAngle({ id: txt.id, angle: next });
            onUpdateTextEdit(txt.id, { rotation: next }, false);
          };

          const onUp = () => {
            setLiveAngle(null);
            window.removeEventListener('pointermove', onMove);
            window.removeEventListener('pointerup', onUp);
          };

          window.addEventListener('pointermove', onMove);
          window.addEventListener('pointerup', onUp);
        };

        return (
          <AddedTextNode
            key={txt.id}
            txt={txt}
            zoom={zoom}
            rotation={rotation}
            displayColor={displayColor}
            isSelected={isSelected}
            isEditing={isEditing}
            editingValue={editingValue}
            isClickable={isClickable}
            liveAngle={liveAngle?.id === txt.id ? liveAngle.angle : null}
            onStartMove={startMove}
            onStartHandleMove={beginMoveDrag}
            onStartResize={startResize}
            onStartRotate={startRotate}
            onSelectBox={() => onSelectTextId(txt.id)}
            onBeginEdit={() => {
              inlineEditDoneRef.current = false;
              onSelectTextId(txt.id);
              setEditingValue(txt.text);
              setEditingId(txt.id);
            }}
            onChangeEditingValue={setEditingValue}
            onCommitEdit={() => commitInlineEdit(txt)}
            onCancelEdit={() => {
              inlineEditDoneRef.current = true;
              setEditingId(null);
            }}
            onUpdateColor={(color) => onUpdateTextEdit(txt.id, { color }, true)}
            onAdjustSize={(delta) =>
              onUpdateTextEdit(
                txt.id,
                { fontSize: Math.round(clamp((txt.fontSize || 13) + delta, 8, 72)) },
                true
              )
            }
            onResetRotation={() => onUpdateTextEdit(txt.id, { rotation: 0 }, true)}
            onDelete={() => {
              onRemoveTextEdit(txt.id);
              onSelectTextId(null);
            }}
          />
        );
      })}

      {/* True In-Place Text Placement Draft (no separate popover box or button) */}
      {draft && (
        <div
          onClick={(e) => e.stopPropagation()}
          onPointerDown={(e) => e.stopPropagation()}
          className="absolute pointer-events-auto"
          style={{
            left: `${draft.xPct * 100}%`,
            top: `${draft.yPct * 100}%`,
          }}
        >
          <input
            type="text"
            autoFocus
            aria-label="Add text in place"
            value={draft.value}
            size={Math.max(12, draft.value.length + 2)}
            onChange={(e) => onChangeDraft({ ...draft, value: e.target.value })}
            onBlur={commitDraft}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                commitDraft();
              }
              if (e.key === 'Escape') {
                e.preventDefault();
                draftCommittedRef.current = true;
                onChangeDraft(null);
              }
            }}
            placeholder="Type here..."
            className="bg-transparent px-1.5 py-0.5 rounded-[3px] font-medium leading-tight outline-none border border-dashed"
            style={{
              fontSize: `${Math.round(14 * zoom)}px`,
              color: resolveDisplayColor(textColor),
              borderColor: 'var(--glass-accent-bg)',
              backgroundColor: isInvertedTheme ? 'rgba(20,20,24,0.35)' : 'rgba(255,255,255,0.45)',
            }}
          />
        </div>
      )}
    </div>
  );
};

interface AddedTextNodeProps {
  txt: PdfTextAnnotation;
  zoom: number;
  rotation: number;
  displayColor: string;
  isSelected: boolean;
  isEditing: boolean;
  editingValue: string;
  isClickable: boolean;
  liveAngle: number | null;
  onStartMove: (e: React.PointerEvent<HTMLDivElement>) => void;
  onStartHandleMove: (e: React.PointerEvent<HTMLElement>) => void;
  onStartResize: (e: React.PointerEvent<HTMLButtonElement>, hostEl: HTMLDivElement | null) => void;
  onStartRotate: (e: React.PointerEvent<HTMLButtonElement>, hostEl: HTMLDivElement | null) => void;
  onSelectBox: () => void;
  onBeginEdit: () => void;
  onChangeEditingValue: (val: string) => void;
  onCommitEdit: () => void;
  onCancelEdit: () => void;
  onUpdateColor: (color: string) => void;
  onAdjustSize: (delta: number) => void;
  onResetRotation: () => void;
  onDelete: () => void;
}

const AddedTextNode: React.FC<AddedTextNodeProps> = ({
  txt,
  zoom,
  rotation,
  displayColor,
  isSelected,
  isEditing,
  editingValue,
  isClickable,
  liveAngle,
  onStartMove,
  onStartHandleMove,
  onStartResize,
  onStartRotate,
  onSelectBox,
  onBeginEdit,
  onChangeEditingValue,
  onCommitEdit,
  onCancelEdit,
  onUpdateColor,
  onAdjustSize,
  onResetRotation,
  onDelete,
}) => {
  const hostRef = useRef<HTMLDivElement>(null);
  const nodeRef = useRef<HTMLDivElement>(null);
  const [barOffset, setBarOffset] = useState<{ top: number; left: number }>({ top: -78, left: 0 });

  useEffect(() => {
    if (!isSelected || isEditing) return;
    const node = nodeRef.current;
    const host = hostRef.current;
    if (!node || !host) return;
    const nRect = node.getBoundingClientRect();
    const hRect = host.getBoundingClientRect();
    const rotKnob = node.querySelector('button[aria-label="Rotate text"]');
    const kTop = rotKnob ? rotKnob.getBoundingClientRect().top : hRect.top;
    const highestTop = Math.min(hRect.top, kTop);
    const lowestBottom = hRect.bottom;
    const barH = 34;
    const gap = 12;

    if (txt.yPct > 0.16) {
      setBarOffset({
        top: Math.round(highestTop - nRect.top - barH - gap),
        left: Math.round((hRect.left + hRect.right) / 2 - nRect.left),
      });
    } else {
      setBarOffset({
        top: Math.round(lowestBottom - nRect.top + gap),
        left: Math.round((hRect.left + hRect.right) / 2 - nRect.left),
      });
    }
  }, [isSelected, isEditing, rotation, txt.fontSize, txt.text, txt.xPct, txt.yPct, zoom]);

  const cornerHandles: Array<{ id: string; left: string; top: string; cursor: string }> = [
    { id: 'nw', left: '0%', top: '0%', cursor: 'nwse-resize' },
    { id: 'ne', left: '100%', top: '0%', cursor: 'nesw-resize' },
    { id: 'sw', left: '0%', top: '100%', cursor: 'nesw-resize' },
    { id: 'se', left: '100%', top: '100%', cursor: 'nwse-resize' },
  ];

  return (
    <div
      ref={nodeRef}
      data-testid={`added-text-${txt.id}`}
      style={{
        left: `${txt.xPct * 100}%`,
        top: `${txt.yPct * 100}%`,
      }}
      className={`absolute ${isClickable || isSelected ? 'pointer-events-auto' : 'pointer-events-none'}`}
    >
      {/* Rotated text body + selection box + resize/rotate handles */}
      <div
        ref={hostRef}
        onPointerDown={onStartMove}
        onPointerUp={(e) => e.stopPropagation()}
        onClick={(e) => {
          e.stopPropagation();
          const sel = window.getSelection();
          if (sel && !sel.isCollapsed && sel.toString().trim().length > 0) {
            const insideSelf =
              !!hostRef.current &&
              ((sel.anchorNode && hostRef.current.contains(sel.anchorNode)) ||
                (sel.focusNode && hostRef.current.contains(sel.focusNode)));
            if (insideSelf) {
              return;
            }
            sel.removeAllRanges();
          }
          onSelectBox();
        }}
        onDoubleClick={(e) => {
          e.stopPropagation();
          onBeginEdit();
        }}
        title={isEditing ? undefined : 'Drag text to select · Drag border or grip to move · Double-click to edit'}
        className={`relative px-2 py-1 rounded-[3px] whitespace-pre ${
          isEditing ? 'cursor-text' : isSelected ? 'cursor-move' : 'cursor-pointer hover:outline hover:outline-1 hover:outline-dashed hover:outline-white/40'
        }`}
        style={{
          transform: `rotate(${rotation}deg)`,
          transformOrigin: 'center center',
          outline: isSelected || isEditing ? '1.5px dashed var(--glass-accent-bg)' : undefined,
        }}
      >
        {isEditing ? (
          <input
            type="text"
            autoFocus
            data-testid="in-place-added-editor"
            aria-label="Edit added text in place"
            value={editingValue}
            size={Math.max(4, editingValue.length + 1)}
            onChange={(e) => onChangeEditingValue(e.target.value)}
            onBlur={onCommitEdit}
            onPointerDown={(e) => e.stopPropagation()}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                onCommitEdit();
              }
              if (e.key === 'Escape') {
                e.preventDefault();
                onCancelEdit();
              }
            }}
            className="bg-transparent outline-none font-medium leading-tight folio-selectable-text"
            style={{
              fontSize: `${Math.max(8, Math.round(txt.fontSize * zoom))}px`,
              color: displayColor,
            }}
          />
        ) : (
          <span
            data-selectable-text="true"
            className="block leading-tight font-medium select-text cursor-text folio-selectable-text"
            style={{
              fontSize: `${Math.max(8, Math.round(txt.fontSize * zoom))}px`,
              color: displayColor,
            }}
          >
            {txt.text}
          </span>
        )}

        {/* Corner resize handles & top rotation knob when selected */}
        {isSelected && !isEditing && (
          <>
            {cornerHandles.map((h) => (
              <button
                key={h.id}
                type="button"
                aria-label={`Resize text ${h.id}`}
                onPointerDown={(e) => onStartResize(e, hostRef.current)}
                className="pointer-events-auto absolute -translate-x-1/2 -translate-y-1/2 w-2.5 h-2.5 rounded-full bg-white border-2 shadow-sm"
                style={{
                  left: h.left,
                  top: h.top,
                  cursor: h.cursor,
                  borderColor: 'var(--glass-accent-bg)',
                }}
              />
            ))}

            {/* Top rotation stem + knob */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute left-1/2 -translate-x-1/2 -top-5 w-px h-5"
              style={{ backgroundColor: 'var(--glass-accent-bg)' }}
            />
            <button
              type="button"
              aria-label="Rotate text"
              title="Drag to rotate (Shift snaps to 45°)"
              onPointerDown={(e) => onStartRotate(e, hostRef.current)}
              className="pointer-events-auto absolute left-1/2 -translate-x-1/2 -top-[30px] w-4 h-4 rounded-full bg-white border-2 shadow-sm flex items-center justify-center cursor-grab active:cursor-grabbing"
              style={{ borderColor: 'var(--glass-accent-bg)' }}
            >
              <RotateCw className="w-2.5 h-2.5 text-zinc-800" />
            </button>

            {liveAngle !== null && (
              <div
                aria-live="polite"
                className="pointer-events-none absolute left-1/2 -translate-x-1/2 -top-[56px] liquid-glass-pill rounded-full px-2 py-0.5 text-[10.5px] font-mono tabular-nums whitespace-nowrap"
              >
                {Math.round(liveAngle)}°
              </div>
            )}
          </>
        )}
      </div>

      {/* Unrotated compact Liquid Glass adjuster bar positioned cleanly outside the rotated box */}
      {isSelected && !isEditing && (
        <div
          data-testid="text-adjust-bar"
          onClick={(e) => e.stopPropagation()}
          onPointerDown={(e) => e.stopPropagation()}
          className="absolute -translate-x-1/2 z-[45] liquid-glass-menu rounded-xl px-2 py-1 flex items-center gap-1.5 whitespace-nowrap"
          style={{
            top: `${barOffset.top}px`,
            left: `${barOffset.left}px`,
          }}
        >
          <button
            type="button"
            aria-label="Edit added text"
            title="Edit text"
            onClick={onBeginEdit}
            className="p-1 rounded-md hover:bg-[var(--glass-control-hover)]"
            style={{ color: 'var(--glass-text)' }}
          >
            <Pencil className="w-3 h-3" />
          </button>

          <button
            type="button"
            aria-label="Move added text"
            title="Drag to move"
            onPointerDown={onStartHandleMove}
            className="p-1 rounded-md hover:bg-[var(--glass-control-hover)] cursor-grab active:cursor-grabbing"
            style={{ color: 'var(--glass-text)' }}
          >
            <GripHorizontal className="w-3 h-3" />
          </button>

          <div className="w-px h-3.5" style={{ backgroundColor: 'var(--glass-border)' }} />

          <div className="flex items-center gap-1">
            {TEXT_COLOR_OPTIONS.map((c) => {
              const active = txt.color.toLowerCase() === c.value.toLowerCase();
              return (
                <button
                  key={c.id}
                  type="button"
                  aria-label={`Text color ${c.label}`}
                  onClick={() => onUpdateColor(c.value)}
                  className={`w-3.5 h-3.5 rounded-full border transition-transform ${
                    active ? 'scale-125 border-white' : ''
                  }`}
                  style={{
                    backgroundColor: c.value,
                    borderColor: active
                      ? undefined
                      : c.value === '#111827'
                      ? 'var(--glass-muted)'
                      : 'rgba(255,255,255,0.2)',
                  }}
                />
              );
            })}
          </div>

          <div className="w-px h-3.5" style={{ backgroundColor: 'var(--glass-border)' }} />

          <div className="flex items-center gap-0.5">
            <button
              type="button"
              aria-label="Decrease text size"
              onClick={() => onAdjustSize(-2)}
              className="p-0.5 rounded hover:bg-[var(--glass-control-hover)]"
              style={{ color: 'var(--glass-text)' }}
            >
              <Minus className="w-3 h-3" />
            </button>
            <span
              className="font-mono text-[10.5px] tabular-nums min-w-[28px] text-center"
              style={{ color: 'var(--glass-text)' }}
            >
              {Math.round(txt.fontSize)}
            </span>
            <button
              type="button"
              aria-label="Increase text size"
              onClick={() => onAdjustSize(2)}
              className="p-0.5 rounded hover:bg-[var(--glass-control-hover)]"
              style={{ color: 'var(--glass-text)' }}
            >
              <Plus className="w-3 h-3" />
            </button>
          </div>

          {Math.abs(rotation) > 0.5 && (
            <>
              <div className="w-px h-3.5" style={{ backgroundColor: 'var(--glass-border)' }} />
              <button
                type="button"
                aria-label="Reset text rotation"
                title="Reset angle to 0°"
                onClick={onResetRotation}
                className="px-1.5 py-0.5 rounded font-mono text-[10.5px] tabular-nums hover:bg-[var(--glass-control-hover)]"
                style={{ color: 'var(--glass-text)' }}
              >
                {Math.round(rotation)}°
              </button>
            </>
          )}

          <div className="w-px h-3.5" style={{ backgroundColor: 'var(--glass-border)' }} />

          <button
            type="button"
            aria-label="Delete added text"
            onClick={onDelete}
            className="p-1 rounded-md text-red-400 hover:bg-red-500/20"
          >
            <Trash2 className="w-3 h-3" />
          </button>
        </div>
      )}
    </div>
  );
};
