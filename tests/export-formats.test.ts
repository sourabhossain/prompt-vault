import { describe, expect, it } from 'vitest';
import {
  CSV_COLUMNS,
  CSV_HEADERS,
  guessMapping,
  parseCsv,
  promptsToCsv,
  promptsToMarkdown,
  promptsToText,
  rowsFromCsv,
} from '../src/shared/csv';
import type { Category, Prompt, Workspace } from '../src/shared/types';

// Exported files are read by people, in a spreadsheet, a notes app or a text editor: readable
// column titles in the UI language, plain Yes/No cells, and a tidy document layout. Every file
// must still import back unchanged, whichever language wrote it.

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

const categories: Category[] = [
  { id: 'general', name: 'General', createdAt: 0 },
  { id: 'writing', name: 'Writing', createdAt: 0 },
];
const workspaces: Workspace[] = [{ id: 'ws-a', name: 'Client A', createdAt: 0 }];

const sample = (): Prompt[] => [
  mk('a', {
    title: 'Summary',
    body: 'Summarize this:\n{{text}}',
    category: 'writing',
    tags: ['mail', 'q4'],
    pinned: true,
    shortcut: 'sum',
    workspace: 'ws-a',
  }),
  mk('b', { title: 'Private', body: 'only here', localOnly: true }),
];

describe('CSV export reads well in a spreadsheet', () => {
  it('writes title-case English column titles by default', () => {
    const [header] = parseCsv(promptsToCsv(sample(), categories, workspaces));
    expect(header).toEqual([
      'Title',
      'Prompt',
      'Category',
      'Tags',
      'Shortcut',
      'Pinned',
      'Workspace',
      'Device only',
    ]);
  });

  it('writes Bangla column titles when the UI is in Bangla', () => {
    const [header] = parseCsv(promptsToCsv(sample(), categories, workspaces, 'bn'));
    expect(header).toEqual(CSV_COLUMNS.map((c) => CSV_HEADERS.bn[c]));
    expect(header![0]).toBe('শিরোনাম');
  });

  it('writes Yes and No for the on/off columns, in the UI language', () => {
    const [, en1, en2] = parseCsv(promptsToCsv(sample(), categories, workspaces));
    const pinned = CSV_COLUMNS.indexOf('pinned');
    const device = CSV_COLUMNS.indexOf('device only');
    expect([en1![pinned], en1![device], en2![pinned], en2![device]]).toEqual([
      'Yes',
      'No',
      'No',
      'Yes',
    ]);
    const [, bn1, bn2] = parseCsv(promptsToCsv(sample(), categories, workspaces, 'bn'));
    expect([bn1![pinned], bn2![device]]).toEqual(['হ্যাঁ', 'হ্যাঁ']);
    expect([bn1![device], bn2![pinned]]).toEqual(['না', 'না']);
  });

  it('imports its own export back unchanged, in either language', () => {
    for (const lang of ['en', 'bn'] as const) {
      const [header, ...rows] = parseCsv(promptsToCsv(sample(), categories, workspaces, lang));
      const mapping = guessMapping(header!);
      expect(Object.keys(mapping).sort()).toEqual([...CSV_COLUMNS].sort());
      expect(rowsFromCsv(rows, mapping)).toEqual([
        {
          title: 'Summary',
          body: 'Summarize this:\n{{text}}',
          category: 'Writing',
          tags: ['mail', 'q4'],
          shortcut: 'sum',
          pinned: true,
          workspace: 'Client A',
          localOnly: false,
        },
        {
          title: 'Private',
          body: 'only here',
          category: 'General',
          tags: [],
          shortcut: '',
          pinned: false,
          workspace: '',
          localOnly: true,
        },
      ]);
    }
  });

  it('still reads files exported by earlier versions (lower-case titles)', () => {
    const old = [
      'title',
      'body',
      'category',
      'tags',
      'shortcut',
      'pinned',
      'workspace',
      'device only',
    ];
    expect(guessMapping(old)).toEqual({
      title: 0,
      body: 1,
      category: 2,
      tags: 3,
      shortcut: 4,
      pinned: 5,
      workspace: 6,
      'device only': 7,
    });
  });

  it('reads the import screen labels and either Unicode form of Bangla titles', () => {
    expect(guessMapping(['Prompt text', 'প্রম্পটের লেখা'])).toEqual({ body: 0 });
    // য় can arrive precomposed (U+09DF) or as য plus nukta, depending on the keyboard.
    const precomposed = 'ও\u09DFার্কস্পেস';
    const decomposed = 'ও\u09AF\u09BCার্কস্পেস';
    expect(guessMapping([precomposed])).toEqual({ workspace: 0 });
    expect(guessMapping([decomposed])).toEqual({ workspace: 0 });
  });
});

describe('Markdown export reads like a document', () => {
  const md = (lang?: 'en' | 'bn') =>
    promptsToMarkdown(sample(), categories, {
      workspaces,
      lang,
      heading: { title: 'Prompt Vault', summary: '2 prompts, exported on 23 December 2026' },
      untitled: '(untitled)',
    });

  it('opens with a heading and a one-line summary', () => {
    expect(
      md().startsWith('# Prompt Vault\n\n2 prompts, exported on 23 December 2026\n\n## Summary\n'),
    ).toBe(true);
  });

  it('lists the details of each prompt as labelled lines, only the ones it has', () => {
    const out = md();
    expect(out).toContain(
      '## Summary\n\n- **Category:** Writing\n- **Tags:** #mail, #q4\n- **Shortcut:** `sum`\n- **Workspace:** Client A\n- **Pinned:** Yes\n\n```\nSummarize this:\n{{text}}\n```\n',
    );
    expect(out).toContain(
      '## Private\n\n- **Category:** General\n- **Device only:** Yes\n\n```\nonly here\n```\n',
    );
  });

  it('uses Bangla labels when the UI is in Bangla', () => {
    const out = md('bn');
    expect(out).toContain('- **ক্যাটাগরি:** Writing');
    expect(out).toContain('- **পিন করা:** হ্যাঁ');
  });

  it('gives a prompt with no title a readable heading', () => {
    const out = promptsToMarkdown([mk('x', { title: '  ' })], [], { untitled: '(untitled)' });
    expect(out.startsWith('## (untitled)\n')).toBe(true);
  });

  it('keeps the old layout when called without options', () => {
    expect(promptsToMarkdown([mk('a', { category: 'none' })], [])).toBe(
      '## Title a\n\n```\nBody of a\n```\n',
    );
  });

  it('keeps names with line breaks (from an imported file) on their own list line', () => {
    const out = promptsToMarkdown(
      [mk('a', { category: 'odd', tags: ['a\n- **x**'], workspace: 'ws-odd' })],
      [{ id: 'odd', name: 'cat\n## h', createdAt: 0 }],
      { workspaces: [{ id: 'ws-odd', name: 'Client\r\n# B', createdAt: 0 }] },
    );
    expect(out).toContain('- **Category:** cat ## h\n');
    expect(out).toContain('- **Tags:** #a - **x**\n');
    expect(out).toContain('- **Workspace:** Client # B\n');
    // Nothing from a name starts a line of its own: only the title heading does.
    expect(out.split('\n').filter((l) => l.startsWith('#'))).toEqual(['## Title a']);
    expect(out.split('\n').filter((l) => l.startsWith('- '))).toHaveLength(3);
  });
});

describe('Plain text export is easy to scan', () => {
  it('underlines each title to its visible length and leaves a blank line before the text', () => {
    const out = promptsToText([mk('a', { title: 'Summary' }), mk('b', { title: 'বাংলা' })]);
    expect(out).toBe('Summary\n=======\n\nBody of a\n\n\nবাংলা\n===\n\nBody of b\n');
  });

  it('gives a prompt with no title a readable heading', () => {
    expect(promptsToText([mk('a', { title: '' })], { untitled: '(untitled)' })).toBe(
      '(untitled)\n==========\n\nBody of a\n',
    );
  });
});
