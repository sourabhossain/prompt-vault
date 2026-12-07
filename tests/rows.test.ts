import { describe, expect, it } from 'vitest';
import { appendRows, FIRST_ROWS } from '../src/shared/ui/promptRow';

// PV-067: a long library shows its first rows at once and builds the rest in batches.

const items = Array.from({ length: 1000 }, (_, i) => i);
const build = (i: number): HTMLElement => {
  const el = document.createElement('div');
  el.className = 'card';
  el.textContent = `row ${i}`;
  return el;
};
const complete = (list: HTMLElement): Promise<void> =>
  new Promise((r) => list.addEventListener('pv-rows-complete', () => r(), { once: true }));

describe('appendRows', () => {
  it('builds only the first rows before returning, then every row in order', async () => {
    const list = document.createElement('div');
    document.body.append(list);
    const done = complete(list);
    appendRows(list, items, build);
    expect(list.children).toHaveLength(FIRST_ROWS);
    await done;
    expect(list.children).toHaveLength(1000);
    expect([...list.children].map((c) => c.textContent)).toEqual(items.map((i) => `row ${i}`));
    list.remove();
  });

  it('builds a short list completely at once', () => {
    const list = document.createElement('div');
    appendRows(list, items.slice(0, 12), build);
    expect(list.children).toHaveLength(12);
  });

  it('builds at least up to a given row at once (the open prompt in a long list)', () => {
    const list = document.createElement('div');
    document.body.append(list);
    appendRows(list, items, build, 700);
    expect(list.children).toHaveLength(700);
    list.remove();
  });

  it('stops building a list that has been replaced', async () => {
    const list = document.createElement('div');
    document.body.append(list);
    appendRows(list, items, build);
    list.remove();
    await new Promise((r) => setTimeout(r, 50));
    expect(list.children).toHaveLength(FIRST_ROWS);
  });
});
