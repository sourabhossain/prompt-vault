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
   * "recently used" sort. Seeded to createdAt. The live, per-device value is kept in the
   * local-only usage stats and merged in on read (see storage.ts), so an insertion never
   * rewrites the synced library.
   */
  lastUsedAt: number;
  usageCount: number;
  /** Soft-delete marker (epoch ms). Trashed prompts are hidden everywhere except Trash. */
  deletedAt?: number;
  /** When true the prompt is stored on this device only and never enters Chrome Sync. */
  localOnly?: boolean;
  /**
   * Optional text-expander keyword. Typing `<trigger><shortcut>` followed by a space expands
   * the prompt immediately, without choosing it from the list.
   */
  shortcut?: string;
  /** Optional project/working context (Workspace.id). Absent means "no workspace". */
  workspace?: string;
  /**
   * Optional page the text was captured from (Quick Capture, user opt-in). Stored without its
   * query string and fragment, which often carry tokens.
   */
  sourceUrl?: string;
}

/** A user-defined grouping. The default "General" category is always present. */
export interface Category {
  id: string;
  name: string;
  createdAt: number;
}

/**
 * When the floating focus icon appears:
 *  - "allowlist": only on hostnames in `focusIconAllowlist` (fresh-install default),
 *  - "all": on every site (the pre-v1.0.2 behavior for users who had it on),
 *  - "off": never.
 * The typed trigger and browse mode are unaffected by this and work on every site.
 */
export type FocusIconMode = 'allowlist' | 'all' | 'off';

/** Which keys accept the highlighted suggestion in the typed-trigger list. */
export type AcceptKeys = 'enter-tab' | 'tab';

/**
 * Color theme. "auto" follows the OS on extension pages and matches the host site's own
 * light/dark background for the in-page popup.
 */
export type ThemeMode = 'auto' | 'light' | 'dark';

/** Text size / spacing of the extension pages. */
export type Density = 'compact' | 'comfortable';

/** User settings. Synced with prompt metadata. */
export interface Settings {
  /** Trigger sequence that opens the suggestion popup. Default "//". */
  triggerSequence: string;
  /** Which keys insert the highlighted suggestion. Default "enter-tab". */
  acceptKeys: AcceptKeys;
  /** Expand `<trigger><shortcut>` + Space instantly. Default true. */
  expanderEnabled: boolean;
  /** Master switch for contenteditable insertion (escape hatch if a site breaks). */
  contentEditableEnabled: boolean;
  /**
   * Legacy on/off switch for the focus icon. Superseded by `focusIconMode`; retained
   * only as the migration source: a vault written before `focusIconMode` existed reads
   * its mode as `true`/absent -> "all", `false` -> "off" (see normalizeSettings). New
   * writes carry `focusIconMode`; this field is no longer edited by the UI.
   */
  showFocusIcon: boolean;
  /** Where the floating focus icon appears. See {@link FocusIconMode}. */
  focusIconMode: FocusIconMode;
  /** Hostnames (and their subdomains) where the icon shows in "allowlist" mode. */
  focusIconAllowlist: string[];
  /** Hostnames (and their subdomains) where the extension is disabled. */
  blocklist: string[];
  /** Color theme. Default "auto". */
  theme: ThemeMode;
  /** Extension page density. Default "compact". */
  density: Density;
  /** Remember the last values typed into a prompt's fill-in form (device-local). */
  rememberValues: boolean;
  /**
   * Whether the user has dismissed the one-line "export a backup" hint in the popup.
   * Normalized to false (not dismissed) on read; shown once, never nags.
   */
  backupHintDismissed: boolean;
  /** Whether the one-time "rate Prompt Vault" card was dismissed or acted on. */
  ratePromptDismissed: boolean;
  /** Rank the in-page list by the current site, workspace and site rules. Default true. */
  contextRanking: boolean;
  /** Keep a device-local list of recently used prompts (id + time only). Default true. */
  historyEnabled: boolean;
  /** Days a usage-history entry is kept. Default 30. */
  historyDays: number;
  /** Keep device-local usage statistics (counts, characters, time saved). Default true. */
  statsEnabled: boolean;
  /** The interface opens the library in this sort order. */
  defaultSort: 'recent' | 'most-used' | 'alphabetical' | 'created';
}

/**
 * Enterprise policy delivered through chrome.storage.managed (see public/managed_schema.json).
 * Every field is optional; absent means "not managed".
 */
export interface ManagedPolicy {
  /** Keep the whole library on the device; never write prompts to Chrome Sync. */
  disableSync?: boolean;
  /** Hostnames where Prompt Vault is always disabled, in addition to the user's blocklist. */
  forcedBlocklist?: string[];
  /** Never remember values typed into fill-in forms. */
  disableRememberValues?: boolean;
  /** Disable the {{clipboard}} variable (it inserts as empty). */
  disableClipboardVariable?: boolean;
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
  /**
   * FNV-1a hash of the joined chunk payloads. writeId is a per-library counter, so two devices
   * writing from the same base both produce writeId N+1 and Chrome Sync can mix their chunks;
   * the hash detects that mix. Optional: records written before it existed have none.
   */
  hash?: string;
  /**
   * `hash` of the record this write replaced, so a reader can tell a write made on top of the
   * version it already knows from one made without seeing it (sync clash guard). Optional:
   * older versions do not write it.
   */
  baseHash?: string;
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

/** Per-device usage record for one prompt (local only, never synced). */
export interface UsageStat {
  /** Usage count. */
  u: number;
  /** Last used, epoch ms. */
  l: number;
  /** Uses per hostname, for contextual ranking. */
  h?: Record<string, number>;
}

/** One saved earlier version of a prompt (local only). */
export interface PromptVersion {
  title: string;
  body: string;
  savedAt: number;
}

/** The lightweight row the content script receives; the full body is fetched on demand. */
export interface PromptSummary {
  id: string;
  title: string;
  /** One line of the body that describes the prompt, with fill-ins by name (see preview.ts). */
  preview: string;
  /** Where each fill-in name sits in `preview`: [start, end) indexes, for a lighter style. */
  previewVars?: Array<[number, number]>;
  pinned: boolean;
  category: string;
  shortcut?: string;
  /** Character indices in `title` matched by the query (for highlighting). */
  titleMatches?: number[];
}

/** Sync storage health, shown as a status pill and a usage meter. */
export interface SyncStatus {
  mode: 'sync' | 'local' | 'managed-local';
  /**
   * Sync mode only: the last write to Chrome Sync failed (for example it was rate limited) or
   * the synced copy was unreadable and had to be restored from this device's last good copy.
   * The UI must not claim sync is fine while this is true.
   */
  pending?: boolean;
  /** Approximate bytes the library occupies in chrome.storage.sync. */
  bytes: number;
  quota: number;
}

// Workspace extras (v1.2)
// Stored in their own chunked record (pv:x:*), separate from the prompt library, so devices
// still on an older version never read, rewrite or drop them.

/** A project or working context. Prompts, blocks and workflows may belong to one. */
export interface Workspace {
  id: string;
  name: string;
  createdAt: number;
  /** Variable profile used while this workspace is active (overrides the device default). */
  profileId?: string;
}

/** A reusable piece of text inserted into prompts with {{block:key}}. */
export interface Block {
  id: string;
  /** Reference key: lowercase letters, digits and "-" (e.g. "writing-style"). Unique. */
  key: string;
  title: string;
  body: string;
  workspace?: string;
  /** Kept on this device only (never synced or shared). */
  localOnly?: boolean;
  createdAt: number;
  updatedAt: number;
}

/** A named set of global variable values ({{profile.key}}). */
export interface VariableProfile {
  id: string;
  name: string;
  /** Synced values. Keys listed in Extras.localKeys are kept in local storage instead. */
  values: Record<string, string>;
}

export interface WorkflowStep {
  id: string;
  title: string;
  /** A library prompt used as this step's text. */
  promptId?: string;
  /** Inline text when the step is not a library prompt. */
  text?: string;
  optional?: boolean;
  notes?: string;
}

/** An ordered, user-driven sequence of prompts. Nothing runs or sends on its own. */
export interface Workflow {
  id: string;
  name: string;
  description?: string;
  workspace?: string;
  steps: WorkflowStep[];
  createdAt: number;
  updatedAt: number;
}

/** A saved library filter (a smart collection the user defined). */
export interface SavedSearch {
  id: string;
  name: string;
  query: string;
  category?: string;
  tag?: string;
  workspace?: string;
  createdAt: number;
}

/** Per-site behaviour. Only the hostname is stored, never page content or history. */
export interface SiteRule {
  host: string;
  /** Inline suggestions paused on this site (the toolbar and side panel still work). */
  paused?: boolean;
  /** A different trigger on this site (e.g. ";;" where "//" is common). */
  trigger?: string;
  /** Workspace whose prompts rank first here. */
  workspace?: string;
  /** Categories whose prompts rank first here. */
  categories?: string[];
}

export interface Extras {
  v: 1;
  workspaces: Workspace[];
  blocks: Block[];
  profiles: VariableProfile[];
  /** Global variable keys whose values never leave this device. */
  localKeys: string[];
  workflows: Workflow[];
  savedSearches: SavedSearch[];
  siteRules: SiteRule[];
  updatedAt: number;
}

/** Progress through one workflow on this device (local only). */
export interface WorkflowRun {
  workflowId: string;
  /** Index of the current step. */
  step: number;
  done: string[];
  skipped: string[];
  startedAt: number;
  updatedAt: number;
}

/** One entry of the device-local usage history (prompt id and time only). */
export interface HistoryEntry {
  id: string;
  at: number;
}
