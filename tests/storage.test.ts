import { beforeEach, describe, expect, it } from 'vitest';
import {
  clearDraft,
  createCategory,
  createPrompt,
  deleteCategory,
  deletePrompt,
  duplicatePrompt,
  getMeta,
  importData,
  listCategories,
  listPrompts,
  purgePrompt,
  readDraft,
  readVault,
  renameCategory,
  saveDraft,
  setPinned,
  updatePrompt,
  updateSettings,
  writeVault,
} from '../src/shared/storage';
import {
  DEFAULT_SETTINGS,
  MAX_DRAFT_LENGTH,
  SAFE_CHUNK_BYTES,
  STORAGE_KEYS,
} from '../src/shared/constants';
import { recordUsage } from '../src/shared/localData';

/** Record one insertion the way the service worker does (device-local usage stats). */
async function incrementUsage(id: string): Promise<void> {
  const p = (await listPrompts()).find((x) => x.id === id)!;
  await recordUsage(id, { usageCount: p.usageCount, lastUsedAt: p.lastUsedAt });
}
import type { ChunkRecord, Prompt, StorageMeta, VaultData } from '../src/shared/types';

// A minimal in-memory stand-in for chrome.storage.StorageArea. It implements exactly
// the get/set/remove surface that storage.ts uses, plus test hooks to simulate a
// quota failure and to reach into the raw store for torn-write simulation.
interface FakeArea {
  get(keys?: string | string[] | null): Promise<Record<string, unknown>>;
  set(obj: Record<string, unknown>): Promise<void>;
  remove(keys: string | string[]): Promise<void>;
  __store: Map<string, unknown>;
  __failNextSetWith(err: Error | null): void;
}

function makeArea(): FakeArea {
  const store = new Map<string, unknown>();
  let failNext: Error | null = null;
  return {
    async get(keys) {
      if (keys == null) {
        return Object.fromEntries([...store.entries()].map(([k, v]) => [k, structuredClone(v)]));
      }
      const list = Array.isArray(keys) ? keys : [keys];
      const out: Record<string, unknown> = {};
      for (const k of list) {
        if (store.has(k)) out[k] = structuredClone(store.get(k));
      }
      return out;
    },
    async set(obj) {
      if (failNext) {
        const err = failNext;
        failNext = null;
        throw err;
      }
      for (const [k, v] of Object.entries(obj)) store.set(k, structuredClone(v));
    },
    async remove(keys) {
      const list = Array.isArray(keys) ? keys : [keys];
      for (const k of list) store.delete(k);
    },
    __store: store,
    __failNextSetWith(err) {
      failNext = err;
    },
  };
}

let sync: FakeArea;
let local: FakeArea;

beforeEach(() => {
  sync = makeArea();
  local = makeArea();
  // Justified cast: the fake exposes precisely the StorageArea surface storage.ts calls.
  (globalThis as unknown as { chrome: unknown }).chrome = { storage: { sync, local } };
});

function mkPrompt(id: string, body: string): Prompt {
  return {
    id,
    title: id,
    body,
    category: 'general',
    tags: [],
    pinned: false,
    createdAt: 1,
    updatedAt: 1,
    lastUsedAt: 1,
    usageCount: 0,
  };
}

function vault(prompts: Prompt[]): VaultData {
  return {
    schemaVersion: 1,
    prompts,
    categories: [{ id: 'general', name: 'General', createdAt: 1 }],
    settings: { ...DEFAULT_SETTINGS, focusIconMode: 'all', focusIconAllowlist: [] },
  };
}

describe('storage repository', () => {
  it('seeds an empty vault on first run', async () => {
    const { data, warning } = await readVault();
    expect(warning).toBeUndefined();
    expect(data.prompts).toEqual([]);
    expect(data.categories.map((c) => c.id)).toContain('general');
  });

  it('round-trips prompts through a single-chunk write', async () => {
    const data = vault([mkPrompt('a', 'hello'), mkPrompt('b', 'world 😀')]);
    const res = await writeVault(data);
    expect(res.warning).toBeUndefined();

    const read = await readVault();
    expect(read.warning).toBeUndefined();
    expect(read.data.prompts).toEqual(data.prompts);
    expect(read.data.settings).toEqual(data.settings);
  });

  it('round-trips prompts that span multiple chunks', async () => {
    const big = 'x'.repeat(SAFE_CHUNK_BYTES * 3); // forces >= 3 chunks
    const data = vault([mkPrompt('big', big)]);
    await writeVault(data);

    const meta = await getMeta();
    expect(meta && meta.chunkCount).toBeGreaterThan(1);

    const read = await readVault();
    expect(read.data.prompts[0]!.body).toBe(big);
  });

  it('increments writeId on each successful write', async () => {
    await writeVault(vault([mkPrompt('a', '1')]));
    const first = (await getMeta())!.writeId;
    await writeVault(vault([mkPrompt('a', '2')]));
    const second = (await getMeta())!.writeId;
    expect(second).toBe(first + 1);
  });

  it('recovers from the last-known-good cache when a write is torn (writeId mismatch)', async () => {
    await writeVault(vault([mkPrompt('a', 'first')]));
    await writeVault(vault([mkPrompt('a', 'second')])); // LKG now holds "second"

    // Simulate a torn write: corrupt chunk 0's writeId so it no longer matches meta.
    const chunk0Key = `${STORAGE_KEYS.chunkPrefix}0`;
    const chunk0 = sync.__store.get(chunk0Key) as ChunkRecord;
    chunk0.w = 999_999;
    sync.__store.set(chunk0Key, chunk0);

    const read = await readVault();
    expect(read.warning?.kind).toBe('recovered-from-cache');
    expect(read.data.prompts).toEqual([mkPrompt('a', 'second')]);
  });

  it('reports data-lost (not a throw) when torn and no cache exists', async () => {
    await writeVault(vault([mkPrompt('a', 'only')]));
    // Wipe the LKG cache, then tear the write.
    local.__store.delete(STORAGE_KEYS.lastKnownGood);
    const meta = sync.__store.get(STORAGE_KEYS.meta) as StorageMeta;
    meta.writeId = 424_242;
    sync.__store.set(STORAGE_KEYS.meta, meta);

    const read = await readVault();
    expect(read.warning?.kind).toBe('data-lost');
    expect(read.data.prompts).toEqual([]);
  });

  it('normalizes a missing lastUsedAt to createdAt on read (pre-field v1 data)', async () => {
    // Simulate a vault written before lastUsedAt existed: craft meta + chunk directly.
    const oldPrompt = {
      id: 'x',
      title: 'Old',
      body: '',
      category: 'general',
      tags: [],
      createdAt: 555,
      updatedAt: 555,
      usageCount: 0,
      // NOTE: no lastUsedAt; this is the pre-field shape.
    };
    sync.__store.set(STORAGE_KEYS.meta, {
      schemaVersion: 1,
      writeId: 1,
      chunkCount: 1,
      categories: [{ id: 'general', name: 'General', createdAt: 1 }],
      settings: {
        triggerSequence: '//',
        contentEditableEnabled: true,
        showFocusIcon: true,
        blocklist: [],
      },
      updatedAt: 555,
    });
    sync.__store.set(`${STORAGE_KEYS.chunkPrefix}0`, {
      w: 1,
      i: 0,
      d: JSON.stringify([oldPrompt]),
    });

    const read = await readVault();
    expect(read.warning).toBeUndefined();
    expect(read.data.prompts[0]!.lastUsedAt).toBe(555);
  });

  it('normalizes missing settings fields to defaults on read', async () => {
    // Settings persisted before showFocusIcon existed (raw store, no field).
    sync.__store.set(STORAGE_KEYS.meta, {
      schemaVersion: 1,
      writeId: 1,
      chunkCount: 1,
      categories: [{ id: 'general', name: 'General', createdAt: 1 }],
      settings: { triggerSequence: '//', contentEditableEnabled: true, blocklist: [] },
      updatedAt: 1,
    });
    sync.__store.set(`${STORAGE_KEYS.chunkPrefix}0`, { w: 1, i: 0, d: '[]' });

    const read = await readVault();
    expect(read.data.settings.showFocusIcon).toBe(true);
  });

  it('derives focusIconMode from a legacy showFocusIcon on read (existing users keep behavior)', async () => {
    // Pre-v1.0.2 meta: has showFocusIcon, no focusIconMode. true must read as "all".
    const legacyMeta = (showFocusIcon: boolean) => ({
      schemaVersion: 1,
      writeId: 1,
      chunkCount: 1,
      categories: [{ id: 'general', name: 'General', createdAt: 1 }],
      settings: {
        triggerSequence: '//',
        contentEditableEnabled: true,
        showFocusIcon,
        blocklist: [],
      },
      updatedAt: 1,
    });

    sync.__store.set(STORAGE_KEYS.meta, legacyMeta(true));
    sync.__store.set(`${STORAGE_KEYS.chunkPrefix}0`, { w: 1, i: 0, d: '[]' });
    expect((await readVault()).data.settings.focusIconMode).toBe('all');

    sync.__store.set(STORAGE_KEYS.meta, legacyMeta(false));
    expect((await readVault()).data.settings.focusIconMode).toBe('off');
  });

  it('seeds a fresh vault with allowlist mode and the default allowlist', async () => {
    // No meta anywhere => first run. Fresh installs default to the allowlist, NOT "all".
    const { data } = await readVault();
    expect(data.settings.focusIconMode).toBe('allowlist');
    expect(data.settings.focusIconAllowlist).toContain('claude.ai');
    expect(data.settings.focusIconAllowlist.length).toBeGreaterThan(1);
  });

  it('derives focusIconMode from a legacy LKG snapshot during recovery', async () => {
    // Write a valid vault, then overwrite the LKG with a pre-field snapshot and tear the
    // primary so recovery reads the LKG through stripLkg (which must derive the mode).
    await writeVault(vault([mkPrompt('a', 'x')]));
    local.__store.set(STORAGE_KEYS.lastKnownGood, {
      schemaVersion: 1,
      writeId: 5,
      savedAt: 1,
      prompts: [mkPrompt('a', 'x')],
      categories: [{ id: 'general', name: 'General', createdAt: 1 }],
      settings: {
        triggerSequence: '//',
        contentEditableEnabled: true,
        showFocusIcon: false,
        blocklist: [],
      },
    });
    const meta = sync.__store.get(STORAGE_KEYS.meta) as StorageMeta;
    meta.writeId = 999_999; // tear the primary
    sync.__store.set(STORAGE_KEYS.meta, meta);

    const read = await readVault();
    expect(read.warning?.kind).toBe('recovered-from-cache');
    expect(read.data.settings.focusIconMode).toBe('off');
  });

  it('falls back to local storage when the sync quota is exceeded', async () => {
    sync.__failNextSetWith(new Error('QUOTA_BYTES quota exceeded'));

    const data = vault([mkPrompt('a', 'needs more room')]);
    const res = await writeVault(data);
    expect(res.warning?.kind).toBe('quota-fallback');
    expect(local.__store.get(STORAGE_KEYS.fallbackFlag)).toBe(true);
    expect(local.__store.has(STORAGE_KEYS.meta)).toBe(true);

    // Subsequent reads transparently come from local.
    const read = await readVault();
    expect(read.warning).toBeUndefined();
    expect(read.data.prompts).toEqual(data.prompts);
  });
});

describe('prompt & category CRUD', () => {
  it('creates and lists prompts with a default category', async () => {
    const { prompt } = await createPrompt({ title: 'Hello', body: 'World' });
    expect(prompt.id).toBeTruthy();
    expect(prompt.category).toBe('general');
    expect(prompt.usageCount).toBe(0);
    expect((await listPrompts()).map((p) => p.title)).toEqual(['Hello']);
  });

  it('updates a prompt', async () => {
    const { prompt } = await createPrompt({ title: 'A', body: 'x' });
    const { prompt: updated } = await updatePrompt(prompt.id, { title: 'B', tags: ['t'] });
    expect(updated?.title).toBe('B');
    expect(updated?.tags).toEqual(['t']);
    expect((await listPrompts())[0]!.title).toBe('B');
  });

  it('returns null when updating a missing prompt', async () => {
    const { prompt } = await updatePrompt('nope', { title: 'x' });
    expect(prompt).toBeNull();
  });

  it('never loses a prompt made device-only when the device-only write fails (PV-101)', async () => {
    const { prompt } = await createPrompt({ title: 'Secret', body: 'keep me' });
    const realSet = local.set.bind(local);
    local.set = async (obj) => {
      if (STORAGE_KEYS.localPrompts in obj) throw new Error('local write failed');
      return realSet(obj);
    };
    await expect(updatePrompt(prompt.id, { localOnly: true })).rejects.toThrow();
    local.set = realSet;
    expect((await listPrompts()).map((p) => p.body)).toEqual(['keep me']);
  });

  it('keeps a device-only prompt when moving it back to sync fails (PV-101)', async () => {
    const { prompt } = await createPrompt({ title: 'Secret', body: 'keep me', localOnly: true });
    sync.__failNextSetWith(new Error('sync unavailable'));
    await expect(updatePrompt(prompt.id, { localOnly: false })).rejects.toThrow();
    const after = await listPrompts();
    expect(after.map((p) => [p.body, p.localOnly])).toEqual([['keep me', true]]);
  });

  it('returning from local fallback keeps deletes and categories made elsewhere (PV-103)', async () => {
    await createPrompt({ title: 'A', body: 'a' });
    const { prompt: b } = await createPrompt({ title: 'B', body: 'b' });
    sync.__failNextSetWith(new Error('QUOTA_BYTES quota exceeded'));
    await createPrompt({ title: 'C', body: 'c' });
    expect(local.__store.get(STORAGE_KEYS.fallbackFlag)).toBe(true);
    const meta = sync.__store.get(STORAGE_KEYS.meta) as StorageMeta;
    meta.categories = [...meta.categories, { id: 'laptop', name: 'From laptop', createdAt: 5 }];
    sync.__store.set(STORAGE_KEYS.meta, meta);
    expect((await listPrompts()).map((p) => p.title).sort()).toEqual(['A', 'B', 'C']);

    await purgePrompt(b.id);

    expect(local.__store.has(STORAGE_KEYS.fallbackFlag)).toBe(false);
    expect((await listPrompts()).map((p) => p.title).sort()).toEqual(['A', 'C']);
    expect((await listCategories()).map((c) => c.id)).toContain('laptop');
  });

  it('does not edit a prompt that is in the Trash (PV-100)', async () => {
    const { prompt } = await createPrompt({ title: 'A', body: 'old' });
    await deletePrompt(prompt.id);
    const { prompt: updated } = await updatePrompt(prompt.id, { body: 'new' });
    expect(updated).toBeNull();
    const raw = (await readVault()).data.prompts.find((p) => p.id === prompt.id);
    expect(raw?.body).toBe('old');
  });

  it('deletes a prompt (and reports when nothing was deleted)', async () => {
    const { prompt } = await createPrompt({ title: 'A', body: 'x' });
    expect((await deletePrompt(prompt.id)).deleted).toBe(true);
    expect(await listPrompts()).toEqual([]);
    expect((await deletePrompt('nope')).deleted).toBe(false);
  });

  it('duplicates a prompt with a new id, "(copy)" title, and reset usage', async () => {
    const { prompt } = await createPrompt({ title: 'Orig', body: 'x', tags: ['t'] });
    await incrementUsage(prompt.id);
    const { prompt: copy } = await duplicatePrompt(prompt.id);
    expect(copy?.id).not.toBe(prompt.id);
    expect(copy?.title).toBe('Orig (copy)');
    expect(copy?.usageCount).toBe(0);
    expect(copy?.tags).toEqual(['t']);
    expect(await listPrompts()).toHaveLength(2);
  });

  it('increments usage count and lastUsedAt', async () => {
    const { prompt } = await createPrompt({ title: 'A', body: 'x' });
    await incrementUsage(prompt.id);
    const after = (await listPrompts()).find((p) => p.id === prompt.id)!;
    expect(after.usageCount).toBe(1);
    expect(after.lastUsedAt).toBeGreaterThanOrEqual(prompt.lastUsedAt);
  });

  it('creates categories and dedupes by name (case-insensitive)', async () => {
    const { category: c1 } = await createCategory('Work');
    const { category: c2 } = await createCategory('work');
    expect(c2.id).toBe(c1.id);
    const names = (await listCategories()).map((c) => c.name.toLowerCase());
    expect(names.filter((n) => n === 'work')).toHaveLength(1);
  });

  it('toggles pinned and normalizes it to false for pre-field data', async () => {
    const { prompt } = await createPrompt({ title: 'a', body: 'x' });
    expect(prompt.pinned).toBe(false);
    await setPinned(prompt.id, true);
    expect((await listPrompts())[0]!.pinned).toBe(true);
  });
});

describe('capture-selection draft', () => {
  it('saves, reads, and clears a draft', async () => {
    const { truncated } = await saveDraft('hello selection');
    expect(truncated).toBe(false);
    expect(await readDraft()).toEqual({ title: '', body: 'hello selection', truncated: false });
    await clearDraft();
    expect(await readDraft()).toBeNull();
  });

  it('truncates an over-long selection to the cap', async () => {
    const { truncated } = await saveDraft('x'.repeat(MAX_DRAFT_LENGTH + 500));
    expect(truncated).toBe(true);
    const draft = (await readDraft())!;
    expect(draft.body.length).toBe(MAX_DRAFT_LENGTH);
    expect(draft.truncated).toBe(true);
  });

  it('reads a pre-1.1 string draft and stores a title for "Create …"', async () => {
    await local.set({ [STORAGE_KEYS.draft]: 'legacy text' });
    expect(await readDraft()).toEqual({ title: '', body: 'legacy text', truncated: false });
    await saveDraft({ title: 'From browse' });
    expect(await readDraft()).toEqual({ title: 'From browse', body: '', truncated: false });
  });
});

describe('category, settings & import operations', () => {
  it('renames a category', async () => {
    const { category } = await createCategory('Work');
    const { category: renamed } = await renameCategory(category.id, 'Job');
    expect(renamed?.name).toBe('Job');
    expect((await listCategories()).find((c) => c.id === category.id)?.name).toBe('Job');
  });

  it('deletes a category and reassigns its prompts to General', async () => {
    const { category } = await createCategory('Work');
    await createPrompt({ title: 'a', body: 'x', category: category.id });
    await createPrompt({ title: 'b', body: 'y', category: category.id });
    const { deleted, reassigned } = await deleteCategory(category.id);
    expect(deleted).toBe(true);
    expect(reassigned).toBe(2);
    expect((await listCategories()).some((c) => c.id === category.id)).toBe(false);
    expect((await listPrompts()).every((p) => p.category === 'general')).toBe(true);
  });

  it('refuses to delete the default General category', async () => {
    const { deleted } = await deleteCategory('general');
    expect(deleted).toBe(false);
  });

  it('updates settings', async () => {
    const { settings } = await updateSettings({ triggerSequence: ';;', blocklist: ['a.com'] });
    expect(settings.triggerSequence).toBe(';;');
    expect(settings.blocklist).toEqual(['a.com']);
    expect((await readVault()).data.settings.triggerSequence).toBe(';;');
  });

  it('imports prompts atomically, skipping duplicate ids', async () => {
    const { prompt } = await createPrompt({ title: 'existing', body: 'x' });
    const incoming = {
      prompts: [
        { ...prompt, title: 'should-not-overwrite' },
        {
          id: 'new-1',
          title: 'New',
          body: 'z',
          category: 'general',
          tags: [],
          pinned: false,
          createdAt: 1,
          updatedAt: 1,
          lastUsedAt: 1,
          usageCount: 0,
        },
      ],
      categories: [],
    };
    const { imported, skipped } = await importData(incoming);
    expect(imported).toBe(1);
    expect(skipped).toBe(1);
    const prompts = await listPrompts();
    expect(prompts).toHaveLength(2);
    expect(prompts.find((p) => p.id === prompt.id)?.title).toBe('existing'); // not overwritten
  });
});
