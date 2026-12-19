import {
  PDFArray,
  PDFBool,
  PDFDict,
  PDFDocument,
  PDFName,
  PDFPage,
  PDFRef,
  PDFString,
  StandardFonts,
} from 'pdf-lib';
import { NOTE_TINTS, PdfAnnotationStore } from './pdfEngine';

export const FOLIO_ATTACHMENT_NAME = 'folio-annotations.json';

function stripManagedAnnotationsFromPage(pdfDoc: PDFDocument, page: PDFPage): void {
  const annotsRef = page.node.get(PDFName.of('Annots'));
  if (!annotsRef) return;
  const annots = pdfDoc.context.lookupMaybe(annotsRef, PDFArray);
  if (!annots) return;

  const kept: PDFRef[] = [];
  for (let i = 0; i < annots.size(); i++) {
    const item = annots.get(i);
    const dict = pdfDoc.context.lookupMaybe(item, PDFDict);
    const isManaged = dict?.get(PDFName.of('FolioManaged'));
    if (isManaged === PDFBool.True) {
      continue;
    }
    if (item instanceof PDFRef) {
      kept.push(item);
    }
  }

  if (kept.length === 0) {
    page.node.delete(PDFName.of('Annots'));
  } else {
    page.node.set(PDFName.of('Annots'), pdfDoc.context.obj(kept));
  }
}

function stripExistingFolioAttachment(pdfDoc: PDFDocument): void {
  const namesRef = pdfDoc.catalog.get(PDFName.of('Names'));
  if (!namesRef) return;
  const namesDict = pdfDoc.context.lookupMaybe(namesRef, PDFDict);
  if (!namesDict) return;
  const efRef = namesDict.get(PDFName.of('EmbeddedFiles'));
  if (!efRef) return;
  const efDict = pdfDoc.context.lookupMaybe(efRef, PDFDict);
  if (!efDict) return;
  const arrRef = efDict.get(PDFName.of('Names'));
  if (!arrRef) return;
  const arr = pdfDoc.context.lookupMaybe(arrRef, PDFArray);
  if (!arr) return;

  const rebuilt: Array<ReturnType<typeof PDFString.of> | PDFRef> = [];
  for (let i = 0; i + 1 < arr.size(); i += 2) {
    const keyObj = pdfDoc.context.lookup(arr.get(i));
    const keyText =
      keyObj instanceof PDFString ? keyObj.decodeText() : String(keyObj);
    if (keyText === FOLIO_ATTACHMENT_NAME) {
      continue;
    }
    const val = arr.get(i + 1);
    if (keyObj instanceof PDFString && val instanceof PDFRef) {
      rebuilt.push(keyObj, val);
    }
  }

  if (rebuilt.length === 0) {
    namesDict.delete(PDFName.of('EmbeddedFiles'));
  } else {
    efDict.set(PDFName.of('Names'), pdfDoc.context.obj(rebuilt));
  }
}

export async function exportAnnotatedPdf(
  originalBytes: Uint8Array,
  annotations: PdfAnnotationStore
): Promise<Uint8Array> {
  const pdfDoc = await PDFDocument.load(originalBytes);
  const font = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const pages = pdfDoc.getPages();

  // Remove any previously written Folio-managed annotations and attachment before re-writing
  for (const page of pages) {
    stripManagedAnnotationsFromPage(pdfDoc, page);
  }
  stripExistingFolioAttachment(pdfDoc);

  // 1. Attach Highlights as real PDF Highlight / Square Annots with normal Appearance streams
  for (const hl of annotations.highlights) {
    const page = pages[hl.pageNumber - 1];
    if (!page) continue;
    const { width, height } = page.getSize();
    const c = hexToPdfRgb(hl.color);

    const gsRef = pdfDoc.context.register(
      pdfDoc.context.obj({
        Type: 'ExtGState',
        ca: 0.34,
        CA: 0.34,
      })
    );

    for (const r of hl.rects) {
      const x = r.xPct * width;
      const w = Math.max(2, r.wPct * width);
      const h = Math.max(2, r.hPct * height);
      const y = height - (r.yPct + r.hPct) * height;

      const stream = [
        'q',
        '/GS1 gs',
        `${c.r.toFixed(3)} ${c.g.toFixed(3)} ${c.b.toFixed(3)} rg`,
        `0 0 ${w.toFixed(2)} ${h.toFixed(2)} re f`,
        'Q',
      ].join('\n');

      const apRef = pdfDoc.context.register(
        pdfDoc.context.flateStream(stream, {
          Type: 'XObject',
          Subtype: 'Form',
          FormType: 1,
          BBox: [0, 0, w, h],
          Resources: {
            ExtGState: { GS1: gsRef },
          },
        })
      );

      const annotRef = pdfDoc.context.register(
        pdfDoc.context.obj({
          Type: 'Annot',
          Subtype: 'Highlight',
          Rect: [x, y, x + w, y + h],
          QuadPoints: [x, y + h, x + w, y + h, x, y, x + w, y],
          C: [c.r, c.g, c.b],
          Contents: PDFString.of(hl.quote ?? ''),
          F: 4,
          FolioManaged: true,
          AP: { N: apRef },
        })
      );
      page.node.addAnnot(annotRef);
    }
  }

  // 2. Attach Sticky Notes (NO heading, translucent fill + border + wrapped text inside /AP /N)
  for (const note of annotations.notes) {
    const page = pages[note.pageNumber - 1];
    if (!page) continue;
    const { width, height } = page.getSize();
    const x = note.xPct * width;
    const w = Math.max(60, note.wPct * width);
    const h = Math.max(36, note.hPct * height);
    const y = height - note.yPct * height - h;

    const tint = NOTE_TINTS[note.tint] ?? NOTE_TINTS.amber;
    const c = hexToPdfRgb(tint.swatch);
    const fillAlpha = Math.max(0.14, Math.min(0.45, note.opacity * 0.28));

    const gsFillRef = pdfDoc.context.register(
      pdfDoc.context.obj({
        Type: 'ExtGState',
        ca: fillAlpha,
        CA: 0.72,
      })
    );
    const gsTextRef = pdfDoc.context.register(
      pdfDoc.context.obj({
        Type: 'ExtGState',
        ca: 0.95,
        CA: 0.95,
      })
    );

    const noteFontSize = note.fontSize ?? 12.5;
    const fontSize = Math.max(7.5, Math.round(noteFontSize * 0.78 * 10) / 10);
    const lineHeight = Math.round(fontSize * 1.32 * 10) / 10;
    const padding = 8;
    const avgCharW = fontSize * 0.54;
    const wrappedLines = wrapPdfLines(note.text || '', Math.max(10, Math.floor((w - padding * 2) / avgCharW)));
    const maxLines = Math.max(1, Math.floor((h - padding * 2) / lineHeight));
    const visibleLines = wrappedLines.slice(0, maxLines);

    const textOps: string[] = [];
    if (visibleLines.length > 0) {
      textOps.push('BT');
      textOps.push(`/F1 ${fontSize} Tf`);
      textOps.push('0.08 0.10 0.13 rg');
      let ty = h - padding - fontSize;
      for (const line of visibleLines) {
        const escaped = escapePdfString(line);
        textOps.push(`1 0 0 1 ${padding.toFixed(2)} ${ty.toFixed(2)} Tm`);
        textOps.push(`(${escaped}) Tj`);
        ty -= lineHeight;
      }
      textOps.push('ET');
    }

    const stream = [
      'q',
      '/GSFill gs',
      `${c.r.toFixed(3)} ${c.g.toFixed(3)} ${c.b.toFixed(3)} rg`,
      `${c.r.toFixed(3)} ${c.g.toFixed(3)} ${c.b.toFixed(3)} RG`,
      '1 w',
      `0.5 0.5 ${(w - 1).toFixed(2)} ${(h - 1).toFixed(2)} re B`,
      'Q',
      'q',
      '/GSText gs',
      ...textOps,
      'Q',
    ].join('\n');

    const apRef = pdfDoc.context.register(
      pdfDoc.context.flateStream(stream, {
        Type: 'XObject',
        Subtype: 'Form',
        FormType: 1,
        BBox: [0, 0, w, h],
        Resources: {
          Font: { F1: font.ref },
          ExtGState: { GSFill: gsFillRef, GSText: gsTextRef },
        },
      })
    );

    const annotRef = pdfDoc.context.register(
      pdfDoc.context.obj({
        Type: 'Annot',
        Subtype: 'FreeText',
        Rect: [x, y, x + w, y + h],
        Contents: PDFString.of(note.text || ''),
        DA: PDFString.of(`/Helv ${fontSize} Tf 0.08 0.10 0.13 rg`),
        F: 4,
        FolioManaged: true,
        AP: { N: apRef },
      })
    );
    page.node.addAnnot(annotRef);
  }

  // 3. Attach Inline Text Annotations as FreeText Annots (supports resize & rotation)
  for (const txt of annotations.textEdits) {
    const page = pages[txt.pageNumber - 1];
    if (!page || !txt.text.trim()) continue;
    const { width, height } = page.getSize();
    const fontSize = Math.max(8, txt.fontSize || 13);
    const lines = txt.text.split('\n');
    const maxLineLen = Math.max(1, ...lines.map((l) => l.length));
    const lineHeight = fontSize * 1.25;
    const rawW = Math.max(32, maxLineLen * (fontSize * 0.58) + 8);
    const rawH = Math.max(fontSize + 6, lines.length * lineHeight + 6);
    const cx = txt.xPct * width + rawW / 2;
    const cy = height - txt.yPct * height - rawH / 2;
    const c = hexToPdfRgb(txt.color);

    // CSS rotation is clockwise; PDF coordinate system Y points up so negate angle
    const deg = txt.rotation ?? 0;
    const rad = (-deg * Math.PI) / 180;
    const cos = Math.cos(rad);
    const sin = Math.sin(rad);
    const boundW = Math.abs(rawW * cos) + Math.abs(rawH * sin);
    const boundH = Math.abs(rawW * sin) + Math.abs(rawH * cos);
    const pad = 6;
    const boxW = boundW + pad * 2;
    const boxH = boundH + pad * 2;
    const rectX = cx - boxW / 2;
    const rectY = cy - boxH / 2;

    const textOps: string[] = [
      'BT',
      `/F1 ${fontSize.toFixed(2)} Tf`,
      `${c.r.toFixed(3)} ${c.g.toFixed(3)} ${c.b.toFixed(3)} rg`,
    ];
    let localY = rawH / 2 - fontSize;
    for (const line of lines) {
      textOps.push(`1 0 0 1 ${(-rawW / 2 + 4).toFixed(2)} ${localY.toFixed(2)} Tm`);
      textOps.push(`(${escapePdfString(line)}) Tj`);
      localY -= lineHeight;
    }
    textOps.push('ET');

    const stream = [
      'q',
      `${cos.toFixed(5)} ${sin.toFixed(5)} ${(-sin).toFixed(5)} ${cos.toFixed(5)} ${(boxW / 2).toFixed(2)} ${(boxH / 2).toFixed(2)} cm`,
      ...textOps,
      'Q',
    ].join('\n');

    const apRef = pdfDoc.context.register(
      pdfDoc.context.flateStream(stream, {
        Type: 'XObject',
        Subtype: 'Form',
        FormType: 1,
        BBox: [0, 0, boxW, boxH],
        Resources: {
          Font: { F1: font.ref },
        },
      })
    );

    const annotRef = pdfDoc.context.register(
      pdfDoc.context.obj({
        Type: 'Annot',
        Subtype: 'FreeText',
        Rect: [rectX, rectY, rectX + boxW, rectY + boxH],
        Contents: PDFString.of(txt.text),
        DA: PDFString.of(`/Helv ${fontSize} Tf ${c.r.toFixed(3)} ${c.g.toFixed(3)} ${c.b.toFixed(3)} rg`),
        F: 4,
        FolioManaged: true,
        AP: { N: apRef },
      })
    );
    page.node.addAnnot(annotRef);
  }

  // 4. Attach Edited Original PDF Text Replacements (opaque paper cover + edited text)
  for (const orig of annotations.originalTextEdits ?? []) {
    const page = pages[orig.pageNumber - 1];
    if (!page) continue;
    const { width, height } = page.getSize();
    const fontSize = orig.fontSize || 12;
    const x = Math.max(0, orig.xPct * width - 2);
    const origW = orig.wPct * width + 6;
    const newW = orig.newText.length * (fontSize * 0.56) + 8;
    const boxW = Math.max(24, origW, newW);
    const boxH = Math.max(fontSize + 6, orig.hPct * height + 4);
    const y = Math.max(0, height - orig.yPct * height - boxH + 2);

    const streamOps = [
      'q',
      '1 1 1 rg',
      `0 0 ${boxW.toFixed(2)} ${boxH.toFixed(2)} re f`,
      'Q',
    ];
    if (orig.newText.trim()) {
      streamOps.push(
        'BT',
        `/F1 ${fontSize.toFixed(2)} Tf`,
        '0.07 0.09 0.12 rg',
        `2 ${(boxH - fontSize - 1).toFixed(2)} Td`,
        `(${escapePdfString(orig.newText)}) Tj`,
        'ET'
      );
    }

    const apRef = pdfDoc.context.register(
      pdfDoc.context.flateStream(streamOps.join('\n'), {
        Type: 'XObject',
        Subtype: 'Form',
        FormType: 1,
        BBox: [0, 0, boxW, boxH],
        Resources: {
          Font: { F1: font.ref },
        },
      })
    );

    const annotRef = pdfDoc.context.register(
      pdfDoc.context.obj({
        Type: 'Annot',
        Subtype: 'FreeText',
        Rect: [x, y, x + boxW, y + boxH],
        Contents: PDFString.of(orig.newText),
        DA: PDFString.of(`/Helv ${fontSize} Tf 0.07 0.09 0.12 rg`),
        F: 4,
        FolioManaged: true,
        AP: { N: apRef },
      })
    );
    page.node.addAnnot(annotRef);
  }

  // 5. Attach Adjustable Vector Shapes (Rectangle, Ellipse, Line, Arrow, Triangle)
  for (const shp of annotations.shapes ?? []) {
    const page = pages[shp.pageNumber - 1];
    if (!page) continue;
    const { width, height } = page.getSize();
    const sx1 = shp.x1 * width;
    const sy1 = height - shp.y1 * height;
    const sx2 = shp.x2 * width;
    const sy2 = height - shp.y2 * height;
    const sw = Math.max(1, shp.strokeWidth);
    const pad = Math.max(8, sw * 4);
    const minX = Math.max(0, Math.min(sx1, sx2) - pad);
    const minY = Math.max(0, Math.min(sy1, sy2) - pad);
    const maxX = Math.min(width, Math.max(sx1, sx2) + pad);
    const maxY = Math.min(height, Math.max(sy1, sy2) + pad);
    const boxW = Math.max(10, maxX - minX);
    const boxH = Math.max(10, maxY - minY);
    const lx1 = sx1 - minX;
    const ly1 = sy1 - minY;
    const lx2 = sx2 - minX;
    const ly2 = sy2 - minY;

    const strokeRgb = hexToPdfRgb(shp.strokeColor);
    const hasFill = shp.fillColor && shp.fillColor !== 'transparent';
    const fillRgb = hasFill ? hexToPdfRgb(shp.fillColor) : null;
    const alpha = Math.max(0.1, Math.min(1, shp.opacity ?? 1));

    const gsRef = pdfDoc.context.register(
      pdfDoc.context.obj({
        Type: 'ExtGState',
        ca: hasFill ? alpha * 0.35 : alpha,
        CA: alpha,
      })
    );

    const ops: string[] = [
      'q',
      '/GS1 gs',
      `${sw.toFixed(2)} w`,
      '1 J',
      '1 j',
      `${strokeRgb.r.toFixed(3)} ${strokeRgb.g.toFixed(3)} ${strokeRgb.b.toFixed(3)} RG`,
    ];
    if (fillRgb) {
      ops.push(`${fillRgb.r.toFixed(3)} ${fillRgb.g.toFixed(3)} ${fillRgb.b.toFixed(3)} rg`);
    }

    if (shp.kind === 'rect') {
      const rx = Math.min(lx1, lx2);
      const ry = Math.min(ly1, ly2);
      const rw = Math.max(2, Math.abs(lx2 - lx1));
      const rh = Math.max(2, Math.abs(ly2 - ly1));
      ops.push(`${rx.toFixed(2)} ${ry.toFixed(2)} ${rw.toFixed(2)} ${rh.toFixed(2)} re ${fillRgb ? 'B' : 'S'}`);
    } else if (shp.kind === 'ellipse') {
      const cx = (lx1 + lx2) / 2;
      const cy = (ly1 + ly2) / 2;
      const rx = Math.max(2, Math.abs(lx2 - lx1) / 2);
      const ry = Math.max(2, Math.abs(ly2 - ly1) / 2);
      const k = 0.5522847498;
      ops.push(`${(cx + rx).toFixed(2)} ${cy.toFixed(2)} m`);
      ops.push(
        `${(cx + rx).toFixed(2)} ${(cy + k * ry).toFixed(2)} ${(cx + k * rx).toFixed(2)} ${(cy + ry).toFixed(2)} ${cx.toFixed(2)} ${(cy + ry).toFixed(2)} c`
      );
      ops.push(
        `${(cx - k * rx).toFixed(2)} ${(cy + ry).toFixed(2)} ${(cx - rx).toFixed(2)} ${(cy + k * ry).toFixed(2)} ${(cx - rx).toFixed(2)} ${cy.toFixed(2)} c`
      );
      ops.push(
        `${(cx - rx).toFixed(2)} ${(cy - k * ry).toFixed(2)} ${(cx - k * rx).toFixed(2)} ${(cy - ry).toFixed(2)} ${cx.toFixed(2)} ${(cy - ry).toFixed(2)} c`
      );
      ops.push(
        `${(cx + k * rx).toFixed(2)} ${(cy - ry).toFixed(2)} ${(cx + rx).toFixed(2)} ${(cy - k * ry).toFixed(2)} ${(cx + rx).toFixed(2)} ${cy.toFixed(2)} c`
      );
      ops.push(fillRgb ? 'B' : 'S');
    } else if (shp.kind === 'triangle') {
      const left = Math.min(lx1, lx2);
      const right = Math.max(lx1, lx2);
      const top = Math.max(ly1, ly2);
      const bottom = Math.min(ly1, ly2);
      const midX = (left + right) / 2;
      ops.push(`${midX.toFixed(2)} ${top.toFixed(2)} m`);
      ops.push(`${right.toFixed(2)} ${bottom.toFixed(2)} l`);
      ops.push(`${left.toFixed(2)} ${bottom.toFixed(2)} l`);
      ops.push(`h ${fillRgb ? 'B' : 'S'}`);
    } else if (shp.kind === 'line' || shp.kind === 'arrow') {
      ops.push(`${lx1.toFixed(2)} ${ly1.toFixed(2)} m ${lx2.toFixed(2)} ${ly2.toFixed(2)} l S`);
      if (shp.kind === 'arrow') {
        const angle = Math.atan2(ly2 - ly1, lx2 - lx1);
        const headLen = Math.max(8, sw * 3.8);
        const ax1 = lx2 - headLen * Math.cos(angle - Math.PI / 6);
        const ay1 = ly2 - headLen * Math.sin(angle - Math.PI / 6);
        const ax2 = lx2 - headLen * Math.cos(angle + Math.PI / 6);
        const ay2 = ly2 - headLen * Math.sin(angle + Math.PI / 6);
        ops.push(
          `${ax1.toFixed(2)} ${ay1.toFixed(2)} m ${lx2.toFixed(2)} ${ly2.toFixed(2)} l ${ax2.toFixed(2)} ${ay2.toFixed(2)} l S`
        );
      }
    }
    ops.push('Q');

    const apRef = pdfDoc.context.register(
      pdfDoc.context.flateStream(ops.join('\n'), {
        Type: 'XObject',
        Subtype: 'Form',
        FormType: 1,
        BBox: [0, 0, boxW, boxH],
        Resources: { ExtGState: { GS1: gsRef } },
      })
    );

    const subtype =
      shp.kind === 'ellipse'
        ? 'Circle'
        : shp.kind === 'line' || shp.kind === 'arrow'
        ? 'Line'
        : 'Square';

    const annotRef = pdfDoc.context.register(
      pdfDoc.context.obj({
        Type: 'Annot',
        Subtype: subtype,
        Rect: [minX, minY, minX + boxW, minY + boxH],
        C: [strokeRgb.r, strokeRgb.g, strokeRgb.b],
        F: 4,
        FolioManaged: true,
        AP: { N: apRef },
      })
    );
    page.node.addAnnot(annotRef);
  }

  // 6. Attach Freehand Drawing Strokes as PDF /Ink Annots
  for (const stroke of annotations.strokes ?? []) {
    const page = pages[stroke.pageNumber - 1];
    if (!page || stroke.points.length < 2) continue;
    const { width, height } = page.getSize();
    const pts = stroke.points.map((p) => ({
      x: p.xPct * width,
      y: height - p.yPct * height,
    }));
    const sw = Math.max(1, stroke.strokeWidth);
    const pad = sw + 4;
    const minX = Math.max(0, Math.min(...pts.map((p) => p.x)) - pad);
    const minY = Math.max(0, Math.min(...pts.map((p) => p.y)) - pad);
    const maxX = Math.min(width, Math.max(...pts.map((p) => p.x)) + pad);
    const maxY = Math.min(height, Math.max(...pts.map((p) => p.y)) + pad);
    const boxW = Math.max(8, maxX - minX);
    const boxH = Math.max(8, maxY - minY);
    const c = hexToPdfRgb(stroke.color);
    const alpha = Math.max(0.1, Math.min(1, stroke.opacity ?? 1));

    const gsRef = pdfDoc.context.register(
      pdfDoc.context.obj({
        Type: 'ExtGState',
        ca: alpha,
        CA: alpha,
      })
    );

    const ops: string[] = [
      'q',
      '/GS1 gs',
      `${sw.toFixed(2)} w`,
      '1 J',
      '1 j',
      `${c.r.toFixed(3)} ${c.g.toFixed(3)} ${c.b.toFixed(3)} RG`,
      `${(pts[0].x - minX).toFixed(2)} ${(pts[0].y - minY).toFixed(2)} m`,
      ...pts.slice(1).map((p) => `${(p.x - minX).toFixed(2)} ${(p.y - minY).toFixed(2)} l`),
      'S',
      'Q',
    ];

    const apRef = pdfDoc.context.register(
      pdfDoc.context.flateStream(ops.join('\n'), {
        Type: 'XObject',
        Subtype: 'Form',
        FormType: 1,
        BBox: [0, 0, boxW, boxH],
        Resources: { ExtGState: { GS1: gsRef } },
      })
    );

    const flatPts = pts.flatMap((p) => [p.x, p.y]);
    const annotRef = pdfDoc.context.register(
      pdfDoc.context.obj({
        Type: 'Annot',
        Subtype: 'Ink',
        Rect: [minX, minY, minX + boxW, minY + boxH],
        InkList: [flatPts],
        C: [c.r, c.g, c.b],
        F: 4,
        FolioManaged: true,
        AP: { N: apRef },
      })
    );
    page.node.addAnnot(annotRef);
  }

  // 7. Attach structured Folio annotation state inside the PDF so reopening restores editable notes
  const hasAnyAnnotations =
    annotations.notes.length > 0 ||
    annotations.highlights.length > 0 ||
    annotations.textEdits.length > 0 ||
    (annotations.originalTextEdits ?? []).length > 0 ||
    (annotations.shapes ?? []).length > 0 ||
    (annotations.strokes ?? []).length > 0;

  if (hasAnyAnnotations) {
    const jsonBytes = new TextEncoder().encode(JSON.stringify(annotations));
    await pdfDoc.attach(jsonBytes, FOLIO_ATTACHMENT_NAME, {
      mimeType: 'application/json',
      description: 'Editable Folio PDF annotations',
    });
  }

  return pdfDoc.save();
}

export function parseAttachedAnnotations(
  rawBytes: Uint8Array
): PdfAnnotationStore | null {
  try {
    const text = new TextDecoder().decode(rawBytes);
    const parsed = JSON.parse(text) as Partial<PdfAnnotationStore>;
    if (
      Array.isArray(parsed.notes) &&
      Array.isArray(parsed.highlights) &&
      Array.isArray(parsed.textEdits)
    ) {
      return {
        notes: parsed.notes,
        highlights: parsed.highlights,
        textEdits: parsed.textEdits,
        originalTextEdits: Array.isArray(parsed.originalTextEdits)
          ? parsed.originalTextEdits
          : [],
        shapes: Array.isArray(parsed.shapes) ? parsed.shapes : [],
        strokes: Array.isArray(parsed.strokes) ? parsed.strokes : [],
      };
    }
    return null;
  } catch {
    return null;
  }
}

function wrapPdfLines(text: string, maxChars: number): string[] {
  const out: string[] = [];
  for (const para of text.split('\n')) {
    if (!para) {
      out.push('');
      continue;
    }
    const words = para.split(/\s+/);
    let current = '';
    for (const word of words) {
      if ((current + ' ' + word).trim().length <= maxChars) {
        current = (current + ' ' + word).trim();
      } else {
        if (current) out.push(current);
        current = word;
      }
    }
    if (current) out.push(current);
  }
  return out;
}

function escapePdfString(str: string): string {
  return str
    .replace(/[^\x20-\x7E]/g, '?')
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)');
}

function hexToPdfRgb(hex: string): { r: number; g: number; b: number } {
  const clean = hex.replace('#', '').trim();
  const r = parseInt(clean.slice(0, 2) || 'ea', 16) / 255;
  const g = parseInt(clean.slice(2, 4) || 'b3', 16) / 255;
  const b = parseInt(clean.slice(4, 6) || '08', 16) / 255;
  return {
    r: Number.isFinite(r) ? r : 0.9,
    g: Number.isFinite(g) ? g : 0.7,
    b: Number.isFinite(b) ? b : 0.05,
  };
}
