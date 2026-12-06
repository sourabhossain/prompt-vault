import { startContentScript, stopContentScript } from './controller';

// Content-script entry (built as a self-contained IIFE by vite.content.config.ts and injected
// into every frame). A frame can end up with two copies:
//  - The same world twice (the manifest script and an on-install injection racing on a page
//    that was still loading): the marker below lets the newest copy stop the previous one.
//  - An orphan from before an update: Chrome gives the updated extension a NEW isolated world,
//    so the marker is not shared. The orphan stops itself (listeners and DOM) the first time
//    it notices its context is gone (bridge.ts, isOrphaned → markOrphaned).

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
