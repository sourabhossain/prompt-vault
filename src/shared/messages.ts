import type { Prompt, PromptSummary, Settings, SyncStatus } from './types';

// Typed request/response contract between extension surfaces and the background service
// worker. Each request type maps to exactly one response shape, so no `any` crosses the boundary.
//
// IMPORTANT (architecture): content scripts never touch chrome.storage for data. They read via
// these messages and the worker answers from an in-memory cache. Content scripts receive only
// lightweight PromptSummary rows; a prompt's full body is sent only when the user picks it.

export interface Rpc {
  PING: { req: Record<string, never>; res: { pong: true } };
  GET_SCHEMA_VERSION: { req: Record<string, never>; res: { version: number } };
  /** Effective settings (user settings with the admin policy applied). */
  GET_SETTINGS: {
    /** The page's hostname, so per-site rules (pause, trigger) apply. Optional for callers. */
    req: { host?: string };
    res: {
      settings: Settings;
      clipboardDisabled: boolean;
      /** Inline suggestions paused on this site by the user (the toolbar still works). */
      sitePaused?: boolean;
    };
  };
  /** Ranked summaries for the typed trigger / browse mode. */
  SEARCH: {
    req: { query: string; limit: number; host: string };
    res: { results: PromptSummary[]; total: number; libraryEmpty: boolean; shortcuts: string[] };
  };
  /** Full prompt for insertion/preview/copy, plus remembered form values. */
  GET_PROMPT: {
    req: { id: string };
    res: { prompt: Prompt | null; lastValues: Record<string, string> };
  };
  /** Exact text-expander lookup. */
  GET_BY_SHORTCUT: {
    req: { shortcut: string };
    res: { prompt: Prompt | null; lastValues: Record<string, string> };
  };
  /** A successful insertion (device-local usage stats only; never a sync write). */
  RECORD_USAGE: { req: { id: string; host: string; chars: number }; res: Record<string, never> };
  SET_PINNED: { req: { id: string; pinned: boolean }; res: Record<string, never> };
  SAVE_VALUES: { req: { id: string; values: Record<string, string> }; res: Record<string, never> };
  /** Browse "Save selected text as prompt": routes through the shared draft flow. */
  SAVE_SELECTION: { req: { text: string }; res: Record<string, never> };
  /** Browse "Create '<query>' as a new prompt". */
  CREATE_FROM_QUERY: { req: { title: string }; res: Record<string, never> };
  /** Diagnostics breadcrumb (event codes only, never prompt content). */
  LOG: { req: { event: string; detail?: string }; res: Record<string, never> };
  GET_SYNC_STATUS: { req: Record<string, never>; res: { status: SyncStatus } };
  /** "Reuse last prompt": the most recently used prompt on this device (usage history). */
  GET_LAST_USED: {
    req: Record<string, never>;
    res: { prompt: Prompt | null; lastValues: Record<string, string> };
  };
}

export type MessageType = keyof Rpc;
export type Message = { [K in MessageType]: { type: K } & Rpc[K]['req'] }[MessageType];
export type MessageOf<K extends MessageType> = { type: K } & Rpc[K]['req'];
export type ResponseOf<K extends MessageType> = Rpc[K]['res'];
export type Envelope<K extends MessageType> =
  ({ ok: true } & ResponseOf<K>) | { ok: false; error: string };

/** Typed request to the service worker. Rejects with the worker's error message on failure. */
export async function request<K extends MessageType>(
  type: K,
  payload: Rpc[K]['req'],
): Promise<ResponseOf<K>> {
  const message = { type, ...payload } as MessageOf<K>;
  const envelope = (await chrome.runtime.sendMessage(message)) as Envelope<K> | undefined;
  if (!envelope) throw new Error('no response');
  if (!envelope.ok) throw new Error(envelope.error);
  return envelope;
}

// --- Messages sent TO content scripts (from the worker, popup or side panel) ---------------

export type TabMessage =
  /** Keyboard shortcut: open browse on the focused field (or in copy mode). */
  | { type: 'OPEN_BROWSE' }
  /** Keyboard shortcut (unbound by default): save the current selection as a prompt. */
  | { type: 'SAVE_SELECTION_COMMAND' }
  /** Popup / side panel: insert this prompt into the page's last focused field. */
  | { type: 'INSERT_PROMPT'; id: string }
  /** Keyboard shortcut: insert the most recently used prompt into the focused field. */
  | { type: 'REUSE_LAST' }
  /** Quick Capture shortcut: report the page's selected text (only on this explicit request). */
  | { type: 'GET_SELECTION' };

export type TabResponse =
  | { ok: true; selection?: string }
  | { ok: false; reason: 'no-field' | 'blocked' | 'failed' | 'empty' };
