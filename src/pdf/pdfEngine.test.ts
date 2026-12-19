import test from 'node:test';
import assert from 'node:assert/strict';
import {
  addHighlight,
  addShapeAnnotation,
  addStrokeAnnotation,
  addTextAnnotation,
  clampPageNumber,
  clampZoom,
  commitAnnotationState,
  computeAnchorScrollDelta,
  computeFitWidthZoom,
  computeFocalScrollPosition,
  computePinchWheelZoom,
  computeTouchPinchZoom,
  countAnnotationsForPage,
  createAnnotationHistory,
  createStickyNote,
  EMPTY_ANNOTATIONS,
  groupPdfTextLines,
  HIGHLIGHT_COLORS,
  isTapGesture,
  normalizeRotationDeg,
  normalizeShapeBox,
  removeHighlight,
  removeOriginalTextEdit,
  removeShapeAnnotation,
  removeStickyNote,
  removeStrokeAnnotation,
  removeTextAnnotation,
  resetAnnotationHistory,
  searchExtractedPages,
  simplifyStrokePoints,
  TEXT_COLOR_OPTIONS,
  TEXT_SIZE_OPTIONS,
  undoAnnotationHistory,
  updateShapeAnnotation,
  updateStickyNote,
  updateTextAnnotation,
  upsertOriginalTextEdit,
} from './pdfEngine';

test('clampPageNumber and clampZoom keep reader bounds valid', () => {
  assert.equal(clampPageNumber(0, 12), 1);
  assert.equal(clampPageNumber(99, 12), 12);
  assert.equal(clampPageNumber(4, 12), 4);
  assert.equal(clampZoom(0.1), 0.4);
  assert.equal(clampZoom(8), 4);
  assert.equal(clampZoom(1.254), 1.25);
});

test('computeFitWidthZoom calculates responsive page zoom', () => {
  const z = computeFitWidthZoom(1000, 612, 80);
  assert.ok(z > 1.4 && z < 1.6);
});

test('isTapGesture distinguishes quick tap from drag or text selection', () => {
  assert.equal(isTapGesture(100, 100, 102, 103, false), true);
  assert.equal(isTapGesture(100, 100, 145, 100, false), false);
  assert.equal(isTapGesture(100, 100, 100, 100, true), false);
});

test('sticky notes, highlights, and text annotations update immutably', () => {
  let store = EMPTY_ANNOTATIONS;
  const note = createStickyNote({
    pageNumber: 2,
    xPct: 0.4,
    yPct: 0.3,
    text: 'Check footnote',
    fontSize: 16,
  });
  assert.equal(note.fontSize, 16);
  assert.ok(HIGHLIGHT_COLORS.length >= 4);
  assert.ok(TEXT_COLOR_OPTIONS.length >= 4);
  assert.ok(TEXT_SIZE_OPTIONS.includes(16));
  store = { ...store, notes: [note] };
  assert.equal(countAnnotationsForPage(store, 2), 1);

  store = updateStickyNote(store, note.id, { text: 'Updated note', opacity: 0.55 });
  assert.equal(store.notes[0].text, 'Updated note');
  assert.equal(store.notes[0].opacity, 0.55);

  store = addHighlight(store, {
    pageNumber: 2,
    rects: [{ xPct: 0.1, yPct: 0.2, wPct: 0.5, hPct: 0.03 }],
    color: '#eab308',
    quote: 'Important passage',
  });
  store = addTextAnnotation(store, {
    pageNumber: 2,
    xPct: 0.2,
    yPct: 0.6,
    text: 'Margin summary',
    fontSize: 14,
    color: '#f8fafc',
  });
  assert.equal(countAnnotationsForPage(store, 2), 3);

  store = removeHighlight(store, store.highlights[0].id);
  store = removeTextAnnotation(store, store.textEdits[0].id);
  store = removeStickyNote(store, note.id);
  assert.equal(countAnnotationsForPage(store, 2), 0);
});

test('searchExtractedPages returns matching page hits with snippets', () => {
  const hits = searchExtractedPages(
    [
      { pageNumber: 1, text: 'Distraction-free reading puts typography first.' },
      { pageNumber: 2, text: 'Transparent sticky notes float cleanly over PDF pages.' },
      { pageNumber: 3, text: 'Offline caching preserves every reading note.' },
    ],
    'sticky notes'
  );
  assert.equal(hits.length, 1);
  assert.equal(hits[0].pageNumber, 2);
  assert.match(hits[0].snippet, /sticky notes/i);
});

test('annotation undo history tracks edits and restores prior states cleanly', () => {
  let history = createAnnotationHistory();
  assert.equal(history.past.length, 0);

  const note = createStickyNote({ pageNumber: 1, xPct: 0.2, yPct: 0.3, text: 'First' });
  history = commitAnnotationState(history, (s) => ({ ...s, notes: [...s.notes, note] }));
  assert.equal(history.present.notes.length, 1);
  assert.equal(history.past.length, 1);

  // Live typing update without pushing extra undo entry keeps 1 undo step
  history = commitAnnotationState(
    history,
    (s) => updateStickyNote(s, note.id, { text: 'First revised' }),
    false
  );
  assert.equal(history.past.length, 1);
  assert.equal(history.present.notes[0].text, 'First revised');

  // Add highlight as a second undoable step
  history = commitAnnotationState(history, (s) =>
    addHighlight(s, {
      pageNumber: 1,
      rects: [{ xPct: 0.1, yPct: 0.1, wPct: 0.2, hPct: 0.02 }],
      color: '#eab308',
    })
  );
  assert.equal(history.present.highlights.length, 1);
  assert.equal(history.past.length, 2);

  // Undo highlight
  history = undoAnnotationHistory(history);
  assert.equal(history.present.highlights.length, 0);
  assert.equal(history.present.notes.length, 1);

  // Undo note creation
  history = undoAnnotationHistory(history);
  assert.equal(history.present.notes.length, 0);
  assert.equal(history.past.length, 0);

  // Undo on empty history is a safe no-op
  const unchanged = undoAnnotationHistory(history);
  assert.equal(unchanged, history);

  // Reset clears past stack
  history = commitAnnotationState(history, (s) => ({ ...s, notes: [note] }));
  const reset = resetAnnotationHistory(EMPTY_ANNOTATIONS);
  assert.equal(reset.past.length, 0);
  assert.equal(reset.present.notes.length, 0);
});

test('pinch-wheel, touch-pinch, and focal scroll compute smooth Acrobat-style PDF zoom', () => {
  const zoomedIn = computePinchWheelZoom(1.0, -80);
  assert.ok(zoomedIn > 1.2 && zoomedIn < 1.6);

  const zoomedOut = computePinchWheelZoom(1.5, 80);
  assert.ok(zoomedOut < 1.3 && zoomedOut > 0.8);

  assert.equal(computeTouchPinchZoom(1.0, 100, 160), 1.6);
  assert.equal(computeTouchPinchZoom(1.0, 100, 10), 0.4);

  const focal = computeFocalScrollPosition({
    scrollLeft: 100,
    scrollTop: 400,
    focalXInViewport: 500,
    focalYInViewport: 300,
    oldZoom: 1.0,
    newZoom: 2.0,
  });
  assert.equal(focal.scrollLeft, 700);
  assert.equal(focal.scrollTop, 1100);

  const delta = computeAnchorScrollDelta({
    pageRect: { left: 200, top: 150, width: 1000, height: 1400 },
    relX: 0.5,
    relY: 0.25,
    targetClientX: 700,
    targetClientY: 450,
  });
  assert.equal(delta.deltaX, 0);
  assert.equal(delta.deltaY, 50);
});

test('groupPdfTextLines clusters PDF text runs and upsert/remove originalTextEdits works cleanly', () => {
  const lines = groupPdfTextLines(
    [
      { str: 'Hello', transform: [14, 0, 0, 14, 72, 700], width: 35, height: 14 },
      { str: 'World', transform: [14, 0, 0, 14, 112, 700], width: 38, height: 14 },
      { str: 'Second line', transform: [12, 0, 0, 12, 72, 675], width: 70, height: 12 },
    ],
    612,
    792
  );
  assert.equal(lines.length, 2);
  assert.equal(lines[0].text, 'Hello World');
  assert.equal(lines[1].text, 'Second line');

  let store = upsertOriginalTextEdit(EMPTY_ANNOTATIONS, {
    pageNumber: 1,
    xPct: lines[0].xPct,
    yPct: lines[0].yPct,
    wPct: lines[0].wPct,
    hPct: lines[0].hPct,
    fontSize: lines[0].fontSize,
    originalText: 'Hello World',
    newText: 'Edited Heading',
  });
  assert.equal(store.originalTextEdits.length, 1);
  assert.equal(countAnnotationsForPage(store, 1), 1);

  // Updating near-identical coordinate replaces in place instead of duplicating
  store = upsertOriginalTextEdit(store, {
    pageNumber: 1,
    xPct: lines[0].xPct,
    yPct: lines[0].yPct,
    wPct: lines[0].wPct,
    hPct: lines[0].hPct,
    fontSize: lines[0].fontSize,
    originalText: 'Hello World',
    newText: 'Updated Heading',
  });
  assert.equal(store.originalTextEdits.length, 1);
  assert.equal(store.originalTextEdits[0].newText, 'Updated Heading');

  store = removeOriginalTextEdit(store, store.originalTextEdits[0].id);
  assert.equal(store.originalTextEdits.length, 0);
});

test('shapes and freehand strokes add, resize/update, simplify, and remove cleanly', () => {
  const { store: s1, created } = addShapeAnnotation(EMPTY_ANNOTATIONS, {
    pageNumber: 1,
    kind: 'rect',
    x1: 0.4,
    y1: 0.5,
    x2: 0.1,
    y2: 0.2,
    strokeColor: '#ef4444',
    fillColor: 'transparent',
    strokeWidth: 2.5,
    opacity: 1,
  });
  const box = normalizeShapeBox(created);
  assert.equal(Math.round(box.left * 10), 1);
  assert.equal(Math.round(box.top * 10), 2);
  assert.equal(Math.round(box.width * 10), 3);
  assert.equal(Math.round(box.height * 10), 3);
  assert.equal(countAnnotationsForPage(s1, 1), 1);

  const s2 = updateShapeAnnotation(s1, created.id, {
    kind: 'ellipse',
    fillColor: '#3b82f6',
    strokeWidth: 4,
  });
  assert.equal(s2.shapes[0].kind, 'ellipse');
  assert.equal(s2.shapes[0].fillColor, '#3b82f6');

  const rawPoints = [
    { xPct: 0.1, yPct: 0.1 },
    { xPct: 0.1005, yPct: 0.1005 },
    { xPct: 0.2, yPct: 0.15 },
    { xPct: 0.3, yPct: 0.25 },
  ];
  const simplified = simplifyStrokePoints(rawPoints);
  assert.equal(simplified.length, 3);

  const s3 = addStrokeAnnotation(s2, {
    pageNumber: 1,
    points: rawPoints,
    color: '#3b82f6',
    strokeWidth: 2.5,
    opacity: 0.9,
  });
  assert.equal(s3.strokes.length, 1);
  assert.equal(countAnnotationsForPage(s3, 1), 2);

  const s4 = removeStrokeAnnotation(removeShapeAnnotation(s3, created.id), s3.strokes[0].id);
  assert.equal(countAnnotationsForPage(s4, 1), 0);
});

test('added text annotations move, resize, edit in place, and rotate with angle snapping', () => {
  assert.equal(normalizeRotationDeg(375), 15);
  assert.equal(normalizeRotationDeg(-190), 170);
  assert.equal(normalizeRotationDeg(1.5), 0);
  assert.equal(normalizeRotationDeg(43, true), 45);
  assert.equal(normalizeRotationDeg(-92, true), -90);

  let store = addTextAnnotation(EMPTY_ANNOTATIONS, {
    pageNumber: 1,
    xPct: 0.2,
    yPct: 0.3,
    text: 'Draft label',
    fontSize: 14,
    color: '#3b82f6',
    rotation: 0,
  });
  const id = store.textEdits[0].id;

  store = updateTextAnnotation(store, id, {
    xPct: 0.45,
    yPct: 0.55,
    fontSize: 24,
    rotation: -18,
    text: 'Final rotated label',
  });
  assert.equal(store.textEdits[0].xPct, 0.45);
  assert.equal(store.textEdits[0].yPct, 0.55);
  assert.equal(store.textEdits[0].fontSize, 24);
  assert.equal(store.textEdits[0].rotation, -18);
  assert.equal(store.textEdits[0].text, 'Final rotated label');
});
