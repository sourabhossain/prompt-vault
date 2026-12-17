import {
  contentHash,
  jsonStringByteLength,
  splitIntoChunks,
  toChunkRecords,
  validateAndAssemble,
} from './chunking';
import { SAFE_CHUNK_BYTES, STORAGE_KEYS, SYNC_LIMITS, SYNC_RETURN_THRESHOLD } from './constants';
import { normalizeHostname, validateTriggerSequence } from './settingsRules';
import type {
  Block,
  ChunkRecord,
  Extras,
  SavedSearch,
  SiteRule,
  VariableProfile,
  Workflow,
  WorkflowStep,
  Workspace,
} from './types';
import { uuid } from './uuid';

// Workspace extras: workspaces, reusable blocks, global variable profiles, workflows, saved
// searches and per-site rules. They live in their own chunked record (pv:x:meta + pv:x:chunk:N)
// beside the prompt library, with the same safety rules:
//   - a write is sealed by writeId and a content hash; a torn or mixed read falls back to the
//     last good copy kept on this device,
//   - over the Chrome Sync quota the record moves to local storage (and back when it fits),
//   - device-only blocks and device-only variable values are written to local storage only and
//     never enter Chrome Sync.
// A separate record means a device still on an older version never reads, rewrites or drops
// it: those versions only know the library keys.

type Area = chrome.storage.StorageArea;

export const EXTRAS_LIMITS = {
  WORKSPACES: 50,
  WORKSPACE_NAME: 60,
  BLOCKS: 200,
  BLOCK_TITLE: 120,
  BLOCK_BODY: 20_000,
  PROFILES: 10,
  PROFILE_NAME: 60,
  VARIABLES: 100,
  VARIABLE_VALUE: 2_000,
  WORKFLOWS: 100,
  WORKFLOW_NAME: 120,
  WORKFLOW_DESCRIPTION: 1_000,
  STEPS: 50,
  STEP_TITLE: 200,
  STEP_TEXT: 20_000,
  STEP_NOTES: 2_000,
  SAVED_SEARCHES: 50,
  SAVED_SEARCH_NAME: 60,
  QUERY: 200,
  SITE_RULES: 200,
  ID: 128,
} as const;

/** Block keys and variable keys: what {{block:key}} and {{profile.key}} accept. */
export const BLOCK_KEY_RE = /^[a-z0-9][a-z0-9-]{0,47}$/;
export const VARIABLE_KEY_RE = /^[a-z0-9][a-z0-9_-]{0,39}$/;

interface ExtrasMeta {
  writeId: number;
  chunkCount: number;
  hash: string;
  updatedAt: number;
}

interface LocalLayer {
  blocks: Block[];
  /** profileId -> key -> value, for keys in Extras.localKeys. */
  values: Record<string, Record<string, string>>;
}

export function emptyExtras(): Extras {
  return {
    v: 1,
    workspaces: [],
    blocks: [],
    profiles: [],
    localKeys: [],
    workflows: [],
    savedSearches: [],
    siteRules: [],
    updatedAt: 0,
  };
}

// Normalization (every read and every import goes through it)

const isObj = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);
const str = (v: unknown, max: number): string | undefined =>
  typeof v === 'string' && v.length <= max ? v : undefined;
const id = (v: unknown): string | undefined => {
  const s = str(v, EXTRAS_LIMITS.ID);
  // Ids key plain objects (runs, values); prototype names are never ids.
  return s && s.trim() !== '' && s !== '__proto__' && !(s in Object.prototype) ? s : undefined;
};
const num = (v: unknown): number | undefined =>
  typeof v === 'number' && Number.isFinite(v) ? v : undefined;
const arr = (v: unknown, max: number): unknown[] => (Array.isArray(v) ? v.slice(0, max) : []);

function cleanValues(v: unknown): Record<string, string> {
  const out: Record<string, string> = Object.create(null) as Record<string, string>;
  if (!isObj(v)) return out;
  let n = 0;
  for (const [k, val] of Object.entries(v)) {
    if (n >= EXTRAS_LIMITS.VARIABLES) break;
    if (!VARIABLE_KEY_RE.test(k) || typeof val !== 'string') continue;
    out[k] = val.slice(0, EXTRAS_LIMITS.VARIABLE_VALUE);
    n++;
  }
  return out;
}

function cleanWorkspace(v: unknown): Workspace | null {
  if (!isObj(v)) return null;
  const wid = id(v.id);
  const name = str(v.name, EXTRAS_LIMITS.WORKSPACE_NAME)?.trim();
  if (!wid || !name) return null;
  const out: Workspace = { id: wid, name, createdAt: num(v.createdAt) ?? 0 };
  const profileId = id(v.profileId);
  if (profileId) out.profileId = profileId;
  return out;
}

function cleanBlock(v: unknown): Block | null {
  if (!isObj(v)) return null;
  const bid = id(v.id);
  const key = typeof v.key === 'string' ? v.key : '';
  const body = str(v.body, EXTRAS_LIMITS.BLOCK_BODY);
  if (!bid || !BLOCK_KEY_RE.test(key) || body === undefined) return null;
  const out: Block = {
    id: bid,
    key,
    title: (str(v.title, EXTRAS_LIMITS.BLOCK_TITLE) ?? key).trim() || key,
    body,
    createdAt: num(v.createdAt) ?? 0,
    updatedAt: num(v.updatedAt) ?? 0,
  };
  const ws = id(v.workspace);
  if (ws) out.workspace = ws;
  if (v.localOnly === true) out.localOnly = true;
  return out;
}

function cleanProfile(v: unknown): VariableProfile | null {
  if (!isObj(v)) return null;
  const pid = id(v.id);
  const name = str(v.name, EXTRAS_LIMITS.PROFILE_NAME)?.trim();
  if (!pid || !name) return null;
  return { id: pid, name, values: cleanValues(v.values) };
}

function cleanStep(v: unknown): WorkflowStep | null {
  if (!isObj(v)) return null;
  const sid = id(v.id);
  const title = str(v.title, EXTRAS_LIMITS.STEP_TITLE);
  if (!sid || title === undefined) return null;
  const out: WorkflowStep = { id: sid, title };
  const promptId = id(v.promptId);
  if (promptId) out.promptId = promptId;
  const text = str(v.text, EXTRAS_LIMITS.STEP_TEXT);
  if (text) out.text = text;
  if (v.optional === true) out.optional = true;
  const notes = str(v.notes, EXTRAS_LIMITS.STEP_NOTES);
  if (notes) out.notes = notes;
  return out;
}

function cleanWorkflow(v: unknown): Workflow | null {
  if (!isObj(v)) return null;
  const wid = id(v.id);
  const name = str(v.name, EXTRAS_LIMITS.WORKFLOW_NAME)?.trim();
  if (!wid || !name) return null;
  const steps = arr(v.steps, EXTRAS_LIMITS.STEPS)
    .map(cleanStep)
    .filter((s): s is WorkflowStep => s !== null);
  const out: Workflow = {
    id: wid,
    name,
    steps: dedupeBy(steps, (s) => s.id),
    createdAt: num(v.createdAt) ?? 0,
    updatedAt: num(v.updatedAt) ?? 0,
  };
  const description = str(v.description, EXTRAS_LIMITS.WORKFLOW_DESCRIPTION);
  if (description) out.description = description;
  const ws = id(v.workspace);
  if (ws) out.workspace = ws;
  return out;
}

function cleanSavedSearch(v: unknown): SavedSearch | null {
  if (!isObj(v)) return null;
  const sid = id(v.id);
  const name = str(v.name, EXTRAS_LIMITS.SAVED_SEARCH_NAME)?.trim();
  if (!sid || !name) return null;
  const out: SavedSearch = {
    id: sid,
    name,
    query: str(v.query, EXTRAS_LIMITS.QUERY) ?? '',
    createdAt: num(v.createdAt) ?? 0,
  };
  for (const k of ['category', 'tag', 'workspace'] as const) {
    const val = str(v[k], EXTRAS_LIMITS.ID);
    if (val) out[k] = val;
  }
  return out;
}

export function cleanSiteRule(v: unknown): SiteRule | null {
  if (!isObj(v) || typeof v.host !== 'string') return null;
  const host = normalizeHostname(v.host);
  if (!host) return null;
  const out: SiteRule = { host };
  if (v.paused === true) out.paused = true;
  if (typeof v.trigger === 'string' && validateTriggerSequence(v.trigger).ok)
    out.trigger = v.trigger;
  const ws = id(v.workspace);
  if (ws) out.workspace = ws;
  const cats = arr(v.categories, 20).filter(
    (c): c is string => typeof c === 'string' && c !== '' && c.length <= EXTRAS_LIMITS.ID,
  );
  if (cats.length > 0) out.categories = [...new Set(cats)];
  return out;
}

function dedupeBy<T>(items: T[], key: (t: T) => string): T[] {
  const seen = new Set<string>();
  return items.filter((t) => {
    const k = key(t);
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

/** Defensive parse of a stored or imported extras object. Invalid entries are dropped. */
export function normalizeExtras(raw: unknown): Extras {
  if (!isObj(raw)) return emptyExtras();
  const clean = <T>(v: unknown, max: number, fn: (x: unknown) => T | null): T[] =>
    arr(v, max)
      .map(fn)
      .filter((x): x is T => x !== null);
  const blocks = dedupeBy(
    dedupeBy(clean(raw.blocks, EXTRAS_LIMITS.BLOCKS, cleanBlock), (b) => b.id),
    (b) => b.key,
  );
  return {
    v: 1,
    workspaces: dedupeBy(
      clean(raw.workspaces, EXTRAS_LIMITS.WORKSPACES, cleanWorkspace),
      (w) => w.id,
    ),
    blocks,
    profiles: dedupeBy(clean(raw.profiles, EXTRAS_LIMITS.PROFILES, cleanProfile), (p) => p.id),
    localKeys: [
      ...new Set(
        arr(raw.localKeys, EXTRAS_LIMITS.VARIABLES).filter(
          (k): k is string => typeof k === 'string' && VARIABLE_KEY_RE.test(k),
        ),
      ),
    ],
    workflows: dedupeBy(clean(raw.workflows, EXTRAS_LIMITS.WORKFLOWS, cleanWorkflow), (w) => w.id),
    savedSearches: dedupeBy(
      clean(raw.savedSearches, EXTRAS_LIMITS.SAVED_SEARCHES, cleanSavedSearch),
      (s) => s.id,
    ),
    siteRules: dedupeBy(
      clean(raw.siteRules, EXTRAS_LIMITS.SITE_RULES, cleanSiteRule),
      (r) => r.host,
    ),
    updatedAt: num(raw.updatedAt) ?? 0,
  };
}

// Import merge (backups and packs). Never overwrites: existing ids and keys win.

export interface ExtrasMergeResult {
  next: Extras;
  added: number;
  skipped: number;
}

export function mergeExtras(base: Extras, incoming: Extras): ExtrasMergeResult {
  const next: Extras = normalizeExtras(base);
  let added = 0;
  let skipped = 0;
  const addAll = <T extends { id: string }>(
    list: T[],
    items: T[],
    limit: number,
    extra?: (x: T) => boolean,
  ): void => {
    const ids = new Set(list.map((x) => x.id));
    for (const it of items) {
      if (ids.has(it.id) || list.length >= limit || (extra && !extra(it))) {
        skipped++;
        continue;
      }
      list.push(it);
      ids.add(it.id);
      added++;
    }
  };
  const keys = new Set(next.blocks.map((b) => b.key));
  addAll(next.workspaces, incoming.workspaces, EXTRAS_LIMITS.WORKSPACES);
  addAll(next.blocks, incoming.blocks, EXTRAS_LIMITS.BLOCKS, (b) => {
    if (keys.has(b.key)) return false;
    keys.add(b.key);
    return true;
  });
  addAll(next.profiles, incoming.profiles, EXTRAS_LIMITS.PROFILES);
  addAll(next.workflows, incoming.workflows, EXTRAS_LIMITS.WORKFLOWS);
  addAll(next.savedSearches, incoming.savedSearches, EXTRAS_LIMITS.SAVED_SEARCHES);
  const hosts = new Set(next.siteRules.map((r) => r.host));
  for (const r of incoming.siteRules) {
    if (hosts.has(r.host) || next.siteRules.length >= EXTRAS_LIMITS.SITE_RULES) {
      skipped++;
      continue;
    }
    next.siteRules.push(r);
    hosts.add(r.host);
    added++;
  }
  next.localKeys = [...new Set([...next.localKeys, ...incoming.localKeys])].slice(
    0,
    EXTRAS_LIMITS.VARIABLES,
  );
  return { next, added, skipped };
}

/** The part of the extras that may enter Chrome Sync, and the part that must not. */
export function splitExtras(x: Extras): { synced: Extras; local: LocalLayer } {
  const localKeys = new Set(x.localKeys);
  const values: LocalLayer['values'] = {};
  const profiles = x.profiles.map((p) => {
    const syncedValues: Record<string, string> = {};
    const localValues: Record<string, string> = {};
    for (const [k, v] of Object.entries(p.values))
      (localKeys.has(k) ? localValues : syncedValues)[k] = v;
    if (Object.keys(localValues).length > 0) values[p.id] = localValues;
    return { ...p, values: syncedValues };
  });
  return {
    synced: { ...x, profiles, blocks: x.blocks.filter((b) => !b.localOnly) },
    local: { blocks: x.blocks.filter((b) => b.localOnly), values },
  };
}

function mergeLocal(synced: Extras, local: LocalLayer | undefined): Extras {
  if (!local) return synced;
  const localBlocks = (Array.isArray(local.blocks) ? local.blocks : [])
    .map(cleanBlock)
    .filter((b): b is Block => b !== null)
    .map((b) => ({ ...b, localOnly: true as const }));
  const localIds = new Set(localBlocks.map((b) => b.id));
  const localBlockKeys = new Set(localBlocks.map((b) => b.key));
  // Device-only wins a collision, as with device-only prompts.
  const blocks = [
    ...synced.blocks.filter((b) => !localIds.has(b.id) && !localBlockKeys.has(b.key)),
    ...localBlocks,
  ];
  const values = isObj(local.values) ? local.values : {};
  const profiles = synced.profiles.map((p) => ({
    ...p,
    values: { ...p.values, ...cleanValues(values[p.id]) },
  }));
  return { ...synced, blocks, profiles };
}

const EXTRAS_LOCK = 'pv-extras';
let tail: Promise<unknown> = Promise.resolve();

function withExtrasLock<T>(task: () => Promise<T>): Promise<T> {
  const locks = (globalThis.navigator as Navigator | undefined)?.locks;
  if (locks && typeof locks.request === 'function') return locks.request(EXTRAS_LOCK, task);
  const result = tail.then(task, task);
  tail = result.then(
    () => undefined,
    () => undefined,
  );
  return result;
}

const chunkKey = (i: number): string => `${STORAGE_KEYS.extrasChunkPrefix}${i}`;

type AreaRead = { ok: true; meta: ExtrasMeta; data: Extras } | { ok: false; empty: boolean };

async function readArea(area: Area): Promise<AreaRead> {
  const res = await area.get(STORAGE_KEYS.extrasMeta);
  const meta = res[STORAGE_KEYS.extrasMeta] as ExtrasMeta | undefined;
  if (!meta || typeof meta.chunkCount !== 'number') return { ok: false, empty: true };
  const keys = Array.from({ length: meta.chunkCount }, (_v, i) => chunkKey(i));
  const chunkRes = keys.length > 0 ? await area.get(keys) : {};
  const assembled = validateAndAssemble(
    keys.map((k) => chunkRes[k] as ChunkRecord | undefined),
    meta.writeId,
    meta.chunkCount,
  );
  if (!assembled.ok || contentHash(assembled.serialized) !== meta.hash)
    return { ok: false, empty: false };
  try {
    return { ok: true, meta, data: normalizeExtras(JSON.parse(assembled.serialized)) };
  } catch {
    return { ok: false, empty: false };
  }
}

async function isManagedLocal(): Promise<boolean> {
  try {
    const res = await chrome.storage.managed.get('disableSync');
    return res.disableSync === true;
  } catch {
    return false;
  }
}

async function primaryArea(): Promise<{ area: Area; name: 'sync' | 'local' }> {
  const [flag, managed] = await Promise.all([
    chrome.storage.local.get(STORAGE_KEYS.extrasFallback),
    isManagedLocal(),
  ]);
  return flag[STORAGE_KEYS.extrasFallback] === true || managed
    ? { area: chrome.storage.local, name: 'local' }
    : { area: chrome.storage.sync, name: 'sync' };
}

interface ExtrasRead {
  data: Extras;
  writeId: number;
  area: 'sync' | 'local';
  recovered: boolean;
}

async function readRaw(): Promise<ExtrasRead> {
  const { area, name } = await primaryArea();
  let read = await readArea(area);
  // Under the managed "keep data on this device" policy the extras start out in sync: read that
  // copy once, so the first local write carries it over.
  if (name === 'local' && !read.ok && read.empty && (await isManagedLocal())) {
    const synced = await readArea(chrome.storage.sync);
    if (synced.ok) read = synced;
  }
  if (!read.ok && !read.empty) {
    // Sync delivers keys one by one: give a half-arrived write a moment before recovering.
    await new Promise((r) => setTimeout(r, 150));
    read = await readArea(area);
  }
  const localRes = await chrome.storage.local.get([
    STORAGE_KEYS.extrasLocal,
    STORAGE_KEYS.extrasLkg,
  ]);
  const local = localRes[STORAGE_KEYS.extrasLocal] as LocalLayer | undefined;
  if (read.ok) {
    return {
      data: mergeLocal(read.data, local),
      writeId: read.meta.writeId,
      area: name,
      recovered: false,
    };
  }
  const lkg = localRes[STORAGE_KEYS.extrasLkg] as { writeId: number; data: unknown } | undefined;
  if (!read.empty && lkg) {
    return {
      data: mergeLocal(normalizeExtras(lkg.data), local),
      writeId: lkg.writeId,
      area: name,
      recovered: true,
    };
  }
  return { data: mergeLocal(emptyExtras(), local), writeId: 0, area: name, recovered: !read.empty };
}

/** Current extras, with this device's device-only layer merged in. */
export async function readExtras(): Promise<Extras> {
  return (await readRaw()).data;
}

/** Bytes the synced part of the extras occupies (for the sync usage meter). */
export function syncedExtrasBytes(x: Extras): number {
  const serialized = JSON.stringify(splitExtras(x).synced);
  return (
    jsonStringByteLength(serialized) + Math.ceil(serialized.length / SAFE_CHUNK_BYTES) * 48 + 96
  );
}

function isQuotaError(err: unknown): boolean {
  const m = err instanceof Error ? err.message : String(err);
  return (
    /QUOTA_BYTES(?!_PER_HOUR|_PER_MINUTE)|quota exceeded/i.test(m) && !/WRITE_OPERATIONS/i.test(m)
  );
}

async function commitArea(area: Area, synced: Extras, writeId: number): Promise<void> {
  const serialized = JSON.stringify(synced);
  const slices = splitIntoChunks(serialized, SAFE_CHUNK_BYTES);
  const prev = (await area.get(STORAGE_KEYS.extrasMeta))[STORAGE_KEYS.extrasMeta] as
    ExtrasMeta | undefined;
  const records = toChunkRecords(slices, writeId);
  const items: Record<string, unknown> = {};
  records.forEach((r, i) => (items[chunkKey(i)] = r));
  // Chunks first, meta last: a reader never sees a meta that points at chunks not yet written.
  await area.set(items);
  const meta: ExtrasMeta = {
    writeId,
    chunkCount: slices.length,
    hash: contentHash(slices.join('')),
    updatedAt: Date.now(),
  };
  await area.set({ [STORAGE_KEYS.extrasMeta]: meta });
  if (prev && prev.chunkCount > slices.length) {
    await area.remove(
      Array.from({ length: prev.chunkCount - slices.length }, (_v, i) =>
        chunkKey(slices.length + i),
      ),
    );
  }
}

async function clearArea(area: Area): Promise<void> {
  const prev = (await area.get(STORAGE_KEYS.extrasMeta))[STORAGE_KEYS.extrasMeta] as
    ExtrasMeta | undefined;
  const keys = [
    STORAGE_KEYS.extrasMeta,
    ...Array.from({ length: prev?.chunkCount ?? 0 }, (_v, i) => chunkKey(i)),
  ];
  await area.remove(keys);
}

/**
 * The device-only layer to keep while a commit is in flight: the new layer plus any block or
 * value that is leaving it but still exists, so a failed commit cannot drop it from both places.
 */
function stagedLocalLayer(next: Extras, local: LocalLayer, previous: LocalLayer | undefined) {
  if (!previous) return local;
  const keptIds = new Set(local.blocks.map((b) => b.id));
  const stillThere = new Set(next.blocks.map((b) => b.id));
  const leavingBlocks = (Array.isArray(previous.blocks) ? previous.blocks : []).filter(
    (b) => b && !keptIds.has(b.id) && stillThere.has(b.id),
  );
  const values: LocalLayer['values'] = {};
  const previousValues = isObj(previous.values) ? previous.values : {};
  for (const profile of next.profiles) {
    const merged = { ...cleanValues(previousValues[profile.id]), ...local.values[profile.id] };
    if (Object.keys(merged).length > 0) values[profile.id] = merged;
  }
  return { blocks: [...local.blocks, ...leavingBlocks], values };
}

async function commitExtras(next: Extras, base: ExtrasRead): Promise<void> {
  next.updatedAt = Date.now();
  const { synced, local } = splitExtras(next);
  const previousLocal = (await chrome.storage.local.get(STORAGE_KEYS.extrasLocal))[
    STORAGE_KEYS.extrasLocal
  ] as LocalLayer | undefined;
  await chrome.storage.local.set({
    [STORAGE_KEYS.extrasLocal]: stagedLocalLayer(next, local, previousLocal),
  });
  const managed = await isManagedLocal();
  const writeId = base.writeId + 1;
  const flag =
    (await chrome.storage.local.get(STORAGE_KEYS.extrasFallback))[STORAGE_KEYS.extrasFallback] ===
    true;
  const fits = syncedExtrasBytes(next) < SYNC_LIMITS.QUOTA_BYTES * SYNC_RETURN_THRESHOLD;
  let wrote: 'sync' | 'local' = 'local';
  if (!managed && (!flag || fits)) {
    try {
      await commitArea(chrome.storage.sync, synced, writeId);
      wrote = 'sync';
    } catch (err) {
      if (!isQuotaError(err)) throw err;
    }
  }
  if (wrote === 'local') {
    await commitArea(chrome.storage.local, synced, writeId);
    if (!managed) await chrome.storage.local.set({ [STORAGE_KEYS.extrasFallback]: true });
    // The policy forbids a copy in Chrome Sync; the local write above already holds it.
    if (managed) await clearArea(chrome.storage.sync).catch(() => undefined);
  } else if (flag) {
    await chrome.storage.local.remove(STORAGE_KEYS.extrasFallback);
    await clearArea(chrome.storage.local);
  }
  await chrome.storage.local.set({
    [STORAGE_KEYS.extrasLocal]: local,
    [STORAGE_KEYS.extrasLkg]: { writeId, data: synced },
  });
}

/**
 * The single extras mutation path: read, apply, write under the extras lock. `apply` may
 * return `{ value, write: false }` to skip the write. If another context wrote in between, the
 * mutation re-runs on the fresh copy.
 */
export async function mutateExtras<T>(
  apply: (x: Extras) => { value: T; write?: boolean },
): Promise<T> {
  return withExtrasLock(async () => {
    for (let attempt = 0; ; attempt++) {
      const base = await readRaw();
      const outcome = apply(base.data);
      if (outcome.write === false) return outcome.value;
      const current = await primaryArea();
      const meta = (await current.area.get(STORAGE_KEYS.extrasMeta))[STORAGE_KEYS.extrasMeta] as
        ExtrasMeta | undefined;
      // Another device or context wrote since we read: redo the change on top of it.
      if (meta && meta.writeId !== base.writeId && !base.recovered && attempt < 3) continue;
      await commitExtras(normalizeExtras(base.data), base);
      return outcome.value;
    }
  });
}

/** Extras sync health for the Data page (separate from the library's). */
export async function extrasStatus(): Promise<{ local: boolean; bytes: number }> {
  const [x, flag] = await Promise.all([
    readExtras(),
    chrome.storage.local.get(STORAGE_KEYS.extrasFallback),
  ]);
  return { local: flag[STORAGE_KEYS.extrasFallback] === true, bytes: syncedExtrasBytes(x) };
}

// Device context (active workspace and profile; never synced)

export interface ActiveContext {
  workspaceId: string | null;
  profileId: string | null;
}

export async function readActiveContext(): Promise<ActiveContext> {
  const res = await chrome.storage.local.get(STORAGE_KEYS.activeContext);
  const v = res[STORAGE_KEYS.activeContext] as Partial<ActiveContext> | undefined;
  return {
    workspaceId: typeof v?.workspaceId === 'string' ? v.workspaceId : null,
    profileId: typeof v?.profileId === 'string' ? v.profileId : null,
  };
}

export async function setActiveContext(patch: Partial<ActiveContext>): Promise<void> {
  const current = await readActiveContext();
  await chrome.storage.local.set({ [STORAGE_KEYS.activeContext]: { ...current, ...patch } });
}

/** The profile whose values {{profile.key}} resolves to right now. */
export function activeProfile(x: Extras, ctx: ActiveContext): VariableProfile | null {
  const ws = ctx.workspaceId ? x.workspaces.find((w) => w.id === ctx.workspaceId) : undefined;
  const byWorkspace = ws?.profileId ? x.profiles.find((p) => p.id === ws.profileId) : undefined;
  return (
    byWorkspace ??
    (ctx.profileId ? x.profiles.find((p) => p.id === ctx.profileId) : undefined) ??
    x.profiles[0] ??
    null
  );
}

export function newId(): string {
  return uuid();
}

/** Slug a title into a block key ("Writing style" -> "writing-style"), unique within `taken`. */
export function blockKeyFrom(title: string, taken: ReadonlySet<string>): string {
  const base =
    title
      .normalize('NFKD')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 40) || 'block';
  let key = base;
  for (let i = 2; taken.has(key); i++) key = `${base}-${i}`;
  return key;
}
