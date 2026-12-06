import { request, type MessageType, type ResponseOf, type Rpc } from '../shared/messages';

// The content script's only door to data. Every call goes to the service worker (content
// scripts never read chrome.storage for prompts), and every failure is absorbed: the host page
// must never see an exception from us.
//
// When the extension is updated or reloaded, existing content scripts are orphaned and every
// chrome.runtime call throws "Extension context invalidated". We detect that once and switch
// the whole script off quietly instead of throwing on each keystroke.

let orphaned = false;
const orphanListeners: Array<() => void> = [];

export function isOrphaned(): boolean {
  if (orphaned) return true;
  let gone: boolean;
  try {
    // chrome.runtime.id becomes undefined once the context is invalidated.
    gone = !chrome.runtime?.id;
  } catch {
    gone = true;
  }
  // However it is noticed, an orphaned copy must remove its listeners and DOM, or it lingers
  // next to the fresh copy injected after an update (each lives in its own isolated world).
  if (gone) markOrphaned();
  return orphaned;
}

export function onOrphaned(listener: () => void): void {
  orphanListeners.push(listener);
}

function markOrphaned(): void {
  if (orphaned) return;
  orphaned = true;
  for (const l of orphanListeners.splice(0)) {
    try {
      l();
    } catch {
      /* ignore */
    }
  }
}

/** Typed call to the worker. Resolves `null` on any failure (never rejects). */
export async function call<K extends MessageType>(
  type: K,
  payload: Rpc[K]['req'],
): Promise<ResponseOf<K> | null> {
  if (isOrphaned()) return null;
  try {
    return await request(type, payload);
  } catch (err) {
    const message = err instanceof Error ? err.message : '';
    if (/context invalidated/i.test(message)) markOrphaned();
    return null;
  }
}

/** Fire-and-forget variant for telemetry-like calls (usage, pin, logs). */
export function send<K extends MessageType>(type: K, payload: Rpc[K]['req']): void {
  void call(type, payload);
}
