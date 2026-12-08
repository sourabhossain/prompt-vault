import { STORAGE_KEYS } from './constants';

// Quick Capture: the selected text (and, only if the user keeps it, the page address) waiting
// for the capture window. Stored device-locally; removed when the capture is saved or
// cancelled. Typing in the window updates it, so an accidentally closed window loses nothing.

export const CAPTURE_MAX_CHARS = 100_000;

export interface CapturePayload {
  text: string;
  /** Page address as captured. The window shows it reduced to origin + path, opt-in only. */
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
  await chrome.storage.local.set({ [STORAGE_KEYS.capture]: value });
}

export async function readCapture(): Promise<CapturePayload | null> {
  const res = await chrome.storage.local.get(STORAGE_KEYS.capture);
  const v = res[STORAGE_KEYS.capture] as Partial<CapturePayload> | undefined;
  if (!v || typeof v !== 'object' || typeof v.text !== 'string') return null;
  const out: CapturePayload = { text: v.text, at: typeof v.at === 'number' ? v.at : 0 };
  if (typeof v.url === 'string') out.url = v.url;
  if (typeof v.pageTitle === 'string') out.pageTitle = v.pageTitle.slice(0, 300);
  if (v.draft && typeof v.draft === 'object' && typeof v.draft.body === 'string')
    out.draft = v.draft;
  return out;
}

export async function clearCapture(): Promise<void> {
  await chrome.storage.local.remove(STORAGE_KEYS.capture);
}
