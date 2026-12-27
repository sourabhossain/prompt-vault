import {
  DEFAULT_CATEGORY,
  DEFAULT_SETTINGS,
  MAX_DRAFT_LENGTH,
  SAFE_CHUNK_BYTES,
  SCHEMA_VERSION,
  STORAGE_KEYS,
  SYNC_LIMITS,
  SYNC_RETURN_THRESHOLD,
  TRASH_RETENTION_DAYS,
} from './constants';
import {
  contentHash,
  jsonStringByteLength,
  splitIntoChunks,
  toChunkRecords,
  utf8ByteLength,
  validateAndAssemble,
} from './chunking';
import { mergeImport, mergeVaultPrompts, type ImportMode } from './importExport';
import { sanitizeSourceUrl } from './capture';
import { categoryDisplayName } from './categoryName';
import { normalizeSettings } from './settingsRules';
import { shortcutKey } from './shortcut';
import {
  applyUsageStats,
  forgetPromptLocalData,
  pushHistoryVersion,
  readSyncRecovery,
  readUsageStats,
  recordSyncLosses,
  settleSyncRecovery,
} from './localData';
import type {
  Category,
  ChunkRecord,
  LkgSnapshot,
  ManagedPolicy,
  Prompt,
  Settings,
  StorageMeta,
  SyncStatus,
  VaultData,
} from './types';
import { uuid } from './uuid';

// The ONLY module that touches the prompt library in chrome.storage (device-local extras such as
// usage stats, history, remembered values, insights and diagnostics live in localData.ts).
// This repository owns:
//   • chunked serialization + the writeId torn-write seal,
//   • the last-known-good (LKG) recovery cache,
//   • the sync → local quota fallback AND the automatic, merge-safe return to sync,
//   • cross-context write safety: every mutation is a read-modify-write that runs under one
//     Web Lock (shared by the service worker, popup, options and side panel, which all live on
//     the extension origin) PLUS an optimistic-concurrency check on writeId, so a write from
//     another device that lands mid-mutation is re-applied instead of being overwritten.

export { sanitizeSourceUrl };

export type StorageWarning =
  | { kind: 'quota-fallback'; message: string }
  | { kind: 'sync-restored'; message: string }
  | { kind: 'recovered-from-cache'; message: string }
  | { kind: 'data-lost'; message: string };

export type StorageArea = 'sync' | 'local';

export interface ReadResult {
  data: VaultData;
  warning?: StorageWarning;
  /** writeId of the record the data came from (null for a fresh, never-written vault). */
  writeId: number | null;
  /** Which area the data was read from. */
  area: StorageArea;
  /** True when the data came from the LKG cache rather than the primary store. */
  recovered?: boolean;
}

export interface WriteResult {
  warning?: StorageWarning;
}

/** Thrown when sync is temporarily rate-limited and retries were exhausted. Nothing was lost. */
export class SyncThrottledError extends Error {
  constructor() {
    super('Chrome Sync is busy. Your change was not saved; try again in a minute.');
    this.name = 'SyncThrottledError';
  }
}

/** Internal: the primary store changed between our read and our write. */
class WriteConflictError extends Error {
  constructor() {
    super('write conflict');
    this.name = 'WriteConflictError';
  }
}

type Area = chrome.storage.StorageArea;

// Tunables (overridable in tests)

const tunables = {
  /** Re-reads of a torn sync record before falling back to LKG (sync propagates per key). */
  tornRetries: 2,
  tornRetryDelayMs: 200,
  /** Backoff schedule for MAX_WRITE_OPERATIONS_* rate-limit errors. */
  rateLimitBackoffMs: [1_000, 3_000] as number[],
  /** Optimistic-concurrency re-runs before forcing a healing write. */
  conflictRetries: 3,
};

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

const VAULT_LOCK = 'pv-vault';
let localTail: Promise<unknown> = Promise.resolve();

/**
 * Run `task` while holding the vault lock. Uses the Web Locks API (shared across every
 * extension context on the same origin); falls back to an in-context FIFO queue where the API
 * is unavailable (unit tests). Never call it re-entrantly from inside another locked task.
 */
export function withVaultLock<T>(task: () => Promise<T>): Promise<T> {
  const locks = (globalThis.navigator as Navigator | undefined)?.locks;
  if (locks && typeof locks.request === 'function') {
    return locks.request(VAULT_LOCK, task) as Promise<T>;
  }
  const result = localTail.then(task, task);
  localTail = result.then(
    () => undefined,
    () => undefined,
  );
  return result;
}

// Managed (enterprise) policy

function cleanHostList(v: unknown): string[] | undefined {
  if (!Array.isArray(v)) return undefined;
  return v.filter((h): h is string => typeof h === 'string' && h.trim() !== '');
}

/** Read the admin policy. Never throws; an unmanaged browser reads as {}. */
/** The last policy read successfully: a failed read must not switch an admin's rules off. */
let lastManagedPolicy: ManagedPolicy = {};

export async function readManagedPolicy(): Promise<ManagedPolicy> {
  const managed = (globalThis.chrome?.storage as { managed?: Area } | undefined)?.managed;
  if (!managed || typeof managed.get !== 'function') return {};
  try {
    const raw = (await managed.get(null)) as Record<string, unknown>;
    const policy: ManagedPolicy = {};
    if (typeof raw.disableSync === 'boolean') policy.disableSync = raw.disableSync;
    if (typeof raw.disableRememberValues === 'boolean') {
      policy.disableRememberValues = raw.disableRememberValues;
    }
    if (typeof raw.disableClipboardVariable === 'boolean') {
      policy.disableClipboardVariable = raw.disableClipboardVariable;
    }
    const forced = cleanHostList(raw.forcedBlocklist);
    if (forced) policy.forcedBlocklist = forced;
    lastManagedPolicy = policy;
    return policy;
  } catch {
    return { ...lastManagedPolicy };
  }
}

function chunkKey(i: number): string {
  return `${STORAGE_KEYS.chunkPrefix}${i}`;
}

function seedCategory(): Category {
  return { id: DEFAULT_CATEGORY.id, name: DEFAULT_CATEGORY.name, createdAt: Date.now() };
}

function emptyVault(): VaultData {
  return {
    schemaVersion: SCHEMA_VERSION,
    prompts: [],
    categories: [seedCategory()],
    settings: {
      ...DEFAULT_SETTINGS,
      blocklist: [],
      focusIconAllowlist: [...DEFAULT_SETTINGS.focusIconAllowlist],
    },
  };
}

/**
 * Backward-compat read normalization: prompts persisted before a field existed read as its
 * default (lastUsedAt → createdAt, pinned → false, tags → []).
 */
function normalizePrompts(prompts: Prompt[]): Prompt[] {
  return prompts.map((p) => ({
    ...p,
    tags: Array.isArray(p.tags) ? p.tags : [],
    lastUsedAt: p.lastUsedAt ?? p.createdAt,
    pinned: p.pinned ?? false,
  }));
}

function retentionCutoff(now: number): number {
  return now - TRASH_RETENTION_DAYS * 24 * 60 * 60 * 1000;
}

/** Drop trashed prompts past the retention window. Returns the ids purged. */
function purgeExpiredTrash(data: VaultData, now = Date.now()): string[] {
  const cutoff = retentionCutoff(now);
  const purged: string[] = [];
  data.prompts = data.prompts.filter((p) => {
    const expired = p.deletedAt !== undefined && p.deletedAt < cutoff;
    if (expired) purged.push(p.id);
    return !expired;
  });
  return purged;
}

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

/** chrome.storage.sync write-rate limit (MAX_WRITE_OPERATIONS_PER_MINUTE / _PER_HOUR). */
export function isRateLimitError(err: unknown): boolean {
  return /MAX_WRITE_OPERATIONS/i.test(errorMessage(err));
}

/** chrome.storage.sync size limit (QUOTA_BYTES, QUOTA_BYTES_PER_ITEM, MAX_ITEMS). */
export function isSizeQuotaError(err: unknown): boolean {
  if (isRateLimitError(err)) return false;
  const msg = errorMessage(err);
  return /QUOTA_BYTES|MAX_ITEMS|quota/i.test(msg);
}

/** Ids deleted forever while in local fallback: the stored list plus any gone since the last write. */
async function idsDeletedWhileLocal(data: VaultData): Promise<Set<string>> {
  const stored = (await chrome.storage.local.get(STORAGE_KEYS.fallbackRemoved))[
    STORAGE_KEYS.fallbackRemoved
  ];
  const ids = new Set<string>(
    Array.isArray(stored) ? stored.filter((x) => typeof x === 'string') : [],
  );
  const present = new Set(data.prompts.map((p) => p.id));
  for (const p of (await loadLkg())?.prompts ?? []) if (!present.has(p.id)) ids.add(p.id);
  return ids;
}

async function isFallbackFlagSet(): Promise<boolean> {
  const res = await chrome.storage.local.get(STORAGE_KEYS.fallbackFlag);
  return res[STORAGE_KEYS.fallbackFlag] === true;
}

async function primaryAreaName(): Promise<StorageArea> {
  const [flag, policy] = await Promise.all([isFallbackFlagSet(), readManagedPolicy()]);
  return flag || policy.disableSync === true ? 'local' : 'sync';
}

function areaOf(name: StorageArea): Area {
  return name === 'sync' ? chrome.storage.sync : chrome.storage.local;
}

async function readLocalOnlyPrompts(): Promise<Prompt[]> {
  const res = await chrome.storage.local.get(STORAGE_KEYS.localPrompts);
  const value = res[STORAGE_KEYS.localPrompts];
  return Array.isArray(value)
    ? normalizePrompts(value as Prompt[]).map((p) => ({ ...p, localOnly: true }))
    : [];
}

/**
 * Writes the device-only layer before a commit: the new set plus any prompt that is leaving it
 * but is still in the library. If the commit then fails, no prompt is missing from both the
 * synced library and the device-only layer. Returns true when a final write is still needed.
 */
async function stageLocalOnlyPrompts(data: VaultData, localOnly: Prompt[]): Promise<boolean> {
  const staying = new Set(localOnly.map((p) => p.id));
  const inLibrary = new Set(data.prompts.map((p) => p.id));
  const leaving = (await readLocalOnlyPrompts()).filter(
    (p) => !staying.has(p.id) && inLibrary.has(p.id),
  );
  await writeLocalOnlyPrompts([...localOnly, ...leaving]);
  return leaving.length > 0;
}

async function writeLocalOnlyPrompts(prompts: Prompt[]): Promise<void> {
  if (prompts.length === 0) {
    await chrome.storage.local.remove(STORAGE_KEYS.localPrompts);
  } else {
    await chrome.storage.local.set({ [STORAGE_KEYS.localPrompts]: prompts });
  }
}

// Last-known-good cache (torn-write recovery)

async function loadLkg(): Promise<LkgSnapshot | undefined> {
  const res = await chrome.storage.local.get(STORAGE_KEYS.lastKnownGood);
  return res[STORAGE_KEYS.lastKnownGood] as LkgSnapshot | undefined;
}

async function saveLkg(data: VaultData, writeId: number, hash?: string): Promise<void> {
  const snapshot: LkgSnapshot = { ...data, writeId, savedAt: Date.now() };
  try {
    await chrome.storage.local.set({
      [STORAGE_KEYS.lastKnownGood]: snapshot,
      [STORAGE_KEYS.lkgWriteId]: writeId,
      [STORAGE_KEYS.lkgHash]: hash ?? null,
    });
  } catch {
    // Best-effort: a failed LKG write must never break a real read/write.
  }
}

/**
 * Refresh the snapshot when the stored library is a newer write, or a different write with the
 * same writeId (two devices that both wrote on top of the same version). Reads only the tiny
 * index keys unless a refresh is needed.
 */
async function maybeRefreshLkg(data: VaultData, writeId: number, hash?: string): Promise<void> {
  const res = await chrome.storage.local.get([
    STORAGE_KEYS.lkgWriteId,
    STORAGE_KEYS.lkgHash,
    STORAGE_KEYS.writing,
  ]);
  let known = res[STORAGE_KEYS.lkgWriteId];
  if (typeof known !== 'number') {
    // Pre-v1.1 cache without the index key: fall back to the snapshot itself.
    known = (await loadLkg())?.writeId;
  }
  const sameWriteOtherContent =
    known === writeId && hash !== undefined && res[STORAGE_KEYS.lkgHash] !== hash;
  if (typeof known !== 'number' || known < writeId || sameWriteOtherContent) {
    await saveLkg(data, writeId, hash);
    // A newer library from sync either contains this device's changes or the guard has just
    // kept them, so they are no longer at risk. Not while this device's own write is in flight:
    // then the newer library is that write, read by another page before the LKG caught up.
    if (!ownWriteInFlight(res[STORAGE_KEYS.writing]))
      await chrome.storage.local.remove(STORAGE_KEYS.lkgDirty).catch(() => undefined);
  }
}

/**
 * Before a sync write: remember which prompts this write changes compared with the last copy
 * this device knows. Only these can be lost if another device's write wins (guardSyncClash).
 */
async function recordOwnChanges(next: readonly Prompt[]): Promise<void> {
  try {
    const [lkg, res] = await Promise.all([
      loadLkg(),
      chrome.storage.local.get(STORAGE_KEYS.lkgDirty),
    ]);
    const before = new Map((lkg?.prompts ?? []).map((p) => [p.id, p]));
    const stored = res[STORAGE_KEYS.lkgDirty];
    const dirty = new Set<string>(Array.isArray(stored) ? (stored as string[]) : []);
    const size = dirty.size;
    for (const p of next) {
      if (p.localOnly) continue;
      const q = before.get(p.id);
      if (
        !q ||
        q.updatedAt !== p.updatedAt ||
        q.deletedAt !== p.deletedAt ||
        q.title !== p.title ||
        q.body !== p.body
      )
        dirty.add(p.id);
    }
    if (dirty.size !== size)
      await chrome.storage.local.set({ [STORAGE_KEYS.lkgDirty]: [...dirty] });
  } catch {
    // Best-effort, like the LKG itself: never block a real write.
  }
}

// Sync clash guard (PV-080)
//
// Chrome Sync keeps one copy of each storage key. When two devices write before seeing each
// other's change (an edit made offline, or two edits within seconds), one device's chunks
// replace the other's, and Chrome does not document which one wins. The device whose write lost
// still has its version in the last-known-good copy, until the next read refreshes it. Just
// before that refresh, keep what would otherwise disappear:
//  - a prompt edited here more recently than the incoming copy: this device's text goes to the
//    prompt's Earlier versions (device-local), where Restore brings it back;
//  - a prompt that was active here and is missing from the incoming copy: kept on this device as
//    a device-only prompt. Never written back to sync, because another device may have made it
//    device-only on purpose, and syncing it again would undo that privacy choice.
// The incoming library is never overwritten, and the user is told what was kept.

/** Prompts in `before` (this device's last known copy) that `incoming` would lose. */
export function findSyncLosses(
  before: readonly Prompt[],
  incoming: readonly Prompt[],
): { edited: Prompt[]; missing: Prompt[] } {
  const now = new Map(incoming.map((p) => [p.id, p]));
  const edited: Prompt[] = [];
  const missing: Prompt[] = [];
  for (const p of before) {
    if (p.localOnly) continue; // never in sync, so sync cannot remove it
    const q = now.get(p.id);
    if (!q) {
      if (p.deletedAt === undefined) missing.push(p); // a purge only ever removes trashed prompts
    } else if (p.updatedAt > q.updatedAt && (p.title !== q.title || p.body !== q.body)) {
      edited.push(p);
    }
  }
  return { edited, missing };
}

/** A write by this device in the last minute that has not refreshed the LKG yet. */
const WRITE_MARK_MS = 60_000;
function ownWriteInFlight(mark: unknown): boolean {
  return typeof mark === 'number' && Date.now() - mark < WRITE_MARK_MS;
}

async function guardSyncClash(incoming: VaultData, meta: StorageMeta): Promise<void> {
  const marks = await chrome.storage.local.get([
    STORAGE_KEYS.lkgWriteId,
    STORAGE_KEYS.lkgHash,
    STORAGE_KEYS.writing,
    STORAGE_KEYS.lkgDirty,
  ]);
  // This device is between its own sync write and its LKG update: the difference is our own.
  if (ownWriteInFlight(marks[STORAGE_KEYS.writing])) return;
  const knownId = marks[STORAGE_KEYS.lkgWriteId];
  const knownHash = marks[STORAGE_KEYS.lkgHash];
  if (knownId === meta.writeId && knownHash === meta.hash) return; // the copy we already know
  // Written on top of the copy this device knows: the other device saw everything we had, so
  // whatever it changed or removed was its choice (for example making a prompt device-only).
  if (
    meta.baseHash !== undefined &&
    typeof knownId === 'number' &&
    meta.writeId === knownId + 1 &&
    meta.baseHash === knownHash
  )
    return;
  // Only prompts this device changed itself since it last saw a newer library can be lost;
  // anything else that differs was changed or removed by another device on purpose.
  const stored = marks[STORAGE_KEYS.lkgDirty];
  const dirty = new Set<string>(Array.isArray(stored) ? (stored as string[]) : []);
  if (dirty.size === 0) return;
  const lkg = await loadLkg();
  if (!lkg) return;
  const ours = lkg.prompts.filter((p) => dirty.has(p.id));
  const { edited, missing } = findSyncLosses(ours, incoming.prompts);
  if (edited.length > 0 || missing.length > 0) await recordSyncLosses(edited, missing);
}

/**
 * Write the prompts the guard kept as device-only prompts on this device (under the vault lock,
 * so it never races a write). Returns how many were added; ones that are back in the library
 * meanwhile are dropped from the list without a write.
 */
export async function applySyncRecovery(): Promise<number> {
  const { pending } = await readSyncRecovery();
  if (pending.length === 0) return 0;
  const { value } = await mutate((data) => {
    const have = new Set(data.prompts.map((p) => p.id));
    const taken = new Set(
      data.prompts.filter((p) => isActive(p) && p.shortcut).map((p) => shortcutKey(p.shortcut!)),
    );
    let added = 0;
    for (const p of pending) {
      if (have.has(p.id)) continue;
      const copy: Prompt = { ...p, tags: [...p.tags], localOnly: true };
      if (copy.shortcut && taken.has(shortcutKey(copy.shortcut))) delete copy.shortcut;
      if (!data.categories.some((c) => c.id === copy.category)) copy.category = DEFAULT_CATEGORY.id;
      data.prompts.push(copy);
      added++;
    }
    return { value: added, write: added > 0 };
  });
  await settleSyncRecovery(
    pending.map((p) => p.id),
    value,
  );
  return value;
}

function stripLkg(lkg: LkgSnapshot): VaultData {
  return {
    schemaVersion: lkg.schemaVersion,
    prompts: normalizePrompts(lkg.prompts),
    categories: lkg.categories,
    settings: normalizeSettings(lkg.settings),
  };
}

type AreaRead =
  { ok: true; meta: StorageMeta; serialized: string } | { ok: false; reason: 'no-meta' | 'torn' };

async function readFromArea(area: Area): Promise<AreaRead> {
  const metaRes = await area.get(STORAGE_KEYS.meta);
  const meta = metaRes[STORAGE_KEYS.meta] as StorageMeta | undefined;
  if (!meta) return { ok: false, reason: 'no-meta' };

  const keys = Array.from({ length: meta.chunkCount }, (_v, i) => chunkKey(i));
  const chunkRes = keys.length > 0 ? await area.get(keys) : {};
  const chunks = keys.map((k) => chunkRes[k] as ChunkRecord | undefined);

  const assembled = validateAndAssemble(chunks, meta.writeId, meta.chunkCount);
  if (!assembled.ok) return { ok: false, reason: 'torn' };
  // Chunks from two devices' writes that share a writeId: same count and ids, mixed content.
  if (meta.hash !== undefined && contentHash(assembled.serialized) !== meta.hash)
    return { ok: false, reason: 'torn' };
  return { ok: true, meta, serialized: assembled.serialized };
}

/** Merge the device-local layers (local-only prompts, usage stats) over the synced library. */
async function withLocalLayers(data: VaultData): Promise<VaultData> {
  const [localOnly, stats] = await Promise.all([readLocalOnlyPrompts(), readUsageStats()]);
  // Device-only wins an id collision: a stale synced copy (left in sync while sync was off,
  // or edited on another device) must not shadow the prompt the user made device-only.
  const localIds = new Set(localOnly.map((p) => p.id));
  const synced = data.prompts.filter((p) => !p.localOnly && !localIds.has(p.id));
  const prompts = [...synced, ...localOnly];
  return { ...data, prompts: applyUsageStats(prompts, stats) };
}

async function recoverFromLkg(area: StorageArea): Promise<ReadResult> {
  const lkg = await loadLkg();
  if (lkg) {
    return {
      data: await withLocalLayers(stripLkg(lkg)),
      writeId: lkg.writeId,
      area,
      recovered: true,
      warning: {
        kind: 'recovered-from-cache',
        message:
          'A sync write was interrupted; your prompts were restored from the last saved local copy.',
      },
    };
  }
  return {
    data: emptyVault(),
    writeId: null,
    area,
    recovered: true,
    warning: {
      kind: 'data-lost',
      message:
        'Stored prompt data was inconsistent and no local backup was available; starting fresh.',
    },
  };
}

/**
 * Read the whole library (synced + local-only prompts, with this device's usage stats merged
 * in). Trashed prompts are included; callers filter with `isActive`.
 */
export async function readVault(): Promise<ReadResult> {
  const areaName = await primaryAreaName();
  const area = areaOf(areaName);

  let primary = await readFromArea(area);
  // chrome.storage.sync propagates each key independently, so another device's meta can land
  // before its chunks. Give propagation a moment before declaring the record torn.
  for (
    let i = 0;
    !primary.ok && primary.reason === 'torn' && areaName === 'sync' && i < tunables.tornRetries;
    i++
  ) {
    await sleep(tunables.tornRetryDelayMs);
    primary = await readFromArea(area);
  }

  if (primary.ok) {
    let prompts: Prompt[];
    try {
      prompts = normalizePrompts(JSON.parse(primary.serialized) as Prompt[]);
    } catch {
      return recoverFromLkg(areaName);
    }
    const base: VaultData = {
      schemaVersion: primary.meta.schemaVersion,
      prompts,
      categories: primary.meta.categories,
      settings: normalizeSettings(primary.meta.settings),
    };
    const data = await withLocalLayers(base);
    if (areaName === 'sync') await guardSyncClash(data, primary.meta);
    await maybeRefreshLkg(data, primary.meta.writeId, primary.meta.hash);
    return { data, writeId: primary.meta.writeId, area: areaName };
  }

  if (primary.reason === 'no-meta') {
    // Under the managed "keep data on this device" policy the library starts out in sync:
    // read that copy once, so the first local write carries it over.
    if (areaName === 'local' && (await readManagedPolicy()).disableSync === true) {
      const synced = await readFromArea(chrome.storage.sync);
      if (synced.ok) {
        try {
          const base: VaultData = {
            schemaVersion: synced.meta.schemaVersion,
            prompts: normalizePrompts(JSON.parse(synced.serialized) as Prompt[]),
            categories: synced.meta.categories,
            settings: normalizeSettings(synced.meta.settings),
          };
          return { data: await withLocalLayers(base), writeId: null, area: areaName };
        } catch {
          // Unreadable: fall through to the local snapshot.
        }
      }
    }
    // Nothing in the primary area. Prefer a local snapshot (e.g. sync was cleared on this
    // device) before falling back to a fresh, seeded vault.
    const lkg = await loadLkg();
    if (lkg) {
      return {
        data: await withLocalLayers(stripLkg(lkg)),
        writeId: null,
        area: areaName,
        recovered: true,
        warning: {
          kind: 'recovered-from-cache',
          message: 'Synced prompts were unavailable; restored from the local cache.',
        },
      };
    }
    return { data: await withLocalLayers(emptyVault()), writeId: null, area: areaName };
  }

  // Torn write detected by the writeId consistency check.
  return recoverFromLkg(areaName);
}

interface CommitOptions {
  /** Abort with WriteConflictError if the target area's writeId is no longer this. */
  expected?: { writeId: number | null; area: StorageArea };
}

/**
 * Commit vault data to a storage area. Order matters for crash safety:
 *  1. write all chunks stamped with the NEW writeId,
 *  2. commit meta LAST (its writeId is the seal: until it matches the chunks a
 *     reader treats the write as torn and recovers from the LKG cache),
 *  3. delete any stale chunks left over from a previously longer write.
 * Returns the writeId and content hash used, so the caller can refresh the LKG snapshot.
 */
async function commitToArea(
  areaName: StorageArea,
  data: VaultData,
  slices: string[],
  options: CommitOptions = {},
): Promise<{ writeId: number; hash: string }> {
  const area = areaOf(areaName);
  const prevMetaRes = await area.get(STORAGE_KEYS.meta);
  const prevMeta = prevMetaRes[STORAGE_KEYS.meta] as StorageMeta | undefined;
  const prevWriteId = prevMeta?.writeId ?? null;
  if (
    options.expected &&
    options.expected.area === areaName &&
    options.expected.writeId !== prevWriteId
  ) {
    throw new WriteConflictError();
  }
  const writeId = (prevWriteId ?? 0) + 1;
  const prevChunkCount = prevMeta?.chunkCount ?? 0;

  const records = toChunkRecords(slices, writeId);
  const chunkObj: Record<string, ChunkRecord> = {};
  for (const rec of records) chunkObj[chunkKey(rec.i)] = rec;

  const meta: StorageMeta = {
    schemaVersion: data.schemaVersion,
    writeId,
    chunkCount: records.length,
    hash: contentHash(slices.join('')),
    ...(prevMeta?.hash ? { baseHash: prevMeta.hash } : {}),
    categories: data.categories,
    settings: data.settings,
    updatedAt: Date.now(),
  };

  // Categories and settings ride in the single meta item. If it cannot fit in one sync item,
  // fail before any chunk is written: writing chunks first and then failing on the meta would
  // leave sync torn (chunks at the new writeId, meta at the old one) for every other device.
  if (areaName === 'sync') {
    const metaJson = JSON.stringify(meta).replace(/</g, '\\u003C');
    if (STORAGE_KEYS.meta.length + utf8ByteLength(metaJson) > SYNC_LIMITS.QUOTA_BYTES_PER_ITEM)
      throw new Error(`QUOTA_BYTES_PER_ITEM quota exceeded (${STORAGE_KEYS.meta})`);
  }

  await setWithBackoff(area, areaName, chunkObj);
  await setWithBackoff(area, areaName, { [STORAGE_KEYS.meta]: meta });

  if (prevChunkCount > records.length) {
    const stale = Array.from({ length: prevChunkCount - records.length }, (_v, k) =>
      chunkKey(records.length + k),
    );
    try {
      await area.remove(stale);
    } catch {
      // Harmless: stale chunks beyond chunkCount are never read.
    }
  }

  return { writeId, hash: meta.hash! };
}

/** area.set with a short backoff on sync rate-limit errors. */
async function setWithBackoff(
  area: Area,
  areaName: StorageArea,
  items: Record<string, unknown>,
): Promise<void> {
  const schedule = areaName === 'sync' ? tunables.rateLimitBackoffMs : [];
  for (let attempt = 0; ; attempt++) {
    try {
      await area.set(items);
      return;
    } catch (err) {
      if (!isRateLimitError(err)) throw err;
      const delay = schedule[attempt];
      if (delay === undefined) throw new SyncThrottledError();
      await sleep(delay);
    }
  }
}

function serializeSynced(data: VaultData): {
  synced: Prompt[];
  localOnly: Prompt[];
  slices: string[];
  bytes: number;
} {
  const synced = data.prompts.filter((p) => !p.localOnly).map(({ localOnly: _l, ...p }) => p);
  const localOnly = data.prompts.filter((p) => p.localOnly);
  const serialized = JSON.stringify(synced);
  const slices = splitIntoChunks(serialized, SAFE_CHUNK_BYTES);
  // Approximate sync footprint: chunk payloads + per-item JSON wrappers + meta.
  const metaBytes = utf8ByteLength(
    JSON.stringify({ categories: data.categories, settings: data.settings }),
  );
  const bytes = jsonStringByteLength(serialized) + slices.length * 48 + metaBytes + 128;
  return { synced, localOnly, slices, bytes };
}

async function clearSyncError(): Promise<void> {
  const res = await chrome.storage.local.get(STORAGE_KEYS.syncError);
  if (res[STORAGE_KEYS.syncError] !== undefined)
    await chrome.storage.local.remove(STORAGE_KEYS.syncError);
}

/** Remove the library records from the local area (after moving back to sync). */
async function clearLocalPrimary(): Promise<void> {
  const res = await chrome.storage.local.get(STORAGE_KEYS.meta);
  const meta = res[STORAGE_KEYS.meta] as StorageMeta | undefined;
  const keys = [
    STORAGE_KEYS.meta,
    ...Array.from({ length: meta?.chunkCount ?? 0 }, (_v, i) => chunkKey(i)),
  ];
  await chrome.storage.local.remove(keys);
}

/**
 * Persist the library. Not locked: callers hold the vault lock (see mutate / writeVault).
 */
async function commitVault(data: VaultData, options: CommitOptions = {}): Promise<WriteResult> {
  const purged = purgeExpiredTrash(data);
  if (purged.length > 0) await forgetPromptLocalData(purged);

  const [flag, policy] = await Promise.all([isFallbackFlagSet(), readManagedPolicy()]);
  const { localOnly, slices, bytes } = serializeSynced(data);
  const managedLocal = policy.disableSync === true;
  const fitsForReturn = bytes < SYNC_LIMITS.QUOTA_BYTES * SYNC_RETURN_THRESHOLD;
  const trySync = !managedLocal && (!flag || fitsForReturn);

  let warning: StorageWarning | undefined;
  const deletedWhileLocal = flag ? await idsDeletedWhileLocal(data) : new Set<string>();

  if (trySync) {
    try {
      let toWrite = data;
      let syncSlices = slices;
      if (flag) {
        // Returning from local fallback: another device may have kept writing to sync in the
        // meantime. Merge (per-prompt last-writer-wins) instead of overwriting it, without
        // reviving prompts deleted forever here and keeping categories added elsewhere.
        const remote = await readFromArea(chrome.storage.sync);
        if (remote.ok) {
          try {
            const remotePrompts = normalizePrompts(JSON.parse(remote.serialized) as Prompt[]);
            const localCategoryIds = new Set(data.categories.map((c) => c.id));
            toWrite = {
              ...data,
              prompts: mergeVaultPrompts(data.prompts, remotePrompts, deletedWhileLocal),
              categories: [
                ...data.categories,
                ...remote.meta.categories.filter((c) => !localCategoryIds.has(c.id)),
              ],
            };
            syncSlices = serializeSynced(toWrite).slices;
          } catch {
            // Unreadable remote: local is authoritative.
          }
        }
      }
      let written: { writeId: number; hash: string };
      const restage = await stageLocalOnlyPrompts(data, localOnly);
      // Marks this device's own write until the LKG matches it (see guardSyncClash).
      await chrome.storage.local.set({ [STORAGE_KEYS.writing]: Date.now() });
      await recordOwnChanges(toWrite.prompts);
      try {
        written = await commitToArea('sync', toWrite, syncSlices, flag ? {} : options);
      } catch (err) {
        await chrome.storage.local.remove(STORAGE_KEYS.writing);
        // Remembered so the status shows "Sync pending" instead of claiming all is well.
        if (!(err instanceof WriteConflictError) && !isSizeQuotaError(err))
          await chrome.storage.local.set({ [STORAGE_KEYS.syncError]: Date.now() });
        throw err;
      }
      await clearSyncError();
      if (restage) await writeLocalOnlyPrompts(localOnly);
      if (flag) {
        await chrome.storage.local.remove([
          STORAGE_KEYS.fallbackFlag,
          STORAGE_KEYS.fallbackRemoved,
        ]);
        await clearLocalPrimary();
        warning = {
          kind: 'sync-restored',
          message: 'Your library fits in Chrome Sync again and is syncing across your devices.',
        };
      }
      await saveLkg(toWrite, written.writeId, written.hash);
      await chrome.storage.local.remove(STORAGE_KEYS.writing);
      if (toWrite !== data) {
        data.prompts = toWrite.prompts;
        data.categories = toWrite.categories;
      }
      return warning ? { warning } : {};
    } catch (err) {
      if (err instanceof WriteConflictError || err instanceof SyncThrottledError) throw err;
      if (!isSizeQuotaError(err)) throw err;
      if (flag) {
        // Still too big to return; stay local quietly.
      } else {
        warning = {
          kind: 'quota-fallback',
          message:
            'Your prompt library exceeded the sync storage limit and is now stored locally on this device only.',
        };
      }
    }
  }

  if (deletedWhileLocal.size > 0) {
    await chrome.storage.local.set({ [STORAGE_KEYS.fallbackRemoved]: [...deletedWhileLocal] });
  }
  const restage = await stageLocalOnlyPrompts(data, localOnly);
  const written = await commitToArea('local', data, slices, options);
  if (restage) await writeLocalOnlyPrompts(localOnly);
  if (!managedLocal && !flag) {
    await chrome.storage.local.set({ [STORAGE_KEYS.fallbackFlag]: true });
  }
  await saveLkg(data, written.writeId, written.hash);
  if (managedLocal) await removeSyncedLibrary();
  return warning ? { warning } : {};
}

/**
 * Under the managed "keep data on this device" policy, removes the library left in Chrome Sync
 * from before the policy. Called only after the library was saved locally; a failure is retried
 * on the next write.
 */
async function removeSyncedLibrary(): Promise<void> {
  try {
    const keys = Object.keys(await chrome.storage.sync.get(null)).filter(
      (k) => k === STORAGE_KEYS.meta || k.startsWith(STORAGE_KEYS.chunkPrefix),
    );
    if (keys.length > 0) await chrome.storage.sync.remove(keys);
  } catch {
    // Retried on the next write.
  }
}

/** Locked, unconditional write of a whole vault (migrations, tests, healing). */
export async function writeVault(data: VaultData): Promise<WriteResult> {
  return withVaultLock(() => commitVault(data));
}

/**
 * The single mutation path: read → apply → write under the vault lock, with optimistic
 * concurrency. If another device's write lands between our read and write, the mutation is
 * re-applied to the fresh data (up to conflictRetries), then forced to heal a torn record.
 * `apply` returns `{ value, write: false }` to skip the write (e.g. "not found"). It also gets
 * the whole read, for a change that must know where the data came from.
 */
async function mutate<T>(
  apply: (
    data: VaultData,
    read: ReadResult,
  ) => { value: T; write?: boolean } | Promise<{ value: T; write?: boolean }>,
): Promise<{ value: T; warning?: StorageWarning }> {
  return withVaultLock(async () => {
    for (let attempt = 0; ; attempt++) {
      const read = await readVault();
      const outcome = await apply(read.data, read);
      if (outcome.write === false) return { value: outcome.value };
      const force = attempt >= tunables.conflictRetries;
      try {
        const { warning } = await commitVault(
          read.data,
          force ? {} : { expected: { writeId: read.writeId, area: read.area } },
        );
        return warning ? { value: outcome.value, warning } : { value: outcome.value };
      } catch (err) {
        if (err instanceof WriteConflictError && !force) {
          await sleep(100 * (attempt + 1));
          continue;
        }
        throw err;
      }
    }
  });
}

export async function getMeta(): Promise<StorageMeta | undefined> {
  const res = await areaOf(await primaryAreaName()).get(STORAGE_KEYS.meta);
  return res[STORAGE_KEYS.meta] as StorageMeta | undefined;
}

/** Status pill + usage meter data. */
export async function getSyncStatus(): Promise<SyncStatus> {
  const [flag, policy, read, err] = await Promise.all([
    isFallbackFlagSet(),
    readManagedPolicy(),
    readVault(),
    chrome.storage.local.get(STORAGE_KEYS.syncError),
  ]);
  const { bytes } = serializeSynced(read.data);
  const mode: SyncStatus['mode'] = policy.disableSync ? 'managed-local' : flag ? 'local' : 'sync';
  const pending =
    mode === 'sync' && (read.recovered === true || err[STORAGE_KEYS.syncError] !== undefined);
  return pending
    ? { mode, bytes, quota: SYNC_LIMITS.QUOTA_BYTES, pending }
    : { mode, bytes, quota: SYNC_LIMITS.QUOTA_BYTES };
}

/** "Try sync again": rewrite the library, letting commitVault attempt the return to sync. */
export async function retrySync(): Promise<{ status: SyncStatus; warning?: StorageWarning }> {
  const { warning } = await withVaultLock(async () => {
    const read = await readVault();
    return commitVault(read.data);
  });
  const status = await getSyncStatus();
  return warning ? { status, warning } : { status };
}

/** Run one-time schema migrations under the lock (see background/migrations.ts). */
export async function withVaultData(
  task: (read: ReadResult) => Promise<VaultData | null>,
): Promise<WriteResult> {
  return withVaultLock(async () => {
    const read = await readVault();
    const next = await task(read);
    return next ? commitVault(next) : {};
  });
}

// Pending draft (context-menu "save selection", stored in local, never synced)

export interface PendingDraft {
  title: string;
  body: string;
  truncated: boolean;
}

/** Save a captured selection (or a title from browse "Create …") as a pending draft. */
export async function saveDraft(
  input: string | { title?: string; body?: string },
): Promise<{ truncated: boolean }> {
  const raw = typeof input === 'string' ? { body: input } : input;
  const body = raw.body ?? '';
  const truncated = body.length > MAX_DRAFT_LENGTH;
  const value = {
    title: (raw.title ?? '').slice(0, 200),
    body: truncated ? body.slice(0, MAX_DRAFT_LENGTH) : body,
    truncated,
  };
  await chrome.storage.local.set({ [STORAGE_KEYS.draft]: value });
  return { truncated };
}

export async function readDraft(): Promise<PendingDraft | null> {
  const res = await chrome.storage.local.get(STORAGE_KEYS.draft);
  const value = res[STORAGE_KEYS.draft] as unknown;
  if (typeof value === 'string') return { title: '', body: value, truncated: false }; // pre-v1.1
  if (value && typeof value === 'object') {
    const v = value as Partial<PendingDraft>;
    return {
      title: typeof v.title === 'string' ? v.title : '',
      body: typeof v.body === 'string' ? v.body : '',
      truncated: v.truncated === true,
    };
  }
  return null;
}

export async function clearDraft(): Promise<void> {
  await chrome.storage.local.remove(STORAGE_KEYS.draft);
}

export interface CreatePromptInput {
  title: string;
  body: string;
  category?: string;
  tags?: string[];
  localOnly?: boolean;
  shortcut?: string;
  pinned?: boolean;
  workspace?: string;
  /** Page the text was captured from; reduced to origin + path before it is stored. */
  sourceUrl?: string;
}

export type UpdatePromptPatch = Partial<
  Pick<Prompt, 'title' | 'body' | 'category' | 'tags' | 'localOnly' | 'shortcut' | 'workspace'>
>;

/** Not in the trash. */
export function isActive(p: Prompt): boolean {
  return p.deletedAt === undefined;
}

/**
 * In the trash but past the retention window: no longer listed or restorable, even before a
 * write (or the startup purge) removes it from storage.
 */
export function isExpiredTrash(p: Prompt, now = Date.now()): boolean {
  return p.deletedAt !== undefined && p.deletedAt < retentionCutoff(now);
}

/** Trash that can still be restored. */
export function isRestorable(p: Prompt, now = Date.now()): boolean {
  return p.deletedAt !== undefined && !isExpiredTrash(p, now);
}

/**
 * Remove trash past the retention window now (service worker startup), so "deleted after
 * 30 days" holds even when nothing else is written. Writes only when something expired.
 */
export async function purgeExpiredTrashNow(now = Date.now()): Promise<number> {
  const { value } = await mutate((data) => {
    const n = data.prompts.filter((p) => isExpiredTrash(p, now)).length;
    return n > 0 ? { value: n } : { value: 0, write: false };
  });
  return value;
}

function cleanShortcut(s: string | undefined): string | undefined {
  const v = (s ?? '').trim().replace(/\s+/g, '');
  return v === '' ? undefined : v.slice(0, 32);
}

/** Active (non-trashed) prompts. */
export async function listPrompts(): Promise<Prompt[]> {
  return (await readVault()).data.prompts.filter(isActive);
}

export async function listTrash(): Promise<Prompt[]> {
  return (await readVault()).data.prompts
    .filter((p) => isRestorable(p))
    .sort((a, b) => (b.deletedAt ?? 0) - (a.deletedAt ?? 0));
}

export async function listCategories(): Promise<Category[]> {
  return (await readVault()).data.categories;
}

/**
 * What the user can change about a prompt, as one comparable string. Undo compares the state an
 * action left with the state now: a different fingerprint means someone edited the prompt since,
 * so Undo leaves it alone. Usage (count, last used) is deliberately excluded: inserting a prompt
 * is not an edit.
 */
export function promptFingerprint(p: Prompt): string {
  return JSON.stringify([
    p.title,
    p.body,
    p.category,
    p.tags,
    !!p.pinned,
    p.shortcut ?? '',
    p.workspace ?? '',
    !!p.localOnly,
    p.deletedAt ?? 0,
    p.sourceUrl ?? '',
  ]);
}

export async function createPrompt(
  input: CreatePromptInput,
): Promise<{ prompt: Prompt; fingerprint: string; warning?: StorageWarning }> {
  const now = Date.now();
  const prompt: Prompt = {
    id: uuid(),
    title: input.title,
    body: input.body,
    category: input.category ?? DEFAULT_CATEGORY.id,
    tags: input.tags ?? [],
    pinned: false,
    createdAt: now,
    updatedAt: now,
    lastUsedAt: now,
    usageCount: 0,
  };
  if (input.localOnly) prompt.localOnly = true;
  if (input.pinned) prompt.pinned = true;
  const shortcut = cleanShortcut(input.shortcut);
  if (shortcut) prompt.shortcut = shortcut;
  if (input.workspace) prompt.workspace = input.workspace.slice(0, 128);
  const source = sanitizeSourceUrl(input.sourceUrl);
  if (source) prompt.sourceUrl = source;
  const { warning } = await mutate((data) => {
    data.prompts.push(prompt);
    return { value: undefined };
  });
  const fingerprint = promptFingerprint(prompt);
  return warning ? { prompt, fingerprint, warning } : { prompt, fingerprint };
}

export async function updatePrompt(
  id: string,
  patch: UpdatePromptPatch,
): Promise<{ prompt: Prompt | null; warning?: StorageWarning }> {
  let previous: Prompt | null = null;
  const { value, warning } = await mutate((data) => {
    const idx = data.prompts.findIndex((p) => p.id === id && isActive(p));
    if (idx === -1) return { value: null, write: false };
    const existing = data.prompts[idx]!;
    previous = existing;
    const updated: Prompt = {
      ...existing,
      ...patch,
      tags: patch.tags ?? existing.tags,
      updatedAt: Date.now(),
    };
    if ('shortcut' in patch) {
      const s = cleanShortcut(patch.shortcut);
      if (s) updated.shortcut = s;
      else delete updated.shortcut;
    }
    if ('localOnly' in patch && !patch.localOnly) delete updated.localOnly;
    if ('workspace' in patch && !patch.workspace) delete updated.workspace;
    data.prompts[idx] = updated;
    return { value: updated };
  });
  const prev = previous as Prompt | null;
  if (value && prev && (prev.title !== value.title || prev.body !== value.body)) {
    await pushHistoryVersion(id, { title: prev.title, body: prev.body, savedAt: prev.updatedAt });
  }
  return warning ? { prompt: value, warning } : { prompt: value };
}

/** Move a prompt to the Trash (restorable for TRASH_RETENTION_DAYS). */
export async function deletePrompt(
  id: string,
): Promise<{ deleted: boolean; warning?: StorageWarning }> {
  const { value, warning } = await mutate((data) => {
    const prompt = data.prompts.find((p) => p.id === id && isActive(p));
    if (!prompt) return { value: false, write: false };
    prompt.deletedAt = Date.now();
    return { value: true };
  });
  return warning ? { deleted: value, warning } : { deleted: value };
}

/** Restore a trashed prompt. */
export async function restorePrompt(
  id: string,
): Promise<{ restored: boolean; shortcutDropped?: string; warning?: StorageWarning }> {
  const { value, warning } = await mutate((data) => {
    const prompt = data.prompts.find((p) => p.id === id && isRestorable(p));
    if (!prompt) return { value: { restored: false }, write: false };
    delete prompt.deletedAt;
    // Another active prompt may have taken this shortcut while it was in the Trash; two prompts
    // with one shortcut would silently shadow each other, so the restored one gives it up and
    // the caller tells the user which shortcut it lost.
    let shortcutDropped: string | undefined;
    const key = prompt.shortcut ? shortcutKey(prompt.shortcut) : '';
    if (
      key &&
      data.prompts.some(
        (p) => p !== prompt && isActive(p) && !!p.shortcut && shortcutKey(p.shortcut) === key,
      )
    ) {
      shortcutDropped = prompt.shortcut;
      delete prompt.shortcut;
    }
    if (!data.categories.some((c) => c.id === prompt.category))
      prompt.category = DEFAULT_CATEGORY.id;
    return { value: shortcutDropped ? { restored: true, shortcutDropped } : { restored: true } };
  });
  return warning ? { ...value, warning } : value;
}

/** Permanently delete one prompt (from anywhere) and its device-local data. */
export async function purgePrompt(
  id: string,
): Promise<{ purged: boolean; warning?: StorageWarning }> {
  const { value, warning } = await mutate((data) => {
    const before = data.prompts.length;
    data.prompts = data.prompts.filter((p) => p.id !== id);
    return { value: data.prompts.length !== before, write: data.prompts.length !== before };
  });
  if (value) await forgetPromptLocalData([id]);
  return warning ? { purged: value, warning } : { purged: value };
}

/** Permanently delete everything in the Trash. */
export async function emptyTrash(): Promise<{ purged: number; warning?: StorageWarning }> {
  const ids: string[] = [];
  const { warning } = await mutate((data) => {
    data.prompts = data.prompts.filter((p) => {
      if (isActive(p)) return true;
      ids.push(p.id);
      return false;
    });
    return { value: undefined, write: ids.length > 0 };
  });
  if (ids.length > 0) await forgetPromptLocalData(ids);
  return warning ? { purged: ids.length, warning } : { purged: ids.length };
}

export async function duplicatePrompt(
  id: string,
  /** Title for the copy, in the interface language (pages pass t('duplicateTitle', title)). */
  copyTitle: (title: string) => string = (title) => `${title} (copy)`,
): Promise<{ prompt: Prompt | null; warning?: StorageWarning }> {
  const { value, warning } = await mutate((data) => {
    const original = data.prompts.find((p) => p.id === id && isActive(p));
    if (!original) return { value: null, write: false };
    const now = Date.now();
    const copy: Prompt = {
      ...original,
      id: uuid(),
      title: copyTitle(original.title),
      tags: [...original.tags],
      pinned: false,
      createdAt: now,
      updatedAt: now,
      lastUsedAt: now,
      usageCount: 0,
    };
    delete copy.shortcut; // shortcuts must stay unique
    data.prompts.push(copy);
    return { value: copy };
  });
  return warning ? { prompt: value, warning } : { prompt: value };
}

/** Set a prompt's pinned state. */
export async function setPinned(
  id: string,
  pinned: boolean,
): Promise<{ prompt: Prompt | null; warning?: StorageWarning }> {
  const { value, warning } = await mutate((data) => {
    const prompt = data.prompts.find((p) => p.id === id);
    if (!prompt) return { value: null, write: false };
    if (prompt.pinned === pinned) return { value: prompt, write: false };
    prompt.pinned = pinned;
    prompt.updatedAt = Date.now();
    return { value: prompt };
  });
  return warning ? { prompt: value, warning } : { prompt: value };
}

/**
 * Another category already called `name`, as stored or as shown: the built-in "General" is
 * shown as "সাধারণ" in Bangla, and a second "সাধারণ" would be indistinguishable in every picker.
 */
function categoryNamed(
  categories: readonly Category[],
  name: string,
  exceptId?: string,
): Category | undefined {
  const key = name.trim().toLowerCase();
  return categories.find(
    (c) =>
      c.id !== exceptId &&
      (c.name.toLowerCase() === key || categoryDisplayName(c).toLowerCase() === key),
  );
}

/** Creates a category, or returns the existing one if the name already exists (case-insensitive). */
export async function createCategory(
  name: string,
): Promise<{ category: Category; warning?: StorageWarning }> {
  const trimmed = name.trim();
  const { value, warning } = await mutate((data) => {
    const existing = categoryNamed(data.categories, trimmed);
    if (existing) return { value: existing, write: false };
    const category: Category = { id: uuid(), name: trimmed, createdAt: Date.now() };
    data.categories.push(category);
    return { value: category };
  });
  return warning ? { category: value, warning } : { category: value };
}

export async function renameCategory(
  id: string,
  name: string,
): Promise<{ category: Category | null; duplicate?: boolean; warning?: StorageWarning }> {
  const trimmed = name.trim();
  let duplicate = false;
  const { value, warning } = await mutate((data) => {
    const category = data.categories.find((c) => c.id === id);
    if (!category || !trimmed) return { value: null, write: false };
    // Two categories with one name would be indistinguishable in every picker.
    if (categoryNamed(data.categories, trimmed, id)) {
      duplicate = true;
      return { value: null, write: false };
    }
    category.name = trimmed;
    return { value: category };
  });
  const res = duplicate ? { category: value, duplicate } : { category: value };
  return warning ? { ...res, warning } : res;
}

/**
 * Delete a category and reassign its prompts (including trashed ones) to the default
 * "General" category. Returns the number of prompts reassigned. General cannot be deleted.
 */
export async function deleteCategory(
  id: string,
): Promise<{ deleted: boolean; reassigned: number; warning?: StorageWarning }> {
  if (id === DEFAULT_CATEGORY.id) return { deleted: false, reassigned: 0 };
  const { value, warning } = await mutate((data) => {
    const idx = data.categories.findIndex((c) => c.id === id);
    if (idx === -1) return { value: { deleted: false, reassigned: 0 }, write: false };
    const now = Date.now();
    let reassigned = 0;
    for (const prompt of data.prompts) {
      if (prompt.category === id) {
        prompt.category = DEFAULT_CATEGORY.id;
        prompt.updatedAt = now;
        reassigned += 1;
      }
    }
    data.categories.splice(idx, 1);
    return { value: { deleted: true, reassigned } };
  });
  return warning ? { ...value, warning } : value;
}

export async function updateSettings(
  patch: Partial<Settings>,
): Promise<{ settings: Settings; warning?: StorageWarning }> {
  const { value, warning } = await mutate((data) => {
    data.settings = { ...data.settings, ...patch };
    return { value: data.settings };
  });
  return warning ? { settings: value, warning } : { settings: value };
}

/**
 * An automatic settings change (no user action behind it): `change` sees the settings as they
 * are under the vault lock and returns a patch, or null to write nothing, so a vault that needs
 * no change is not rewritten and re-synced. Nothing is written either when there is no stored
 * record yet or the data came from the local backup copy (a torn or cleared sync record, often
 * another device's write still arriving): a background write must neither create the record
 * nor overwrite that write. `change` may run more than once (a write conflict re-reads), so
 * keep it pure. Resolves true when a patch was written.
 */
export async function reviseSettings(
  change: (settings: Settings) => Partial<Settings> | null,
): Promise<boolean> {
  const { value } = await mutate((data, read) => {
    if (read.writeId === null || read.recovered === true) return { value: false, write: false };
    const patch = change(data.settings);
    if (!patch) return { value: false, write: false };
    data.settings = { ...data.settings, ...patch };
    return { value: true };
  });
  return value;
}

/**
 * Import prompts/categories in a SINGLE atomic write. Settings are never changed by import.
 *  - "merge"   (default): add new ids; never touch existing prompts.
 *  - "update":  also overwrite existing prompts when the incoming copy is newer.
 *  - "replace": move every current prompt to the Trash (restorable), then import.
 */
export async function importData(
  incoming: { prompts: Prompt[]; categories: Category[]; recordsWorkspaces?: boolean },
  mode: ImportMode = 'merge',
): Promise<{
  imported: number;
  updated: number;
  skipped: number;
  trashed: number;
  warning?: StorageWarning;
}> {
  const { value, warning } = await mutate((data) => {
    const merged = mergeImport(data, incoming, mode, Date.now());
    data.prompts = merged.prompts;
    data.categories = merged.categories;
    return {
      value: {
        imported: merged.imported,
        updated: merged.updated,
        skipped: merged.skipped,
        trashed: merged.trashed,
      },
      write: merged.imported + merged.updated + merged.trashed > 0 || merged.categoriesAdded > 0,
    };
  });
  return warning ? { ...value, warning } : value;
}

// Bulk actions (one atomic write; the caller keeps the returned snapshot for Undo)

export type BulkOp =
  | { kind: 'trash' }
  | { kind: 'restore' }
  | { kind: 'pin'; pinned: boolean }
  | { kind: 'category'; category: string }
  | { kind: 'workspace'; workspace: string | null }
  | { kind: 'add-tag'; tag: string }
  | { kind: 'remove-tag'; tag: string }
  | { kind: 'device-only'; localOnly: boolean };

export interface BulkResult {
  /** Prompts the operation changed. */
  changed: number;
  /** Selected prompts it did not apply to (already in that state, or gone). */
  skipped: number;
  /** The changed prompts exactly as they were before, for Undo. */
  before: Prompt[];
  /** Fingerprint of each changed prompt right after the action (see promptFingerprint). */
  after: Record<string, string>;
  /** restore only: shortcuts given up because an active prompt now uses them. */
  shortcutsDropped?: string[];
  warning?: StorageWarning;
}

export async function bulkUpdate(ids: readonly string[], op: BulkOp): Promise<BulkResult> {
  const wanted = new Set(ids);
  const before: Prompt[] = [];
  const after: Record<string, string> = {};
  const dropped: string[] = [];
  const { value, warning } = await mutate((data) => {
    const now = Date.now();
    let changed = 0;
    // mutate() may re-run this on a write conflict: start each run clean.
    before.length = 0;
    dropped.length = 0;
    for (const k of Object.keys(after)) delete after[k];
    let skipped = 0;
    if (op.kind === 'category' && !data.categories.some((c) => c.id === op.category))
      return { value: { changed: 0, skipped: wanted.size }, write: false };
    const found = new Set<string>();
    for (const p of data.prompts) {
      if (!wanted.has(p.id)) continue;
      found.add(p.id);
      const snapshot: Prompt = { ...p, tags: [...p.tags] };
      let did = false;
      switch (op.kind) {
        case 'trash':
          if (isActive(p)) {
            p.deletedAt = now;
            did = true;
          }
          break;
        case 'restore':
          if (isRestorable(p, now)) {
            delete p.deletedAt;
            const key = p.shortcut ? shortcutKey(p.shortcut) : '';
            if (
              key &&
              data.prompts.some(
                (o) => o !== p && isActive(o) && !!o.shortcut && shortcutKey(o.shortcut) === key,
              )
            ) {
              dropped.push(p.shortcut!);
              delete p.shortcut;
            }
            if (!data.categories.some((c) => c.id === p.category)) p.category = DEFAULT_CATEGORY.id;
            did = true;
          }
          break;
        case 'pin':
          if (isActive(p) && p.pinned !== op.pinned) {
            p.pinned = op.pinned;
            did = true;
          }
          break;
        case 'category':
          if (isActive(p) && p.category !== op.category) {
            p.category = op.category;
            did = true;
          }
          break;
        case 'workspace':
          if (isActive(p) && (p.workspace ?? null) !== op.workspace) {
            if (op.workspace) p.workspace = op.workspace;
            else delete p.workspace;
            did = true;
          }
          break;
        case 'add-tag': {
          const tag = op.tag.trim().slice(0, 50);
          if (isActive(p) && tag && !p.tags.includes(tag) && p.tags.length < 20) {
            p.tags = [...p.tags, tag];
            did = true;
          }
          break;
        }
        case 'remove-tag':
          if (isActive(p) && p.tags.includes(op.tag)) {
            p.tags = p.tags.filter((tg) => tg !== op.tag);
            did = true;
          }
          break;
        case 'device-only':
          if (isActive(p) && !!p.localOnly !== op.localOnly) {
            if (op.localOnly) p.localOnly = true;
            else delete p.localOnly;
            did = true;
          }
          break;
      }
      if (did) {
        if (op.kind !== 'trash' && op.kind !== 'restore') p.updatedAt = now;
        before.push(snapshot);
        after[p.id] = promptFingerprint(p);
        changed++;
      } else skipped++;
    }
    skipped += wanted.size - found.size;
    return { value: { changed, skipped }, write: changed > 0 };
  });
  const res: BulkResult = { ...value, before, after };
  if (dropped.length > 0) res.shortcutsDropped = dropped;
  return warning ? { ...res, warning } : res;
}

/**
 * Undo: put prompts back as snapshotted (by id). A prompt purged since then is added back.
 *
 * With `after` (the fingerprints the action left), a prompt that was changed since the action is
 * NOT overwritten: Undo must never destroy later work. Its id is reported in `conflicts`. Usage
 * counts that grew since the action are kept. Shortcuts another prompt has taken in the meantime
 * are dropped, never duplicated.
 */
export async function restoreSnapshot(
  snapshot: readonly Prompt[],
  after?: Readonly<Record<string, string>>,
): Promise<{ restored: number; conflicts: string[]; warning?: StorageWarning }> {
  const conflicts: string[] = [];
  const { value, warning } = await mutate((data) => {
    conflicts.length = 0;
    const index = new Map(data.prompts.map((p, i) => [p.id, i]));
    const ids = new Set(snapshot.map((p) => p.id));
    let restored = 0;
    for (const snap of snapshot) {
      const at = index.get(snap.id);
      const current = at === undefined ? undefined : data.prompts[at]!;
      if (current && after && after[snap.id] !== promptFingerprint(current)) {
        // Already exactly as the snapshot: an earlier run of this Undo got here (it stopped part
        // way, or is being retried). Nothing to do, and nothing was overwritten.
        if (promptFingerprint(current) !== promptFingerprint(snap)) conflicts.push(snap.id);
        continue;
      }
      const copy: Prompt = { ...snap, tags: [...snap.tags] };
      if (current) {
        copy.usageCount = Math.max(copy.usageCount, current.usageCount);
        copy.lastUsedAt = Math.max(copy.lastUsedAt, current.lastUsedAt);
      }
      const key = copy.shortcut ? shortcutKey(copy.shortcut) : '';
      if (
        key &&
        copy.deletedAt === undefined &&
        data.prompts.some(
          (o) => !ids.has(o.id) && isActive(o) && !!o.shortcut && shortcutKey(o.shortcut) === key,
        )
      )
        delete copy.shortcut;
      if (!data.categories.some((c) => c.id === copy.category)) copy.category = DEFAULT_CATEGORY.id;
      if (at === undefined) data.prompts.push(copy);
      else data.prompts[at] = copy;
      restored++;
    }
    return { value: restored, write: restored > 0 };
  });
  return warning ? { restored: value, conflicts, warning } : { restored: value, conflicts };
}

/**
 * Undo of Save, Add to library or Quick Capture. A prompt still exactly as it was created is
 * removed. One that was edited since (its fingerprint differs from `expected`) holds the user's
 * own words, so it moves to the Trash instead, where it can be restored for 30 days.
 */
export async function undoCreate(
  id: string,
  expected?: string,
): Promise<'removed' | 'trashed' | 'gone'> {
  const { value } = await mutate((data) => {
    const p = data.prompts.find((x) => x.id === id);
    if (!p) return { value: 'gone' as const, write: false };
    if (expected !== undefined && promptFingerprint(p) !== expected) {
      if (p.deletedAt !== undefined) return { value: 'trashed' as const, write: false };
      p.deletedAt = Date.now();
      return { value: 'trashed' as const };
    }
    data.prompts = data.prompts.filter((x) => x.id !== id);
    return { value: 'removed' as const };
  });
  if (value === 'removed') await forgetPromptLocalData([id]);
  return value;
}

/**
 * Rewrite several prompt bodies in one write (block rename, "convert to static text", and their
 * Undo). Each changed prompt's previous text goes to its version history, so the change can be
 * reverted. With `expected`, a prompt is only rewritten while its body is still exactly that text;
 * otherwise it is left alone and counted in `conflicts` (Undo never overwrites later edits).
 */
export async function updateBodies(
  updates: ReadonlyArray<{ id: string; body: string; expected?: string }>,
): Promise<{ changed: number; conflicts: number; warning?: StorageWarning }> {
  const wanted = new Map(updates.map((u) => [u.id, u]));
  const previous: Prompt[] = [];
  let conflicts = 0;
  const { value, warning } = await mutate((data) => {
    const now = Date.now();
    let changed = 0;
    previous.length = 0;
    conflicts = 0;
    for (const p of data.prompts) {
      const u = wanted.get(p.id);
      if (u === undefined || u.body === p.body) continue;
      if (u.expected !== undefined && u.expected !== p.body) {
        conflicts++;
        continue;
      }
      previous.push({ ...p });
      p.body = u.body;
      p.updatedAt = now;
      changed++;
    }
    return { value: changed, write: changed > 0 };
  });
  for (const prev of previous)
    await pushHistoryVersion(prev.id, {
      title: prev.title,
      body: prev.body,
      savedAt: prev.updatedAt,
    });
  return warning ? { changed: value, conflicts, warning } : { changed: value, conflicts };
}
