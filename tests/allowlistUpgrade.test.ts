import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  FOCUS_ICON_ALLOWLIST_1_0_2,
  LAST_VERSION_WITH_1_0_2_LIST,
  MOVED_CHAT_HOSTS,
  compareVersions,
  shouldUpgradeAllowlist,
  upgradeFocusIconAllowlist,
  upgradeStoredAllowlist,
} from '../src/background/allowlistUpgrade';
import { DEFAULT_FOCUS_ICON_ALLOWLIST, STORAGE_KEYS } from '../src/shared/constants';
import { normalizeHostList } from '../src/shared/settingsRules';
import { createPrompt, getMeta, readVault, updateSettings } from '../src/shared/storage';
import type { ChunkRecord } from '../src/shared/types';
import { installFakeChrome, type FakeChrome } from './helpers/fakeChrome';

// The floating-icon allowlist changed after 1.2.1 (moved chat hosts, a few new chat sites). A
// stored list is the user's own, so existing users are upgraded once on update: an untouched old
// default becomes the new default, a customised list only gains the new home of a moved chat it
// still lists, and nothing the user removed comes back.

const OLD = [...FOCUS_ICON_ALLOWLIST_1_0_2];
const NEW = [...DEFAULT_FOCUS_ICON_ALLOWLIST];
const COPILOT_NOW = ['copilot.com', 'copilot.cloud.microsoft', 'm365.cloud.microsoft'];

describe('default allowlist', () => {
  it('has the moved and newly added chat hosts, normalized and without duplicates', () => {
    expect(normalizeHostList(NEW)).toEqual(NEW);
    for (const host of [
      'arena.ai',
      ...COPILOT_NOW,
      'duck.ai',
      'character.ai',
      'aistudio.google.com',
      'notebooklm.google.com',
    ]) {
      expect(NEW).toContain(host);
    }
    expect(NEW).not.toContain('lmarena.ai');
    expect(NEW).not.toContain('copilot.microsoft.com');
  });

  it('keeps every old default host except the moved ones, whose new homes it lists', () => {
    for (const host of OLD) {
      const successors = MOVED_CHAT_HOSTS[host];
      if (successors) {
        expect(NEW).not.toContain(host);
        for (const next of successors) expect(NEW).toContain(next);
      } else {
        expect(NEW).toContain(host);
      }
    }
  });
});

describe('compareVersions and the update gate', () => {
  it('compares dotted versions numerically', () => {
    expect(compareVersions('1.2.10', '1.2.9')).toBe(1);
    expect(compareVersions('1.2.1', '1.2.1')).toBe(0);
    expect(compareVersions('1.2', '1.2.0')).toBe(0);
    expect(compareVersions('1.0.2', '1.2.1')).toBe(-1);
    expect(compareVersions('2.0', '1.9.9')).toBe(1);
  });

  it('runs only on an update from a release that shipped the old list', () => {
    expect(LAST_VERSION_WITH_1_0_2_LIST).toBe('1.2.1');
    for (const previous of ['1.0.0', '1.0.2', '1.1.0', '1.2.0', '1.2.1']) {
      expect(shouldUpgradeAllowlist('update', previous)).toBe(true);
    }
    for (const previous of ['1.2.2', '1.2.10', '1.3.0', '2.0.0']) {
      expect(shouldUpgradeAllowlist('update', previous)).toBe(false);
    }
    expect(shouldUpgradeAllowlist('update', undefined)).toBe(false);
    expect(shouldUpgradeAllowlist('install', undefined)).toBe(false);
    expect(shouldUpgradeAllowlist('chrome_update', '1.2.1')).toBe(false);
    expect(shouldUpgradeAllowlist('shared_module_update', '1.2.1')).toBe(false);
  });
});

describe('upgradeFocusIconAllowlist', () => {
  it('turns the untouched old default into the new default, in any order', () => {
    expect(upgradeFocusIconAllowlist(OLD)).toEqual(NEW);
    expect(upgradeFocusIconAllowlist([...OLD].reverse())).toEqual(NEW);
  });

  it('adds only the new homes of moved hosts to a customised list, right after them', () => {
    const mine = ['example.com', 'lmarena.ai', 'copilot.microsoft.com', 'chatgpt.com'];
    expect(upgradeFocusIconAllowlist(mine)).toEqual([
      'example.com',
      'lmarena.ai',
      'arena.ai',
      'copilot.microsoft.com',
      ...COPILOT_NOW,
      'chatgpt.com',
    ]);
  });

  it('does not add hosts that are only new to the default to a customised list', () => {
    const next = upgradeFocusIconAllowlist([...OLD, 'example.com'])!;
    expect(next).toContain('example.com');
    expect(next).toContain('arena.ai');
    for (const host of ['duck.ai', 'character.ai', 'aistudio.google.com', 'notebooklm.google.com'])
      expect(next).not.toContain(host);
    expect(next.slice(next.indexOf('lmarena.ai'), next.indexOf('lmarena.ai') + 2)).toEqual([
      'lmarena.ai',
      'arena.ai',
    ]);
  });

  it('never brings back a host the user removed', () => {
    const withoutArena = OLD.filter((h) => h !== 'lmarena.ai');
    const next = upgradeFocusIconAllowlist(withoutArena)!;
    expect(next).not.toContain('arena.ai');
    expect(next).not.toContain('lmarena.ai');
    expect(next).toEqual(expect.arrayContaining(COPILOT_NOW));

    const neither = OLD.filter((h) => !(h in MOVED_CHAT_HOSTS));
    expect(upgradeFocusIconAllowlist(neither)).toBeNull();
  });

  it('does not duplicate a new home the user already added', () => {
    expect(upgradeFocusIconAllowlist(['lmarena.ai', 'arena.ai'])).toBeNull();
    expect(upgradeFocusIconAllowlist(['copilot.microsoft.com', 'copilot.com'])).toEqual([
      'copilot.microsoft.com',
      'copilot.cloud.microsoft',
      'm365.cloud.microsoft',
      'copilot.com',
    ]);
  });

  it('leaves an empty list, the new default and an upgraded list alone', () => {
    expect(upgradeFocusIconAllowlist([])).toBeNull();
    expect(upgradeFocusIconAllowlist(NEW)).toBeNull();
    const once = upgradeFocusIconAllowlist(['lmarena.ai', 'example.com'])!;
    expect(upgradeFocusIconAllowlist(once)).toBeNull();
  });

  it('reads entries the way the settings page stores them', () => {
    expect(upgradeFocusIconAllowlist(['https://LMArena.ai/leaderboard'])).toEqual([
      'lmarena.ai',
      'arena.ai',
    ]);
  });
});

describe('upgradeStoredAllowlist (stored settings)', () => {
  let fake: FakeChrome;
  let writes: number;

  beforeEach(() => {
    fake = installFakeChrome();
    writes = 0;
    for (const area of [fake.sync, fake.local]) {
      const set = area.set.bind(area);
      vi.spyOn(area, 'set').mockImplementation((obj) => {
        writes += 1;
        return set(obj);
      });
    }
  });

  async function storedList(): Promise<string[]> {
    return (await readVault()).data.settings.focusIconAllowlist;
  }

  it('upgrades an untouched old default once and keeps everything else', async () => {
    await createPrompt({ title: 'Kept', body: 'kept' });
    await updateSettings({ focusIconAllowlist: OLD, theme: 'dark', focusIconMode: 'allowlist' });

    expect(await upgradeStoredAllowlist('update', '1.2.1')).toBe(true);
    const { data } = await readVault();
    expect(data.settings.focusIconAllowlist).toEqual(NEW);
    expect(data.settings.theme).toBe('dark');
    expect(data.settings.focusIconMode).toBe('allowlist');
    expect(data.prompts.map((p) => p.title)).toEqual(['Kept']);

    writes = 0;
    expect(await upgradeStoredAllowlist('update', '1.2.1')).toBe(false);
    expect(writes).toBe(0);
  });

  it('adds only the new homes of moved hosts to a stored custom list', async () => {
    await updateSettings({ focusIconAllowlist: ['example.com', 'lmarena.ai'] });
    expect(await upgradeStoredAllowlist('update', '1.1.0')).toBe(true);
    expect(await storedList()).toEqual(['example.com', 'lmarena.ai', 'arena.ai']);
  });

  it('writes nothing when the stored list needs no change', async () => {
    await updateSettings({ focusIconAllowlist: ['example.com'] });
    writes = 0;
    expect(await upgradeStoredAllowlist('update', '1.2.1')).toBe(false);
    expect(writes).toBe(0);
    expect(await storedList()).toEqual(['example.com']);
  });

  it('does nothing on install or on an update from a release with the new list', async () => {
    await updateSettings({ focusIconAllowlist: OLD });
    writes = 0;
    expect(await upgradeStoredAllowlist('install', undefined)).toBe(false);
    expect(await upgradeStoredAllowlist('update', '1.3.0')).toBe(false);
    expect(writes).toBe(0);
    expect(await storedList()).toEqual(OLD);
  });

  it('runs from the real service worker onInstalled handler on an update', async () => {
    await updateSettings({ focusIconAllowlist: OLD });
    type Details = { reason: string; previousVersion?: string };
    let onInstalled: ((details: Details) => void) | undefined;
    const ignore = { addListener: () => undefined };
    const c = globalThis.chrome as unknown as Record<string, Record<string, unknown>>;
    Object.assign(c.runtime!, {
      onInstalled: { addListener: (l: (details: Details) => void) => (onInstalled = l) },
      onStartup: ignore,
      getManifest: () => ({ version: '1.3.0' }),
    });
    c.contextMenus = {
      removeAll: (done: () => void) => done(),
      create: () => 1,
      onClicked: ignore,
    };
    c.commands = { onCommand: ignore };
    c.tabs = { query: async () => [], create: async () => ({}) };
    c.action = { setBadgeBackgroundColor: async () => {}, setBadgeText: async () => {} };

    await import('../src/background/service-worker');
    onInstalled!({ reason: 'update', previousVersion: '1.2.1' });
    for (let i = 0; i < 100 && (await storedList()).length !== NEW.length; i++) {
      await new Promise((r) => setTimeout(r, 10));
    }
    expect(await storedList()).toEqual(NEW);
  });

  it('creates no record on a device that has none yet', async () => {
    expect(await upgradeStoredAllowlist('update', '1.2.1')).toBe(false);
    expect(writes).toBe(0);
    expect(await getMeta()).toBeUndefined();
    expect(await storedList()).toEqual(NEW);
  });

  it('leaves a vault read from the local backup copy alone (torn sync record)', async () => {
    await updateSettings({ focusIconAllowlist: OLD });
    // Another device's write still arriving: chunk 0 no longer matches meta.
    const key = `${STORAGE_KEYS.chunkPrefix}0`;
    const chunk = fake.sync.__store.get(key) as ChunkRecord;
    fake.sync.__store.set(key, { ...chunk, w: 999_999 });
    expect((await readVault()).recovered).toBe(true);

    writes = 0;
    expect(await upgradeStoredAllowlist('update', '1.2.1')).toBe(false);
    expect(writes).toBe(0);
    expect((fake.sync.__store.get(key) as ChunkRecord).w).toBe(999_999);
  });

  it('does not recreate a cleared sync record from the local backup copy', async () => {
    await updateSettings({ focusIconAllowlist: OLD });
    for (const key of [...fake.sync.__store.keys()]) fake.sync.__store.delete(key);
    expect((await readVault()).recovered).toBe(true);

    writes = 0;
    expect(await upgradeStoredAllowlist('update', '1.2.1')).toBe(false);
    expect(writes).toBe(0);
    expect(fake.sync.__store.size).toBe(0);
  });
});
