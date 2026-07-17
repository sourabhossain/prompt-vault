import type { Prompt, Settings } from './types';

// Typed message contract between extension surfaces and the background service worker.
// Discriminated unions on `type` — no untyped `any` crosses the boundary.
//
// IMPORTANT (architecture): content scripts must never touch chrome.storage directly.
// They read via GET_PROMPTS / GET_SETTINGS and mutate via INCREMENT_USAGE (and future
// write messages), all handled by the background worker, which serializes writes.

/** Messages sent TO the background service worker. */
export type Message =
  | { type: 'PING' }
  | { type: 'GET_SCHEMA_VERSION' }
  | { type: 'GET_PROMPTS' }
  | { type: 'GET_SETTINGS' }
  | { type: 'INCREMENT_USAGE'; id: string }
  | { type: 'SET_PINNED'; id: string; pinned: boolean }
  // Content -> worker: the text the content script read for the save-selection shortcut. The
  // worker routes it through the same pv:draft flow as the context-menu "Save selection" item.
  | { type: 'SAVE_SELECTION'; text: string };

/** Responses returned FROM the background service worker. */
export type MessageResponse =
  | { type: 'PONG' }
  | { type: 'SCHEMA_VERSION'; version: number }
  | { type: 'PROMPTS'; prompts: Prompt[] }
  | { type: 'SETTINGS'; settings: Settings }
  | { type: 'OK' }
  | { type: 'ERROR'; message: string };

/** Promise-based, typed wrapper over chrome.runtime.sendMessage. */
export function sendMessage(message: Message): Promise<MessageResponse> {
  return chrome.runtime.sendMessage(message) as Promise<MessageResponse>;
}

/**
 * Messages sent FROM the background worker TO a tab's content script
 * (via chrome.tabs.sendMessage). Distinct from Message (content -> worker).
 */
export type TabMessage = { type: 'OPEN_BROWSE' } | { type: 'SAVE_SELECTION' };
