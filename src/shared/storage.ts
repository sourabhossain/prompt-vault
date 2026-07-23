import {
  DEFAULT_CATEGORY,
  DEFAULT_SETTINGS,
  MAX_DRAFT_LENGTH,
  SAFE_CHUNK_BYTES,
  SCHEMA_VERSION,
  STORAGE_KEYS,
} from './constants';
import { splitIntoChunks, toChunkRecords, validateAndAssemble } from './chunking';
import { mergeImport } from './importExport';
import { normalizeSettings } from './settingsRules';
import type {
  Category,
  ChunkRecord,
  LkgSnapshot,
  Prompt,
  Settings,
  StorageMeta,
  VaultData,
} from './types';
import { uuid } from './uuid';

// The ONLY module that touches chrome.storage. Every other module goes through this
// repository, which owns: chunked serialization, the writeId torn-write guard, the
// last-known-good recovery cache, and the sync -> local quota fallback.

export type StorageWarning =
  | { kind: 'quota-fallback'; message: string }
  | { kind: 'recovered-from-cache'; message: string }
  | { kind: 'data-lost'; message: string };

export interface ReadResult {
  data: VaultData;
  warning?: StorageWarning;
}

export interface WriteResult {
  warning?: StorageWarning;
}

type Area = chrome.storage.StorageArea;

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
    settings: { ...DEFAULT_SETTINGS, blocklist: [] },
  };
}

/**
 * Backward-compat read normalization: prompts persisted before `lastUsedAt` was added
 * (v1 vaults seeded prior to the field's introduction) will lack it. Fall back to
 * createdAt so the "recently used" sort always has a valid value.
 */
function normalizePrompts(prompts: Prompt[]): Prompt[] {
  return prompts.map((p) => ({
    ...p,
    lastUsedAt: p.lastUsedAt ?? p.createdAt,
    pinned: p.pinned ?? false,
  }));
}

async function isFallbackActive(): Promise<boolean> {
  const res = await chrome.storage.local.get(STORAGE_KEYS.fallbackFlag);
  return res[STORAGE_KEYS.fallbackFlag] === true;
}

function primaryArea(fallback: boolean): Area {
  return fallback ? chrome.storage.local : chrome.storage.sync;
}

// --- Last-known-good cache (torn-write recovery) --------------------------------

async function loadLkg(): Promise<LkgSnapshot | undefined> {
  const res = await chrome.storage.local.get(STORAGE_KEYS.lastKnownGood);
  return res[STORAGE_KEYS.lastKnownGood] as LkgSnapshot | undefined;
}

async function saveLkg(data: VaultData, writeId: number): Promise<void> {
  const snapshot: LkgSnapshot = { ...data, writeId, savedAt: Date.now() };
  try {
    await chrome.storage.local.set({ [STORAGE_KEYS.lastKnownGood]: snapshot });
  } catch {
    // Best-effort: a failed LKG write must never break a real read/write.
  }
}

async function maybeRefreshLkg(data: VaultData, writeId: number): Promise<void> {
  const existing = await loadLkg();
  if (!existing || existing.writeId < writeId) {
    await saveLkg(data, writeId);
  }
}

function stripLkg(lkg: LkgSnapshot): VaultData {
  return {
    schemaVersion: lkg.schemaVersion,
    prompts: normalizePrompts(lkg.prompts),
    categories: lkg.categories,
    settings: normalizeSettings(lkg.settings),
  };
}

async function recoverFromLkg(): Promise<ReadResult> {
  const lkg = await loadLkg();
  if (lkg) {
    return {
      data: stripLkg(lkg),
      warning: {
        kind: 'recovered-from-cache',
        message:
          'A sync write was interrupted; your prompts were restored from the last saved local copy.',
      },
    };
  }
  return {
    data: emptyVault(),
    warning: {
      kind: 'data-lost',
      message:
        'Stored prompt data was inconsistent and no local backup was available; starting fresh.',
    },
  };
}

// --- Read ------------------------------------------------------------------------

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
  return { ok: true, meta, serialized: assembled.serialized };
}

export async function readVault(): Promise<ReadResult> {
  const fallback = await isFallbackActive();
  const primary = await readFromArea(primaryArea(fallback));

  if (primary.ok) {
    let prompts: Prompt[];
    try {
      prompts = normalizePrompts(JSON.parse(primary.serialized) as Prompt[]);
    } catch {
      return recoverFromLkg();
    }
    const data: VaultData = {
      schemaVersion: primary.meta.schemaVersion,
      prompts,
      categories: primary.meta.categories,
      // Normalize: settings persisted before a field existed read as its default.
      settings: normalizeSettings(primary.meta.settings),
    };
    await maybeRefreshLkg(data, primary.meta.writeId);
    return { data };
  }

  if (primary.reason === 'no-meta') {
    // Nothing in the primary area. Prefer a local snapshot (e.g. sync was cleared on
    // this device) before falling back to a fresh, seeded vault.
    const lkg = await loadLkg();
    if (lkg) {
      return {
        data: stripLkg(lkg),
        warning: {
          kind: 'recovered-from-cache',
          message: 'Synced prompts were unavailable; restored from the local cache.',
        },
      };
    }
    return { data: emptyVault() };
  }

  // Torn write detected by the writeId consistency check.
  return recoverFromLkg();
}

// --- Write -----------------------------------------------------------------------

function isQuotaError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return /quota|MAX_ITEMS/i.test(msg);
}

/**
 * Commit vault data to a storage area. Order matters for crash safety:
 *  1. write all chunks stamped with the NEW writeId,
 *  2. commit meta LAST (its writeId is the seal — until it matches the chunks a
 *     reader treats the write as torn and recovers from the LKG cache),
 *  3. delete any stale chunks left over from a previously longer write.
 * Returns the writeId used, so the caller can refresh the LKG snapshot.
 */
async function commitToArea(area: Area, data: VaultData, slices: string[]): Promise<number> {
  const prevMetaRes = await area.get(STORAGE_KEYS.meta);
  const prevMeta = prevMetaRes[STORAGE_KEYS.meta] as StorageMeta | undefined;
  const writeId = (prevMeta?.writeId ?? 0) + 1;
  const prevChunkCount = prevMeta?.chunkCount ?? 0;

  const records = toChunkRecords(slices, writeId);
  const chunkObj: Record<string, ChunkRecord> = {};
  for (const rec of records) chunkObj[chunkKey(rec.i)] = rec;
  await area.set(chunkObj);

  const meta: StorageMeta = {
    schemaVersion: data.schemaVersion,
    writeId,
    chunkCount: records.length,
    categories: data.categories,
    settings: data.settings,
    updatedAt: Date.now(),
  };
  await area.set({ [STORAGE_KEYS.meta]: meta });

  if (prevChunkCount > records.length) {
    const stale = Array.from({ length: prevChunkCount - records.length }, (_v, k) =>
      chunkKey(records.length + k),
    );
    await area.remove(stale);
  }

  return writeId;
}

export async function writeVault(data: VaultData): Promise<WriteResult> {
  const fallback = await isFallbackActive();
  const serialized = JSON.stringify(data.prompts);
  const slices = splitIntoChunks(serialized, SAFE_CHUNK_BYTES);

  if (!fallback) {
    try {
      const writeId = await commitToArea(chrome.storage.sync, data, slices);
      await saveLkg(data, writeId);
      return {};
    } catch (err) {
      if (!isQuotaError(err)) throw err;
      // Sync quota exceeded: escalate to local and flag the fallback.
    }
    const writeId = await commitToArea(chrome.storage.local, data, slices);
    await chrome.storage.local.set({ [STORAGE_KEYS.fallbackFlag]: true });
    await saveLkg(data, writeId);
    return {
      warning: {
        kind: 'quota-fallback',
        message:
          'Your prompt library exceeded the sync storage limit and is now stored locally on this device only.',
      },
    };
  }

  const writeId = await commitToArea(chrome.storage.local, data, slices);
  await saveLkg(data, writeId);
  return {};
}

// --- Metadata helpers (used by the migration runner) ----------------------------

export async function getMeta(): Promise<StorageMeta | undefined> {
  const fallback = await isFallbackActive();
  const res = await primaryArea(fallback).get(STORAGE_KEYS.meta);
  return res[STORAGE_KEYS.meta] as StorageMeta | undefined;
}

// --- Pending draft (context-menu "save selection", stored in local, never synced) ------

/** Save a captured selection as a pending draft, truncated to MAX_DRAFT_LENGTH. */
export async function saveDraft(text: string): Promise<{ truncated: boolean }> {
  const truncated = text.length > MAX_DRAFT_LENGTH;
  const body = truncated ? text.slice(0, MAX_DRAFT_LENGTH) : text;
  await chrome.storage.local.set({ [STORAGE_KEYS.draft]: body });
  return { truncated };
}

export async function readDraft(): Promise<string | null> {
  const res = await chrome.storage.local.get(STORAGE_KEYS.draft);
  const value = res[STORAGE_KEYS.draft];
  return typeof value === 'string' ? value : null;
}

export async function clearDraft(): Promise<void> {
  await chrome.storage.local.remove(STORAGE_KEYS.draft);
}

// --- Prompt & category CRUD -----------------------------------------------------
// These are read-modify-write over the whole vault. That is correct for the popup
// (a single writer at a time); write() handles chunking, the writeId seal, LKG, and
// the quota fallback, and each mutation propagates any resulting StorageWarning.

export interface CreatePromptInput {
  title: string;
  body: string;
  category?: string;
  tags?: string[];
}

export type UpdatePromptPatch = Partial<Pick<Prompt, 'title' | 'body' | 'category' | 'tags'>>;

export async function listPrompts(): Promise<Prompt[]> {
  return (await readVault()).data.prompts;
}

export async function listCategories(): Promise<Category[]> {
  return (await readVault()).data.categories;
}

export async function createPrompt(
  input: CreatePromptInput,
): Promise<{ prompt: Prompt; warning?: StorageWarning }> {
  const { data } = await readVault();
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
  data.prompts.push(prompt);
  const { warning } = await writeVault(data);
  return { prompt, warning };
}

export async function updatePrompt(
  id: string,
  patch: UpdatePromptPatch,
): Promise<{ prompt: Prompt | null; warning?: StorageWarning }> {
  const { data } = await readVault();
  const idx = data.prompts.findIndex((p) => p.id === id);
  if (idx === -1) return { prompt: null };
  const existing = data.prompts[idx]!;
  const updated: Prompt = {
    ...existing,
    ...patch,
    tags: patch.tags ?? existing.tags,
    updatedAt: Date.now(),
  };
  data.prompts[idx] = updated;
  const { warning } = await writeVault(data);
  return { prompt: updated, warning };
}

export async function deletePrompt(
  id: string,
): Promise<{ deleted: boolean; warning?: StorageWarning }> {
  const { data } = await readVault();
  const next = data.prompts.filter((p) => p.id !== id);
  if (next.length === data.prompts.length) return { deleted: false };
  data.prompts = next;
  const { warning } = await writeVault(data);
  return { deleted: true, warning };
}

export async function duplicatePrompt(
  id: string,
): Promise<{ prompt: Prompt | null; warning?: StorageWarning }> {
  const { data } = await readVault();
  const original = data.prompts.find((p) => p.id === id);
  if (!original) return { prompt: null };
  const now = Date.now();
  const copy: Prompt = {
    ...original,
    id: uuid(),
    title: `${original.title} (copy)`,
    tags: [...original.tags],
    pinned: false,
    createdAt: now,
    updatedAt: now,
    lastUsedAt: now,
    usageCount: 0,
  };
  data.prompts.push(copy);
  const { warning } = await writeVault(data);
  return { prompt: copy, warning };
}

/** Set a prompt's pinned state. */
export async function setPinned(
  id: string,
  pinned: boolean,
): Promise<{ prompt: Prompt | null; warning?: StorageWarning }> {
  const { data } = await readVault();
  const prompt = data.prompts.find((p) => p.id === id);
  if (!prompt) return { prompt: null };
  prompt.pinned = pinned;
  prompt.updatedAt = Date.now();
  const { warning } = await writeVault(data);
  return { prompt, warning };
}

/** Bumps usageCount and lastUsedAt. Called on insertion. No-op if missing. */
export async function incrementUsage(id: string): Promise<{ warning?: StorageWarning }> {
  const { data } = await readVault();
  const prompt = data.prompts.find((p) => p.id === id);
  if (!prompt) return {};
  prompt.usageCount += 1;
  prompt.lastUsedAt = Date.now();
  const { warning } = await writeVault(data);
  return { warning };
}

/** Creates a category, or returns the existing one if the name already exists (case-insensitive). */
export async function createCategory(
  name: string,
): Promise<{ category: Category; warning?: StorageWarning }> {
  const { data } = await readVault();
  const trimmed = name.trim();
  const existing = data.categories.find((c) => c.name.toLowerCase() === trimmed.toLowerCase());
  if (existing) return { category: existing };
  const category: Category = { id: uuid(), name: trimmed, createdAt: Date.now() };
  data.categories.push(category);
  const { warning } = await writeVault(data);
  return { category, warning };
}

export async function renameCategory(
  id: string,
  name: string,
): Promise<{ category: Category | null; warning?: StorageWarning }> {
  const { data } = await readVault();
  const category = data.categories.find((c) => c.id === id);
  if (!category) return { category: null };
  category.name = name.trim();
  const { warning } = await writeVault(data);
  return { category, warning };
}

/**
 * Delete a category and reassign its prompts to the default "General" category. Returns
 * the number of prompts reassigned. The default category cannot be deleted.
 */
export async function deleteCategory(
  id: string,
): Promise<{ deleted: boolean; reassigned: number; warning?: StorageWarning }> {
  if (id === DEFAULT_CATEGORY.id) return { deleted: false, reassigned: 0 };
  const { data } = await readVault();
  const idx = data.categories.findIndex((c) => c.id === id);
  if (idx === -1) return { deleted: false, reassigned: 0 };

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
  const { warning } = await writeVault(data);
  return { deleted: true, reassigned, warning };
}

export async function updateSettings(
  patch: Partial<Settings>,
): Promise<{ settings: Settings; warning?: StorageWarning }> {
  const { data } = await readVault();
  data.settings = { ...data.settings, ...patch };
  const { warning } = await writeVault(data);
  return { settings: data.settings, warning };
}

/**
 * Merge imported prompts/categories into storage in a SINGLE atomic write (skip prompts
 * whose id already exists; never overwrite; settings unchanged).
 */
export async function importData(incoming: {
  prompts: Prompt[];
  categories: Category[];
}): Promise<{ imported: number; skipped: number; warning?: StorageWarning }> {
  const { data } = await readVault();
  const merged = mergeImport(data, incoming);
  data.prompts = merged.prompts;
  data.categories = merged.categories;
  const { warning } = await writeVault(data);
  return { imported: merged.imported, skipped: merged.skipped, warning };
}
