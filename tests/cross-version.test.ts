import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { installFakeChrome, makeArea, type FakeArea, type FakeChrome } from './helpers/fakeChrome';
import * as v12 from '../src/shared/storage';
import { mergeImport, validateImport } from '../src/shared/importExport';
import { mutateExtras, readExtras } from '../src/shared/extras';
import type { Extras } from '../src/shared/types';
import { oldSourceDir } from './helpers/oldSource.mjs';

// Cross-version safety, tested with the REAL code of earlier releases (extracted with
// `git archive` from their commits), not a model of it. Two devices share one
// chrome.storage.sync area; each has its own chrome.storage.local, as in Chrome. Device A runs
// 1.2. Device B runs an older version: 1.0.2 (the last version published to the store) or 1.1.0.
// Every test asks: after the older version writes, has anything 1.2 stored been lost or changed?
//
// This proves what the older storage code does with 1.2 data. Chrome Sync itself (propagation
// order, two live browsers writing at once) is not simulated; DATA_INTEGRITY_REPORT.md lists what
// that leaves unverified.

const OLD = [
  { version: '1.0.2', commit: '16cefa1' },
  { version: '1.1.0', commit: 'ac89939' },
] as const;

type Storage = typeof import('../src/shared/storage');
interface OldBuild {
  storage: Storage;
}
const builds = new Map<string, OldBuild>();

async function load(commit: string): Promise<OldBuild> {
  const src = oldSourceDir(commit);
  return {
    storage: (await import(/* @vite-ignore */ `${src}/shared/storage.ts`)) as Storage,
  };
}

beforeAll(async () => {
  for (const o of OLD) builds.set(o.version, await load(o.commit));
}, 120_000);

let fake: FakeChrome;
let localA: FakeArea;
let localB: FakeArea;
const chromeStorage = (): { local: FakeArea } =>
  (globalThis as unknown as { chrome: { storage: { local: FakeArea } } }).chrome.storage;
/** Run `fn` as device A (1.2) or device B (older): swap in that device's local area. */
async function onDevice<T>(device: 'A' | 'B', fn: () => Promise<T>): Promise<T> {
  chromeStorage().local = device === 'A' ? localA : localB;
  return fn();
}

beforeEach(() => {
  fake = installFakeChrome();
  localA = fake.local;
  localB = makeArea('local');
});

const NEW_SETTINGS = {
  contextRanking: false,
  historyEnabled: false,
  historyDays: 90,
  statsEnabled: false,
  defaultSort: 'alphabetical' as const,
};

interface Seeded {
  ids: { a: string; b: string; c: string; trashed: string; local: string };
  extras: Extras;
}

async function seed12(): Promise<Seeded> {
  return onDevice('A', async () => {
    const work = (await v12.createCategory('Work')).category.id;
    const a = await v12.createPrompt({
      title: 'Reply',
      body: 'Hi {{profile.name}}, {{block:sign}}',
      category: work,
      tags: ['mail', 'বাংলা'],
      shortcut: 'reply',
      workspace: 'ws-client',
      sourceUrl: 'https://example.com/path?token=[TOKEN]#x',
    });
    const b = await v12.createPrompt({ title: 'Plain', body: 'plain', workspace: 'ws-client' });
    const c = await v12.createPrompt({ title: 'Third', body: 'third', workspace: 'ws-client' });
    const trashed = await v12.createPrompt({ title: 'Binned', body: 'binned' });
    await v12.deletePrompt(trashed.prompt.id);
    const local = await v12.createPrompt({ title: 'Mine', body: 'device only', localOnly: true });
    await v12.updateSettings(NEW_SETTINGS);
    await mutateExtras((x) => {
      x.workspaces.push({ id: 'ws-client', name: 'Client', createdAt: 1 });
      x.blocks.push({
        id: 'b1',
        key: 'sign',
        title: 'Sign',
        body: 'Rahim',
        createdAt: 1,
        updatedAt: 1,
      });
      x.blocks.push({
        id: 'b2',
        key: 'private',
        title: 'Private',
        body: 'device block',
        localOnly: true,
        createdAt: 1,
        updatedAt: 1,
      });
      x.profiles.push({ id: 'p1', name: 'Work', values: { name: 'Rahim', phone: '[PHONE]' } });
      x.localKeys.push('phone');
      x.workflows.push({
        id: 'w1',
        name: 'Flow',
        steps: [{ id: 's1', title: 'Step', promptId: c.prompt.id }],
        createdAt: 1,
        updatedAt: 1,
      });
      x.siteRules.push({ host: 'example.com', paused: true });
      return { value: undefined };
    });
    return {
      ids: {
        a: a.prompt.id,
        b: b.prompt.id,
        c: c.prompt.id,
        trashed: trashed.prompt.id,
        local: local.prompt.id,
      },
      extras: await readExtras(),
    };
  });
}

describe.each(OLD)('a $version device writing to a library that 1.2 created', ({ version }) => {
  const old = (): OldBuild => builds.get(version)!;

  it('keeps workspaces, source URLs, tags, shortcuts, the new settings and every extras record', async () => {
    const { ids, extras } = await seed12();
    await onDevice('B', async () => {
      const s = old().storage;
      const read = await s.readVault();
      expect(read.data.prompts.map((p) => p.id)).toEqual(
        expect.arrayContaining([ids.a, ids.b, ids.c]),
      );
      await s.updatePrompt(ids.a, { title: 'Reply (edited on old)' });
      await s.createPrompt({ title: 'Made on old', body: 'x' });
      await s.updateSettings({ theme: 'dark' });
      await s.setPinned(ids.b, true);
      await s.duplicatePrompt(ids.a);
    });
    await onDevice('A', async () => {
      const { data } = await v12.readVault();
      const a = data.prompts.find((p) => p.id === ids.a)!;
      expect(a.title).toBe('Reply (edited on old)');
      expect(a.workspace).toBe('ws-client');
      expect(a.sourceUrl).toBe('https://example.com/path');
      expect(a.tags).toEqual(['mail', 'বাংলা']);
      expect(a.shortcut).toBe('reply');
      const b = data.prompts.find((p) => p.id === ids.b)!;
      expect(b.workspace).toBe('ws-client');
      expect(b.pinned).toBe(true);
      expect(data.prompts.find((p) => p.id === ids.local)?.localOnly).toBe(true);
      expect(data.prompts.find((p) => p.id === ids.trashed)?.deletedAt).toBeTypeOf('number');
      expect(data.prompts.some((p) => p.title === 'Made on old')).toBe(true);
      expect(data.settings).toMatchObject({ ...NEW_SETTINGS, theme: 'dark' });
      expect(await readExtras()).toEqual(extras);
    });
  });

  it('never copies device-only prompts, blocks or variable values into sync', async () => {
    const { ids } = await seed12();
    await onDevice('B', () => old().storage.createPrompt({ title: 'B', body: 'b' }));
    const synced = JSON.stringify([...fake.sync.__store.entries()]);
    expect(synced).not.toContain('device only');
    expect(synced).not.toContain('device block');
    expect(synced).not.toContain('[PHONE]');
    expect(synced).not.toContain(ids.local);
    const seenByB = await onDevice('B', () => old().storage.readVault());
    expect(seenByB.data.prompts.some((p) => p.id === ids.local)).toBe(false);
  });

  it('removing a prompt that a 1.2 workflow uses keeps the step and its reference', async () => {
    const { ids } = await seed12();
    await onDevice('B', async () => {
      const s = old().storage;
      // 1.0.2 deletes outright; 1.1 moves to the Trash, then the Trash is emptied.
      await s.deletePrompt(ids.c);
      if (version !== '1.0.2') await s.purgePrompt(ids.c);
    });
    await onDevice('A', async () => {
      expect((await v12.listPrompts()).some((p) => p.id === ids.c)).toBe(false);
      const step = (await readExtras()).workflows[0]!.steps[0]!;
      expect(step.promptId).toBe(ids.c); // kept, so the Workflows view flags the missing step
    });
  });
});

// PV-062, re-checked against the real old code. A backup made before workspaces existed holds
// the same prompts without a `workspace` field, with a newer edit time than the library has.
describe('an older device importing a backup into a library that 1.2 created', () => {
  async function backupOf(ids: Seeded['ids']): Promise<{
    prompts: import('../src/shared/types').Prompt[];
    categories: import('../src/shared/types').Category[];
  }> {
    const { data } = await onDevice('A', () => v12.readVault());
    const prompts = data.prompts
      .filter((p) => p.id === ids.a || p.id === ids.b)
      .map(({ workspace: _w, sourceUrl: _s, ...p }) => ({ ...p, updatedAt: p.updatedAt + 1000 }));
    return { prompts, categories: data.categories };
  }

  it('1.0.2 (the published version) never overwrites a prompt, so workspaces stay', async () => {
    const { ids } = await seed12();
    const file = await backupOf(ids);
    const res = await onDevice('B', () => builds.get('1.0.2')!.storage.importData(file));
    expect(res).toMatchObject({ imported: 0, skipped: 2 });
    const { data } = await onDevice('A', () => v12.readVault());
    for (const id of [ids.a, ids.b]) {
      expect(data.prompts.find((p) => p.id === id)?.workspace).toBe('ws-client');
    }
  });

  it('1.1.0 (never published) in update mode replaces the prompt and drops its workspace', async () => {
    const { ids } = await seed12();
    const file = await backupOf(ids);
    await onDevice('B', () =>
      (
        builds.get('1.1.0')!.storage.importData as unknown as (
          f: typeof file,
          mode: string,
        ) => Promise<unknown>
      )(file, 'update'),
    );
    const { data } = await onDevice('A', () => v12.readVault());
    // Recorded as PV-062: only a 1.1.0 build, which no store user has, can do this.
    expect(data.prompts.find((p) => p.id === ids.a)?.workspace).toBeUndefined();
    expect(data.prompts.find((p) => p.id === ids.c)?.workspace).toBe('ws-client');
    expect((await readExtras()).workspaces.map((w) => w.id)).toEqual(['ws-client']);
  });
});

describe('importing an older backup into 1.2', () => {
  it('keeps the workspace and source page of prompts the backup knows nothing about', async () => {
    const { ids } = await seed12();
    const { data } = await onDevice('A', () => v12.readVault());
    // A 1.1 backup of the same prompts, edited later: no workspace or sourceUrl fields.
    const backup = JSON.parse(
      JSON.stringify({
        schemaVersion: 1,
        exportedAt: new Date().toISOString(),
        prompts: data.prompts
          .filter((p) => !p.deletedAt)
          .map(({ workspace: _w, sourceUrl: _s, ...p }) => ({
            ...p,
            body: `${p.body} (from backup)`,
            updatedAt: p.updatedAt + 1000,
          })),
        categories: data.categories,
        settings: data.settings,
      }),
    );
    const parsed = validateImport(backup);
    if (!parsed.ok) throw new Error(parsed.error);
    for (const mode of ['update', 'replace'] as const) {
      const merged = mergeImport(data, parsed.data, mode);
      const a = merged.prompts.find((p) => p.id === ids.a)!;
      expect(a.body).toContain('(from backup)');
      expect(a.workspace, mode).toBe('ws-client');
      expect(a.sourceUrl, mode).toBe('https://example.com/path');
    }
  });

  it('a 1.2 backup (with extras) can clear a workspace', async () => {
    const { ids } = await seed12();
    const { data } = await onDevice('A', () => v12.readVault());
    const { workspace: _w, ...a } = data.prompts.find((p) => p.id === ids.a)!;
    const parsed = validateImport({
      schemaVersion: 1,
      exportedAt: new Date().toISOString(),
      prompts: [{ ...a, updatedAt: a.updatedAt + 1000 }],
      categories: data.categories,
      settings: data.settings,
    });
    if (!parsed.ok) throw new Error(parsed.error);
    const merged = mergeImport(data, { ...parsed.data, recordsWorkspaces: true }, 'update');
    expect(merged.prompts.find((p) => p.id === ids.a)!.workspace).toBeUndefined();
  });

  it('still applies a workspace change that a 1.2 backup does record', async () => {
    const { ids } = await seed12();
    const { data } = await onDevice('A', () => v12.readVault());
    const a = data.prompts.find((p) => p.id === ids.a)!;
    const parsed = validateImport({
      schemaVersion: 1,
      exportedAt: new Date().toISOString(),
      prompts: [{ ...a, workspace: 'ws-other', updatedAt: a.updatedAt + 1000 }],
      categories: data.categories,
      settings: data.settings,
    });
    if (!parsed.ok) throw new Error(parsed.error);
    const merged = mergeImport(data, parsed.data, 'update');
    expect(merged.prompts.find((p) => p.id === ids.a)!.workspace).toBe('ws-other');
  });
});

describe.each(OLD)('1.2 reading a library that only $version wrote', ({ version }) => {
  it('reads every prompt, category and setting, and applies defaults for the new settings', async () => {
    const s = builds.get(version)!.storage;
    const created = await onDevice('B', async () => {
      await s.createCategory('Ops');
      const p = await s.createPrompt({ title: 'Old', body: 'old {{name}}', tags: ['t'] });
      await s.updateSettings({ triggerSequence: ';;', theme: 'dark' });
      return p.prompt;
    });
    await onDevice('A', async () => {
      const { data } = await v12.readVault();
      expect(data.prompts).toHaveLength(1);
      expect(data.prompts[0]).toMatchObject({ id: created.id, title: 'Old', tags: ['t'] });
      expect(data.categories.some((c) => c.name === 'Ops')).toBe(true);
      expect(data.settings).toMatchObject({
        triggerSequence: ';;',
        theme: 'dark',
        contextRanking: true,
        historyEnabled: true,
        historyDays: 30,
        statsEnabled: true,
      });
      const x = await readExtras();
      expect(x.blocks).toEqual([]);
      expect(x.workspaces).toEqual([]);
      // 1.2 then writes; the older device must still read the library.
      await v12.createPrompt({ title: 'From 1.2', body: 'y', workspace: 'w' });
    });
    const back = await onDevice('B', () => s.readVault());
    expect(back.data.prompts.map((p) => p.title).sort()).toEqual(['From 1.2', 'Old']);
  });
});

// An import interrupted between its two writes must not leave a prompt pointing at a workspace
// or block that is not there, and running it again must finish it without duplicates.
describe('restoring a 1.2 backup that fails part way', () => {
  it('writes workspaces and blocks before the prompts that use them, and a retry completes', async () => {
    const { applyBackup } = await import('../src/options/data');
    const now = Date.now();
    const prompt = {
      id: 'p-restore',
      title: 'Signed',
      body: 'Hi {{block:sign}}',
      category: 'general',
      tags: [],
      createdAt: now,
      updatedAt: now,
      lastUsedAt: now,
      usageCount: 0,
      pinned: false,
      workspace: 'ws-r',
    };
    const extras: Extras = {
      ...(await readExtras()),
      workspaces: [{ id: 'ws-r', name: 'Restored', createdAt: 1 }],
      blocks: [
        { id: 'b-r', key: 'sign', title: 'Sign', body: 'Rahim', createdAt: 1, updatedAt: 1 },
      ],
    };
    const data = { prompts: [prompt], categories: [], recordsWorkspaces: true };
    const real = fake.sync.set.bind(fake.sync);
    let failed = false;
    const spy = vi.spyOn(fake.sync, 'set').mockImplementation(async (obj) => {
      if (!failed && Object.keys(obj).includes('pv:meta')) {
        failed = true;
        throw new Error('Simulated storage failure');
      }
      return real(obj);
    });
    await expect(applyBackup(data, extras, 'merge')).rejects.toThrow('Simulated storage failure');
    spy.mockRestore();
    // Half done: what the prompt needs is there, the prompt is not, so nothing dangles.
    expect((await readExtras()).workspaces.map((w) => w.id)).toContain('ws-r');
    expect((await v12.listPrompts()).some((p) => p.id === 'p-restore')).toBe(false);
    await applyBackup(data, extras, 'merge');
    const after = await readExtras();
    expect(after.workspaces.filter((w) => w.id === 'ws-r')).toHaveLength(1);
    expect(after.blocks.filter((b) => b.key === 'sign')).toHaveLength(1);
    expect((await v12.listPrompts()).filter((p) => p.id === 'p-restore')).toHaveLength(1);
  });
});
