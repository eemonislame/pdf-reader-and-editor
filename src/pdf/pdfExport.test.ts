import test from 'node:test';
import assert from 'node:assert/strict';
import { PDFArray, PDFDocument, PDFName } from 'pdf-lib';
import { generateSamplePdfBytes } from './samplePdf';
import {
  exportAnnotatedPdf,
  parseAttachedAnnotations,
} from './pdfExport';
import {
  addHighlight,
  addTextAnnotation,
  createStickyNote,
  EMPTY_ANNOTATIONS,
} from './pdfEngine';

test('exportAnnotatedPdf embeds FreeText note annots into the PDF and re-saving replaces without duplicating', async () => {
  const original = await generateSamplePdfBytes();
  const note = createStickyNote({
    pageNumber: 1,
    xPct: 0.3,
    yPct: 0.25,
    text: 'Attached margin note without any heading',
  });

  let store = { ...EMPTY_ANNOTATIONS, notes: [note] };
  store = addHighlight(store, {
    pageNumber: 1,
    rects: [{ xPct: 0.1, yPct: 0.2, wPct: 0.4, hPct: 0.025 }],
    color: '#eab308',
    quote: 'Highlight quote',
  });
  store = {
    ...store,
    originalTextEdits: [
      {
        id: 'orig_1',
        pageNumber: 1,
        xPct: 0.1,
        yPct: 0.15,
        wPct: 0.5,
        hPct: 0.03,
        fontSize: 16,
        originalText: 'Original Heading',
        newText: 'Edited Original Heading',
      },
    ],
  };
  store = addTextAnnotation(store, {
    pageNumber: 2,
    xPct: 0.2,
    yPct: 0.4,
    text: 'Inline remark',
    fontSize: 20,
    color: '#111827',
    rotation: 22,
  });
  store = {
    ...store,
    shapes: [
      {
        id: 'shp_1',
        pageNumber: 1,
        kind: 'ellipse',
        x1: 0.2,
        y1: 0.3,
        x2: 0.45,
        y2: 0.42,
        strokeColor: '#3b82f6',
        fillColor: '#3b82f6',
        strokeWidth: 2.5,
        opacity: 0.9,
      },
    ],
    strokes: [
      {
        id: 'ink_1',
        pageNumber: 1,
        points: [
          { xPct: 0.1, yPct: 0.5 },
          { xPct: 0.2, yPct: 0.52 },
          { xPct: 0.3, yPct: 0.49 },
        ],
        color: '#ef4444',
        strokeWidth: 2.5,
        opacity: 1,
      },
    ],
  };

  const savedOnce = await exportAnnotatedPdf(original, store);
  const loadedOnce = await PDFDocument.load(savedOnce);
  const page1Annots = loadedOnce.context.lookupMaybe(
    loadedOnce.getPage(0).node.get(PDFName.of('Annots')),
    PDFArray
  );
  assert.ok(page1Annots, 'Page 1 should contain embedded /Annots');
  assert.equal(page1Annots.size(), 5); // 1 note + 1 highlight + 1 orig edit + 1 shape + 1 ink stroke

  // Edit note and re-save onto the already-annotated PDF bytes
  const updatedStore = {
    ...store,
    notes: [{ ...note, text: 'Edited attached note' }],
  };
  const savedTwice = await exportAnnotatedPdf(savedOnce, updatedStore);
  const loadedTwice = await PDFDocument.load(savedTwice);
  const page1AnnotsTwice = loadedTwice.context.lookupMaybe(
    loadedTwice.getPage(0).node.get(PDFName.of('Annots')),
    PDFArray
  );
  assert.ok(page1AnnotsTwice);
  assert.equal(page1AnnotsTwice.size(), 5, 'Re-saving must replace managed annotations cleanly');
});

test('parseAttachedAnnotations restores valid Folio JSON payload', () => {
  const note = createStickyNote({
    pageNumber: 1,
    xPct: 0.2,
    yPct: 0.2,
    text: 'Restored note',
  });
  const payload = { ...EMPTY_ANNOTATIONS, notes: [note] };
  const raw = new TextEncoder().encode(JSON.stringify(payload));
  const parsed = parseAttachedAnnotations(raw);
  assert.ok(parsed);
  assert.equal(parsed.notes.length, 1);
  assert.equal(parsed.notes[0].text, 'Restored note');
});
