import {
  MAX_DIAGNOSTICS,
  MAX_HISTORY_VERSIONS,
  MAX_RECENT_SEARCHES,
  MAX_USAGE_HISTORY,
  STORAGE_KEYS,
} from './constants';
import type { HistoryEntry, Prompt, PromptVersion, UsageStat } from './types';
import { isSecretValue } from './secrets';

// Device-local data that must NEVER enter Chrome Sync: usage statistics, earlier versions,
// remembered form values, weekly insights, the editor autosave draft, diagnostics and the
// "What's new" marker. Keeping usage here is what lets an insertion avoid rewriting the whole
// synced library (which used to churn sync, burn write quota and widen conflict windows).
//
// Lock order: callers may hold the vault lock (storage.ts) while calling in here; this module
// takes only its own 'pv-local' lock and never the vault lock, so the two cannot deadlock.

const LOCAL_LOCK = 'pv-local';
let localTail: Promise<unknown> = Promise.resolve();

function withLocalLock<T>(task: () => Promise<T>): Promise<T> {
  const locks = (globalThis.navigator as Navigator | undefined)?.locks;
  if (locks && typeof locks.request === 'function') {
    return locks.request(LOCAL_LOCK, task);
  }
  const result = localTail.then(task, task);
  localTail = result.then(
    () => undefined,
    () => undefined,
  );
  return result;
}

async function getLocal<T>(key: string, fallback: T): Promise<T> {
  const res = await chrome.storage.local.get(key);
  const value = res[key] as T | undefined;
  return value === undefined || value === null ? fallback : value;
}

/** chrome.storage.session where available (MV3, Chrome 102+); local otherwise (tests). */
function sessionArea(): chrome.storage.StorageArea {
  const storage = chrome.storage as typeof chrome.storage & {
    session?: chrome.storage.StorageArea;
  };
  return storage.session ?? chrome.storage.local;
}

export type UsageStats = Record<string, UsageStat>;

export async function readUsageStats(): Promise<UsageStats> {
  const value = await getLocal<UsageStats>(STORAGE_KEYS.stats, {});
  return typeof value === 'object' ? value : {};
}

/**
 * Overlay this device's usage on the synced prompts. Effective values are the max of both,
 * so counts carried in by import/other devices are never lowered.
 */
export function applyUsageStats(prompts: Prompt[], stats: UsageStats): Prompt[] {
  return prompts.map((p) => {
    const s = stats[p.id];
    if (!s) return p;
    return {
      ...p,
      usageCount: Math.max(p.usageCount ?? 0, s.u ?? 0),
      lastUsedAt: Math.max(p.lastUsedAt ?? 0, s.l ?? 0),
    };
  });
}

/** ISO-8601 week key, e.g. "2026-W49" (weeks start Monday). */
export function weekKey(ms: number): string {
  const d = new Date(ms);
  const date = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  const day = date.getUTCDay() || 7;
  date.setUTCDate(date.getUTCDate() + 4 - day);
  const yearStart = new Date(Date.UTC(date.getUTCFullYear(), 0, 1));
  const week = Math.ceil(((date.getTime() - yearStart.getTime()) / 86_400_000 + 1) / 7);
  return `${date.getUTCFullYear()}-W${String(week).padStart(2, '0')}`;
}

export interface Insights {
  weeks: Record<string, { n: number; c: number }>;
}

/**
 * Record one successful insertion. `baseline` is the prompt's current effective usage so the
 * counter continues from it. Also feeds per-host counts (contextual ranking) and the weekly
 * "time saved" insight. Never touches sync.
 */
export async function recordUsage(
  id: string,
  baseline: { usageCount: number; lastUsedAt: number },
  options: { host?: string; chars?: number; now?: number } = {},
): Promise<UsageStat> {
  const now = options.now ?? Date.now();
  return withLocalLock(async () => {
    const [stats, insights] = await Promise.all([
      readUsageStats(),
      getLocal<Insights>(STORAGE_KEYS.insights, { weeks: {} }),
    ]);
    const prev = stats[id] ?? { u: 0, l: 0 };
    const next: UsageStat = {
      u: Math.max(prev.u, baseline.usageCount) + 1,
      l: Math.max(now, baseline.lastUsedAt),
    };
    const host = options.host?.trim().toLowerCase();
    if (host) {
      const h = { ...(prev.h ?? {}) };
      h[host] = (h[host] ?? 0) + 1;
      next.h = h;
    } else if (prev.h) {
      next.h = prev.h;
    }
    stats[id] = next;

    const key = weekKey(now);
    const week = insights.weeks[key] ?? { n: 0, c: 0 };
    insights.weeks[key] = { n: week.n + 1, c: week.c + Math.max(0, options.chars ?? 0) };
    // Keep ~a year of weekly buckets.
    const keys = Object.keys(insights.weeks).sort();
    for (const old of keys.slice(0, Math.max(0, keys.length - 53))) delete insights.weeks[old];

    await chrome.storage.local.set({
      [STORAGE_KEYS.stats]: stats,
      [STORAGE_KEYS.insights]: insights,
    });
    return next;
  });
}

export async function readInsights(now = Date.now()): Promise<{
  thisWeek: { inserts: number; chars: number };
  total: { inserts: number; chars: number };
}> {
  const insights = await getLocal<Insights>(STORAGE_KEYS.insights, { weeks: {} });
  const current = insights.weeks[weekKey(now)] ?? { n: 0, c: 0 };
  let inserts = 0;
  let chars = 0;
  for (const w of Object.values(insights.weeks)) {
    inserts += w.n;
    chars += w.c;
  }
  return { thisWeek: { inserts: current.n, chars: current.c }, total: { inserts, chars } };
}

// Usage history (id + time only; retention and an off switch in Settings)

const DAY_MS = 86_400_000;

function cleanHistory(v: unknown, days: number, now: number): HistoryEntry[] {
  if (!Array.isArray(v)) return [];
  const cutoff = now - Math.max(1, days) * DAY_MS;
  return v
    .filter(
      (e): e is HistoryEntry =>
        typeof e === 'object' &&
        e !== null &&
        typeof (e as HistoryEntry).id === 'string' &&
        typeof (e as HistoryEntry).at === 'number' &&
        (e as HistoryEntry).at >= cutoff,
    )
    .slice(0, MAX_USAGE_HISTORY);
}

/** Add one use (newest first). Entries older than `days` are dropped on every write. */
export async function recordUsageHistory(
  id: string,
  days: number,
  now = Date.now(),
): Promise<void> {
  await withLocalLock(async () => {
    const list = cleanHistory(await getLocal<unknown>(STORAGE_KEYS.usageHistory, []), days, now);
    list.unshift({ id, at: now });
    await chrome.storage.local.set({
      [STORAGE_KEYS.usageHistory]: list.slice(0, MAX_USAGE_HISTORY),
    });
  });
}

export async function readUsageHistory(days: number, now = Date.now()): Promise<HistoryEntry[]> {
  return cleanHistory(await getLocal<unknown>(STORAGE_KEYS.usageHistory, []), days, now);
}

export async function clearUsageHistory(): Promise<void> {
  await withLocalLock(() => chrome.storage.local.remove(STORAGE_KEYS.usageHistory));
}

/** Drop usage statistics and weekly insights (Privacy: "Clear statistics"). */
export async function clearUsageStats(): Promise<void> {
  await withLocalLock(() =>
    chrome.storage.local.remove([STORAGE_KEYS.stats, STORAGE_KEYS.insights]),
  );
}

// Recent library searches (device-local, follow the history switch)

export async function readRecentSearches(): Promise<string[]> {
  const v = await getLocal<unknown>(STORAGE_KEYS.recentSearches, []);
  return Array.isArray(v)
    ? v.filter((x): x is string => typeof x === 'string').slice(0, MAX_RECENT_SEARCHES)
    : [];
}

export async function pushRecentSearch(query: string): Promise<void> {
  const q = query.trim().slice(0, 200);
  if (q.length < 2) return;
  await withLocalLock(async () => {
    const list = (await readRecentSearches()).filter((x) => x !== q);
    await chrome.storage.local.set({
      [STORAGE_KEYS.recentSearches]: [q, ...list].slice(0, MAX_RECENT_SEARCHES),
    });
  });
}

export async function clearRecentSearches(): Promise<void> {
  await withLocalLock(() => chrome.storage.local.remove(STORAGE_KEYS.recentSearches));
}

type HistoryMap = Record<string, PromptVersion[]>;

/** Save the version being replaced (newest first, capped). Skips exact duplicates. */
export async function pushHistoryVersion(id: string, version: PromptVersion): Promise<void> {
  await withLocalLock(async () => {
    const history = await getLocal<HistoryMap>(STORAGE_KEYS.history, {});
    const list = history[id] ?? [];
    const top = list[0];
    if (top && top.title === version.title && top.body === version.body) return;
    history[id] = [version, ...list].slice(0, MAX_HISTORY_VERSIONS);
    await chrome.storage.local.set({ [STORAGE_KEYS.history]: history });
  });
}

export async function readHistory(id: string): Promise<PromptVersion[]> {
  const history = await getLocal<HistoryMap>(STORAGE_KEYS.history, {});
  return history[id] ?? [];
}

type ValuesMap = Record<string, Record<string, string>>;

export async function readLastValues(id: string): Promise<Record<string, string>> {
  const values = await getLocal<ValuesMap>(STORAGE_KEYS.lastValues, {});
  return values[id] ?? {};
}

export async function saveLastValues(id: string, entry: Record<string, string>): Promise<void> {
  const kept = Object.fromEntries(
    Object.entries(entry).filter(([name, value]) => !isSecretValue(name, value)),
  );
  await withLocalLock(async () => {
    const values = await getLocal<ValuesMap>(STORAGE_KEYS.lastValues, {});
    if (Object.keys(kept).length > 0) values[id] = kept;
    else delete values[id];
    await chrome.storage.local.set({ [STORAGE_KEYS.lastValues]: values });
  });
}

export async function clearLastValues(): Promise<void> {
  // Under the same lock as saveLastValues, so a save in flight cannot resurrect cleared values.
  await withLocalLock(() => chrome.storage.local.remove(STORAGE_KEYS.lastValues));
}

/** Drop every device-local trace of permanently deleted prompts. */
export async function forgetPromptLocalData(ids: string[]): Promise<void> {
  if (ids.length === 0) return;
  await withLocalLock(async () => {
    const [stats, history, values, uses] = await Promise.all([
      readUsageStats(),
      getLocal<HistoryMap>(STORAGE_KEYS.history, {}),
      getLocal<ValuesMap>(STORAGE_KEYS.lastValues, {}),
      getLocal<unknown>(STORAGE_KEYS.usageHistory, []),
    ]);
    const gone = new Set(ids);
    for (const id of ids) {
      delete stats[id];
      delete history[id];
      delete values[id];
    }
    await chrome.storage.local.set({
      [STORAGE_KEYS.stats]: stats,
      [STORAGE_KEYS.history]: history,
      [STORAGE_KEYS.lastValues]: values,
      [STORAGE_KEYS.usageHistory]: Array.isArray(uses)
        ? uses.filter((e: unknown) => !gone.has((e as HistoryEntry | null)?.id ?? ''))
        : [],
    });
  });
}

// Editor autosave (device-local; survives closing the popup and a browser restart)

export interface EditorDraft {
  /** The prompt being edited, or null for a new prompt. */
  promptId: string | null;
  title: string;
  body: string;
  tags: string[];
  category: string;
  shortcut: string;
  localOnly: boolean;
  workspace?: string;
  savedAt: number;
}

export async function saveEditorDraft(draft: EditorDraft): Promise<void> {
  await chrome.storage.local.set({ [STORAGE_KEYS.editorDraft]: draft });
}

export async function readEditorDraft(): Promise<EditorDraft | null> {
  const res = await chrome.storage.local.get(STORAGE_KEYS.editorDraft);
  const value = res[STORAGE_KEYS.editorDraft] as Partial<EditorDraft> | undefined;
  if (!value || typeof value !== 'object') return null;
  return {
    promptId: typeof value.promptId === 'string' ? value.promptId : null,
    title: typeof value.title === 'string' ? value.title : '',
    body: typeof value.body === 'string' ? value.body : '',
    tags: Array.isArray(value.tags)
      ? value.tags.filter((x): x is string => typeof x === 'string')
      : [],
    category: typeof value.category === 'string' ? value.category : 'general',
    shortcut: typeof value.shortcut === 'string' ? value.shortcut : '',
    localOnly: value.localOnly === true,
    ...(typeof value.workspace === 'string' && value.workspace !== ''
      ? { workspace: value.workspace }
      : {}),
    savedAt: typeof value.savedAt === 'number' ? value.savedAt : 0,
  };
}

export async function clearEditorDraft(): Promise<void> {
  await chrome.storage.local.remove(STORAGE_KEYS.editorDraft);
}

// Diagnostics (session ring buffer; event names and codes only, never prompt content)

export interface DiagnosticEntry {
  t: number;
  e: string;
  d?: string;
}

export async function appendDiagnostic(event: string, detail?: string): Promise<void> {
  await withLocalLock(async () => {
    const area = sessionArea();
    const res = await area.get(STORAGE_KEYS.diagnostics);
    const list = (res[STORAGE_KEYS.diagnostics] as DiagnosticEntry[] | undefined) ?? [];
    const entry: DiagnosticEntry = { t: Date.now(), e: event.slice(0, 64) };
    if (detail) entry.d = detail.slice(0, 160);
    list.push(entry);
    await area.set({ [STORAGE_KEYS.diagnostics]: list.slice(-MAX_DIAGNOSTICS) });
  });
}

export async function readDiagnostics(): Promise<DiagnosticEntry[]> {
  const res = await sessionArea().get(STORAGE_KEYS.diagnostics);
  return (res[STORAGE_KEYS.diagnostics] as DiagnosticEntry[] | undefined) ?? [];
}

// The prompt last open in the options library: an id only, kept in session memory (never synced
// or written to disk, gone when the browser closes), so the library can show it again.

export async function readLastOpened(): Promise<string | null> {
  try {
    const res = await sessionArea().get(STORAGE_KEYS.lastOpened);
    const id = res[STORAGE_KEYS.lastOpened];
    return typeof id === 'string' && id !== '' ? id : null;
  } catch {
    return null;
  }
}

export async function writeLastOpened(id: string | null): Promise<void> {
  try {
    if (id) await sessionArea().set({ [STORAGE_KEYS.lastOpened]: id });
    else await sessionArea().remove(STORAGE_KEYS.lastOpened);
  } catch {
    // Best effort: forgetting which prompt was open costs nothing but a click.
  }
}

export async function setWhatsNew(version: string): Promise<void> {
  await chrome.storage.local.set({ [STORAGE_KEYS.whatsNew]: version });
}

export async function readWhatsNew(): Promise<string | null> {
  const value = await getLocal<string | null>(STORAGE_KEYS.whatsNew, null);
  return typeof value === 'string' ? value : null;
}

export async function clearWhatsNew(): Promise<void> {
  await chrome.storage.local.remove(STORAGE_KEYS.whatsNew);
}

// Sync clash recovery (PV-080)

export interface SyncRecovery {
  /** Prompts another device's sync removed while they were active here; kept device-only. */
  pending: Prompt[];
  /** Not yet shown to the user: edits kept in Earlier versions, prompts kept on this device. */
  notice: { edits: number; kept: number };
}

export async function readSyncRecovery(): Promise<SyncRecovery> {
  const v = await getLocal<Partial<SyncRecovery>>(STORAGE_KEYS.syncRecovery, {});
  return {
    pending: Array.isArray(v.pending) ? v.pending : [],
    notice: { edits: v.notice?.edits ?? 0, kept: v.notice?.kept ?? 0 },
  };
}

/** Record what a sync clash would have lost: newer local text goes to Earlier versions. */
export async function recordSyncLosses(edited: Prompt[], missing: Prompt[]): Promise<void> {
  for (const p of edited)
    await pushHistoryVersion(p.id, { title: p.title, body: p.body, savedAt: p.updatedAt });
  await withLocalLock(async () => {
    const cur = await readSyncRecovery();
    const have = new Set(cur.pending.map((p) => p.id));
    for (const p of missing) if (!have.has(p.id)) cur.pending.push(p);
    cur.notice.edits += edited.length;
    await chrome.storage.local.set({ [STORAGE_KEYS.syncRecovery]: cur });
  });
}

/** Called after the kept prompts were written: clear them and count them for the notice. */
export async function settleSyncRecovery(ids: readonly string[], kept: number): Promise<void> {
  await withLocalLock(async () => {
    const cur = await readSyncRecovery();
    const done = new Set(ids);
    cur.pending = cur.pending.filter((p) => !done.has(p.id));
    cur.notice.kept += kept;
    await chrome.storage.local.set({ [STORAGE_KEYS.syncRecovery]: cur });
  });
}

/** The user has seen the notice. */
export async function clearSyncNotice(): Promise<void> {
  await withLocalLock(async () => {
    const cur = await readSyncRecovery();
    cur.notice = { edits: 0, kept: 0 };
    if (cur.pending.length === 0) await chrome.storage.local.remove(STORAGE_KEYS.syncRecovery);
    else await chrome.storage.local.set({ [STORAGE_KEYS.syncRecovery]: cur });
  });
}
