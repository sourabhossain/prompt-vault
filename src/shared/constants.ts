import type { Settings } from './types';

/**
 * Current storage schema version. Bump this AND register a migration in
 * src/background/migrations.ts whenever the persisted shape changes. (Fields added in
 * v1.1 (deletedAt, localOnly, shortcut and the new settings) are optional/normalized on
 * read, so they do not require a schema bump.)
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
  /** local: ids deleted forever while in local fallback, so returning to sync cannot revive them. */
  fallbackRemoved: `${NS}:fallbackRemoved`,
  /** local: set when the last write to chrome.storage.sync failed (cleared by the next success). */
  syncError: `${NS}:sync-error`,
  /** local: last-known-good snapshot for torn-write recovery. */
  lastKnownGood: `${NS}:lkg`,
  /** local: the writeId of the LKG snapshot (lets reads skip loading the whole snapshot). */
  lkgWriteId: `${NS}:lkg:w`,
  /** local: the content hash of the LKG snapshot (two devices can write the same writeId). */
  lkgHash: `${NS}:lkg:h`,
  /** local: set while this device is writing the library, cleared once the LKG is updated. */
  writing: `${NS}:writing`,
  /** local: ids of prompts this device changed since it last read a newer library from sync. */
  lkgDirty: `${NS}:lkg:d`,
  /** local: what the sync clash guard kept (PV-080): prompts to keep on this device, counts. */
  syncRecovery: `${NS}:sync-recovery`,
  /** local: pending "save selection as prompt" draft (context menu / browse → options). */
  draft: `${NS}:draft`,
  /** local: prompts flagged "local only", never written to sync. */
  localPrompts: `${NS}:local`,
  /** local: per-device usage stats, Record<promptId, UsageStat>. */
  stats: `${NS}:stats`,
  /** local: earlier versions, Record<promptId, PromptVersion[]>. */
  history: `${NS}:history`,
  /** local: last values typed into fill-in forms, Record<promptId, Record<name, value>>. */
  lastValues: `${NS}:values`,
  /** local: weekly insertion insights, Record<weekKey, { n: inserts, c: characters }>. */
  insights: `${NS}:insights`,
  /** local: set to the new version on update; the popup shows "What's new" until dismissed. */
  whatsNew: `${NS}:whats-new`,
  /** local: autosaved, unsaved editor draft (survives closing the popup and a restart). */
  editorDraft: `${NS}:editor-draft`,
  /** session: diagnostics ring buffer (no prompt content, ever). */
  diagnostics: `${NS}:diag`,
  /** session: id of the prompt last open in the options library (an id only, no content). */
  lastOpened: `${NS}:lastOpened`,
  /** sync | local: the workspace extras record (blocks, workflows, ...), chunked like the library. */
  extrasMeta: `${NS}:x:meta`,
  extrasChunkPrefix: `${NS}:x:chunk:`,
  /** local: `true` when the extras record has fallen back to local storage (sync quota). */
  extrasFallback: `${NS}:x:fallback`,
  /** local: last good copy of the extras record. */
  extrasLkg: `${NS}:x:lkg`,
  /** local: device-only blocks and device-only global variable values. */
  extrasLocal: `${NS}:x:local`,
  /** local: this device's active workspace and variable profile. */
  activeContext: `${NS}:x:active`,
  /** local: workflow progress, Record<workflowId, WorkflowRun>. */
  workflowRuns: `${NS}:x:runs`,
  /** local: recently used prompts, HistoryEntry[] (newest first). */
  usageHistory: `${NS}:hist`,
  /** local: recent library searches (newest first). */
  recentSearches: `${NS}:recent-q`,
  /** local: the pending Quick Capture (selected text and, if the user keeps it, the page). */
  capture: `${NS}:capture`,
} as const;

/** Max characters kept from a captured selection (context-menu save); longer is truncated. */
export const MAX_DRAFT_LENGTH = 8000;

/** Trashed prompts are purged automatically after this many days. */
export const TRASH_RETENTION_DAYS = 30;

/** Usage-history entries kept at most (id + time only), whatever the retention days. */
export const MAX_USAGE_HISTORY = 300;

/** Recent library searches kept. */
export const MAX_RECENT_SEARCHES = 8;

/** Earlier versions kept per prompt. */
export const MAX_HISTORY_VERSIONS = 10;

/** Diagnostics entries kept in the session ring buffer. */
export const MAX_DIAGNOSTICS = 200;

/** Successful insertions after which the one-time "rate" card may appear. */
export const RATE_PROMPT_AFTER_INSERTS = 20;

/**
 * Optional uninstall-feedback page. Leave empty to disable; when set, it is registered with
 * chrome.runtime.setUninstallURL and MUST be disclosed in PRIVACY.md.
 */
export const UNINSTALL_SURVEY_URL = '';

/** Public source repository (About page: privacy policy and issues). The manifest's homepage_url
 * points at the product site instead. */
export const HOMEPAGE_URL = 'https://github.com/sourabhossain/prompt-vault';

/**
 * chrome.storage.sync hard limits.
 * Source: https://developer.chrome.com/docs/extensions/reference/api/storage#property-sync
 */
export const SYNC_LIMITS = {
  QUOTA_BYTES: 102_400, // 100 KB total
  QUOTA_BYTES_PER_ITEM: 8_192, // 8 KB per item
  MAX_ITEMS: 512,
  MAX_WRITE_OPERATIONS_PER_MINUTE: 120,
  MAX_WRITE_OPERATIONS_PER_HOUR: 1_800,
} as const;

/**
 * A library that falls back to local storage moves back to sync automatically once it fits
 * comfortably again (below this share of QUOTA_BYTES), leaving headroom for growth.
 */
export const SYNC_RETURN_THRESHOLD = 0.8;

/**
 * Max stored bytes per chunk *value*, measured as Chrome measures it (the JSON of the value,
 * escapes included; see jsonStringByteLength). Kept well under QUOTA_BYTES_PER_ITEM (8192) to
 * leave headroom for the item key and the {w,i,d} JSON wrapper.
 */
export const SAFE_CHUNK_BYTES = 7_000;

/** Seeded on first run; always present so prompts have a valid category. */
export const DEFAULT_CATEGORY = { id: 'general', name: 'General' } as const;

/**
 * Hostnames that get the floating focus icon by default on a fresh install (the
 * "allowlist" mode). Roughly ordered by popularity, with one product's hosts kept together;
 * the order has no effect on matching, which is host-or-subdomain (see
 * settingsRules.hostnameMatchesEntry). Edit this single list to change the defaults, and when
 * a release changes it, extend background/allowlistUpgrade.ts so existing users follow.
 */
export const DEFAULT_FOCUS_ICON_ALLOWLIST = [
  'chatgpt.com',
  'chat.openai.com',
  'gemini.google.com',
  'claude.ai',
  'grok.com',
  'perplexity.ai',
  'copilot.com',
  'copilot.cloud.microsoft',
  'm365.cloud.microsoft',
  'chat.deepseek.com',
  'character.ai',
  'aistudio.google.com',
  'notebooklm.google.com',
  'poe.com',
  'meta.ai',
  'chat.mistral.ai',
  'chat.qwen.ai',
  'kimi.com',
  'chat.z.ai',
  'duck.ai',
  'huggingface.co',
  'arena.ai',
  't3.chat',
] as const;

export const DEFAULT_SETTINGS: Settings = {
  triggerSequence: '//',
  acceptKeys: 'enter-tab',
  expanderEnabled: true,
  contentEditableEnabled: true,
  // Legacy; kept true so the derive maps any pre-field vault to "all" (its old behavior).
  showFocusIcon: true,
  // Fresh installs default to showing the icon only on AI chat sites.
  focusIconMode: 'allowlist',
  focusIconAllowlist: [...DEFAULT_FOCUS_ICON_ALLOWLIST],
  blocklist: [],
  theme: 'auto',
  density: 'compact',
  rememberValues: true,
  backupHintDismissed: false,
  ratePromptDismissed: false,
  contextRanking: true,
  historyEnabled: true,
  historyDays: 30,
  statsEnabled: true,
  defaultSort: 'recent',
};

/** Brand green: the light theme's accent and the toolbar badge (the worker has no CSS). */
export const BRAND_ACCENT = '#00684a';
