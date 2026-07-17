import { SCHEMA_VERSION } from '../shared/constants';
import type { Message, MessageResponse, TabMessage } from '../shared/messages';
import { incrementUsage, readVault, saveDraft, setPinned } from '../shared/storage';
import { runMigrations } from './migrations';
import { ONBOARDING_PATH, shouldOpenOnboarding } from './onboarding';
import { enqueue } from './queue';

const SAVE_SELECTION_ID = 'pv-save-selection';

/** Idempotent: removeAll first so repeated install/startup never throws a duplicate-id error. */
function registerContextMenu(): void {
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({
      id: SAVE_SELECTION_ID,
      title: 'Save selection to Prompt Vault',
      contexts: ['selection'],
    });
  });
}

// Background service worker. MV3 workers are ephemeral — they spin up for an event and
// are torn down when idle — so all work here is minimal, idempotent, and holds no
// long-lived in-memory state. This worker is the ONLY writer to chrome.storage on
// behalf of content scripts, and it serializes writes through enqueue().
//
// Entry filename note: this file is intentionally NOT named index.ts. Two entries that
// share the basename `index.ts` collide in crxjs's manifest mapping and can wire the SW
// to the wrong chunk. Enforced by scripts/verify-sw-dom.mjs (see README).

chrome.runtime.onInstalled.addListener((details) => {
  void runMigrations().then((outcome) => {
    if (outcome.ran.length > 0) {
      console.debug(`[Prompt Vault] migrated storage ${outcome.from} -> ${outcome.to}`);
    } else if (details.reason === 'install') {
      console.debug('[Prompt Vault] initialized storage');
    }
  });

  registerContextMenu();

  // Open the onboarding page on fresh install only. chrome.tabs.create needs no permission.
  if (shouldOpenOnboarding(details.reason)) {
    void chrome.tabs.create({ url: chrome.runtime.getURL(ONBOARDING_PATH) });
  }
});

// The SW is ephemeral; re-register the menu on each startup (removeAll makes it safe).
chrome.runtime.onStartup.addListener(registerContextMenu);

/**
 * Feature B: save selected text as a pending draft, then open the options editor prefilled.
 * The single path shared by the context-menu item and the save-selection keyboard shortcut.
 */
function saveSelectionAsDraft(text: string): void {
  if (text.trim() === '') return;
  void saveDraft(text).then(() => chrome.runtime.openOptionsPage());
}

// Context menu: Chrome hands us the selection text directly.
chrome.contextMenus.onClicked.addListener((info) => {
  if (info.menuItemId !== SAVE_SELECTION_ID) return;
  saveSelectionAsDraft(info.selectionText ?? '');
});

// Global shortcuts. open-browse and save-selection both ask the active tab's content script to
// act (the SW has no access to the page selection); a restricted page simply has no listener.
chrome.commands.onCommand.addListener((command) => {
  if (command !== 'open-browse' && command !== 'save-selection') return;
  void chrome.tabs.query({ active: true, currentWindow: true }).then((tabs) => {
    const tabId = tabs[0]?.id;
    if (tabId === undefined) return;
    const message: TabMessage =
      command === 'open-browse' ? { type: 'OPEN_BROWSE' } : { type: 'SAVE_SELECTION' };
    chrome.tabs.sendMessage(tabId, message).catch(() => undefined); // no content script on restricted pages
  });
});

function errorMessage(err: unknown): string {
  // Never include prompt contents; only the error's own message.
  return err instanceof Error ? err.message : 'unknown error';
}

// Typed message handling. Synchronous cases return false; async cases return true to
// keep the sendResponse channel open until the promise settles.
chrome.runtime.onMessage.addListener(
  (message: Message, _sender, sendResponse: (response: MessageResponse) => void) => {
    switch (message.type) {
      case 'PING':
        sendResponse({ type: 'PONG' });
        return false;

      case 'GET_SCHEMA_VERSION':
        sendResponse({ type: 'SCHEMA_VERSION', version: SCHEMA_VERSION });
        return false;

      case 'GET_PROMPTS':
        readVault()
          .then(({ data }) => sendResponse({ type: 'PROMPTS', prompts: data.prompts }))
          .catch((err: unknown) => sendResponse({ type: 'ERROR', message: errorMessage(err) }));
        return true;

      case 'GET_SETTINGS':
        readVault()
          .then(({ data }) => sendResponse({ type: 'SETTINGS', settings: data.settings }))
          .catch((err: unknown) => sendResponse({ type: 'ERROR', message: errorMessage(err) }));
        return true;

      case 'INCREMENT_USAGE':
        // Writes are serialized through the queue so simultaneous bumps don't clobber.
        enqueue(() => incrementUsage(message.id))
          .then(() => sendResponse({ type: 'OK' }))
          .catch((err: unknown) => sendResponse({ type: 'ERROR', message: errorMessage(err) }));
        return true;

      case 'SET_PINNED':
        enqueue(() => setPinned(message.id, message.pinned))
          .then(() => sendResponse({ type: 'OK' }))
          .catch((err: unknown) => sendResponse({ type: 'ERROR', message: errorMessage(err) }));
        return true;

      case 'SAVE_SELECTION':
        // Reuse the same draft flow as the context menu (no duplicate logic).
        saveSelectionAsDraft(message.text);
        sendResponse({ type: 'OK' });
        return false;

      default: {
        const _exhaustive: never = message;
        void _exhaustive;
        return false;
      }
    }
  },
);
