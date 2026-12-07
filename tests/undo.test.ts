import { beforeEach, describe, expect, it, vi } from 'vitest';
import { installFakeChrome, type FakeChrome } from './helpers/fakeChrome';
import {
  bulkUpdate,
  createPrompt,
  emptyTrash,
  purgePrompt,
  listPrompts,
  listTrash,
  readVault,
  restoreSnapshot,
  undoCreate,
  updatePrompt,
} from '../src/shared/storage';
import { readUsageStats, recordUsage } from '../src/shared/localData';
import { mutateExtras, readExtras } from '../src/shared/extras';
import { applyUndo } from '../src/options/undo';
import type { Block } from '../src/shared/types';

let fake: FakeChrome;
beforeEach(() => {
  fake = installFakeChrome();
});

async function two(): Promise<[string, string]> {
  const a = await createPrompt({ title: 'A', body: 'alpha' });
  const b = await createPrompt({ title: 'B', body: 'beta' });
  return [a.prompt.id, b.prompt.id];
}

describe('Undo never overwrites a later change (stale undo)', () => {
  it('restores untouched prompts and skips one edited after the action', async () => {
    const [a, b] = await two();
    const res = await bulkUpdate([a, b], { kind: 'pin', pinned: true });
    await updatePrompt(a, { body: 'alpha, edited after the bulk action' });
    const undo = await restoreSnapshot(res.before, res.after);
    expect(undo.restored).toBe(1);
    expect(undo.conflicts).toEqual([a]);
    const byId = new Map((await listPrompts()).map((p) => [p.id, p]));
    expect(byId.get(a)!.body).toBe('alpha, edited after the bulk action');
    expect(byId.get(a)!.pinned).toBe(true);
    expect(byId.get(b)!.pinned).toBe(false);
  });

  it('does not treat a use of the prompt as a conflict, and keeps its usage', async () => {
    const [a] = await two();
    const res = await bulkUpdate([a], { kind: 'add-tag', tag: 'x' });
    await recordUsage(a, { usageCount: 0, lastUsedAt: 0 });
    const undo = await restoreSnapshot(res.before, res.after);
    expect(undo.conflicts).toEqual([]);
    const p = (await listPrompts()).find((x) => x.id === a)!;
    expect(p.tags).toEqual([]);
    expect((await readUsageStats())[a]?.u).toBe(1);
  });

  it('undoing a trash brings back the prompt even after the Trash was emptied', async () => {
    const [a] = await two();
    const res = await bulkUpdate([a], { kind: 'trash' });
    const { data } = await readVault();
    expect(data.prompts.find((p) => p.id === a)?.deletedAt).toBeTypeOf('number');
    expect((await emptyTrash()).purged).toBe(1);
    expect((await readVault()).data.prompts.some((p) => p.id === a)).toBe(false);
    const undo = await restoreSnapshot(res.before, res.after);
    expect(undo.restored).toBe(1);
    expect((await listPrompts()).some((p) => p.id === a)).toBe(true);
  });

  it('undoing "add" moves an edited prompt to the Trash instead of deleting it', async () => {
    const { prompt, fingerprint } = await createPrompt({ title: 'T', body: 'template' });
    await updatePrompt(prompt.id, { body: 'my own words' });
    expect(await undoCreate(prompt.id, fingerprint)).toBe('trashed');
    const trashed = (await listTrash()).find((p) => p.id === prompt.id);
    expect(trashed?.body).toBe('my own words');
  });

  it('undoing "add" removes a prompt nobody changed', async () => {
    const { prompt, fingerprint } = await createPrompt({ title: 'T', body: 'template' });
    expect(await undoCreate(prompt.id, fingerprint)).toBe('removed');
    const { data } = await readVault();
    expect(data.prompts.some((p) => p.id === prompt.id)).toBe(false);
  });
});

describe('Undo stack survives a page reload', () => {
  async function freshUndoModule(): Promise<typeof import('../src/options/undo')> {
    vi.resetModules();
    return import('../src/options/undo');
  }

  it('an action offered before a reload can be undone after it', async () => {
    const [a, b] = await two();
    const res = await bulkUpdate([a, b], { kind: 'pin', pinned: true });
    const first = await freshUndoModule();
    await first.offerUndo('Pinned 2 prompts', {
      kind: 'prompts',
      before: res.before,
      after: res.after,
    });
    // Reload: a new page loads the module again; the stack comes from session storage.
    const second = await freshUndoModule();
    expect(await second.canUndo()).toBe(true);
    const out = await second.undoLast();
    expect(out).toMatchObject({ ran: true, conflicts: 0 });
    expect((await listPrompts()).every((p) => !p.pinned)).toBe(true);
    expect(await second.canUndo()).toBe(false);
  });

  it('keeps entries only in session storage, never in sync or local', async () => {
    const [a] = await two();
    const res = await bulkUpdate([a], { kind: 'pin', pinned: true });
    const mod = await freshUndoModule();
    await mod.offerUndo('Pinned', { kind: 'prompts', before: res.before, after: res.after });
    expect(JSON.stringify([...fake.session.__store.entries()])).toContain('alpha');
    expect(JSON.stringify([...fake.local.__store.keys()])).not.toContain('undo');
    expect(JSON.stringify([...fake.sync.__store.keys()])).not.toContain('undo');
  });

  it('drops entries older than the time limit', async () => {
    const [a] = await two();
    const res = await bulkUpdate([a], { kind: 'pin', pinned: true });
    const mod = await freshUndoModule();
    await mod.offerUndo('Pinned', { kind: 'prompts', before: res.before, after: res.after });
    const now = Date.now();
    vi.spyOn(Date, 'now').mockReturnValue(now + mod.UNDO_TTL_MS + 1000);
    try {
      expect(await mod.canUndo()).toBe(false);
      expect((await mod.undoLast()).ran).toBe(false);
      expect((await listPrompts()).find((p) => p.id === a)!.pinned).toBe(true);
    } finally {
      vi.restoreAllMocks();
    }
  });

  it('runs each entry once, even when two pages press Undo together', async () => {
    const [a] = await two();
    const res = await bulkUpdate([a], { kind: 'pin', pinned: true });
    const mod = await freshUndoModule();
    await mod.offerUndo('Pinned', { kind: 'prompts', before: res.before, after: res.after });
    const [x, y] = await Promise.all([mod.undoLast(), mod.undoLast()]);
    expect([x.ran, y.ran].filter(Boolean)).toHaveLength(1);
  });
});

describe('Undo results say what really happened', () => {
  const block = (key: string, body: string): Block => ({
    id: 'blk',
    key,
    title: key,
    body,
    createdAt: 1,
    updatedAt: 1,
  });

  it('leaves prompt bodies alone when the renamed block changed since (no dangling reference)', async () => {
    // State after "rename sign -> signoff": the block has the new key, the prompt uses it.
    const renamed = block('signoff', 'Regards');
    await mutateExtras((x) => {
      x.blocks = [structuredClone(renamed)];
      return { value: null };
    });
    const { prompt } = await createPrompt({ title: 'Mail', body: 'Hi {{block:signoff}}' });
    // Then the user edits the block again.
    await mutateExtras((x) => {
      x.blocks[0]!.body = 'Best regards';
      return { value: null };
    });
    const out = await applyUndo({
      kind: 'blocks',
      blocks: [{ id: 'blk', before: block('sign', 'Regards'), after: renamed }],
      bodies: [{ id: prompt.id, before: 'Hi {{block:sign}}', after: 'Hi {{block:signoff}}' }],
    });
    expect(out.conflicts).toBe(2);
    expect((await readExtras()).blocks[0]!.key).toBe('signoff');
    expect((await listPrompts()).find((p) => p.id === prompt.id)!.body).toBe(
      'Hi {{block:signoff}}',
    );
  });

  it('reverts the block and the bodies together when nothing changed since', async () => {
    const renamed = block('signoff', 'Regards');
    await mutateExtras((x) => {
      x.blocks = [structuredClone(renamed)];
      return { value: null };
    });
    const { prompt } = await createPrompt({ title: 'Mail', body: 'Hi {{block:signoff}}' });
    const out = await applyUndo({
      kind: 'blocks',
      blocks: [{ id: 'blk', before: block('sign', 'Regards'), after: renamed }],
      bodies: [{ id: prompt.id, before: 'Hi {{block:sign}}', after: 'Hi {{block:signoff}}' }],
    });
    expect(out.conflicts).toBe(0);
    expect((await readExtras()).blocks[0]!.key).toBe('sign');
    expect((await listPrompts()).find((p) => p.id === prompt.id)!.body).toBe('Hi {{block:sign}}');
  });

  it('reports "moved to the Trash", not "left as it is", when an added prompt was edited', async () => {
    const { prompt, fingerprint } = await createPrompt({ title: 'T', body: 'template' });
    await updatePrompt(prompt.id, { body: 'my own words' });
    const out = await applyUndo({ kind: 'remove-created', id: prompt.id, fingerprint });
    expect(out).toEqual({ conflicts: 0, movedToTrash: true });
  });

  it('counts a conflict when the prompt to bring back was deleted for good meanwhile', async () => {
    const [a] = await two();
    await bulkUpdate([a], { kind: 'trash' });
    await purgePrompt(a);
    expect(await applyUndo({ kind: 'restore-prompt', id: a })).toEqual({ conflicts: 1 });
  });
});

describe('Undo stack size', () => {
  it('keeps the 20 most recent entries', async () => {
    vi.resetModules();
    const mod = await import('../src/options/undo');
    for (let i = 0; i < 25; i++)
      await mod.offerUndo(`Action ${i}`, { kind: 'site-rules', rules: [] });
    expect(await mod.undoCount()).toBe(20);
  });
});
