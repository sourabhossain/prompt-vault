import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  SuggestionPopup,
  type BrowseOptions,
  type BrowseResult,
} from '../src/content/ui/suggestionPopup';
import type { PromptSummary } from '../src/shared/types';
import { tick, waitFor } from './helpers/fakeChrome';

// Unit tests for the in-page popup UI (list + browse modes). Uses the `open` shadow seam so
// the closed-in-production shadow root can be inspected.

afterEach(() => {
  document.querySelectorAll('[data-prompt-vault-host]').forEach((el) => el.remove());
});

function mk(id: string, title: string, extra: Partial<PromptSummary> = {}): PromptSummary {
  return { id, title, preview: `body of ${title}`, pinned: false, category: 'general', ...extra };
}

const all = [
  mk('1', 'Email reply'),
  mk('2', 'Bug report', { shortcut: 'bug' }),
  mk('3', 'Standup'),
];

function shadowOf(): ShadowRoot {
  const host = document.querySelector('[data-prompt-vault-host]');
  if (!host?.shadowRoot) throw new Error('no open shadow root');
  return host.shadowRoot;
}

const rows = (): HTMLElement[] => [
  ...shadowOf().querySelectorAll<HTMLElement>('.pv-results .pv-item'),
];
const selectedRow = (): HTMLElement | null =>
  shadowOf().querySelector('.pv-results [aria-selected="true"]');
const search = (): HTMLInputElement =>
  shadowOf().querySelector<HTMLInputElement>('.pv-browse-search')!;

function searchOver(list: PromptSummary[]): (q: string) => Promise<BrowseResult> {
  return async (q) => {
    const results = q.trim()
      ? list.filter((p) => p.title.toLowerCase().includes(q.trim().toLowerCase()))
      : list;
    return { results, total: list.length, libraryEmpty: list.length === 0 };
  };
}

function pressInSearch(key: string, init: KeyboardEventInit = {}): KeyboardEvent {
  const ev = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init });
  search().dispatchEvent(ev);
  return ev;
}

async function openBrowse(overrides: Partial<BrowseOptions> = {}): Promise<SuggestionPopup> {
  const popup = new SuggestionPopup('open');
  popup.showBrowse(
    { search: searchOver(all), onPick: () => undefined, onClose: () => undefined, ...overrides },
    new DOMRect(0, 100, 300, 40),
  );
  await waitFor(
    () => shadowOf().querySelectorAll('.pv-results .pv-item, .pv-results .pv-empty').length > 0,
  );
  return popup;
}

async function typeQuery(q: string): Promise<void> {
  search().value = q;
  search().dispatchEvent(new Event('input', { bubbles: true }));
  await tick(5);
}

describe('SuggestionPopup — focus icon', () => {
  it('toggles the icon and reflects it on the host', () => {
    const popup = new SuggestionPopup('open');
    expect(popup.iconVisible).toBe(false);
    popup.showIcon(new DOMRect(0, 100, 300, 40), () => undefined);
    expect(popup.iconVisible).toBe(true);
    expect(document.querySelector('[data-prompt-vault-host][data-pv-icon-visible]')).toBeTruthy();
    popup.hideIcon();
    expect(popup.iconVisible).toBe(false);
    expect(document.querySelector('[data-prompt-vault-host][data-pv-icon-visible]')).toBeNull();
  });

  it('uses a closed shadow root by default (page scripts cannot reach in)', () => {
    new SuggestionPopup();
    expect(document.querySelector('[data-prompt-vault-host]')!.shadowRoot).toBeNull();
  });
});

describe('SuggestionPopup — list mode', () => {
  it('preselects only when asked and reports selection state', () => {
    const popup = new SuggestionPopup('open');
    popup.showList(all, () => undefined, new DOMRect(0, 0, 0, 16), 'empty', {
      preselect: false,
      hints: '',
    });
    expect(popup.hasSelection).toBe(false);
    expect(popup.selected()).toBeUndefined();
    expect(popup.first()?.id).toBe('1');
    popup.move(1);
    expect(popup.selected()?.id).toBe('1');
    popup.move(-1);
    expect(popup.selected()?.id).toBe('3'); // wraps

    popup.showList(all, () => undefined, new DOMRect(0, 0, 0, 16), 'empty', {
      preselect: true,
      hints: '',
    });
    expect(popup.selected()?.id).toBe('1');
  });

  it('shows the expander badge with the trigger prefix and an empty message', () => {
    const popup = new SuggestionPopup('open');
    popup.showList(all, () => undefined, new DOMRect(0, 0, 0, 16), 'empty', {
      preselect: true,
      hints: '',
      trigger: '//',
    });
    expect(shadowOf().querySelector('.pv-badge')?.textContent).toBe('//bug');
    popup.showList([], () => undefined, new DOMRect(0, 0, 0, 16), 'Nothing here', {
      preselect: true,
      hints: '',
    });
    expect(shadowOf().querySelector('.pv-empty')?.textContent).toContain('Nothing here');
  });

  it('picks on click and announces results to screen readers', () => {
    const picked: string[] = [];
    const popup = new SuggestionPopup('open');
    popup.showList(all, (p) => picked.push(p.id), new DOMRect(0, 0, 0, 16), 'empty', {
      preselect: true,
      hints: '',
    });
    shadowOf().querySelectorAll<HTMLElement>('.pv-item')[1]!.click();
    expect(picked).toEqual(['2']);
    expect(shadowOf().querySelector('.pv-sr')?.textContent).not.toBe('');
  });
});

describe('SuggestionPopup — browse mode', () => {
  it('opens with the full list, filters asynchronously and picks on click', async () => {
    const picked: string[] = [];
    await openBrowse({ onPick: (p) => picked.push(p.id) });
    expect(rows()).toHaveLength(3);
    await typeQuery('bug');
    await waitFor(() => rows().length === 1);
    rows()[0]!.click();
    expect(picked).toEqual(['2']);
  });

  it('ignores a slow, stale search response', async () => {
    let resolveSlow: (r: BrowseResult) => void = () => undefined;
    const searchFn = vi.fn((q: string): Promise<BrowseResult> => {
      if (q === 'slow') return new Promise((r) => (resolveSlow = r));
      return searchOver(all)(q);
    });
    await openBrowse({ search: searchFn });
    await typeQuery('slow');
    await typeQuery('stand');
    await waitFor(() => rows().length === 1);
    resolveSlow({ results: all, total: 3, libraryEmpty: false });
    await tick(5);
    expect(rows()).toHaveLength(1);
    expect(rows()[0]!.textContent).toContain('Standup');
  });

  it('highlights matched characters in titles', async () => {
    await openBrowse({
      search: async () => ({
        results: [mk('2', 'Bug report', { titleMatches: [0, 1, 2] })],
        total: 1,
        libraryEmpty: false,
      }),
    });
    expect(shadowOf().querySelector('.pv-results mark')?.textContent).toBe('Bug');
  });

  it('Enter picks the highlighted prompt; arrows move', async () => {
    const picked: string[] = [];
    await openBrowse({ onPick: (p) => picked.push(p.id) });
    pressInSearch('ArrowDown');
    expect(pressInSearch('Enter').defaultPrevented).toBe(true);
    expect(picked).toEqual(['2']);
  });

  it('Alt+Enter toggles pin (not plain Enter) and re-ranks after the write', async () => {
    const picked: string[] = [];
    const toggled: Array<{ id: string; pinned: boolean }> = [];
    let finishWrite: () => void = () => undefined;
    const searchFn = vi.fn(searchOver(all));
    await openBrowse({
      search: searchFn,
      onPick: (p) => picked.push(p.id),
      onTogglePin: (p) => {
        toggled.push({ id: p.id, pinned: p.pinned });
        return new Promise<void>((r) => (finishWrite = r));
      },
    });
    const callsBefore = searchFn.mock.calls.length;
    pressInSearch('Enter', { altKey: true });
    expect(picked).toEqual([]);
    expect(toggled).toEqual([{ id: '1', pinned: false }]); // receives the pre-toggle state
    await tick(5);
    expect(searchFn.mock.calls.length).toBe(callsBefore); // no refresh until stored
    finishWrite();
    await waitFor(() => searchFn.mock.calls.length === callsBefore + 1);
  });

  it('Alt+C copies by physical key (macOS Option+C yields "ç")', async () => {
    const copied: string[] = [];
    await openBrowse({
      onCopy: async (p) => {
        copied.push(p.id);
        return true;
      },
    });
    const ev = pressInSearch('ç', { altKey: true, code: 'KeyC' });
    expect(ev.defaultPrevented).toBe(true);
    await waitFor(() => copied.length === 1);
    expect(copied).toEqual(['1']);
    await waitFor(
      () => shadowOf().querySelector<HTMLElement>('.pv-toast')!.style.display !== 'none',
    );
  });

  it('offers "save selection" first and "create" last, reachable with arrows', async () => {
    const saved: string[] = [];
    const created: string[] = [];
    await openBrowse({
      saveSelection: { preview: 'selected words', onSave: () => saved.push('yes') },
      onCreate: (q) => created.push(q),
    });
    expect(shadowOf().querySelector('.pv-save-item')).toBeTruthy();
    expect(selectedRow()?.classList.contains('pv-save-item')).toBe(false); // first prompt preselected
    pressInSearch('ArrowUp');
    expect(selectedRow()?.classList.contains('pv-save-item')).toBe(true);
    pressInSearch('Enter');
    expect(saved).toEqual(['yes']);

    await typeQuery('nothing matches');
    await waitFor(() => !!shadowOf().querySelector('.pv-create-item'));
    expect(
      selectedRow()?.classList.contains('pv-create-item') ||
        selectedRow()?.classList.contains('pv-save-item'),
    ).toBe(true);
    shadowOf().querySelector<HTMLElement>('.pv-create-item')!.click();
    expect(created).toEqual(['nothing matches']);
  });

  it('first Escape clears the query, the second closes with reason "escape"', async () => {
    const closed: string[] = [];
    await openBrowse({ onClose: (r) => closed.push(r) });
    await typeQuery('bug');
    await waitFor(() => rows().length === 1);
    pressInSearch('Escape');
    expect(search().value).toBe('');
    await waitFor(() => rows().length === 3);
    expect(closed).toEqual([]);
    pressInSearch('Escape');
    expect(closed).toEqual(['escape']);
  });

  it('closes with reason "outside" on a pointerdown outside the UI', async () => {
    const closed: string[] = [];
    await openBrowse({ onClose: (r) => closed.push(r) });
    document.body.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    expect(closed).toEqual(['outside']);
  });

  it('shows a helpful empty state for an empty library', async () => {
    await openBrowse({ search: searchOver([]) });
    expect(shadowOf().querySelector('.pv-empty')?.textContent?.length).toBeGreaterThan(0);
  });

  it('keeps page shortcuts from seeing keys typed into the search box', async () => {
    const pageKeys: string[] = [];
    document.addEventListener('keydown', (e) => pageKeys.push(e.key));
    await openBrowse();
    pressInSearch('j');
    expect(pageKeys).toEqual([]);
  });
});
