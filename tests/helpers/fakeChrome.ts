import { handleMessage, invalidateVaultCache } from '../../src/background/router';
import type { Message, TabMessage } from '../../src/shared/messages';

// A faithful-enough chrome.* fake for integration tests: in-memory storage areas with the
// get/set/remove surface the storage layer uses (plus onChanged), and runtime.sendMessage
// routed through the REAL service-worker router, so content-script tests exercise the whole
// stack (content → router → storage) exactly as in the browser.

export interface FakeArea {
  get(keys?: string | string[] | null): Promise<Record<string, unknown>>;
  set(obj: Record<string, unknown>): Promise<void>;
  remove(keys: string | string[]): Promise<void>;
  clear(): Promise<void>;
  __store: Map<string, unknown>;
  __failNextSetWith(err: Error | null): void;
}

type ChangeListener = (
  changes: Record<string, { oldValue?: unknown; newValue?: unknown }>,
  area: string,
) => void;

export function makeArea(name: string, listeners: Set<ChangeListener> | null = null): FakeArea {
  const store = new Map<string, unknown>();
  let failNext: Error | null = null;
  const emit = (changes: Record<string, { oldValue?: unknown; newValue?: unknown }>): void => {
    if (!listeners || Object.keys(changes).length === 0) return;
    for (const l of listeners) l(changes, name);
  };
  return {
    async get(keys) {
      if (keys == null) {
        return Object.fromEntries([...store.entries()].map(([k, v]) => [k, structuredClone(v)]));
      }
      const list = Array.isArray(keys) ? keys : [keys];
      const out: Record<string, unknown> = {};
      for (const k of list) if (store.has(k)) out[k] = structuredClone(store.get(k));
      return out;
    },
    async set(obj) {
      if (failNext) {
        const err = failNext;
        failNext = null;
        throw err;
      }
      if (name === 'sync') {
        // Like Chrome: each item is measured as key length + the JSON of its value (Chromium's
        // JSON writer also escapes `<`), and an item over QUOTA_BYTES_PER_ITEM fails the call.
        for (const [k, v] of Object.entries(obj)) {
          const json = JSON.stringify(v).replace(/</g, '\\u003C');
          if (k.length + new TextEncoder().encode(json).length > 8192)
            throw new Error(`QUOTA_BYTES_PER_ITEM quota exceeded (${k})`);
        }
      }
      const changes: Record<string, { oldValue?: unknown; newValue?: unknown }> = {};
      for (const [k, v] of Object.entries(obj)) {
        changes[k] = { oldValue: store.get(k), newValue: v };
        store.set(k, structuredClone(v));
      }
      emit(changes);
    },
    async remove(keys) {
      const changes: Record<string, { oldValue?: unknown }> = {};
      for (const k of Array.isArray(keys) ? keys : [keys]) {
        if (store.has(k)) changes[k] = { oldValue: store.get(k) };
        store.delete(k);
      }
      emit(changes);
    },
    async clear() {
      store.clear();
    },
    __store: store,
    __failNextSetWith(err) {
      failNext = err;
    },
  };
}

export interface FakeChrome {
  sync: FakeArea;
  local: FakeArea;
  session: FakeArea;
  managed: FakeArea;
  sent: Message[];
  tabListeners: Set<(m: TabMessage, s: unknown, r: (x: unknown) => void) => boolean | void>;
  openedOptions: number;
  /** Deliver a message to the content script's runtime.onMessage listeners. */
  sendToContent(message: TabMessage, sender?: { id?: string }): Promise<unknown>;
}

/** Install a fresh fake chrome on globalThis and reset the router cache. */
export function installFakeChrome(): FakeChrome {
  invalidateVaultCache();
  const listeners = new Set<ChangeListener>();
  const sync = makeArea('sync', listeners);
  const local = makeArea('local', listeners);
  const session = makeArea('session', listeners);
  const managed = makeArea('managed', listeners);
  const tabListeners: FakeChrome['tabListeners'] = new Set();
  const fake: FakeChrome = {
    sync,
    local,
    session,
    managed,
    sent: [],
    tabListeners,
    openedOptions: 0,
    sendToContent(message, sender = { id: 'test-extension' }) {
      return new Promise((resolve) => {
        let answered = false;
        const respond = (x: unknown): void => {
          if (!answered) {
            answered = true;
            resolve(x);
          }
        };
        let async = false;
        for (const l of tabListeners) if (l(message, sender, respond) === true) async = true;
        if (!async) setTimeout(() => respond(undefined), 0);
      });
    },
  };
  listeners.add((changes) => {
    if (Object.keys(changes).some((k) => k.startsWith('pv:'))) invalidateVaultCache();
  });
  (globalThis as unknown as { chrome: unknown }).chrome = {
    runtime: {
      id: 'test-extension',
      getManifest: () => ({ version: '1.1.0' }),
      getURL: (p: string) => `chrome-extension://test-extension/${p}`,
      openOptionsPage: () => {
        fake.openedOptions += 1;
        return Promise.resolve();
      },
      sendMessage: (message: Message) => {
        fake.sent.push(message);
        return handleMessage(message, {
          openOptionsPage: () => {
            fake.openedOptions += 1;
          },
        });
      },
      onMessage: {
        addListener: (l: FakeChrome['tabListeners'] extends Set<infer L> ? L : never) =>
          tabListeners.add(l),
        removeListener: (l: FakeChrome['tabListeners'] extends Set<infer L> ? L : never) =>
          tabListeners.delete(l),
      },
    },
    storage: {
      sync,
      local,
      session,
      managed,
      onChanged: {
        addListener: (l: ChangeListener) => listeners.add(l),
        removeListener: (l: ChangeListener) => listeners.delete(l),
      },
    },
  };
  return fake;
}

export const tick = (ms = 0): Promise<void> => new Promise((r) => setTimeout(r, ms));

/** Wait until `predicate` holds (polling), failing after `timeout` ms. */
export async function waitFor(predicate: () => boolean, timeout = 3000): Promise<void> {
  const start = Date.now();
  while (!predicate()) {
    if (Date.now() - start > timeout) throw new Error('waitFor timed out');
    await tick(10);
  }
}
