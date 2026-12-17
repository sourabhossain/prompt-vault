import { describe, expect, it } from 'vitest';
import { buildExport, mergeImport, validateImport } from '../src/shared/importExport';
import type { Category, Prompt, Settings } from '../src/shared/types';

function mkPrompt(id: string, extra: Partial<Prompt> = {}): Prompt {
  return {
    id,
    title: id,
    body: '',
    category: 'general',
    tags: [],
    pinned: false,
    createdAt: 10,
    updatedAt: 10,
    lastUsedAt: 10,
    usageCount: 0,
    ...extra,
  };
}

const settings: Settings = {
  triggerSequence: '//',
  contentEditableEnabled: true,
  showFocusIcon: true,
  focusIconMode: 'all',
  focusIconAllowlist: [],
  blocklist: [],
  backupHintDismissed: false,
  acceptKeys: 'enter-tab',
  expanderEnabled: true,
  theme: 'auto',
  density: 'compact',
  rememberValues: true,
  ratePromptDismissed: false,
  contextRanking: true,
  historyEnabled: true,
  historyDays: 30,
  statsEnabled: true,
  defaultSort: 'recent',
};
const categories: Category[] = [{ id: 'general', name: 'General', createdAt: 1 }];

describe('buildExport', () => {
  it('produces a versioned, timestamped file', () => {
    const file = buildExport(
      { prompts: [mkPrompt('a')], categories, settings },
      '2026-07-06T00:00:00.000Z',
    );
    expect(file.schemaVersion).toBe(1);
    expect(file.exportedAt).toBe('2026-07-06T00:00:00.000Z');
    expect(file.prompts).toHaveLength(1);
    expect(file.settings).toEqual(settings);
  });
});

describe('validateImport', () => {
  const valid = {
    schemaVersion: 1,
    exportedAt: 'x',
    prompts: [mkPrompt('a')],
    categories,
    settings,
  };

  it('accepts a well-formed file', () => {
    const r = validateImport(valid);
    expect(r.ok).toBe(true);
  });

  it('rejects with a precise message on a bad prompt field', () => {
    const bad = { ...valid, prompts: [{ ...mkPrompt('a'), title: 123 }] };
    const r = validateImport(bad);
    expect(r).toEqual({ ok: false, error: 'prompts[0].title must be a string' });
  });

  it('rejects a non-array prompts and missing schemaVersion', () => {
    expect(validateImport({ ...valid, prompts: {} }).ok).toBe(false);
    expect(validateImport({ prompts: [], categories, settings }).ok).toBe(false);
  });

  it('rejects a newer schemaVersion', () => {
    expect(validateImport({ ...valid, schemaVersion: 999 }).ok).toBe(false);
  });

  it('rejects bad settings', () => {
    const r = validateImport({
      ...valid,
      settings: { triggerSequence: '//', contentEditableEnabled: 'yes', blocklist: [] },
    });
    expect(r.ok).toBe(false);
  });

  it('accepts settings carrying backupHintDismissed and rejects a non-boolean one', () => {
    expect(
      validateImport({ ...valid, settings: { ...settings, backupHintDismissed: true } }).ok,
    ).toBe(true);
    const r = validateImport({
      ...valid,
      settings: { ...settings, backupHintDismissed: 'no' },
    });
    expect(r).toEqual({ ok: false, error: 'settings.backupHintDismissed must be a boolean' });
  });

  it('accepts a valid focusIconMode and rejects an invalid one', () => {
    expect(
      validateImport({ ...valid, settings: { ...settings, focusIconMode: 'allowlist' } }).ok,
    ).toBe(true);
    const r = validateImport({ ...valid, settings: { ...settings, focusIconMode: 'sometimes' } });
    expect(r).toEqual({
      ok: false,
      error: 'settings.focusIconMode must be one of "allowlist", "all", "off"',
    });
  });

  it('rejects a non-array focusIconAllowlist', () => {
    const r = validateImport({
      ...valid,
      settings: { ...settings, focusIconAllowlist: 'claude.ai' },
    });
    expect(r).toEqual({
      ok: false,
      error: 'settings.focusIconAllowlist must be an array of strings',
    });
  });

  it('allows settings without the focus-icon fields (older export)', () => {
    const { focusIconMode: _m, focusIconAllowlist: _l, ...older } = settings;
    void _m;
    void _l;
    expect(validateImport({ ...valid, settings: older }).ok).toBe(true);
  });

  it('allows a prompt without lastUsedAt (older export)', () => {
    const { lastUsedAt: _omit, ...noLast } = mkPrompt('a');
    void _omit;
    const r = validateImport({ ...valid, prompts: [noLast] });
    expect(r.ok).toBe(true);
  });
});

describe('mergeImport', () => {
  it('skips duplicate ids and reports counts; never overwrites', () => {
    const existing = { prompts: [mkPrompt('a', { title: 'original' })], categories };
    const incoming = {
      prompts: [mkPrompt('a', { title: 'incoming' }), mkPrompt('b')],
      categories: [{ id: 'work', name: 'Work', createdAt: 2 }],
    };
    const r = mergeImport(existing, incoming);
    expect(r.imported).toBe(1);
    expect(r.skipped).toBe(1);
    expect(r.prompts.find((p) => p.id === 'a')?.title).toBe('original'); // not overwritten
    expect(r.categories.map((c) => c.id)).toEqual(['general', 'work']);
  });

  it('normalizes a missing lastUsedAt on import', () => {
    const { lastUsedAt: _omit, ...noLast } = mkPrompt('x', { createdAt: 77 });
    void _omit;
    const r = mergeImport(
      { prompts: [], categories },
      { prompts: [noLast as Prompt], categories: [] },
    );
    expect(r.prompts[0]!.lastUsedAt).toBe(77);
  });

  it('preserves the pinned flag through import', () => {
    const r = mergeImport(
      { prompts: [], categories },
      { prompts: [mkPrompt('p', { pinned: true })], categories: [] },
    );
    expect(r.prompts[0]!.pinned).toBe(true);
  });

  it('rejects a non-boolean pinned field', () => {
    const bad = {
      schemaVersion: 1,
      prompts: [{ ...mkPrompt('a'), pinned: 'yes' }],
      categories,
      settings,
    };
    expect(validateImport(bad).ok).toBe(false);
  });
});

describe('export → import round-trip (Bangla + emoji)', () => {
  it('reproduces identical prompt data', () => {
    const prompts = [
      mkPrompt('1', { title: 'বাংলা', body: 'নমস্কার 🙏 {{name}}', tags: ['bn', '🎯'] }),
      mkPrompt('2', { title: 'Emoji 😀', body: 'line1\nline2 🚀' }),
    ];
    const file = buildExport({ prompts, categories, settings }, '2026-07-06T00:00:00.000Z');
    const roundTripped = JSON.parse(JSON.stringify(file)) as unknown;
    const validated = validateImport(roundTripped);
    expect(validated.ok).toBe(true);
    if (!validated.ok) return;
    const merged = mergeImport({ prompts: [], categories: [] }, validated.data);
    expect(merged.prompts).toEqual(prompts);
  });
});

describe('PV-125 a same-name category from another device is not added twice', () => {
  it('files the imported prompts under the existing category', () => {
    const existing = {
      prompts: [],
      categories: [
        { id: 'general', name: 'General', createdAt: 0 },
        { id: 'work-here', name: 'Work', createdAt: 1 },
      ],
    };
    const res = mergeImport(existing, {
      prompts: [mkPrompt('p1', { body: 'x', category: 'work-there' })],
      categories: [{ id: 'work-there', name: ' work ', createdAt: 2 }],
    });
    expect(res.categories.map((c) => c.name)).toEqual(['General', 'Work']);
    expect(res.prompts[0]!.category).toBe('work-here');
  });
});
