import { beforeAll, describe, expect, it, vi } from 'vitest';
import { installFakeChrome, tick, waitFor, type FakeChrome } from './helpers/fakeChrome';

// The library reopens the prompt that was open when the user left it (another view, or a page
// reload), instead of an empty "Select a prompt" pane. The id lives in session storage only.

const en = (key: string): string =>
  (
    globalThis as unknown as { chrome: { i18n: { getMessage(k: string): string } } }
  ).chrome.i18n.getMessage(key);

const $ = <T extends Element = HTMLElement>(sel: string): T | null =>
  document.querySelector<T>(sel);
const $$ = <T extends Element = HTMLElement>(sel: string): T[] => [
  ...document.querySelectorAll<T>(sel),
];

/** The title in the open editor, or null when the pane shows "Select a prompt". */
const openTitle = (): string | null =>
  $('.editor-pane.placeholder')
    ? null
    : ($<HTMLInputElement>('.editor-pane input[type="text"]')?.value ?? null);

async function go(hash: string): Promise<void> {
  location.hash = hash;
  await waitFor(() => !!$('#main'));
  await tick(20);
}

let fake: FakeChrome;
const ids: Record<string, string> = {};

beforeAll(async () => {
  vi.resetModules();
  document.body.innerHTML = '<div id="app"></div>';
  fake = installFakeChrome();
  Element.prototype.scrollIntoView = () => {};
  window.scrollTo = (() => {}) as typeof window.scrollTo;
  const { createPrompt } = await import('../src/shared/storage');
  for (const title of ['Alpha', 'Beta', 'Gamma']) {
    const { prompt } = await createPrompt({ title, body: `${title} body` });
    ids[title] = prompt!.id;
  }
  // As if Beta was open the last time the library was on screen in this browser session.
  await fake.session.set({ 'pv:lastOpened': ids.Beta });
  location.hash = '#library';
  await import('../src/options/main');
  await waitFor(() => $$('.results .card').length === 3);
});

describe('library reopens the last open prompt', () => {
  it('opens it when the page loads, without moving focus into the editor', async () => {
    await waitFor(() => openTitle() === 'Beta');
    expect(document.activeElement?.closest('.editor-pane')).toBeNull();
  });

  it('opens it again after a visit to another view', async () => {
    await go('#settings');
    expect($('.editor-pane')).toBeNull();
    await go('#library');
    expect(openTitle()).toBe('Beta');
  });

  it('follows the prompt the user opens, and keeps it in session storage only', async () => {
    $$<HTMLElement>('.results .card')
      .find((c) => c.textContent?.includes('Gamma'))!
      .click();
    await waitFor(() => openTitle() === 'Gamma');
    await tick(20);
    expect((await fake.session.get('pv:lastOpened'))['pv:lastOpened']).toBe(ids.Gamma);
    expect(await fake.local.get('pv:lastOpened')).toEqual({});
    expect(await fake.sync.get('pv:lastOpened')).toEqual({});
    await go('#workflows');
    await go('#library');
    expect(openTitle()).toBe('Gamma');
  });

  it('Cancel closes the editor for good: coming back shows the empty pane', async () => {
    $$<HTMLButtonElement>('.editor-pane button')
      .find((b) => b.textContent === en('actionCancel'))!
      .click();
    await waitFor(() => openTitle() === null);
    await tick(20);
    expect(await fake.session.get('pv:lastOpened')).toEqual({});
    await go('#settings');
    await go('#library');
    expect(openTitle()).toBeNull();
  });

  it('does not reopen a prompt that went to the trash', async () => {
    $$<HTMLElement>('.results .card')
      .find((c) => c.textContent?.includes('Alpha'))!
      .click();
    await waitFor(() => openTitle() === 'Alpha');
    await go('#settings');
    const { deletePrompt } = await import('../src/shared/storage');
    await deletePrompt(ids.Alpha!);
    await tick(400);
    await go('#library');
    await waitFor(() => $$('.results .card').length === 2);
    expect(openTitle()).toBeNull();
  });

  it('Pinned and the other lists do not reopen it; only the Library does', async () => {
    $$<HTMLElement>('.results .card')
      .find((c) => c.textContent?.includes('Beta'))!
      .click();
    await waitFor(() => openTitle() === 'Beta');
    await go('#unused');
    expect(openTitle()).toBeNull();
    await go('#library');
    expect(openTitle()).toBe('Beta');
  });
});
