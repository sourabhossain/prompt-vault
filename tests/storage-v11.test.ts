import { beforeEach, describe, expect, it } from 'vitest';
import { MAX_DRAFT_LENGTH, STORAGE_KEYS, TRASH_RETENTION_DAYS } from '../src/shared/constants';
import {
  readHistory,
  readInsights,
  readLastValues,
  readUsageStats,
  recordUsage,
  saveLastValues,
} from '../src/shared/localData';
import {
  createCategory,
  createPrompt,
  deletePrompt,
  emptyTrash,
  getSyncStatus,
  listCategories,
  listPrompts,
  listTrash,
  purgePrompt,
  readDraft,
  saveDraft,
  readVault,
  restorePrompt,
  retrySync,
  updatePrompt,
  writeVault,
} from '../src/shared/storage';
import { installFakeChrome, type FakeChrome } from './helpers/fakeChrome';

// v1.1 storage behaviour: soft delete + Trash, version history, device-only prompts, usage
// stats kept off the synced payload, concurrency safety, and the reversible quota fallback.

let fake: FakeChrome;
beforeEach(() => {
  fake = installFakeChrome();
});

const syncedJson = (): string => JSON.stringify([...fake.sync.__store.entries()]);

describe('trash', () => {
  it('soft-deletes, lists the trash and restores', async () => {
    const { prompt } = await createPrompt({ title: 'Keep me', body: 'x' });
    expect((await deletePrompt(prompt.id)).deleted).toBe(true);
    expect(await listPrompts()).toHaveLength(0);
    expect((await listTrash()).map((p) => p.id)).toEqual([prompt.id]);
    expect((await deletePrompt(prompt.id)).deleted).toBe(false); // already trashed

    expect((await restorePrompt(prompt.id)).restored).toBe(true);
    expect((await listPrompts()).map((p) => p.title)).toEqual(['Keep me']);
    expect(await listTrash()).toHaveLength(0);
  });

  it('purges one prompt and its device-local data', async () => {
    const { prompt } = await createPrompt({ title: 'Gone', body: '{{x}}' });
    await saveLastValues(prompt.id, { x: 'secret value' });
    await recordUsage(
      prompt.id,
      { usageCount: 0, lastUsedAt: 0 },
      { host: 'example.com', chars: 10 },
    );
    expect((await purgePrompt(prompt.id)).purged).toBe(true);
    expect((await readVault()).data.prompts).toHaveLength(0);
    expect(await readLastValues(prompt.id)).toEqual({});
    expect((await readUsageStats())[prompt.id]).toBeUndefined();
  });

  it('empties the trash without touching active prompts', async () => {
    const a = await createPrompt({ title: 'A', body: 'a' });
    await createPrompt({ title: 'B', body: 'b' });
    await deletePrompt(a.prompt.id);
    expect((await emptyTrash()).purged).toBe(1);
    expect((await listPrompts()).map((p) => p.title)).toEqual(['B']);
  });

  it(`auto-purges items older than ${TRASH_RETENTION_DAYS} days on the next write`, async () => {
    const old = await createPrompt({ title: 'Old', body: 'o' });
    await deletePrompt(old.prompt.id);
    // Age the deletion past retention, then trigger any write.
    const vault = await readVault();
    for (const p of vault.data.prompts)
      p.deletedAt = Date.now() - (TRASH_RETENTION_DAYS + 1) * 864e5;
    await writeVault(vault.data);
    await createPrompt({ title: 'Trigger', body: 't' });
    expect((await readVault()).data.prompts.map((p) => p.title)).toEqual(['Trigger']);
  });
});

describe('version history', () => {
  it('keeps the previous title/body when content changes, newest first', async () => {
    const { prompt } = await createPrompt({ title: 'v1', body: 'one' });
    await updatePrompt(prompt.id, { body: 'two' });
    await updatePrompt(prompt.id, { title: 'v3', body: 'three' });
    const history = await readHistory(prompt.id);
    expect(history.map((h) => h.body)).toEqual(['two', 'one']);
  });

  it('does not record a version for metadata-only edits', async () => {
    const { prompt } = await createPrompt({ title: 't', body: 'b' });
    await updatePrompt(prompt.id, { tags: ['x'] });
    expect(await readHistory(prompt.id)).toEqual([]);
  });

  it('stores history only on this device (never in sync)', async () => {
    const { prompt } = await createPrompt({ title: 't', body: 'first body' });
    await updatePrompt(prompt.id, { body: 'second body' });
    expect(syncedJson()).not.toContain('first body');
    expect(fake.local.__store.has(STORAGE_KEYS.history)).toBe(true);
  });
});

describe('device-only prompts', () => {
  it('never writes a local-only prompt to sync, yet lists it', async () => {
    await createPrompt({ title: 'Synced', body: 'public body' });
    await createPrompt({ title: 'Private', body: 'card [PLACEHOLDER]', localOnly: true });
    expect(syncedJson()).toContain('public body');
    expect(syncedJson()).not.toContain('Private');
    const titles = (await listPrompts()).map((p) => p.title).sort();
    expect(titles).toEqual(['Private', 'Synced']);
    expect((await listPrompts()).find((p) => p.title === 'Private')?.localOnly).toBe(true);
  });

  it('moves a prompt into sync when local-only is turned off', async () => {
    const { prompt } = await createPrompt({ title: 'Was private', body: 'b', localOnly: true });
    await updatePrompt(prompt.id, { localOnly: false });
    expect(syncedJson()).toContain('Was private');
  });
});

describe('usage stats & insights', () => {
  it('keeps usage counts device-local so inserts do not churn the sync quota', async () => {
    const { prompt } = await createPrompt({ title: 't', body: 'b' });
    const before = syncedJson();
    await recordUsage(
      prompt.id,
      { usageCount: 0, lastUsedAt: 0 },
      { host: 'example.com', chars: 42 },
    );
    await recordUsage(
      prompt.id,
      { usageCount: 1, lastUsedAt: 0 },
      { host: 'example.com', chars: 8 },
    );
    expect(syncedJson()).toBe(before);
    const listed = (await listPrompts())[0]!;
    expect(listed.usageCount).toBe(2);
    const insights = await readInsights();
    expect(insights.total).toEqual({ inserts: 2, chars: 50 });
    expect(insights.thisWeek.inserts).toBe(2);
  });
});

describe('concurrency', () => {
  it('serializes concurrent writers so no update is lost', async () => {
    await Promise.all(
      Array.from({ length: 12 }, (_v, i) => createPrompt({ title: `P${i}`, body: `${i}` })),
    );
    expect(await listPrompts()).toHaveLength(12);
  });
});

describe('quota fallback', () => {
  it('falls back to local on a quota error and returns to sync on retry', async () => {
    await createPrompt({ title: 'first', body: 'x' });
    fake.sync.__failNextSetWith(new Error('QUOTA_BYTES quota exceeded'));
    const res = await createPrompt({ title: 'second', body: 'y' });
    expect(res.warning?.kind).toBeDefined();
    expect((await getSyncStatus()).mode).toBe('local');
    expect((await listPrompts()).map((p) => p.title).sort()).toEqual(['first', 'second']);

    const retry = await retrySync();
    expect(retry.status.mode).toBe('sync');
    expect(syncedJson()).toContain('second');
    expect((await listPrompts()).map((p) => p.title).sort()).toEqual(['first', 'second']);
  });
});

describe('selection drafts', () => {
  it('flags truncation only above the cap (exactly MAX_DRAFT_LENGTH is not truncated)', async () => {
    expect((await saveDraft('x'.repeat(MAX_DRAFT_LENGTH))).truncated).toBe(false);
    expect((await readDraft())?.truncated).toBe(false);
    expect((await saveDraft('x'.repeat(MAX_DRAFT_LENGTH + 1))).truncated).toBe(true);
    expect((await readDraft())?.body).toHaveLength(MAX_DRAFT_LENGTH);
  });
});

describe('sync meta item size', () => {
  it('never leaves sync torn when categories outgrow the 8 KB meta item', async () => {
    await createPrompt({ title: 'a', body: 'small library' });
    const kinds: string[] = [];
    for (let i = 0; i < 90; i++) {
      const r = await createCategory(`Category number ${i} with a long name`);
      if (r.warning) kinds.push(r.warning.kind);
    }
    expect(kinds).toContain('quota-fallback');
    // Sync still holds one consistent record: every chunk carries the meta's writeId.
    const meta = fake.sync.__store.get(STORAGE_KEYS.meta) as {
      writeId: number;
      chunkCount: number;
    };
    for (let i = 0; i < meta.chunkCount; i++) {
      const chunk = fake.sync.__store.get(`${STORAGE_KEYS.chunkPrefix}${i}`) as { w: number };
      expect(chunk.w).toBe(meta.writeId);
    }
    // And this device kept every category.
    expect((await listCategories()).length).toBe(91);
  });
});
