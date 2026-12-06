import { SCHEMA_VERSION } from '../shared/constants';
import type { Envelope, Message, MessageType, ResponseOf } from '../shared/messages';
import {
  appendDiagnostic,
  readLastValues,
  readUsageStats,
  recordUsage,
  saveLastValues,
} from '../shared/localData';
import { pinnedFirst, rankForSite, searchWithMatches } from '../shared/search';
import { effectiveSettings } from '../shared/settingsRules';
import {
  getSyncStatus,
  isActive,
  readManagedPolicy,
  readVault,
  saveDraft,
  setPinned,
  type ReadResult,
} from '../shared/storage';
import type { Prompt, PromptSummary } from '../shared/types';
import { shortcutKey } from '../shared/shortcut';

// The service worker's request handler, kept free of chrome.runtime wiring and DOM so it can
// be unit-tested and reused by the content-script integration tests.
//
// Performance: reads are served from an in-memory snapshot of the library that is invalidated
// whenever any Prompt Vault key changes (chrome.storage.onChanged → invalidateVaultCache), so a
// burst of messages from many tabs costs one storage read instead of one per message.

let cached: Promise<ReadResult> | null = null;

export function invalidateVaultCache(): void {
  cached = null;
}

function vault(): Promise<ReadResult> {
  if (!cached) {
    const pending = readVault();
    cached = pending;
    pending.catch(() => {
      if (cached === pending) cached = null;
    });
  }
  return cached;
}

const PREVIEW_CHARS = 140;

/** First non-empty line of the body, trimmed and truncated. */
export function previewOf(body: string): string {
  for (const raw of body.split('\n')) {
    const line = raw.trim();
    if (line !== '') return line.length > PREVIEW_CHARS ? `${line.slice(0, PREVIEW_CHARS)}…` : line;
  }
  return '';
}

function summarize(p: Prompt, titleMatches?: number[]): PromptSummary {
  const s: PromptSummary = {
    id: p.id,
    title: p.title,
    preview: previewOf(p.body),
    pinned: p.pinned,
    category: p.category,
  };
  if (p.shortcut) s.shortcut = p.shortcut;
  if (titleMatches && titleMatches.length > 0) s.titleMatches = titleMatches;
  return s;
}

/** Side effects the router needs from the browser, injectable for tests. */
export interface RouterEnv {
  openOptionsPage(): Promise<void> | void;
}

const defaultEnv: RouterEnv = {
  openOptionsPage: () => chrome.runtime.openOptionsPage(),
};

type Handler<K extends MessageType> = (
  message: Extract<Message, { type: K }>,
  env: RouterEnv,
) => Promise<ResponseOf<K>>;

const handlers: { [K in MessageType]: Handler<K> } = {
  PING: async () => ({ pong: true }),

  GET_SCHEMA_VERSION: async () => ({ version: SCHEMA_VERSION }),

  GET_SETTINGS: async () => {
    const [{ data }, policy] = await Promise.all([vault(), readManagedPolicy()]);
    return {
      settings: effectiveSettings(data.settings, policy),
      clipboardDisabled: policy.disableClipboardVariable === true,
    };
  },

  SEARCH: async (message) => {
    const { data } = await vault();
    const active = data.prompts.filter(isActive);
    const limit = Math.max(1, Math.min(message.limit, 500));
    let rows: PromptSummary[];
    if (message.query.trim() !== '') {
      rows = pinnedFirst(
        searchWithMatches(active, message.query).map((h) => ({
          ...summarize(h.prompt, h.titlePositions),
          pinned: h.prompt.pinned,
        })),
      );
    } else {
      const stats = await readUsageStats();
      const host = message.host.toLowerCase();
      rows = pinnedFirst(rankForSite(active, (id) => stats[id]?.h?.[host] ?? 0)).map((p) =>
        summarize(p),
      );
    }
    return {
      results: rows.slice(0, limit),
      total: rows.length,
      libraryEmpty: active.length === 0,
      shortcuts: active.flatMap((p) => (p.shortcut ? [shortcutKey(p.shortcut)] : [])),
    };
  },

  GET_PROMPT: async (message) => {
    const [{ data }, policy] = await Promise.all([vault(), readManagedPolicy()]);
    const prompt = data.prompts.find((p) => p.id === message.id && isActive(p)) ?? null;
    const remember = effectiveSettings(data.settings, policy).rememberValues;
    const lastValues = prompt && remember ? await readLastValues(prompt.id) : {};
    return { prompt, lastValues };
  },

  GET_BY_SHORTCUT: async (message) => {
    const [{ data }, policy] = await Promise.all([vault(), readManagedPolicy()]);
    const wanted = shortcutKey(message.shortcut);
    const prompt =
      data.prompts.find((p) => isActive(p) && !!p.shortcut && shortcutKey(p.shortcut) === wanted) ??
      null;
    const remember = effectiveSettings(data.settings, policy).rememberValues;
    const lastValues = prompt && remember ? await readLastValues(prompt.id) : {};
    return { prompt, lastValues };
  },

  RECORD_USAGE: async (message) => {
    const { data } = await vault();
    const prompt = data.prompts.find((p) => p.id === message.id);
    if (prompt) {
      await recordUsage(
        prompt.id,
        { usageCount: prompt.usageCount, lastUsedAt: prompt.lastUsedAt },
        { host: message.host, chars: message.chars },
      );
    }
    return {};
  },

  SET_PINNED: async (message) => {
    await setPinned(message.id, message.pinned);
    return {};
  },

  SAVE_VALUES: async (message) => {
    const [{ data }, policy] = await Promise.all([vault(), readManagedPolicy()]);
    // Only for a prompt that exists, so stray ids can never accumulate in local storage.
    const exists = data.prompts.some((p) => p.id === message.id && isActive(p));
    if (exists && effectiveSettings(data.settings, policy).rememberValues) {
      await saveLastValues(message.id, message.values);
    }
    return {};
  },

  SAVE_SELECTION: async (message, env) => {
    if (message.text.trim() === '') return {};
    await saveDraft(message.text);
    await env.openOptionsPage();
    return {};
  },

  CREATE_FROM_QUERY: async (message, env) => {
    await saveDraft({ title: message.title.trim(), body: '' });
    await env.openOptionsPage();
    return {};
  },

  LOG: async (message) => {
    await appendDiagnostic(message.event, message.detail);
    return {};
  },

  GET_SYNC_STATUS: async () => ({ status: await getSyncStatus() }),
};

// --- Runtime validation -------------------------------------------------------------------------
// TypeScript only describes what well-behaved callers send. Every request is checked at runtime
// too, so a malformed message (or one from a compromised renderer) can never reach storage with
// the wrong shape or an unbounded size.

/** Upper bounds for request fields. Prompt bodies themselves are bounded by IMPORT_LIMITS. */
export const REQUEST_LIMITS = {
  ID_CHARS: 128,
  QUERY_CHARS: 500,
  HOST_CHARS: 253,
  SHORTCUT_CHARS: 32,
  TITLE_CHARS: 500,
  /** Remembered fill-in values: how many fields, and how long each name and value may be. */
  VALUE_FIELDS: 50,
  VALUE_NAME_CHARS: 200,
  VALUE_CHARS: 20_000,
  SELECTION_CHARS: 100_000,
} as const;

const isStr = (v: unknown, max: number): v is string => typeof v === 'string' && v.length <= max;
const isCount = (v: unknown): v is number =>
  typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 10_000_000;

function isValueMap(v: unknown): v is Record<string, string> {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false;
  const entries = Object.entries(v);
  return (
    entries.length <= REQUEST_LIMITS.VALUE_FIELDS &&
    entries.every(
      ([k, val]) =>
        k.length <= REQUEST_LIMITS.VALUE_NAME_CHARS && isStr(val, REQUEST_LIMITS.VALUE_CHARS),
    )
  );
}

const L = REQUEST_LIMITS;
const validators: { [K in MessageType]: (m: Record<string, unknown>) => boolean } = {
  PING: () => true,
  GET_SCHEMA_VERSION: () => true,
  GET_SETTINGS: () => true,
  SEARCH: (m) => isStr(m.query, L.QUERY_CHARS) && isCount(m.limit) && isStr(m.host, L.HOST_CHARS),
  GET_PROMPT: (m) => isStr(m.id, L.ID_CHARS),
  GET_BY_SHORTCUT: (m) => isStr(m.shortcut, L.SHORTCUT_CHARS),
  RECORD_USAGE: (m) => isStr(m.id, L.ID_CHARS) && isStr(m.host, L.HOST_CHARS) && isCount(m.chars),
  SET_PINNED: (m) => isStr(m.id, L.ID_CHARS) && typeof m.pinned === 'boolean',
  SAVE_VALUES: (m) => isStr(m.id, L.ID_CHARS) && isValueMap(m.values),
  SAVE_SELECTION: (m) => isStr(m.text, L.SELECTION_CHARS),
  CREATE_FROM_QUERY: (m) => isStr(m.title, L.TITLE_CHARS),
  LOG: (m) =>
    typeof m.event === 'string' && (m.detail === undefined || typeof m.detail === 'string'),
  GET_SYNC_STATUS: () => true,
};

/** True when the message has a known type and every field has the right type and size. */
export function isValidMessage(message: unknown): message is Message {
  if (typeof message !== 'object' || message === null) return false;
  const m = message as Record<string, unknown>;
  const validate = (
    validators as Record<string, ((m: Record<string, unknown>) => boolean) | undefined>
  )[typeof m.type === 'string' ? m.type : ''];
  return !!validate && validate(m);
}

function errorText(err: unknown): string {
  // Never include prompt contents; only the error's own message.
  return err instanceof Error ? err.message : 'unknown error';
}

/** Handle one typed message. Never throws; failures come back as { ok: false, error }. */
export async function handleMessage(
  message: Message,
  env: RouterEnv = defaultEnv,
): Promise<Envelope<MessageType>> {
  const handler = (handlers as Record<string, Handler<MessageType> | undefined>)[message?.type];
  if (!handler) return { ok: false, error: `unknown message type` };
  if (!isValidMessage(message)) return { ok: false, error: 'invalid message' };
  try {
    const res = await handler(message as never, env);
    return { ok: true, ...res } as Envelope<MessageType>;
  } catch (err) {
    return { ok: false, error: errorText(err) };
  }
}
