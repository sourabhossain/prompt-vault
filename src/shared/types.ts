// Core domain and storage types. This module has no runtime imports so it can be
// pulled into any surface (background, content, popup, options) without side effects.

/** A reusable prompt. `id` is a UUID v4; timestamps are epoch milliseconds. */
export interface Prompt {
  id: string;
  title: string;
  body: string;
  /** References Category.id. Defaults to the seeded "general" category. */
  category: string;
  tags: string[];
  /** Pinned prompts sort to the top of every list. Normalized to false on read. */
  pinned: boolean;
  createdAt: number;
  updatedAt: number;
  /**
   * Epoch ms of the last time this prompt was inserted/used (NOT edited). Drives the
   * "recently used" sort. Seeded to createdAt; bumped by incrementUsage().
   */
  lastUsedAt: number;
  usageCount: number;
}

/** A user-defined grouping. The default "General" category is always present. */
export interface Category {
  id: string;
  name: string;
  createdAt: number;
}

/** User settings (Phase 5). Synced with prompt metadata. */
export interface Settings {
  /** Trigger sequence that opens the suggestion popup. Default "//". */
  triggerSequence: string;
  /** Master switch for contenteditable insertion (escape hatch if a site breaks). */
  contentEditableEnabled: boolean;
  /** Show the floating focus icon on editable fields (discoverability entry point). */
  showFocusIcon: boolean;
  /** Hostnames where the extension is disabled. */
  blocklist: string[];
  /**
   * Whether the user has dismissed the one-line "export a backup" hint in the popup.
   * Normalized to false (not dismissed) on read; shown once, never nags.
   */
  backupHintDismissed: boolean;
}

/**
 * Metadata record stored under STORAGE_KEYS.meta (in sync, or in local when the
 * quota fallback is active). `writeId` seals a multi-item write: every chunk must
 * carry the same writeId or the write is considered torn.
 */
export interface StorageMeta {
  schemaVersion: number;
  /** Monotonic counter; incremented on each successful write. */
  writeId: number;
  /** Number of chunk items (pv:chunk:0 .. pv:chunk:chunkCount-1). Always >= 1. */
  chunkCount: number;
  categories: Category[];
  settings: Settings;
  updatedAt: number;
}

/**
 * One storage chunk. `d` is a UTF-8-safe slice of the serialized Prompt[]; `w` must
 * equal the owning StorageMeta.writeId; `i` is the slice's ordinal position.
 */
export interface ChunkRecord {
  w: number;
  i: number;
  d: string;
}

/** Fully assembled vault state returned by the repository. */
export interface VaultData {
  schemaVersion: number;
  prompts: Prompt[];
  categories: Category[];
  settings: Settings;
}

/**
 * Last-known-good snapshot kept in chrome.storage.local. Used to recover when the
 * primary store is detected torn/corrupt (writeId mismatch, missing chunk, bad JSON).
 */
export interface LkgSnapshot extends VaultData {
  writeId: number;
  savedAt: number;
}
