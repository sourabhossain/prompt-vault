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

export const DEFAULT_SETTINGS: Settings = {
  triggerSequence: '//',
  contentEditableEnabled: true,
  showFocusIcon: true,
  blocklist: [],
  backupHintDismissed: false,
};
