import { startContentScript, stopContentScript } from './controller';

// Content-script entry (built as a self-contained IIFE by vite.content.config.ts and injected
// into every frame). A frame can end up with two copies — e.g. an orphaned script from before
// an extension update next to a freshly injected one. The newest copy wins: it stops the
// previous one (removing its listeners and DOM) before starting, so exactly one is active.

const MARKER = '__promptVaultContentScript';
const scope = globalThis as unknown as Record<string, unknown>;

const previous = scope[MARKER];
if (typeof previous === 'function') {
  try {
    (previous as () => void)();
  } catch {
    /* the old copy's context is gone; nothing to clean up */
  }
}
scope[MARKER] = stopContentScript;
startContentScript();
