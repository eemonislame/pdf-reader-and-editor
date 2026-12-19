import { PDFDocument, rgb, StandardFonts } from 'pdf-lib';

export async function generateSamplePdfBytes(): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const sans = await doc.embedFont(StandardFonts.Helvetica);
  const sansBold = await doc.embedFont(StandardFonts.HelveticaBold);
  const serif = await doc.embedFont(StandardFonts.TimesRoman);

  const pagesContent: Array<{
    kicker: string;
    title: string;
    paragraphs: string[];
    calloutTitle: string;
    calloutBody: string;
  }> = [
    {
      kicker: 'FOLIO STANDALONE READER  ·  DOCUMENT 01',
      title: 'Distraction-Free Reading Architecture',
      paragraphs: [
        'Great reading software steps out of the way. By default, every toolbar, thumbnail drawer, and side panel stays completely hidden so your screen holds nothing except the document page itself.',
        'Tap or click once anywhere on the page to reveal the floating top bar and left navigation sidebar. Tap again when finished to return immediately to full-canvas reading.',
        'Whether reviewing technical papers, legal briefs, or long-form essays, Folio preserves native PDF typography, crisp vector lines, and natural text selection across zoom levels.',
      ],
      calloutTitle: 'Quick Interaction Reference',
      calloutBody:
        'Single tap on page: toggle top bar & left sidebar  |  Drag text: select & copy  |  Ctrl+F: search document  |  Drop any .pdf file onto the window to open.',
    },
    {
      kicker: 'CHAPTER 01  ·  ANNOTATION & REVIEW',
      title: 'Transparent Sticky Notes & Direct Highlights',
      paragraphs: [
        'Traditional PDF pop-ups obscure the very sentences you are annotating. Folio provides semi-transparent, resizable sticky notes that let the underlying page remain legible while you draft margin commentary.',
        'When the top toolbar is revealed, switch to Highlight to mark key passages, Sticky Note to place frosted margin cards, or Add Text to insert inline editorial remarks directly onto the page.',
        'Every note, highlight, and text insertion is saved automatically offline in your local workspace and can be exported into a standard PDF file at any time.',
      ],
      calloutTitle: 'Non-Destructive PDF Export',
      calloutBody:
        'Choosing Save PDF embeds highlights, text additions, and sticky note comments directly into standard PDF pages compatible with Adobe Acrobat and Preview.',
    },
    {
      kicker: 'CHAPTER 02  ·  ADAPTIVE OPTICS',
      title: 'Dark Ink, Midnight & Warm Sepia Modes',
      paragraphs: [
        'Reading bright white pages late at night strains the eyes. Open the top bar and switch between Dark Ink, Midnight Slate, Warm Sepia, and Original Paper without altering the underlying PDF file.',
        'Dark Ink preserves hue relationships for charts and photography while converting stark paper backgrounds into deep neutral charcoal with soft, readable ink contrast.',
        'You can also open the Left Sidebar while the toolbar is visible to browse page thumbnails, inspect the document outline, or jump straight to any sticky note across pages.',
      ],
      calloutTitle: 'Keyboard Navigation',
      calloutBody:
        'Left / Right Arrow: previous or next page  |  + / -: zoom in or out  |  Escape: hide or reveal reader controls.',
    },
  ];

  pagesContent.forEach((content, index) => {
    const page = doc.addPage([612, 792]);
    const { width, height } = page.getSize();

    // Subtle header rule
    page.drawText(content.kicker, {
      x: 64,
      y: height - 64,
      size: 9.5,
      font: sansBold,
      color: rgb(0.38, 0.42, 0.48),
    });

    page.drawLine({
      start: { x: 64, y: height - 76 },
      end: { x: width - 64, y: height - 76 },
      thickness: 0.75,
      color: rgb(0.84, 0.86, 0.89),
    });

    // Title
    page.drawText(content.title, {
      x: 64,
      y: height - 118,
      size: 22,
      font: sansBold,
      color: rgb(0.09, 0.11, 0.14),
    });

    // Body paragraphs with manual clean wrapping
    let cursorY = height - 166;
    for (const para of content.paragraphs) {
      const lines = wrapText(para, 76);
      for (const line of lines) {
        page.drawText(line, {
          x: 64,
          y: cursorY,
          size: 12,
          font: serif,
          color: rgb(0.16, 0.19, 0.24),
        });
        cursorY -= 19;
      }
      cursorY -= 14;
    }

    // Editorial callout box
    const boxTop = cursorY - 12;
    const boxHeight = 98;
    page.drawRectangle({
      x: 64,
      y: boxTop - boxHeight,
      width: width - 128,
      height: boxHeight,
      color: rgb(0.95, 0.96, 0.98),
      borderColor: rgb(0.82, 0.85, 0.89),
      borderWidth: 1,
    });

    page.drawText(content.calloutTitle, {
      x: 82,
      y: boxTop - 26,
      size: 11,
      font: sansBold,
      color: rgb(0.14, 0.36, 0.75),
    });

    const calloutLines = wrapText(content.calloutBody, 70);
    let calloutY = boxTop - 46;
    for (const line of calloutLines) {
      page.drawText(line, {
        x: 82,
        y: calloutY,
        size: 10.5,
        font: sans,
        color: rgb(0.24, 0.28, 0.34),
      });
      calloutY -= 16;
    }

    // Footer
    page.drawText(`Folio Reader  ·  Page ${index + 1} of ${pagesContent.length}`, {
      x: 64,
      y: 44,
      size: 9.5,
      font: sans,
      color: rgb(0.45, 0.49, 0.55),
    });
  });

  return doc.save();
}

function wrapText(text: string, maxChars: number): string[] {
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let current = '';
  for (const word of words) {
    if ((current + ' ' + word).trim().length <= maxChars) {
      current = (current + ' ' + word).trim();
    } else {
      if (current) lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines;
}
