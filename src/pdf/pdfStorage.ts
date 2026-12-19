import { get, set } from 'idb-keyval';
import { EMPTY_ANNOTATIONS, PdfAnnotationStore, ReadingTheme } from './pdfEngine';

const LEGACY_STORAGE_KEY = 'folio_pdf_reader_state_v1';
const PDF_BYTES_KEY = 'folio_pdf_bytes_v2';
const PDF_META_KEY = 'folio_pdf_meta_v2';

export interface PersistedReaderMeta {
  fileName: string;
  currentPage: number;
  zoom: number;
  theme: ReadingTheme;
  annotations: PdfAnnotationStore;
}

export interface PersistedReaderState extends PersistedReaderMeta {
  pdfBytes: Uint8Array;
}

/** Save only lightweight reader metadata (zoom, page, theme, annotations) without rewriting multi-MB PDF bytes. */
export async function saveReaderMeta(meta: PersistedReaderMeta): Promise<void> {
  try {
    await set(PDF_META_KEY, meta);
  } catch {
    // Ignore storage quota errors gracefully
  }
}

/** Save raw PDF binary bytes only when opening or overwriting a PDF document. */
export async function saveReaderPdfBytes(pdfBytes: Uint8Array): Promise<void> {
  try {
    await set(PDF_BYTES_KEY, pdfBytes);
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export async function loadReaderState(): Promise<PersistedReaderState | null> {
  try {
    const [meta, rawBytes] = await Promise.all([
      get<PersistedReaderMeta>(PDF_META_KEY),
      get<Uint8Array>(PDF_BYTES_KEY),
    ]);
    if (meta && rawBytes && (rawBytes instanceof Uint8Array || ArrayBuffer.isView(rawBytes))) {
      return {
        ...meta,
        pdfBytes: rawBytes instanceof Uint8Array ? rawBytes : new Uint8Array(rawBytes),
        annotations: meta.annotations ?? EMPTY_ANNOTATIONS,
      };
    }

    // Fallback: migrate seamlessly from legacy single-key format
    const saved = await get<PersistedReaderState>(LEGACY_STORAGE_KEY);
    if (!saved || !(saved.pdfBytes instanceof Uint8Array || ArrayBuffer.isView(saved.pdfBytes))) {
      return null;
    }
    const bytes =
      saved.pdfBytes instanceof Uint8Array ? saved.pdfBytes : new Uint8Array(saved.pdfBytes);
    return {
      fileName: saved.fileName,
      currentPage: saved.currentPage,
      zoom: saved.zoom,
      theme: saved.theme,
      annotations: saved.annotations ?? EMPTY_ANNOTATIONS,
      pdfBytes: bytes,
    };
  } catch {
    return null;
  }
}
