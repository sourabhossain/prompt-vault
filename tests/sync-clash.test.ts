import { beforeEach, describe, expect, it } from 'vitest';
import { installFakeChrome, makeArea, type FakeArea, type FakeChrome } from './helpers/fakeChrome';
import {
  applySyncRecovery,
  createPrompt,
  findSyncLosses,
  listPrompts,
  readVault,
  undoCreate,
  updatePrompt,
} from '../src/shared/storage';
import { clearSyncNotice, readHistory, readSyncRecovery } from '../src/shared/localData';
import { STORAGE_KEYS } from '../src/shared/constants';

// PV-080: two devices write on top of the same version before seeing each other's change (one
// was offline, or both saved within seconds). Chrome Sync keeps one device's copy of each key,
// so the other device's write is replaced. Simulated here by putting the shared sync area back
// to the version both devices started from before the second device writes: that is exactly
// the state Chrome Sync leaves when the second device's chunks win. Real Chrome Sync between two
// signed-in browsers was not available; HUMAN_VERIFICATION_CHECKLIST.md HV-05 covers it.

let fake: FakeChrome;
let localA: FakeArea;
let localB: FakeArea;
const storage = (): { local: FakeArea } =>
  (globalThis as unknown as { chrome: { storage: { local: FakeArea } } }).chrome.storage;
async function on<T>(device: 'A' | 'B', fn: () => Promise<T>): Promise<T> {
  storage().local = device === 'A' ? localA : localB;
  return fn();
}
const snapshot = (): Map<string, unknown> => structuredClone(fake.sync.__store);
const restore = (m: Map<string, unknown>): void => {
  fake.sync.__store.clear();
  for (const [k, v] of m) fake.sync.__store.set(k, structuredClone(v));
};
const later = (): Promise<void> => new Promise((r) => setTimeout(r, 5));

beforeEach(() => {
  fake = installFakeChrome();
  localA = fake.local;
  localB = makeArea('local');
});

async function twoDevices(): Promise<{ x: string; y: string }> {
  const x = await on('A', () => createPrompt({ title: 'X', body: 'x original' }));
  const y = await on('A', () => createPrompt({ title: 'Y', body: 'y original' }));
  await on('B', () => readVault()); // B has seen the library
  return { x: x.prompt.id, y: y.prompt.id };
}

describe('sync clash guard (PV-080)', () => {
  it("keeps this device's newer text in Earlier versions when another device's write wins", async () => {
    const { x, y } = await twoDevices();
    const base = snapshot();
    await later();
    await on('B', () => updatePrompt(x, { body: 'x edited on B, offline' }));
    restore(base); // A had not seen B's edit...
    await on('A', () => updatePrompt(y, { body: 'y edited on A' })); // ...and A's chunks win
    const { data } = await on('B', () => readVault());
    // The library is A's version, untouched by the guard...
    expect(data.prompts.find((p) => p.id === x)!.body).toBe('x original');
    expect(data.prompts.find((p) => p.id === y)!.body).toBe('y edited on A');
    // ...and B's lost edit is kept on B, one click from Restore.
    const history = await on('B', () => readHistory(x));
    expect(history[0]!.body).toBe('x edited on B, offline');
    expect((await on('B', () => readSyncRecovery())).notice.edits).toBe(1);
  });

  it('keeps a prompt created during the clash on this device, as device-only', async () => {
    await twoDevices();
    const base = snapshot();
    const made = await on('B', () => createPrompt({ title: 'New on B', body: 'written offline' }));
    restore(base);
    await on('A', () => createPrompt({ title: 'New on A', body: 'a' }));
    await on('B', () => readVault());
    expect((await on('B', () => readSyncRecovery())).pending.map((p) => p.id)).toEqual([
      made.prompt.id,
    ]);
    expect(await on('B', () => applySyncRecovery())).toBe(1);
    const kept = (await on('B', () => listPrompts())).find((p) => p.id === made.prompt.id)!;
    expect(kept.body).toBe('written offline');
    expect(kept.localOnly).toBe(true);
    // Never written back to sync, and nothing left pending.
    expect(JSON.stringify([...fake.sync.__store.values()])).not.toContain('written offline');
    expect((await on('B', () => readSyncRecovery())).pending).toEqual([]);
    expect((await on('B', () => readSyncRecovery())).notice.kept).toBe(1);
    expect(await on('B', () => applySyncRecovery())).toBe(0); // running again changes nothing
  });

  it('does not sync a prompt another device made device-only (privacy is kept)', async () => {
    const { x } = await twoDevices();
    await on('A', () => updatePrompt(x, { localOnly: true }));
    await on('B', () => readVault());
    await on('B', () => applySyncRecovery());
    expect(JSON.stringify([...fake.sync.__store.values()])).not.toContain('x original');
  });

  it('keeps no copy of a prompt another device made device-only', async () => {
    const { x } = await twoDevices();
    await on('A', () => updatePrompt(x, { localOnly: true })); // A takes it out of sync on purpose
    await on('B', () => readVault());
    await on('B', () => applySyncRecovery());
    expect((await on('B', () => listPrompts())).map((p) => p.id)).not.toContain(x);
    expect((await on('B', () => readSyncRecovery())).pending).toEqual([]);
  });

  it("keeps no copy when the other device saw this device's change before removing it", async () => {
    const { x } = await twoDevices();
    await later();
    await on('B', () => updatePrompt(x, { body: 'edited on B' }));
    await on('A', () => readVault()); // A sees B's edit...
    await on('A', () => updatePrompt(x, { localOnly: true })); // ...then makes it device-only
    await on('B', () => readVault());
    await on('B', () => applySyncRecovery());
    expect((await on('B', () => listPrompts())).map((p) => p.id)).not.toContain(x);
    expect((await on('B', () => readSyncRecovery())).notice).toEqual({ edits: 0, kept: 0 });
  });

  it('after a clash keeps only what this device changed, not what the other device removed', async () => {
    const { x, y } = await twoDevices();
    const base = snapshot();
    await later();
    await on('B', () => updatePrompt(x, { body: 'x edited on B, offline' }));
    restore(base);
    await on('A', () => updatePrompt(y, { localOnly: true })); // A had not seen B's edit
    await on('A', () => createPrompt({ title: 'Z', body: 'z' })); // and wrote again
    await on('B', () => readVault());
    expect((await on('B', () => readHistory(x)))[0]!.body).toBe('x edited on B, offline');
    expect((await on('B', () => readSyncRecovery())).pending).toEqual([]); // y is A's choice
  });

  it('does nothing for an ordinary change from another device', async () => {
    const { x, y } = await twoDevices();
    await later();
    await on('B', () => updatePrompt(x, { body: 'x edited on B' }));
    await on('A', () => readVault()); // A sees B's edit first, then edits
    await on('A', () => updatePrompt(y, { body: 'y edited on A' }));
    await on('B', () => readVault());
    const rec = await on('B', () => readSyncRecovery());
    expect(rec).toEqual({ pending: [], notice: { edits: 0, kept: 0 } });
  });

  it("does not mistake this device's own Undo of an add for a loss", async () => {
    await twoDevices();
    const made = await on('B', () => createPrompt({ title: 'Oops', body: 'oops' }));
    await on('B', () => undoCreate(made.prompt.id, made.fingerprint));
    await on('B', () => readVault());
    expect((await on('B', () => readSyncRecovery())).pending).toEqual([]);
  });

  it('skips a read that lands between this device writing and updating its copy', async () => {
    await twoDevices();
    await on('B', async () => {
      await chrome.storage.local.set({ [STORAGE_KEYS.writing]: Date.now() });
      // Another page of this device reads while the write is in flight.
      await chrome.storage.local.set({ [STORAGE_KEYS.lkgHash]: 'stale' });
      await readVault();
    });
    expect((await on('B', () => readSyncRecovery())).pending).toEqual([]);
  });

  it('clears the notice once shown', async () => {
    const { x, y } = await twoDevices();
    const base = snapshot();
    await later();
    await on('B', () => updatePrompt(x, { body: 'b' }));
    restore(base);
    await on('A', () => updatePrompt(y, { body: 'a' }));
    await on('B', () => readVault());
    await on('B', () => clearSyncNotice());
    expect((await on('B', () => readSyncRecovery())).notice).toEqual({ edits: 0, kept: 0 });
  });
});

describe('findSyncLosses', () => {
  const p = (id: string, updatedAt: number, extra: object = {}) => ({
    id,
    title: id,
    body: `${id} body`,
    category: 'general',
    tags: [],
    pinned: false,
    createdAt: 1,
    updatedAt,
    lastUsedAt: 1,
    usageCount: 0,
    ...extra,
  });
  it('ignores trashed and device-only prompts, and older or identical copies', () => {
    const before = [
      p('trashed', 5, { deletedAt: 4 }),
      p('local', 5, { localOnly: true }),
      p('older-here', 1),
      p('same-text', 9),
    ];
    const incoming = [p('older-here', 5, { body: 'newer there' }), p('same-text', 2)];
    expect(findSyncLosses(before, incoming)).toEqual({ edited: [], missing: [] });
  });
});
