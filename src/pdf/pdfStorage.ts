import { del, get, set } from 'idb-keyval';
import { EMPTY_ANNOTATIONS, PdfAnnotationStore, ReadingTheme } from './pdfEngine';

const TABS_META_KEY = 'folio_pdf_tabs_meta_v3';
const TAB_BYTES_PREFIX = 'folio_pdf_tab_bytes_v3_';

export interface PersistedTabMeta {
  id: string;
  fileName: string;
  currentPage: number;
  zoom: number;
  annotations: PdfAnnotationStore;
}

export interface PersistedTabsMeta {
  activeTabId: string | null;
  theme?: ReadingTheme;
  uiTheme?: ReadingTheme;
  pdfTheme?: ReadingTheme;
  tabs: PersistedTabMeta[];
}

export interface PersistedTabState extends PersistedTabMeta {
  pdfBytes: Uint8Array;
}

export interface PersistedWorkspaceState {
  activeTabId: string | null;
  uiTheme: ReadingTheme;
  pdfTheme: ReadingTheme;
  tabs: PersistedTabState[];
}

/** Save lightweight metadata for all open tabs without rewriting multi-MB PDF bytes. */
export async function saveTabsMeta(meta: PersistedTabsMeta): Promise<void> {
  try {
    await set(TABS_META_KEY, meta);
  } catch {
    // Ignore storage quota errors gracefully
  }
}

/** Save raw PDF binary bytes for a single tab only when opened or saved. */
export async function saveTabPdfBytes(tabId: string, pdfBytes: Uint8Array): Promise<void> {
  try {
    await set(`${TAB_BYTES_PREFIX}${tabId}`, pdfBytes);
  } catch {
    // Ignore storage quota errors gracefully
  }
}

/** Remove stored PDF binary bytes when a tab is closed. */
export async function deleteTabPdfBytes(tabId: string): Promise<void> {
  try {
    await del(`${TAB_BYTES_PREFIX}${tabId}`);
  } catch {
    // Ignore storage errors gracefully
  }
}

/** Load previously user-opened tabs (never loads any built-in default sample PDF). */
export async function loadWorkspaceState(): Promise<PersistedWorkspaceState> {
  try {
    const meta = await get<PersistedTabsMeta>(TABS_META_KEY);
    const legacyTheme = meta?.theme || 'dark-ink';
    const uiTheme: ReadingTheme = meta?.uiTheme || legacyTheme;
    const pdfTheme: ReadingTheme = meta?.pdfTheme || legacyTheme;

    if (!meta || !Array.isArray(meta.tabs) || meta.tabs.length === 0) {
      return {
        activeTabId: null,
        uiTheme,
        pdfTheme,
        tabs: [],
      };
    }

    const loadedTabs: PersistedTabState[] = [];
    for (const tabMeta of meta.tabs) {
      if (!tabMeta?.id || tabMeta.fileName === 'Folio_Reader_Guide.pdf') continue;
      const rawBytes = await get<Uint8Array>(`${TAB_BYTES_PREFIX}${tabMeta.id}`);
      if (rawBytes && (rawBytes instanceof Uint8Array || ArrayBuffer.isView(rawBytes))) {
        loadedTabs.push({
          ...tabMeta,
          pdfBytes: rawBytes instanceof Uint8Array ? rawBytes : new Uint8Array(rawBytes),
          annotations: tabMeta.annotations ?? EMPTY_ANNOTATIONS,
        });
      }
    }

    const activeTabId =
      meta.activeTabId && loadedTabs.some((t) => t.id === meta.activeTabId)
        ? meta.activeTabId
        : loadedTabs[0]?.id ?? null;

    return {
      activeTabId,
      uiTheme,
      pdfTheme,
      tabs: loadedTabs,
    };
  } catch {
    return {
      activeTabId: null,
      uiTheme: 'dark-ink',
      pdfTheme: 'dark-ink',
      tabs: [],
    };
  }
}
