import { beforeEach, describe, expect, it } from 'vitest';
import bnMessages from '../public/_locales/bn/messages.json';
import enMessages from '../public/_locales/en/messages.json';
import { handleMessage } from '../src/background/router';
import { shouldAnnounceUpdate, shouldOpenOnboarding } from '../src/background/onboarding';
import { plural, t } from '../src/shared/i18n';
import { readLastValues, readDiagnostics } from '../src/shared/localData';
import { effectiveSettings, isHostBlocked } from '../src/shared/settingsRules';
import { defaultPackFor, packToImport, STARTER_PACKS } from '../src/shared/starterPacks';
import {
  createPrompt,
  deletePrompt,
  importData,
  listPrompts,
  readDraft,
  updateSettings,
} from '../src/shared/storage';
import { detectSecrets } from '../src/shared/secrets';
import { DEFAULT_SETTINGS } from '../src/shared/constants';
import { installFakeChrome, type FakeChrome } from './helpers/fakeChrome';

// Cross-cutting platform checks: localization completeness, update announcements, starter
// packs, host blocking under admin policy, and the service-worker message router.

type Messages = Record<string, { message: string; description?: string }>;
const en = enMessages as Messages;
const bn = bnMessages as Messages;

// Every source file, as raw text (Vite resolves the glob at transform time).
const sources = Object.values(
  import.meta.glob<string>(['../src/**/*.ts', '../src/**/*.html'], {
    query: '?raw',
    import: 'default',
    eager: true,
  }),
);
const manifest = Object.values(
  import.meta.glob<string>('../manifest.config.ts', {
    query: '?raw',
    import: 'default',
    eager: true,
  }),
)[0]!;

describe('localization', () => {
  const placeholders = (s: string): string[] =>
    [...s.matchAll(/\{(\d)\}/g)].map((m) => m[1]!).sort();

  it('ships Bangla for every English string, with identical placeholders', () => {
    expect(Object.keys(bn).sort()).toEqual(Object.keys(en).sort());
    for (const key of Object.keys(en)) {
      expect(bn[key]!.message.trim(), key).not.toBe('');
      expect(placeholders(bn[key]!.message), key).toEqual(placeholders(en[key]!.message));
    }
  });

  it('never uses "$" (reserved by chrome.i18n placeholder syntax)', () => {
    for (const [key, v] of [...Object.entries(en), ...Object.entries(bn)]) {
      expect(v.message.includes('$'), key).toBe(false);
    }
  });

  it('defines every key referenced by t(), plural() and the manifest', () => {
    expect(sources.length).toBeGreaterThan(30); // the scan must actually see the codebase
    expect(manifest).toContain('__MSG_extName__');
    const missing = new Set<string>();
    for (const src of sources) {
      for (const m of src.matchAll(/\bt\(\s*'([A-Za-z0-9_]+)'/g))
        if (!en[m[1]!]) missing.add(m[1]!);
      for (const m of src.matchAll(/\bplural\(\s*'([A-Za-z0-9_]+)'/g)) {
        for (const suffix of ['_one', '_other'])
          if (!en[m[1]! + suffix]) missing.add(m[1]! + suffix);
      }
    }
    for (const m of manifest.matchAll(/__MSG_([A-Za-z0-9_]+)__/g))
      if (!en[m[1]!]) missing.add(m[1]!);
    expect([...missing]).toEqual([]);
  });

  it('keeps store-facing strings within Chrome Web Store limits', () => {
    expect(en.extName!.message.length).toBeLessThanOrEqual(75);
    expect(bn.extName!.message.length).toBeLessThanOrEqual(75);
    expect(en.extDescription!.message.length).toBeLessThanOrEqual(132);
    expect(bn.extDescription!.message.length).toBeLessThanOrEqual(132);
  });

  it('substitutes {n} tokens and picks plural forms', () => {
    const anyPlaceholderKey = Object.keys(en).find((k) => en[k]!.message.includes('{0}'))!;
    expect(t(anyPlaceholderKey as never, 'XYZ')).toContain('XYZ');
    const base = Object.keys(en)
      .find((k) => k.endsWith('_one'))!
      .slice(0, -4);
    expect(plural(base, 1)).toBe(t(`${base}_one` as never, 1));
    expect(plural(base, 3)).toBe(t(`${base}_other` as never, 3));
  });
});

describe('update announcements', () => {
  it('opens onboarding on install only', () => {
    expect(shouldOpenOnboarding('install')).toBe(true);
    expect(shouldOpenOnboarding('update')).toBe(false);
  });

  it('announces feature releases (major/minor), never patches or installs', () => {
    expect(shouldAnnounceUpdate('update', '1.0.2', '1.1.0')).toBe(true);
    expect(shouldAnnounceUpdate('update', '1.1.0', '2.0.0')).toBe(true);
    expect(shouldAnnounceUpdate('update', '1.1.0', '1.1.1')).toBe(false);
    expect(shouldAnnounceUpdate('install', undefined, '1.1.0')).toBe(false);
    expect(shouldAnnounceUpdate('update', undefined, '1.1.0')).toBe(false);
  });
});

describe('starter packs', () => {
  it('have unique, stable ids and generic content (no names, no secrets)', () => {
    const ids = STARTER_PACKS.flatMap((p) => p.prompts.map((x) => x.id));
    expect(new Set(ids).size).toBe(ids.length);
    for (const pack of STARTER_PACKS) {
      for (const p of pack.prompts) {
        expect(detectSecrets(p.body), p.id).toEqual([]);
        expect(p.body).not.toMatch(/Sourab/i);
      }
    }
  });

  it('localize category names and pick the pack for the UI language', () => {
    expect(defaultPackFor('bn-BD').lang).toBe('bn');
    expect(defaultPackFor('en-US').lang).toBe('en');
    expect(defaultPackFor('fr').lang).toBe('en');
    const bnImport = packToImport(
      STARTER_PACKS.find((p) => p.lang === 'bn')!,
      5,
    );
    expect(bnImport.categories.every((c) => /[ঀ-৿]/.test(c.name))).toBe(true);
    expect(bnImport.prompts.every((p) => p.createdAt === 5 && p.usageCount === 0)).toBe(true);
  });

  it('install idempotently (a second install adds nothing)', async () => {
    installFakeChrome();
    const pack = STARTER_PACKS[0]!;
    const first = await importData(packToImport(pack), 'merge');
    const second = await importData(packToImport(pack), 'merge');
    expect(first.imported).toBe(pack.prompts.length);
    expect(second.imported).toBe(0);
    expect(await listPrompts()).toHaveLength(pack.prompts.length);
  });
});

describe('host blocking', () => {
  it('blocks a host, its subdomains, and frames embedded in a blocked top page', () => {
    expect(isHostBlocked(['bank.example'], 'bank.example')).toBe(true);
    expect(isHostBlocked(['bank.example'], 'login.bank.example')).toBe(true);
    expect(isHostBlocked(['bank.example'], 'widget.cdn.test', 'bank.example')).toBe(true);
    expect(isHostBlocked(['bank.example'], 'notbank.example')).toBe(false);
  });

  it('merges the admin-forced blocklist and policy switches into effective settings', () => {
    const eff = effectiveSettings(
      { ...DEFAULT_SETTINGS, blocklist: ['a.test'], rememberValues: true },
      { forcedBlocklist: ['B.test', 'a.test'], disableRememberValues: true },
    );
    expect(eff.blocklist).toEqual(['a.test', 'b.test']);
    expect(eff.rememberValues).toBe(false);
  });
});

describe('service-worker router', () => {
  let fake: FakeChrome;
  beforeEach(() => {
    fake = installFakeChrome();
  });

  it('answers in a typed envelope and never throws on unknown types', async () => {
    expect(await handleMessage({ type: 'PING' } as never)).toEqual({ ok: true, pong: true });
    expect(await handleMessage({ type: 'NOPE' } as never)).toEqual({
      ok: false,
      error: 'unknown message type',
    });
    expect(await handleMessage(undefined as never)).toMatchObject({ ok: false });
  });

  it('SEARCH returns lightweight summaries (no bodies) plus shortcuts', async () => {
    await createPrompt({
      title: 'Greeting',
      body: 'Hello there, this is the full body.\nSecond line',
      shortcut: 'Hi',
    });
    const res = await handleMessage({ type: 'SEARCH', query: '', limit: 10, host: 'x.test' });
    expect(res.ok).toBe(true);
    if (!res.ok || !('results' in res)) throw new Error('bad response');
    expect(res.results[0]).not.toHaveProperty('body');
    expect(res.results[0]!.preview).toBe('Hello there, this is the full body.');
    expect(res.shortcuts).toEqual(['hi']);
    expect(res.libraryEmpty).toBe(false);
  });

  it('GET_PROMPT / GET_BY_SHORTCUT ignore trashed prompts', async () => {
    const { prompt } = await createPrompt({ title: 'T', body: 'b', shortcut: 'tt' });
    await deletePrompt(prompt.id);
    expect(await handleMessage({ type: 'GET_PROMPT', id: prompt.id })).toMatchObject({
      ok: true,
      prompt: null,
    });
    expect(await handleMessage({ type: 'GET_BY_SHORTCUT', shortcut: 'TT' })).toMatchObject({
      ok: true,
      prompt: null,
    });
  });

  it('SAVE_VALUES respects "remember values" and the admin policy', async () => {
    const { prompt } = await createPrompt({ title: 'T', body: '{{name}}' });
    await handleMessage({ type: 'SAVE_VALUES', id: prompt.id, values: { name: 'A' } });
    expect(await readLastValues(prompt.id)).toEqual({ name: 'A' });

    await updateSettings({ rememberValues: false });
    await handleMessage({ type: 'SAVE_VALUES', id: prompt.id, values: { name: 'B' } });
    expect(await readLastValues(prompt.id)).toEqual({ name: 'A' });

    await updateSettings({ rememberValues: true });
    await fake.managed.set({ disableRememberValues: true });
    await handleMessage({ type: 'SAVE_VALUES', id: prompt.id, values: { name: 'C' } });
    expect(await readLastValues(prompt.id)).toEqual({ name: 'A' });
    expect(await handleMessage({ type: 'GET_PROMPT', id: prompt.id })).toMatchObject({
      lastValues: {},
    });
  });

  it('SAVE_SELECTION stores a draft and opens the options page; blank text is ignored', async () => {
    const opened: number[] = [];
    const env = { openOptionsPage: () => void opened.push(1) };
    await handleMessage({ type: 'SAVE_SELECTION', text: '   ' }, env);
    expect(opened).toEqual([]);
    await handleMessage({ type: 'SAVE_SELECTION', text: 'Selected words' }, env);
    expect(opened).toEqual([1]);
    expect((await readDraft())?.body).toBe('Selected words');
  });

  it('LOG writes a diagnostic entry without prompt contents', async () => {
    await handleMessage({ type: 'LOG', event: 'insert-fallback-copy', detail: 'canceled' });
    const entries = await readDiagnostics();
    expect(entries.at(-1)).toMatchObject({ e: 'insert-fallback-copy', d: 'canceled' });
    expect(Object.keys(entries.at(-1)!).sort()).toEqual(['d', 'e', 't']);
  });
});
