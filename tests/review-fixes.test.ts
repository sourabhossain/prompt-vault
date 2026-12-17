import { describe, expect, it } from 'vitest';
import { composeTemplate } from '../src/shared/compose';
import { fuzzyMatch } from '../src/shared/fuzzy';
import { renderEditor, type EditorProps } from '../src/shared/ui/editor';
import type { Block, Prompt } from '../src/shared/types';

const block = (key: string, body: string): Block => ({
  id: `id-${key}`,
  key,
  title: key,
  body,
  createdAt: 1,
  updatedAt: 1,
});

describe('composeTemplate expansion budget', () => {
  it('stops a fan-out of empty blocks instead of expanding exponentially', () => {
    // b0..b6 each reference the next block 9 times and b7 is empty: 9^7 (4.7M) expansions
    // without a budget, and the 200,000-character cap never trips because nothing grows.
    const blocks: Block[] = [];
    for (let i = 0; i < 7; i++) blocks.push(block(`b${i}`, `{{block:b${i + 1}}}`.repeat(9)));
    blocks.push(block('b7', ''));
    const started = Date.now();
    const r = composeTemplate('{{block:b0}}', { blocks, variables: null });
    expect(Date.now() - started).toBeLessThan(1000);
    expect(r.issues.some((i) => i.kind === 'too-long')).toBe(true);
  });

  it('still expands ordinary nested blocks fully', () => {
    const blocks = [block('a', 'A{{block:b}}{{block:b}}'), block('b', 'B')];
    const r = composeTemplate('{{block:a}}!', { blocks, variables: null });
    expect(r.text).toBe('ABB!');
    expect(r.issues).toEqual([]);
  });
});

describe('fuzzyMatch Unicode folding', () => {
  it('finds a Bangla title stored with precomposed nukta letters (U+09DF)', () => {
    const title = 'য়োগ পরিকল্পনা';
    // The search box NFC-folds the query, which decomposes U+09DF into U+09AF U+09BC.
    const query = 'য়োগ'.normalize('NFC');
    const r = fuzzyMatch(query, title);
    expect(r.matched).toBe(true);
    // Positions index the original title: the first grapheme starts at 0 and stays in range.
    expect(r.positions[0]).toBe(0);
    expect(Math.max(...r.positions)).toBeLessThan(title.length);
  });

  it('maps highlight positions back when lowercasing changes the length', () => {
    // 'İ'.toLowerCase() is two code units, so unmapped positions would shift by one.
    const r = fuzzyMatch('ab', 'İab');
    expect(r.matched).toBe(true);
    expect(r.positions).toEqual([1, 2]);
  });
});

describe('editor isDirty baseline', () => {
  const categories = [{ id: 'general', name: 'General', createdAt: 0 }];
  const workspaces = [{ id: 'w1', name: 'Work', createdAt: 0 }];
  const base: EditorProps = {
    prompt: null,
    categories,
    takenShortcuts: new Set<string>(),
    onSave: () => undefined,
    onCancel: () => undefined,
  };
  const prompt: Prompt = {
    id: 'a',
    title: 't',
    body: 'b',
    category: 'general',
    tags: [],
    pinned: false,
    createdAt: 0,
    updatedAt: 0,
    lastUsedAt: 0,
    usageCount: 0,
  };

  it('is clean when a new prompt is pre-filed in the active workspace', () => {
    const h = renderEditor({ ...base, workspaces, initial: { workspace: 'w1' } });
    expect(h.isDirty()).toBe(false);
  });

  it('is clean for a prompt whose category or workspace no longer exists', () => {
    expect(renderEditor({ ...base, prompt: { ...prompt, category: 'gone' } }).isDirty()).toBe(
      false,
    );
    const gone = { ...prompt, workspace: 'deleted' };
    expect(renderEditor({ ...base, prompt: gone, workspaces }).isDirty()).toBe(false);
  });

  it('still reports a real edit', () => {
    const h = renderEditor({ ...base, prompt });
    const title = h.element.querySelector('input') as HTMLInputElement;
    title.value = 'changed';
    expect(h.isDirty()).toBe(true);
  });
});

describe('editor Escape during IME composition', () => {
  it('does not cancel the editor while composing', () => {
    let cancelled = 0;
    const h = renderEditor({
      prompt: null,
      categories: [{ id: 'general', name: 'General', createdAt: 0 }],
      takenShortcuts: new Set<string>(),
      onSave: () => undefined,
      onCancel: () => {
        cancelled += 1;
      },
    });
    document.body.append(h.element);
    const body = h.element.querySelector('textarea') as HTMLTextAreaElement;
    body.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', isComposing: true, bubbles: true }),
    );
    expect(cancelled).toBe(0);
    body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(cancelled).toBe(1);
    h.element.remove();
  });
});
