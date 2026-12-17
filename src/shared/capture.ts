import { STORAGE_KEYS } from './constants';

// Quick Capture: the selected text (and, only if the user keeps it, the page address) waiting
// for the capture window. Stored device-locally; removed when the capture is saved or
// cancelled. Typing in the window updates it, so an accidentally closed window loses nothing.

export const CAPTURE_MAX_CHARS = 100_000;
/** An unsaved capture older than this is discarded instead of reopened. */
export const CAPTURE_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * A captured page address without its query string, fragment or credentials (they often carry
 * session tokens, emails or search terms). Only http(s) is kept; anything else returns "".
 */
export function sanitizeSourceUrl(raw: string | undefined): string {
  if (!raw) return '';
  try {
    const u = new URL(raw);
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return '';
    return `${u.protocol}//${u.host}${u.pathname}`.slice(0, 500);
  } catch {
    return '';
  }
}

export interface CapturePayload {
  text: string;
  /** Page address reduced to origin + path before it is stored; kept only if the user opts in. */
  url?: string;
  pageTitle?: string;
  at: number;
  /** The window's unsaved edits. */
  draft?: {
    title: string;
    body: string;
    category: string;
    tags: string[];
    shortcut?: string;
    localOnly: boolean;
    workspace?: string;
    pinned: boolean;
    keepSource: boolean;
  };
}

/** A title from the first meaningful line: at most ~60 characters, cut at a word boundary. */
export function suggestTitle(text: string): string {
  const line =
    text
      .split('\n')
      .map((l) => l.replace(/^[#>*\-\s\d.)]+/, '').trim())
      .find((l) => l.length > 0) ?? '';
  if (line.length <= 60) return line.replace(/[.:;,]+$/, '');
  const cut = line.slice(0, 60);
  const space = cut.lastIndexOf(' ');
  return `${(space > 30 ? cut.slice(0, space) : cut).replace(/[.:;,]+$/, '')}…`;
}

export async function setCapture(payload: CapturePayload): Promise<void> {
  const value: CapturePayload = { ...payload, text: payload.text.slice(0, CAPTURE_MAX_CHARS) };
  const url = sanitizeSourceUrl(payload.url);
  if (url) value.url = url;
  else delete value.url;
  await chrome.storage.local.set({ [STORAGE_KEYS.capture]: value });
}

export async function readCapture(): Promise<CapturePayload | null> {
  const res = await chrome.storage.local.get(STORAGE_KEYS.capture);
  const v = res[STORAGE_KEYS.capture] as Partial<CapturePayload> | undefined;
  if (!v || typeof v !== 'object' || typeof v.text !== 'string') return null;
  if (typeof v.at === 'number' && Date.now() - v.at > CAPTURE_MAX_AGE_MS) {
    await clearCapture();
    return null;
  }
  const out: CapturePayload = { text: v.text, at: typeof v.at === 'number' ? v.at : 0 };
  const url = sanitizeSourceUrl(v.url);
  if (url) out.url = url;
  if (typeof v.pageTitle === 'string') out.pageTitle = v.pageTitle.slice(0, 300);
  if (v.draft && typeof v.draft === 'object' && typeof v.draft.body === 'string')
    out.draft = v.draft;
  return out;
}

export async function clearCapture(): Promise<void> {
  await chrome.storage.local.remove(STORAGE_KEYS.capture);
}
