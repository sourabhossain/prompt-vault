import { beforeEach, describe, expect, it } from 'vitest';
import { readManagedPolicy as readManagedPolicyForTest } from '../src/shared/storage';
import { saveLastValues as saveLastValuesForTest } from '../src/shared/localData';
import {
  blockDependents,
  composeTemplate,
  inlineBlock,
  renameBlockRefs,
} from '../src/shared/compose';
import {
  conditionalsBalanced,
  fillVariables,
  missingRequired,
  parseVariables,
} from '../src/shared/variables';
import { checkPromptHealth, checkTemplateHealth, type HealthContext } from '../src/shared/health';
import { findDuplicates, similarity } from '../src/shared/duplicates';
import { diffStats, diffWords } from '../src/shared/diff';
import { isDynamic, smartCollection, applySavedSearch } from '../src/shared/collections';
import {
  csvCell,
  guessMapping,
  parseCsv,
  promptsToCsv,
  promptsToMarkdown,
  rowsFromCsv,
  uncsvCell,
} from '../src/shared/csv';
import {
  buildPrompt,
  moveSection,
  newSection,
  parsePrompt,
  type SectionKind,
} from '../src/shared/builder';
import {
  activeProfile,
  blockKeyFrom,
  emptyExtras,
  mutateExtras,
  normalizeExtras,
  readExtras,
  splitExtras,
} from '../src/shared/extras';
import { STORAGE_KEYS } from '../src/shared/constants';
import type { Block, Prompt } from '../src/shared/types';
import { installFakeChrome, type FakeChrome } from './helpers/fakeChrome';

const block = (key: string, body: string, extra: Partial<Block> = {}): Block => ({
  id: `b-${key}`,
  key,
  title: key,
  body,
  createdAt: 1,
  updatedAt: 1,
  ...extra,
});

const mk = (id: string, over: Partial<Prompt> = {}): Prompt => ({
  id,
  title: `Title ${id}`,
  body: `Body of ${id}`,
  category: 'general',
  tags: [],
  pinned: false,
  createdAt: 1,
  updatedAt: 1,
  lastUsedAt: 1,
  usageCount: 0,
  ...over,
});

describe('compose: blocks and global variables', () => {
  it('expands nested blocks and profile variables with filters', () => {
    const r = composeTemplate('A {{block:intro}} Z {{profile.name|upper}}', {
      blocks: [block('intro', 'hello {{block:sig}}'), block('sig', '- me')],
      variables: { name: 'rahim' },
    });
    expect(r.text).toBe('A hello - me Z RAHIM');
    expect(r.blocksUsed).toEqual(['intro', 'sig']);
    expect(r.variablesUsed).toEqual(['name']);
    expect(r.issues).toEqual([]);
  });

  it('leaves missing references verbatim and reports them', () => {
    const r = composeTemplate('{{block:nope}} {{profile.x}}', { blocks: [], variables: null });
    expect(r.text).toBe('{{block:nope}} {{profile.x}}');
    expect(r.issues.map((i) => i.kind)).toEqual(['missing-block', 'missing-variable']);
  });

  it('stops on a cycle instead of looping', () => {
    const r = composeTemplate('{{block:a}}', {
      blocks: [block('a', 'A{{block:b}}'), block('b', 'B{{block:a}}')],
      variables: null,
    });
    expect(r.text).toBe('AB{{block:a}}');
    expect(r.issues[0]).toEqual({ kind: 'circular-block', chain: ['a', 'b', 'a'] });
  });

  it('stops at the depth limit', () => {
    const blocks = Array.from({ length: 12 }, (_v, i) => block(`k${i}`, `${i}{{block:k${i + 1}}}`));
    blocks.push(block('k12', 'end'));
    const r = composeTemplate('{{block:k0}}', { blocks, variables: null });
    expect(r.issues.some((i) => i.kind === 'too-deep')).toBe(true);
  });

  it('bounds runaway expansion length', () => {
    const big = 'x'.repeat(50_000);
    const r = composeTemplate('{{block:a}}{{block:a}}{{block:a}}{{block:a}}{{block:a}}', {
      blocks: [block('a', big)],
      variables: null,
    });
    expect(r.text.length).toBe(200_000);
    expect(r.issues).toContainEqual({ kind: 'too-long' });
  });

  it('a prototype name is not a defined variable', () => {
    const r = composeTemplate('{{profile.constructor}}', { blocks: [], variables: {} });
    expect(r.text).toBe('{{profile.constructor}}');
  });

  it('dependents, inline and rename', () => {
    const blocks = [block('a', 'A'), block('b', '{{block:a}}'), block('c', 'C')];
    const deps = blockDependents('a', blocks, [
      { id: 'p1', body: '{{block:b}}' },
      { id: 'p2', body: '{{block:c}}' },
      { id: 'p3', body: '{{ block:a }}' },
    ]);
    expect(deps).toEqual({ blocks: ['b'], prompts: ['p1', 'p3'] });
    expect(inlineBlock('x {{ block:a }} y {{block:ab}}', 'a', '$&')).toBe('x $& y {{block:ab}}');
    expect(renameBlockRefs('{{block:my-key}} {{block:my-key2}}', 'my-key', 'new')).toBe(
      '{{block:new}} {{block:my-key2}}',
    );
  });
});

describe('variables: new syntax', () => {
  it('parses required, bool, number, date and filters', () => {
    const v = parseVariables(
      '{{name!}} {{ok:bool=yes}} {{n:number=5}} {{d:date=2026-01-02}} {{x|upper}} {{t!:long}}',
    );
    const byName = Object.fromEntries(v.fields.map((f) => [f.name, f]));
    expect(byName.name).toMatchObject({ kind: 'text', required: true });
    expect(byName.ok).toMatchObject({ kind: 'bool', default: 'yes' });
    expect(byName.n).toMatchObject({ kind: 'number', default: '5' });
    expect(byName.d).toMatchObject({ kind: 'date', default: '2026-01-02' });
    expect(byName.x).toMatchObject({ kind: 'text' });
    expect(byName.t).toMatchObject({ kind: 'long', required: true });
  });

  it('rejects invalid defaults for number and date', () => {
    const v = parseVariables('{{n:number=abc}} {{d:date=tomorrow}}');
    expect(v.fields.map((f) => f.default)).toEqual(['', '']);
  });

  it('applies filters', () => {
    expect(
      fillVariables('{{a|upper}}/{{b|lower}}/{{c|capitalize}}/[{{d|trim}}]', {
        values: { a: 'abc', b: 'DEF', c: 'ghi jkl', d: '  m  ' },
      }).text,
    ).toBe('ABC/def/Ghi Jkl/[m]');
  });

  it('renders if/else/unless with nesting', () => {
    const t =
      '{{#if formal}}Dear {{name}}{{else}}Hi {{name}}{{/if}}{{#unless short}}, long{{#if extra}} +{{/if}}{{/unless}}.';
    expect(
      fillVariables(t, { values: { formal: 'yes', name: 'A', short: '', extra: '1' } }).text,
    ).toBe('Dear A, long +.');
    expect(fillVariables(t, { values: { formal: 'no', name: 'B', short: 'true' } }).text).toBe(
      'Hi B.',
    );
    const v = parseVariables(t);
    expect(v.fields.find((f) => f.name === 'formal')?.kind).toBe('bool');
  });

  it('leaves unbalanced conditionals verbatim', () => {
    const t = '{{#if a}}x {{name}}';
    expect(conditionalsBalanced(t)).toBe(false);
    expect(fillVariables(t, { values: { a: 'yes', name: 'N' } }).text).toBe('{{#if a}}x N');
    expect(conditionalsBalanced('{{#if a}}{{/unless}}')).toBe(false);
    expect(conditionalsBalanced('{{#if a}}{{else}}{{else}}{{/if}}')).toBe(false);
  });

  it('resolves context builtins and aliases', () => {
    const r = fillVariables('{{@selection}}|{{@language}}|{{@page.url}}|{{@page.title}}', {
      context: { selection: 'sel', language: 'bn-BD', url: 'https://x.test/', title: 'T' },
    });
    expect(r.text).toBe('sel|bn-BD|https://x.test/|T');
  });

  it('keeps old meanings: {{selection}} is a field, {{tone:a|b}} a choice, {{10:30}} verbatim', () => {
    const v = parseVariables('{{selection}} {{tone:a|b}}');
    expect(v.fields.map((f) => [f.name, f.kind])).toEqual([
      ['selection', 'text'],
      ['tone', 'choice'],
    ]);
    expect(fillVariables('at {{10:30}}').text).toBe('at {{10:30}}');
    expect(fillVariables('{{@url:FMT}}').text).toBe('{{@url:FMT}}');
  });

  it('reports missing required fields', () => {
    expect(missingRequired('{{a!}} {{b!=def}} {{c}}', { a: ' ' })).toEqual(['a']);
    expect(missingRequired('{{a!}}', { a: 'x' })).toEqual([]);
  });
});

describe('health check', () => {
  const ctx: HealthContext = {
    blocks: [block('a', 'A {{bad:lnog}}')],
    variables: { name: 'x' },
    prompts: [mk('other', { shortcut: 'mail' })],
    categories: [{ id: 'general', name: 'General', createdAt: 0 }],
    workspaces: [],
  };
  const codes = (body: string, over: Partial<Prompt> = {}): string[] =>
    checkPromptHealth({ ...mk('p'), body, ...over }, ctx).map((i) => i.code);

  it('finds each class of problem', () => {
    expect(codes('')).toContain('empty-body');
    expect(codes('x', { title: ' ' })).toContain('empty-title');
    expect(codes('{{a')).toContain('unbalanced-braces');
    expect(codes('{{x:lnog}}')).toContain('unknown-field-type');
    expect(codes('{{@nope}}')).toContain('unknown-builtin');
    expect(codes('{{block:Bad Key}}')).toContain('bad-reference');
    expect(codes('{{#if a}}x')).toContain('unbalanced-conditional');
    expect(codes('{{block:zzz}}')).toContain('missing-block');
    expect(codes('{{profile.missing}}')).toContain('missing-variable');
    expect(codes('x', { shortcut: 'MAIL' })).toContain('duplicate-shortcut');
    expect(codes('x', { category: 'gone' })).toContain('missing-category');
    expect(codes('x', { workspace: 'gone' })).toContain('missing-workspace');
  });

  it('checks placeholders inside expanded blocks', () => {
    expect(checkTemplateHealth('{{block:a}}', ctx).map((i) => i.code)).toContain(
      'unknown-field-type',
    );
  });

  it('a clean prompt has no issues', () => {
    expect(codes('Hello {{name}} {{profile.name}} {{block:a}}'.replace('{{block:a}}', ''))).toEqual(
      [],
    );
  });
});

describe('duplicates', () => {
  const lib = [
    mk('exact', {
      body: 'Summarize   this article in three bullet points. Keep each bullet under twenty words and use plain language.',
    }),
    mk('sim', {
      body: 'Summarize this article in three bullet points. Keep each bullet under twenty words and use simple language.',
    }),
    mk('title', { title: 'My Title', body: 'completely different text here' }),
    mk('sc', { shortcut: 'sum', body: 'other' }),
    mk('trash', {
      body: 'Summarize this article in three bullet points. Keep each bullet under twenty words and use plain language.',
      deletedAt: 5,
    }),
  ];
  it('ranks exact, shortcut, similar, title and ignores trash and self', () => {
    const m = findDuplicates(
      {
        title: 'my title',
        body: 'summarize this article in three bullet points. keep each bullet under twenty words and use plain language.',
        shortcut: 'SUM',
      },
      lib,
    );
    expect(m.map((x) => [x.prompt.id, x.reason])).toEqual([
      ['exact', 'exact'],
      ['sc', 'shortcut'],
      ['sim', 'similar'],
      ['title', 'title'],
    ]);
    expect(findDuplicates({ id: 'exact', title: '', body: lib[0]!.body }, lib.slice(0, 1))).toEqual(
      [],
    );
  });
  it('similarity is symmetric and bounded', () => {
    expect(similarity('abc def', 'ABC  def')).toBe(1);
    expect(similarity('hello world', 'goodbye moon')).toBeLessThan(0.3);
  });
});

describe('diff', () => {
  it('reconstructs both sides', () => {
    const a = 'The quick brown fox jumps over the dog';
    const b = 'The quick red fox leaps over the lazy dog';
    const parts = diffWords(a, b);
    expect(
      parts
        .filter((p) => p.type !== 'added')
        .map((p) => p.text)
        .join(''),
    ).toBe(a);
    expect(
      parts
        .filter((p) => p.type !== 'removed')
        .map((p) => p.text)
        .join(''),
    ).toBe(b);
    const s = diffStats(parts);
    expect(s.added).toBeGreaterThan(0);
    expect(s.removed).toBeGreaterThan(0);
  });
  it('handles identical, empty and large inputs', () => {
    expect(diffWords('same', 'same')).toEqual([{ type: 'same', text: 'same' }]);
    expect(diffWords('', 'new').map((p) => p.type)).toEqual(['added']);
    const big = Array.from({ length: 5000 }, (_v, i) => `w${i}`).join(' ');
    const big2 = big.replace('w2500', 'CHANGED').replace('w10 ', '');
    const parts = diffWords(big, big2);
    expect(
      parts
        .filter((p) => p.type !== 'removed')
        .map((p) => p.text)
        .join(''),
    ).toBe(big2);
  });
});

describe('csv', () => {
  it('keeps a leading apostrophe that is part of the text (PV-125)', () => {
    for (const v of ['=x', "'=x", "''+1", "'plain", 'plain'])
      expect(uncsvCell(parseCsv(csvCell(v))[0]![0]!)).toBe(v);
  });

  it('keeps the device-only flag through a CSV round trip (PV-124)', () => {
    const prompts = [mk('a', { body: 'private', localOnly: true }), mk('b', { body: 'shared' })];
    const rows = parseCsv(
      promptsToCsv(prompts, [{ id: 'general', name: 'General', createdAt: 0 }]),
    );
    const back = rowsFromCsv(rows.slice(1), guessMapping(rows[0]!));
    expect(back.map((r) => r.localOnly)).toEqual([true, false]);
  });

  it('neutralizes formulas and round-trips', () => {
    expect(csvCell('=SUM(A1)')).toBe(`"'=SUM(A1)"`);
    expect(csvCell('say "hi"')).toBe('"say ""hi"""');
    const prompts = [
      mk('a', {
        title: '=cmd|calc',
        body: 'line1\nline2, "q"',
        tags: ['x', 'y'],
        pinned: true,
        shortcut: 'ab',
      }),
      mk('b', { title: 'বাংলা', body: '+1 -2 @me' }),
    ];
    const csv = promptsToCsv(prompts, [{ id: 'general', name: 'General', createdAt: 0 }]);
    expect(csv.startsWith('﻿')).toBe(true);
    expect(csv).toContain('\r\n');
    const rows = parseCsv(csv);
    const mapping = guessMapping(rows[0]!);
    const back = rowsFromCsv(rows.slice(1), mapping);
    expect(back[0]).toMatchObject({
      title: '=cmd|calc',
      body: 'line1\nline2, "q"',
      category: 'General',
      tags: ['x', 'y'],
      pinned: true,
      shortcut: 'ab',
    });
    expect(back[1]).toMatchObject({ title: 'বাংলা', body: '+1 -2 @me', pinned: false });
  });
  it('guesses Bangla and alias headers; skips empty bodies', () => {
    expect(guessMapping(['শিরোনাম', 'প্রম্পট', 'labels'])).toEqual({ title: 0, body: 1, tags: 2 });
    expect(rowsFromCsv([['t', '']], { title: 0, body: 1 })).toEqual([]);
  });
  it('markdown fences cannot be closed by the body', () => {
    const md = promptsToMarkdown([mk('a', { body: 'has ```` four' })], []);
    expect(md).toContain('`````\nhas ```` four\n`````');
  });
});

describe('builder', () => {
  const labels = {
    role: 'Role',
    objective: 'Objective',
    task: 'Task',
    context: 'Context',
    background: 'Background',
    instructions: 'Instructions',
    requirements: 'Requirements',
    constraints: 'Constraints',
    examples: 'Examples',
    reference: 'Reference',
    output: 'Output format',
    tone: 'Tone',
    language: 'Language',
    quality: 'Quality checks',
    custom: 'Custom',
  } satisfies Record<SectionKind, string>;

  it('round-trips structured text losslessly', () => {
    const text = 'Intro line\n\n## Role\nYou are an editor.\n\n## Task\nFix {{text}}.\nKeep tone.';
    const r = parsePrompt(text, labels);
    expect(r.lossless).toBe(true);
    expect(r.sections.map((s) => s.kind)).toEqual(['custom', 'role', 'task']);
    expect(buildPrompt(r.sections)).toBe(text);
  });
  it('falls back to one raw section when not reproducible', () => {
    const text = '## Role\n\n\nTriple blank\n';
    const r = parsePrompt(text, labels);
    expect(r.lossless).toBe(false);
    expect(r.sections).toHaveLength(1);
    expect(r.sections[0]!.body).toBe(text);
  });
  it('moves and disables sections', () => {
    const a = newSection('role', 'Role', 'R');
    const b = newSection('task', 'Task', 'T');
    const moved = moveSection([a, b], b.id, -1);
    expect(buildPrompt(moved)).toBe('## Task\nT\n\n## Role\nR');
    expect(buildPrompt([{ ...a, enabled: false }, b])).toBe('## Task\nT');
    expect(moveSection([a, b], a.id, -1)).toEqual([a, b]);
  });
});

describe('collections', () => {
  const now = 100 * 86_400_000;
  const list = [
    mk('used', { usageCount: 5, lastUsedAt: now - 1000 }),
    mk('dyn', { body: 'Hi {{name}}', tags: ['t'] }),
    mk('blk', { body: '{{block:a}}', shortcut: 's' }),
    mk('cap', { sourceUrl: 'https://x.test/a' }),
    mk('loc', { localOnly: true, workspace: 'w1' }),
  ];
  it('filters', () => {
    expect(smartCollection('recent', list, { now }).map((p) => p.id)).toEqual(['used']);
    expect(smartCollection('frequent', list, { now }).map((p) => p.id)).toEqual(['used']);
    expect(smartCollection('dynamic', list).map((p) => p.id)).toEqual(['dyn', 'blk']);
    expect(smartCollection('captured', list).map((p) => p.id)).toEqual(['cap']);
    expect(smartCollection('device-only', list).map((p) => p.id)).toEqual(['loc']);
    expect(smartCollection('no-shortcut', list)).toHaveLength(4);
    expect(smartCollection('broken', list, { broken: new Set(['cap']) }).map((p) => p.id)).toEqual([
      'cap',
    ]);
    expect(isDynamic('plain')).toBe(false);
    expect(isDynamic('{{profile.x}}')).toBe(true);
  });
  it('applies saved searches', () => {
    const s = { id: 's', name: 'S', query: '', workspace: 'w1', createdAt: 0 };
    expect(applySavedSearch(s, list).map((p) => p.id)).toEqual(['loc']);
    expect(
      applySavedSearch({ ...s, workspace: undefined, tag: 't' }, list).map((p) => p.id),
    ).toEqual(['dyn']);
  });
});

describe('extras: normalization and split', () => {
  it('drops invalid and prototype entries', () => {
    const x = normalizeExtras({
      workspaces: [
        { id: '__proto__', name: 'x' },
        { id: 'w', name: ' Work ' },
        { id: 'w', name: 'dup' },
      ],
      blocks: [
        { id: 'b', key: 'Bad Key', body: 'x' },
        { id: 'b2', key: 'ok', body: 'y' },
      ],
      profiles: [{ id: 'p', name: 'P', values: { good: '1', 'bad key': '2', constructor: 3 } }],
      siteRules: [{ host: 'Example.COM', paused: true }, { host: '' }],
      localKeys: ['good', 'BAD KEY'],
      junk: 1,
    });
    expect(x.workspaces).toEqual([{ id: 'w', name: 'Work', createdAt: 0 }]);
    expect(x.blocks.map((b) => b.key)).toEqual(['ok']);
    expect({ ...x.profiles[0]!.values }).toEqual({ good: '1' });
    expect(x.siteRules.map((r) => r.host)).toEqual(['example.com']);
    expect(x.localKeys).toEqual(['good']);
    expect(normalizeExtras(null)).toEqual(emptyExtras());
  });

  it('splits device-only blocks and values out of the synced part', () => {
    const x = emptyExtras();
    x.blocks = [block('pub', 'P'), block('priv', 'S', { localOnly: true })];
    x.profiles = [{ id: 'p', name: 'P', values: { name: 'A', phone: '[PLACEHOLDER]' } }];
    x.localKeys = ['phone'];
    const { synced, local } = splitExtras(x);
    expect(synced.blocks.map((b) => b.key)).toEqual(['pub']);
    expect(synced.profiles[0]!.values).toEqual({ name: 'A' });
    expect(local.blocks.map((b) => b.key)).toEqual(['priv']);
    expect(local.values).toEqual({ p: { phone: '[PLACEHOLDER]' } });
  });

  it('active profile: workspace, then device choice, then first', () => {
    const x = emptyExtras();
    x.profiles = [
      { id: 'p1', name: 'One', values: {} },
      { id: 'p2', name: 'Two', values: {} },
      { id: 'p3', name: 'Three', values: {} },
    ];
    x.workspaces = [{ id: 'w', name: 'W', createdAt: 0, profileId: 'p3' }];
    expect(activeProfile(x, { workspaceId: 'w', profileId: 'p2' })?.id).toBe('p3');
    expect(activeProfile(x, { workspaceId: null, profileId: 'p2' })?.id).toBe('p2');
    expect(activeProfile(x, { workspaceId: null, profileId: null })?.id).toBe('p1');
  });

  it('block keys from titles are unique slugs', () => {
    expect(blockKeyFrom('Writing style!', new Set())).toBe('writing-style');
    expect(blockKeyFrom('Writing style', new Set(['writing-style']))).toBe('writing-style-2');
    expect(blockKeyFrom('বাংলা', new Set())).toBe('block');
  });
});

describe('extras store', () => {
  let fake: FakeChrome;
  beforeEach(() => {
    fake = installFakeChrome();
  });
  const syncText = (): string => JSON.stringify([...fake.sync.__store.entries()]);

  it('device-only data never reaches sync but reads back merged', async () => {
    await mutateExtras((x) => {
      x.blocks.push(
        block('pub', 'public text'),
        block('priv', 'SECRET-BLOCK', { localOnly: true }),
      );
      x.profiles.push({ id: 'p', name: 'P', values: { name: 'A', phone: 'SECRET-VALUE' } });
      x.localKeys.push('phone');
      return { value: null };
    });
    expect(syncText()).toContain('public text');
    expect(syncText()).not.toContain('SECRET-BLOCK');
    expect(syncText()).not.toContain('SECRET-VALUE');
    const x = await readExtras();
    expect(x.blocks.map((b) => b.key).sort()).toEqual(['priv', 'pub']);
    expect(x.profiles[0]!.values).toMatchObject({ name: 'A', phone: 'SECRET-VALUE' });
    // The prompt library keys are untouched by extras writes.
    expect(fake.sync.__store.has(STORAGE_KEYS.meta)).toBe(false);
  });

  it('never loses a block made device-only when the device-only write fails (PV-101)', async () => {
    await mutateExtras((x) => {
      x.blocks.push(block('b', 'KEEP-THIS-BLOCK'));
      return { value: null };
    });
    const realSet = fake.local.set.bind(fake.local);
    fake.local.set = async (obj: Record<string, unknown>) => {
      if (STORAGE_KEYS.extrasLocal in obj) throw new Error('local write failed');
      return realSet(obj);
    };
    await expect(
      mutateExtras((x) => {
        x.blocks[0]!.localOnly = true;
        return { value: null };
      }),
    ).rejects.toThrow();
    fake.local.set = realSet;
    const x = await readExtras();
    expect(x.blocks.map((b) => b.body)).toEqual(['KEEP-THIS-BLOCK']);
  });

  it('recovers from a torn synced record with the last good copy', async () => {
    await mutateExtras((x) => {
      x.workspaces.push({ id: 'w', name: 'Work', createdAt: 1 });
      return { value: null };
    });
    const key = `${STORAGE_KEYS.extrasChunkPrefix}0`;
    const chunk = fake.sync.__store.get(key) as { d: string };
    fake.sync.__store.set(key, { ...chunk, d: chunk.d.replace('Work', 'Wxrk') });
    const x = await readExtras();
    expect(x.workspaces.map((w) => w.name)).toEqual(['Work']);
  });

  it('falls back to local storage when sync is out of quota, then returns', async () => {
    fake.sync.__failNextSetWith(new Error('QUOTA_BYTES quota exceeded'));
    await mutateExtras((x) => {
      x.workspaces.push({ id: 'w', name: 'Work', createdAt: 1 });
      return { value: null };
    });
    expect(fake.local.__store.get(STORAGE_KEYS.extrasFallback)).toBe(true);
    expect((await readExtras()).workspaces).toHaveLength(1);
    await mutateExtras((x) => {
      x.workspaces.push({ id: 'w2', name: 'Two', createdAt: 1 });
      return { value: null };
    });
    expect(fake.local.__store.has(STORAGE_KEYS.extrasFallback)).toBe(false);
    expect(syncText()).toContain('Two');
    expect((await readExtras()).workspaces).toHaveLength(2);
  });

  it('managed disableSync keeps extras local', async () => {
    fake.managed.__store.set('disableSync', true);
    await mutateExtras((x) => {
      x.workspaces.push({ id: 'w', name: 'Work', createdAt: 1 });
      return { value: null };
    });
    expect(syncText()).not.toContain('Work');
    expect((await readExtras()).workspaces).toHaveLength(1);
  });

  it('never remembers a secret-looking value for next time (PV-121)', async () => {
    installFakeChrome();
    await saveLastValuesForTest('p1', {
      topic: 'Quarterly plan',
      password: 'hunter2hunter2',
      apiKey: 'abc',
      note: 'card 4111 1111 1111 1111',
    });
    const raw = JSON.stringify(await chrome.storage.local.get(null));
    expect(raw).toContain('Quarterly plan');
    expect(raw).not.toContain('hunter2');
    expect(raw).not.toContain('4111');
    expect(raw).not.toContain('apiKey');
  });

  it('a failed managed-policy read keeps the last good policy (PV-120)', async () => {
    const fake = installFakeChrome();
    await fake.managed.set({ forcedBlocklist: ['corp.example'], disableSync: true });
    expect(await readManagedPolicyForTest()).toMatchObject({ disableSync: true });
    const get = fake.managed.get;
    fake.managed.get = (async () => {
      throw new Error('transient');
    }) as typeof get;
    expect(await readManagedPolicyForTest()).toEqual({
      disableSync: true,
      forcedBlocklist: ['corp.example'],
    });
    fake.managed.get = get;
  });

  it('managed disableSync carries the synced extras over, then removes them from sync (PV-102)', async () => {
    await mutateExtras((x) => {
      x.workspaces.push({ id: 'w', name: 'Work', createdAt: 1 });
      return { value: null };
    });
    fake.managed.__store.set('disableSync', true);
    expect((await readExtras()).workspaces.map((w) => w.name)).toEqual(['Work']);
    await mutateExtras((x) => {
      x.workspaces.push({ id: 'w2', name: 'Home', createdAt: 2 });
      return { value: null };
    });
    expect(syncText()).not.toContain('Work');
    expect(fake.sync.__store.has(STORAGE_KEYS.extrasMeta)).toBe(false);
    expect((await readExtras()).workspaces.map((w) => w.name)).toEqual(['Work', 'Home']);
  });

  it('managed disableSync library: first read uses the synced copy, first write moves it (PV-102)', async () => {
    const { createPrompt, listPrompts } = await import('../src/shared/storage');
    await createPrompt({ title: 'Synced before policy', body: 'b' });
    for (const k of [...fake.local.__store.keys()]) fake.local.__store.delete(k);
    fake.managed.__store.set('disableSync', true);
    expect((await listPrompts()).map((p) => p.title)).toEqual(['Synced before policy']);
    await createPrompt({ title: 'After policy', body: 'c' });
    expect(fake.sync.__store.has(STORAGE_KEYS.meta)).toBe(false);
    expect([...fake.sync.__store.keys()].some((k) => k.startsWith(STORAGE_KEYS.chunkPrefix))).toBe(
      false,
    );
    expect((await listPrompts()).map((p) => p.title).sort()).toEqual([
      'After policy',
      'Synced before policy',
    ]);
  });

  it('write: false skips the write', async () => {
    const v = await mutateExtras(() => ({ value: 42, write: false }));
    expect(v).toBe(42);
    expect(fake.sync.__store.size).toBe(0);
  });
});
