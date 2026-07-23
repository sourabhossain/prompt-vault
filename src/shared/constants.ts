import type { Settings } from './types';

/**
 * Current storage schema version. Bump this AND register a migration in
 * src/background/migrations.ts whenever the persisted shape changes.
 */
export const SCHEMA_VERSION = 1;

/** Namespace prefix for every storage key this extension owns. */
const NS = 'pv';

export const STORAGE_KEYS = {
  /** sync | local: the StorageMeta record. */
  meta: `${NS}:meta`,
  /** sync | local: prefix for chunk items, e.g. `${chunkPrefix}0`. */
  chunkPrefix: `${NS}:chunk:`,
  /** local: `true` when prompt data has fallen back to local due to sync quota. */
  fallbackFlag: `${NS}:fallback`,
  /** local: last-known-good snapshot for torn-write recovery. */
  lastKnownGood: `${NS}:lkg`,
  /** local: pending "save selection as prompt" draft body (context menu → options). */
  draft: `${NS}:draft`,
} as const;

/** Max characters kept from a captured selection (context-menu save); longer is truncated. */
export const MAX_DRAFT_LENGTH = 8000;

/**
 * chrome.storage.sync hard limits.
 * Source: https://developer.chrome.com/docs/extensions/reference/api/storage#property-sync
 */
export const SYNC_LIMITS = {
  QUOTA_BYTES: 102_400, // 100 KB total
  QUOTA_BYTES_PER_ITEM: 8_192, // 8 KB per item
  MAX_ITEMS: 512,
} as const;

/**
 * Max UTF-8 bytes allowed per chunk *value*. Kept well under QUOTA_BYTES_PER_ITEM
 * (8192) to leave headroom for the item key and the {w,i,d} JSON wrapper.
 */
export const SAFE_CHUNK_BYTES = 7_000;

/** Seeded on first run; always present so prompts have a valid category. */
export const DEFAULT_CATEGORY = { id: 'general', name: 'General' } as const;

/**
 * Hostnames that get the floating focus icon by default on a fresh install (the
 * "allowlist" mode). Ordered by usage. Edit this single list to change the defaults;
 * matching is host-or-subdomain (see settingsRules.hostnameMatchesEntry).
 */
export const DEFAULT_FOCUS_ICON_ALLOWLIST = [
  'chatgpt.com',
  'chat.openai.com',
  'gemini.google.com',
  'claude.ai',
  'grok.com',
  'perplexity.ai',
  'copilot.microsoft.com',
  'chat.deepseek.com',
  'poe.com',
  'meta.ai',
  'chat.mistral.ai',
  'chat.qwen.ai',
  'kimi.com',
  'chat.z.ai',
  'huggingface.co',
  'lmarena.ai',
  't3.chat',
] as const;

export const DEFAULT_SETTINGS: Settings = {
  triggerSequence: '//',
  contentEditableEnabled: true,
  // Legacy; kept true so the derive maps any pre-field vault to "all" (its old behavior).
  showFocusIcon: true,
  // Fresh installs default to showing the icon only on AI chat sites.
  focusIconMode: 'allowlist',
  focusIconAllowlist: [...DEFAULT_FOCUS_ICON_ALLOWLIST],
  blocklist: [],
  backupHintDismissed: false,
};
