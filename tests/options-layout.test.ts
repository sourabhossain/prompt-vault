import { beforeAll, describe, expect, it, vi } from 'vitest';
import { installFakeChrome, tick, waitFor } from './helpers/fakeChrome';

// UI polish, step "ga": lighter options pages. Template cards carry two actions, the library's
// category, collection, workspace and tag menus sit in a Filter panel with removable chips, and
// Health check and Insights share one page and one sidebar link. The options page is loaded
// once (it wires window listeners at import) and each test moves through it by URL hash.

const en = (key: string): string =>
  (
    globalThis as unknown as { chrome: { i18n: { getMessage(k: string): string } } }
  ).chrome.i18n.getMessage(key);

const $ = <T extends Element = HTMLElement>(sel: string): T | null =>
  document.querySelector<T>(sel);
const $$ = <T extends Element = HTMLElement>(sel: string): T[] => [
  ...document.querySelectorAll<T>(sel),
];

const toggle = (): HTMLButtonElement => $<HTMLButtonElement>('#pv-filter-toggle')!;
const panel = (): HTMLElement => $('#pv-filter-panel')!;
const chips = (): HTMLButtonElement[] => $$<HTMLButtonElement>('.filter-chips .filter-chip');
const clearAll = (): HTMLButtonElement | undefined =>
  $$<HTMLButtonElement>('.filter-chips button').find((b) => b.textContent === en('filterClearAll'));
const cards = (): number => $$('.results .card').length;

function choose(select: HTMLSelectElement, value: string): void {
  select.value = value;
  select.dispatchEvent(new Event('change', { bubbles: true }));
}

function press(target: Element, key: string): KeyboardEvent {
  const e = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
  target.dispatchEvent(e);
  return e;
}

async function go(hash: string): Promise<void> {
  location.hash = hash;
  await waitFor(() => !!$('#main'));
  await tick(20);
}

const scrolledInto: string[] = [];
const scrolledTo: unknown[] = [];
let writingId = '';

beforeAll(async () => {
  vi.resetModules();
  document.body.innerHTML = '<div id="app"></div>';
  installFakeChrome();
  // jsdom has no layout: record scrolling instead.
  Element.prototype.scrollIntoView = function (this: Element) {
    scrolledInto.push(this.id);
  };
  window.scrollTo = ((opts: unknown) => {
    scrolledTo.push(opts);
  }) as typeof window.scrollTo;

  const { createCategory, createPrompt } = await import('../src/shared/storage');
  const { mutateExtras } = await import('../src/shared/extras');
  writingId = (await createCategory('Writing')).category.id;
  await createPrompt({
    title: 'Email reply',
    body: 'Reply to {{name}} politely',
    category: writingId,
    tags: ['email'],
  });
  await createPrompt({
    title: 'Email follow-up',
    body: 'Follow up on the last email',
    category: writingId,
    tags: ['email', 'sales'],
  });
  await createPrompt({ title: 'Bug report', body: 'Steps to reproduce the bug', tags: ['dev'] });
  await mutateExtras((x) => {
    x.workspaces.push({ id: 'ws1', name: 'Work', createdAt: 1 });
    return { value: null };
  });

  location.hash = '#library';
  await import('../src/options/main');
  await waitFor(() => cards() === 3);
});

describe('library: search, sort, Filter and Select on top; the rest in the Filter panel', () => {
  it('the top row holds the sort menu, Filter and "Select prompts", and nothing else', () => {
    const top = $('.list-head .controls')!;
    const parts = [...top.children].map((el) =>
      el instanceof HTMLSelectElement ? `select:${el.getAttribute('aria-label')}` : el.textContent,
    );
    expect(parts).toEqual([`select:${en('sortLabel')}`, en('filterButton'), en('bulkSelect')]);
    expect($('.list-head .search')).not.toBeNull();
    // Every other menu is inside the panel.
    const outside = $$('.list-head select').filter((s) => !panel().contains(s));
    expect(outside).toHaveLength(1);
  });

  it('Filter opens a panel with category, collection, workspace and tag filters', () => {
    expect(panel().hidden).toBe(true);
    expect(toggle().getAttribute('aria-expanded')).toBe('false');
    expect(toggle().getAttribute('aria-controls')).toBe('pv-filter-panel');
    toggle().click();
    expect(panel().hidden).toBe(false);
    expect(toggle().getAttribute('aria-expanded')).toBe('true');
    for (const id of ['pv-filter-category', 'pv-filter-collection', 'pv-filter-workspace']) {
      const select = panel().querySelector<HTMLSelectElement>(`#${id}`);
      expect(select, id).not.toBeNull();
      // Each menu has a visible label tied to it.
      expect(panel().querySelector(`label[for="${id}"]`)?.textContent).toBeTruthy();
    }
    const tags = panel().querySelector(`[aria-label="${en('tagsFilterLabel')}"]`);
    expect([...tags!.querySelectorAll('button')].map((b) => b.textContent)).toContain('#email');
    // No filter is on yet: no count, no chips.
    expect($('.filter-count')).toBeNull();
    expect($('.filter-chips')).toBeNull();
  });

  it('each filter that is on is counted on the button and shown as a chip above the list', () => {
    choose(panel().querySelector<HTMLSelectElement>('#pv-filter-category')!, writingId);
    expect(cards()).toBe(2);
    // The panel stays open while filters are chosen.
    expect(panel().hidden).toBe(false);
    [...panel().querySelectorAll('button')].find((b) => b.textContent === '#sales')!.click();
    expect(cards()).toBe(1);
    expect($('.filter-count')?.textContent).toBe('2');
    expect(toggle().getAttribute('aria-label')).toBe('Filter, 2 on');
    expect(chips().map((c) => c.textContent)).toEqual(['Category: Writing', 'Tags: #sales']);
    expect(chips()[0]!.getAttribute('aria-label')).toBe('Remove filter Category: Writing');
    expect(chips()[0]!.querySelector('svg')?.getAttribute('aria-hidden')).toBe('true');
    expect(clearAll()).toBeDefined();
    // The chips sit above the list, outside the panel.
    expect(panel().contains(chips()[0]!)).toBe(false);
  });

  it('a chip removes its filter in one click; focus moves to the next chip, then to Filter', () => {
    chips()[0]!.click();
    expect(chips().map((c) => c.textContent)).toEqual(['Tags: #sales']);
    expect(document.activeElement).toBe(chips()[0]);
    expect(toggle().getAttribute('aria-label')).toBe('Filter, 1 on');
    expect(cards()).toBe(1);
    chips()[0]!.click();
    expect($('.filter-chips')).toBeNull();
    expect($('.filter-count')).toBeNull();
    expect(toggle().hasAttribute('aria-label')).toBe(false);
    expect(document.activeElement).toBe(toggle());
    expect(cards()).toBe(3);
  });

  it('"Clear all" removes every filter, including workspace and collection, and focuses Filter', () => {
    choose(panel().querySelector<HTMLSelectElement>('#pv-filter-workspace')!, 'none');
    choose(panel().querySelector<HTMLSelectElement>('#pv-filter-collection')!, 'never-used');
    expect(chips()).toHaveLength(2);
    clearAll()!.click();
    expect($('.filter-chips')).toBeNull();
    expect(panel().querySelector<HTMLSelectElement>('#pv-filter-workspace')!.value).toBe('all');
    expect(panel().querySelector<HTMLSelectElement>('#pv-filter-collection')!.value).toBe('all');
    expect(document.activeElement).toBe(toggle());
    expect(cards()).toBe(3);
  });

  it('bulk actions apply only to selected prompts the filters still show', async () => {
    const { bulkUpdate, readVault } = await import('../src/shared/storage');
    const button = (label: string): HTMLButtonElement =>
      $$<HTMLButtonElement>('button').find((b) => b.textContent === label)!;
    button(en('bulkSelect')).click();
    try {
      button(en('bulkSelectAll').replace('{0}', '3')).click();
      expect($('.bulk-count')?.textContent).toBe('3 selected');
      // Narrow the list: "Bug report" is still selected but no longer on screen.
      choose(panel().querySelector<HTMLSelectElement>('#pv-filter-category')!, writingId);
      expect(cards()).toBe(2);
      expect($('.bulk-count')?.textContent).toBe('2 selected');
      $$<HTMLButtonElement>('.bulk-bar button')
        .find((b) => b.textContent === en('actionPin'))!
        .click();
      await waitFor(() => $('.bulk-count')?.textContent === '0 selected');
      const vault = (await readVault()).data.prompts;
      expect(vault.filter((p) => p.pinned).map((p) => p.title)).toEqual(
        expect.arrayContaining(['Email follow-up', 'Email reply']),
      );
      expect(vault.find((p) => p.title === 'Bug report')?.pinned).toBe(false);
      // The hidden prompt is still selected once the filter is cleared.
      clearAll()!.click();
      expect(cards()).toBe(3);
      expect($('.bulk-count')?.textContent).toBe('1 selected');
      const checked = $$<HTMLInputElement>('.results .card .bulk-check').filter((b) => b.checked);
      expect(checked.map((b) => b.getAttribute('aria-label'))).toEqual([
        en('bulkSelectOne').replace('{0}', 'Bug report'),
      ]);
    } finally {
      // Put the page back as the next tests expect it.
      const all = (await readVault()).data.prompts.map((p) => p.id);
      await bulkUpdate(all, { kind: 'pin', pinned: false });
      clearAll()?.click();
      if ($('.bulk-bar')) button(en('bulkDone')).click();
      await waitFor(() => !$('.bulk-bar') && cards() === 3);
    }
  });

  it('the bulk bar shows the common actions and keeps the rest behind "More actions"', async () => {
    const button = (label: string): HTMLButtonElement =>
      $$<HTMLButtonElement>('button').find((b) => b.textContent === label)!;
    const shown = (): string[] =>
      $$<HTMLButtonElement>('.bulk-bar button')
        .filter((b) => !b.closest('[hidden]'))
        .map((b) => b.textContent ?? '');
    button(en('bulkSelect')).click();
    try {
      const more = $<HTMLButtonElement>('.bulk-more-toggle')!;
      const extra = $<HTMLElement>('#pv-bulk-more')!;
      expect(more.textContent).toBe(en('bulkMore'));
      // A chevron says it opens; it is decoration, so screen readers skip it.
      expect(more.querySelector('svg')?.getAttribute('aria-hidden')).toBe('true');
      expect(more.getAttribute('aria-controls')).toBe('pv-bulk-more');
      expect(more.getAttribute('aria-expanded')).toBe('false');
      expect(extra.hidden).toBe(true);
      expect(shown()).toEqual(
        expect.arrayContaining([en('actionPin'), en('bulkExport'), en('actionDelete')]),
      );
      expect(shown()).not.toContain(en('bulkAddTag'));
      expect(shown()).not.toContain(en('bulkSyncAgain'));
      more.click();
      expect(more.getAttribute('aria-expanded')).toBe('true');
      expect(extra.hidden).toBe(false);
      expect(shown()).toEqual(
        expect.arrayContaining([en('bulkAddTag'), en('bulkRemoveTag'), en('bulkSyncAgain')]),
      );
      more.click();
      expect(more.getAttribute('aria-expanded')).toBe('false');
      expect(extra.hidden).toBe(true);
    } finally {
      button(en('bulkDone')).click();
      await waitFor(() => !$('.bulk-bar'));
    }
  });

  it('"Save search" stays reachable, inside the panel, once a filter is on', () => {
    expect([...panel().querySelectorAll('button')].map((b) => b.textContent)).not.toContain(
      en('savedSearchSave'),
    );
    choose(panel().querySelector<HTMLSelectElement>('#pv-filter-category')!, writingId);
    const save = [...panel().querySelectorAll('button')].find(
      (b) => b.textContent === en('savedSearchSave'),
    );
    expect(save).toBeDefined();
    clearAll()!.click();
  });

  it('Escape closes the panel and returns focus to Filter, unless it only closes a menu', () => {
    expect(panel().hidden).toBe(false);
    const category = panel().querySelector<HTMLSelectElement>('#pv-filter-category')!;
    // A key from an open dropdown list (an option has focus) is left to the list.
    press(category.querySelector('option')!, 'Escape');
    expect(panel().hidden).toBe(false);
    category.focus();
    const e = press(category, 'Escape');
    expect(e.defaultPrevented).toBe(true);
    expect(panel().hidden).toBe(true);
    expect(toggle().getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(toggle());
    // Escape on the button itself closes an open panel too.
    toggle().click();
    expect(panel().hidden).toBe(false);
    press(toggle(), 'Escape');
    expect(panel().hidden).toBe(true);
    expect(document.activeElement).toBe(toggle());
    // A closed panel leaves Escape alone.
    expect(press(toggle(), 'Escape').defaultPrevented).toBe(false);
  });

  it('in the trash, a tag filter that is still on shows as a chip and can be removed', async () => {
    toggle().click();
    [...panel().querySelectorAll('button')].find((b) => b.textContent === '#dev')!.click();
    await go('#trash');
    expect(chips().map((c) => c.textContent)).toEqual(['Tags: #dev']);
    chips()[0]!.click();
    expect($('.filter-chips')).toBeNull();
    await go('#library');
  });
});

describe('templates: two actions per card', () => {
  it('"Add to library" and "Preview" on one row; "Customize first" opens with the preview', async () => {
    await go('#templates');
    await waitFor(() => $$('.tpl-card').length > 0);
    const card = $('.tpl-card')!;
    const actions = card.querySelector('.tpl-actions')!;
    const buttons = [...actions.querySelectorAll('button')];
    expect(buttons.map((b) => b.textContent)).toEqual([en('tplAdd'), en('tplPreview')]);
    // Repeated on every card, so not a primary (accent) button: the accent marks one main
    // action per view.
    expect(buttons[0]!.classList.contains('primary')).toBe(false);
    const preview = card.querySelector<HTMLElement>('.tpl-preview')!;
    expect(preview.hidden).toBe(true);
    const customize = [...card.querySelectorAll('button')].find(
      (b) => b.textContent === en('tplCustomize'),
    )!;
    expect(preview.contains(customize)).toBe(true);
    const previewButton = buttons[1]!;
    expect(previewButton.getAttribute('aria-controls')).toBe(preview.id);
    previewButton.click();
    expect(preview.hidden).toBe(false);
    expect(previewButton.getAttribute('aria-expanded')).toBe('true');
    expect(previewButton.textContent).toBe(en('tplHide'));
    // Under the text of the template.
    const body = preview.querySelector('.tpl-body')!;
    expect(body.compareDocumentPosition(customize) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    previewButton.click();
    expect(preview.hidden).toBe(true);
  });

  it('a template already in the library shows "Added" and Preview', async () => {
    const card = $('.tpl-card')!;
    card.querySelector<HTMLButtonElement>('.tpl-actions button')!.click();
    await waitFor(() => !!$('.tpl-card .tpl-actions .badge'));
    const actions = $('.tpl-card .tpl-actions')!;
    expect(actions.querySelector('.badge')?.textContent).toBe(en('tplAdded'));
    expect([...actions.querySelectorAll('button')].map((b) => b.textContent)).toEqual([
      en('tplPreview'),
    ]);
  });
});

describe('Health check and Insights: one page, one sidebar link', () => {
  const navLinks = (): HTMLAnchorElement[] => $$<HTMLAnchorElement>('.sidebar a.nav-item');

  it('the sidebar has one link for both, current on #health and on #insights', async () => {
    for (const hash of ['#health', '#insights']) {
      await go(hash);
      const hrefs = navLinks().map((a) => a.getAttribute('href'));
      expect(hrefs.filter((x) => x === '#health')).toHaveLength(1);
      expect(hrefs).not.toContain('#insights');
      const current = navLinks().filter((a) => a.getAttribute('aria-current') === 'page');
      expect(current.map((a) => a.textContent)).toEqual([en('navHealthInsights')]);
    }
  });

  it('Health comes first, Insights below it, under one page title', async () => {
    await go('#health');
    expect($('#main h1')?.textContent).toBe(en('navHealthInsights'));
    const health = $('#pv-health')!;
    const insights = $('#pv-insights')!;
    expect(health.querySelector('h2')?.textContent).toBe(en('navHealth'));
    expect(insights.querySelector('h2')?.textContent).toBe(en('navInsights'));
    expect(
      health.compareDocumentPosition(insights) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    // The parts' own sections are one level below their h2.
    await waitFor(() => !$('#pv-insights[aria-busy="true"]'));
    expect($$('#main .panel-head h2')).toHaveLength(0);
    expect($$('#main .panel-head h3').length).toBeGreaterThan(0);
  });

  it('#insights opens the Insights part and focuses it; #health starts at the top', async () => {
    await go('#library');
    scrolledInto.length = 0;
    await go('#insights');
    await waitFor(() => !$('#pv-insights[aria-busy="true"]'));
    expect(scrolledInto).toContain('pv-insights');
    expect(document.activeElement?.id).toBe('pv-insights');
    scrolledTo.length = 0;
    await go('#health');
    expect(scrolledTo).toEqual([{ top: 0 }]);
    expect(document.activeElement?.id).toBe('main');
  });

  it('a clean library gets a one-line all-clear; nothing inserted yet gets one line, not zeros', async () => {
    await go('#health');
    await waitFor(() => !$('#pv-insights[aria-busy="true"]'));
    const clean = $('#pv-health .health-clean');
    expect(clean?.textContent).toBe(en('healthClean'));
    expect($('#pv-health .empty')).toBeNull();
    expect($('#pv-insights .stat-grid')).toBeNull();
    expect($('#pv-insights')!.textContent).toContain(en('insightNoneYet'));
  });

  it('changing the Health filter keeps the Insights numbers on screen (no "Loading" flash)', async () => {
    await go('#health');
    await waitFor(() => !$('#pv-insights[aria-busy="true"]'));
    const filter = $<HTMLSelectElement>('#pv-health .part-head select')!;
    choose(filter, 'error');
    expect($('#pv-insights')!.getAttribute('aria-busy')).toBeNull();
    expect($('#pv-insights')!.textContent).not.toContain(en('loading'));
    choose($<HTMLSelectElement>('#pv-health .part-head select')!, 'all');
  });
});
