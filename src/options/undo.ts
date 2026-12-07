import { mutateExtras, setActiveContext, readActiveContext } from '../shared/extras';
import { plural, t } from '../shared/i18n';
import {
  restorePrompt,
  restoreSnapshot,
  undoCreate,
  updateBodies,
  type StorageWarning,
} from '../shared/storage';
import type {
  Block,
  Prompt,
  SavedSearch,
  SiteRule,
  VariableProfile,
  Workflow,
  Workspace,
} from '../shared/types';
import { toast } from '../shared/ui/toast';

// Page-wide Undo for the last few reversible actions (delete, bulk edits, workspace and block
// changes). The toast's Undo button and Ctrl/Cmd+Z (outside text fields) run the same entry.
//
// Each entry is data, not a closure, so it survives a reload of the options page: entries are
// kept in chrome.storage.session (memory only, never written to disk or synced, cleared when the
// browser closes) for UNDO_TTL_MS. Every operation is compare-and-set: it reverts a prompt, block
// or value only while that item is still exactly as the action left it. Anything changed since
// is left alone and reported, so Undo can never destroy later work.

export const UNDO_TTL_MS = 30 * 60 * 1000;
const MAX = 20;
const KEY = 'pv:undo';

export type UndoOp =
  /** Bulk edits, single moves and workspace unassignment: snapshot plus post-action fingerprints. */
  | { kind: 'prompts'; before: Prompt[]; after: Record<string, string> }
  | { kind: 'restore-prompt'; id: string }
  | { kind: 'remove-created'; id: string; fingerprint: string }
  /** Block edits, renames and deletes: each block and prompt body as it was and as it became. */
  | {
      kind: 'blocks';
      blocks: Array<{ id: string; before: Block | null; after: Block | null }>;
      bodies: Array<{ id: string; before: string; after: string }>;
    }
  | { kind: 'workflow'; workflow: Workflow }
  | {
      kind: 'workspace';
      workspace: Workspace;
      prompts: { before: Prompt[]; after: Record<string, string> } | null;
      links: { blocks: string[]; workflows: string[]; siteRules: string[] };
      wasActive: boolean;
    }
  | { kind: 'saved-search'; search: SavedSearch }
  | { kind: 'profile'; profile: VariableProfile; workspaces: string[] }
  | { kind: 'variable'; key: string; values: Record<string, string>; local: boolean }
  | { kind: 'site-rules'; rules: SiteRule[] };

interface Entry {
  id: string;
  label: string;
  at: number;
  op: UndoOp;
}

export interface UndoOutcome {
  ran: boolean;
  /** Items left alone because they changed after the action. */
  conflicts: number;
  /** A storage write failed part way; the entry is back on the stack to try again. */
  failed?: boolean;
}

// Entries too large for session storage stay in this page's memory only (lost on reload).
const volatile: Entry[] = [];
let refresh: () => Promise<void> = async () => {};
let onWarning: (w: StorageWarning | undefined) => void = () => {};

/** The options page tells Undo how to redraw after an entry runs. */
export function setUndoHooks(hooks: {
  refresh: () => Promise<void>;
  warning: (w: StorageWarning | undefined) => void;
}): void {
  refresh = hooks.refresh;
  onWarning = hooks.warning;
}

function session(): chrome.storage.StorageArea | null {
  const area = (chrome.storage as typeof chrome.storage & { session?: chrome.storage.StorageArea })
    .session;
  return area ?? null;
}

let tail: Promise<unknown> = Promise.resolve();
function withUndoLock<T>(task: () => Promise<T>): Promise<T> {
  const locks = (globalThis.navigator as Navigator | undefined)?.locks;
  if (locks && typeof locks.request === 'function')
    return locks.request('pv-undo', task) as Promise<T>;
  const result = tail.then(task, task);
  tail = result.then(
    () => undefined,
    () => undefined,
  );
  return result;
}

async function readStored(): Promise<Entry[]> {
  const area = session();
  if (!area) return [];
  try {
    const raw = (await area.get(KEY))[KEY];
    return Array.isArray(raw) ? (raw as Entry[]) : [];
  } catch {
    return [];
  }
}

async function writeStored(entries: Entry[]): Promise<boolean> {
  const area = session();
  if (!area) return false;
  try {
    if (entries.length === 0) await area.remove(KEY);
    else await area.set({ [KEY]: entries });
    return true;
  } catch {
    return false; // over the session quota: the caller keeps the entry in memory instead
  }
}

const fresh = (e: Entry, now: number): boolean => now - e.at <= UNDO_TTL_MS;

/** Register an undoable action and show the toast offering it. */
export async function offerUndo(message: string, op: UndoOp): Promise<void> {
  const entry: Entry = {
    id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
    label: message,
    at: Date.now(),
    op,
  };
  await withUndoLock(async () => {
    const now = Date.now();
    const kept = (await readStored()).filter((e) => fresh(e, now));
    kept.push(entry);
    while (kept.length > MAX) kept.shift();
    if (!(await writeStored(kept))) {
      volatile.push(entry);
      while (volatile.length > MAX) volatile.shift();
    }
  });
  toast(message, {
    action: { label: t('actionUndo'), run: () => void undoEntry(entry.id) },
  });
}

/** Take an entry off the stack (the newest one, or a given id). Runs under the lock. */
function take(id?: string): Promise<Entry | null> {
  return withUndoLock(async () => {
    const now = Date.now();
    const stored = (await readStored()).filter((e) => fresh(e, now));
    for (let i = volatile.length - 1; i >= 0; i--)
      if (!fresh(volatile[i]!, now)) volatile.splice(i, 1);
    const all = [...stored.map((e) => ({ e, v: false })), ...volatile.map((e) => ({ e, v: true }))];
    all.sort((a, b) => a.e.at - b.e.at);
    const pick = id ? all.find((x) => x.e.id === id) : all[all.length - 1];
    if (!pick) {
      await writeStored(stored);
      return null;
    }
    if (pick.v) volatile.splice(volatile.indexOf(pick.e), 1);
    await writeStored(stored.filter((e) => e.id !== pick.e.id));
    return pick.e;
  });
}

/**
 * Put an entry back after its Undo failed part way. Every step is compare-and-set and safe to
 * repeat, so running it again finishes what is left and never redoes or overwrites anything.
 */
function putBack(entry: Entry): Promise<void> {
  return withUndoLock(async () => {
    const stored = await readStored();
    if (stored.some((e) => e.id === entry.id) || volatile.some((e) => e.id === entry.id)) return;
    stored.push(entry);
    stored.sort((a, b) => a.at - b.at);
    while (stored.length > MAX) stored.shift();
    if (!(await writeStored(stored))) volatile.push(entry);
  });
}

export async function canUndo(): Promise<boolean> {
  const now = Date.now();
  return (await readStored()).some((e) => fresh(e, now)) || volatile.some((e) => fresh(e, now));
}

/** Undo the most recent action (Ctrl/Cmd+Z). */
export function undoLast(): Promise<UndoOutcome> {
  return run(undefined);
}

/** Undo a specific action (the toast's button: the one the toast is about, not the newest). */
export function undoEntry(id: string): Promise<UndoOutcome> {
  return run(id);
}

async function run(id: string | undefined): Promise<UndoOutcome> {
  const entry = await take(id);
  if (!entry) {
    toast(t('undoNothing'), { tone: 'info' });
    return { ran: false, conflicts: 0 };
  }
  let result: UndoResult;
  try {
    result = await applyUndo(entry.op);
  } catch {
    await putBack(entry);
    await refresh().catch(() => undefined);
    toast(t('undoFailedRetry', entry.label), {
      tone: 'error',
      action: { label: t('actionTryAgain'), run: () => void undoEntry(entry.id) },
    });
    return { ran: true, conflicts: 0, failed: true };
  }
  // A failed redraw must not report a successful Undo as failed.
  await refresh().catch(() => undefined);
  const { conflicts, movedToTrash } = result;
  if (movedToTrash) toast(t('undoMovedToTrash', entry.label), { tone: 'info' });
  else if (conflicts > 0) toast(plural('undoPartial', conflicts, entry.label), { tone: 'info' });
  else toast(t('undoDone', entry.label), { tone: 'ok' });
  return { ran: true, conflicts };
}

/** Drop every entry (Privacy page "Clear"). */
export async function clearUndo(): Promise<number> {
  return withUndoLock(async () => {
    const n = (await readStored()).length + volatile.length;
    volatile.length = 0;
    await writeStored([]);
    return n;
  });
}

export async function undoCount(): Promise<number> {
  const now = Date.now();
  return (
    (await readStored()).filter((e) => fresh(e, now)).length +
    volatile.filter((e) => fresh(e, now)).length
  );
}

const same = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);

export interface UndoResult {
  /** Items left alone because they changed after the action (or no longer exist). */
  conflicts: number;
  /** "Undo add" found the prompt edited since, so it went to the Trash instead of away. */
  movedToTrash?: boolean;
}

/** Run one operation and report what it could not revert. */
export async function applyUndo(op: UndoOp): Promise<UndoResult> {
  const n = (conflicts: number): UndoResult => ({ conflicts });
  switch (op.kind) {
    case 'prompts': {
      const res = await restoreSnapshot(op.before, op.after);
      onWarning(res.warning);
      return n(res.conflicts.length);
    }
    case 'restore-prompt': {
      const res = await restorePrompt(op.id);
      onWarning(res.warning);
      return n(res.restored ? 0 : 1); // deleted for good meanwhile: nothing to bring back
    }
    case 'remove-created':
      return (await undoCreate(op.id, op.fingerprint)) === 'trashed'
        ? { conflicts: 0, movedToTrash: true }
        : n(0);
    case 'blocks': {
      let conflicts = 0;
      await mutateExtras((x) => {
        conflicts = 0;
        for (const { id, before, after } of op.blocks) {
          const i = x.blocks.findIndex((b) => b.id === id);
          const current = i >= 0 ? x.blocks[i]! : null;
          // Already as it was before the action: an earlier run of this Undo got here.
          const done = before ? !!current && same(current, before) : !current;
          if (after === null) {
            // Deleted by the action: add it back unless its key has been taken since.
            if (done) continue;
            if (current || !before || x.blocks.some((b) => b.key === before.key)) conflicts++;
            else x.blocks.push(before);
          } else if (!current || !same(current, after)) {
            if (!done) conflicts++;
          } else if (before) {
            x.blocks[i] = before;
          } else {
            x.blocks.splice(i, 1);
          }
        }
        return { value: null };
      });
      // The bodies were rewritten to match the blocks (rename, inline on delete). If any block
      // could not be reverted, reverting the bodies would leave them pointing at a key that no
      // longer exists (or at a different block that took it), so they stay as they are.
      if (conflicts > 0) return n(conflicts + op.bodies.length);
      if (op.bodies.length > 0) {
        const res = await updateBodies(
          op.bodies.map((b) => ({ id: b.id, body: b.before, expected: b.after })),
        );
        onWarning(res.warning);
        conflicts += res.conflicts;
      }
      return n(conflicts);
    }
    case 'workflow':
      return n(
        await mutateExtras((x) => {
          const found = x.workflows.find((w) => w.id === op.workflow.id);
          if (found) return { value: same(found, op.workflow) ? 0 : 1, write: false };
          x.workflows.push(op.workflow);
          return { value: 0 };
        }),
      );
    case 'workspace': {
      const conflicts = await mutateExtras((x) => {
        if (!x.workspaces.some((w) => w.id === op.workspace.id)) x.workspaces.push(op.workspace);
        const ws = op.workspace.id;
        // Re-link only items that are still unassigned (none was given another workspace since).
        for (const b of x.blocks)
          if (op.links.blocks.includes(b.id) && !b.workspace) b.workspace = ws;
        for (const f of x.workflows)
          if (op.links.workflows.includes(f.id) && !f.workspace) f.workspace = ws;
        for (const r of x.siteRules)
          if (op.links.siteRules.includes(r.host) && !r.workspace) r.workspace = ws;
        return { value: 0 };
      });
      let promptConflicts = 0;
      if (op.prompts) {
        const res = await restoreSnapshot(op.prompts.before, op.prompts.after);
        onWarning(res.warning);
        promptConflicts = res.conflicts.length;
      }
      if (op.wasActive && (await readActiveContext()).workspaceId === null)
        await setActiveContext({ workspaceId: op.workspace.id });
      return n(conflicts + promptConflicts);
    }
    case 'saved-search':
      return n(
        await mutateExtras((x) => {
          const found = x.savedSearches.find((s) => s.id === op.search.id);
          if (found) return { value: same(found, op.search) ? 0 : 1, write: false };
          x.savedSearches.push(op.search);
          return { value: 0 };
        }),
      );
    case 'profile':
      return n(
        await mutateExtras((x) => {
          const found = x.profiles.find((p) => p.id === op.profile.id);
          if (found) return { value: same(found, op.profile) ? 0 : 1, write: false };
          x.profiles.push(op.profile);
          for (const w of x.workspaces)
            if (op.workspaces.includes(w.id) && !w.profileId) w.profileId = op.profile.id;
          return { value: 0 };
        }),
      );
    case 'variable':
      return n(
        await mutateExtras((x) => {
          let conflicts = 0;
          for (const p of x.profiles) {
            if (!Object.hasOwn(op.values, p.id)) continue;
            if (!Object.hasOwn(p.values, op.key)) p.values[op.key] = op.values[p.id]!;
            else if (p.values[op.key] !== op.values[p.id]) conflicts++;
          }
          if (op.local && !x.localKeys.includes(op.key)) x.localKeys.push(op.key);
          return { value: conflicts };
        }),
      );
    case 'site-rules':
      return n(
        await mutateExtras((x) => {
          let conflicts = 0;
          for (const r of op.rules) {
            const found = x.siteRules.find((y) => y.host === r.host);
            if (!found) x.siteRules.push(r);
            else if (!same(found, r)) conflicts++;
          }
          return { value: conflicts };
        }),
      );
  }
}
