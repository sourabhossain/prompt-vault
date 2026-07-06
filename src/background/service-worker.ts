import { SCHEMA_VERSION } from '../shared/constants';
import type { Message, MessageResponse } from '../shared/messages';
import { incrementUsage, readVault } from '../shared/storage';
import { runMigrations } from './migrations';
import { ONBOARDING_PATH, shouldOpenOnboarding } from './onboarding';
import { enqueue } from './queue';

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
      console.info(`[Prompt Vault] migrated storage ${outcome.from} -> ${outcome.to}`);
    } else if (details.reason === 'install') {
      console.info('[Prompt Vault] initialized storage');
    }
  });

  // Open the onboarding page on fresh install only. chrome.tabs.create needs no permission.
  if (shouldOpenOnboarding(details.reason)) {
    void chrome.tabs.create({ url: chrome.runtime.getURL(ONBOARDING_PATH) });
  }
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

      default: {
        const _exhaustive: never = message;
        void _exhaustive;
        return false;
      }
    }
  },
);
