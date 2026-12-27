import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { t } from '../src/shared/i18n';
import { defaultPackFor } from '../src/shared/starterPacks';
import { installFakeChrome, waitFor } from './helpers/fakeChrome';

// UI polish, step "kha": the first-run page and the empty toolbar popup lead with the ready-made
// prompts, add them once however often the button is clicked, and say so when adding fails.

const pack = defaultPackFor('en');
let importCalls = 0;
let failImport = false;

/** Count imports (and optionally fail them) while keeping the real storage layer. */
function watchImports(): void {
  vi.doMock('../src/shared/storage', async (load) => {
    const actual = await load<typeof import('../src/shared/storage')>();
    return {
      ...actual,
      importData: (...args: Parameters<typeof actual.importData>) => {
        importCalls += 1;
        return failImport ? Promise.reject(new Error('quota')) : actual.importData(...args);
      },
    };
  });
}

const toastText = (): string =>
  [...document.querySelectorAll('.toast-text')].map((e) => e.textContent).join(' | ');
const button = (label: string): HTMLButtonElement | undefined =>
  [...document.querySelectorAll('button')].find((b) => b.textContent?.trim() === label);

beforeEach(() => {
  vi.resetModules();
  importCalls = 0;
  failImport = false;
  document.body.innerHTML = '<main id="app"></main>';
  installFakeChrome();
  const c = globalThis.chrome as unknown as Record<string, unknown>;
  c.tabs = {
    query: async () => [{ id: 7 }],
    sendMessage: async () => undefined,
    create: async () => ({}),
  };
  c.commands = { getAll: async () => [{ name: 'open-browse', shortcut: 'Alt+Shift+P' }] };
  c.action = { setBadgeText: async () => undefined, getUserSettings: async () => ({}) };
  watchImports();
});

afterEach(() => {
  vi.doUnmock('../src/shared/storage');
  vi.restoreAllMocks();
});

describe('empty toolbar popup', () => {
  async function loadPopup(): Promise<void> {
    document.body.dataset.surface = 'popup';
    vi.spyOn(window, 'close').mockImplementation(() => undefined);
    await import('../src/popup/main');
    await waitFor(() => !!document.querySelector('.empty'));
  }

  it('leads with adding the ready-made prompts; writing your own is the second choice', async () => {
    await loadPopup();
    const actions = [...document.querySelectorAll('.empty .empty-actions .btn')];
    expect(actions.map((b) => b.textContent)).toEqual([
      t('emptyLibraryAddStarter'),
      t('emptyLibraryAction'),
    ]);
    expect(actions[0]!.classList.contains('primary')).toBe(true);
    expect(actions[1]!.classList.contains('primary')).toBe(false);
  });

  it('adds the pack once even when clicked twice, then lists it with focus in search', async () => {
    await loadPopup();
    const add = button(t('emptyLibraryAddStarter'))!;
    add.focus();
    add.click();
    add.click();
    await waitFor(() => document.querySelectorAll('.card-title').length === pack.prompts.length);
    expect(importCalls).toBe(1);
    expect(toastText()).toContain(`${pack.prompts.length} prompts added`);
    expect(document.activeElement?.classList.contains('search')).toBe(true);
  });

  it('says so when adding fails, and the button works again', async () => {
    failImport = true;
    await loadPopup();
    const add = button(t('emptyLibraryAddStarter'))!;
    add.focus();
    add.click();
    await waitFor(() => toastText().includes(t('packAddFailed')));
    expect(add.disabled).toBe(false);
    expect(add.isConnected).toBe(true);
    expect(document.activeElement).toBe(add);
    expect(document.querySelector('.card')).toBeNull();
  });
});

describe('first-run page', () => {
  async function loadOnboarding(): Promise<void> {
    await import('../src/onboarding/main');
    await waitFor(() => document.querySelectorAll('.step').length === 4);
  }
  const steps = (): string[] =>
    [...document.querySelectorAll('.step h3')].map((e) => e.textContent ?? '');

  it('orders the steps as they happen: add, insert, pin, shortcut', async () => {
    await loadOnboarding();
    expect(steps()).toEqual([
      t('onbStepPrompts'),
      t('onbStepTry'),
      t('onbStepPin'),
      t('onbStepShortcut'),
    ]);
  });

  it('offers the pack inside "Try it right here" while the library is empty', async () => {
    await loadOnboarding();
    const label = t('onbAddStarter', t(pack.nameKey));
    const inBox = document.querySelector<HTMLButtonElement>(
      '.playground-panel .playground-add button',
    );
    expect(inBox?.textContent).toBe(label);
    // One primary button for the action on the page: the checklist's copy is secondary.
    expect(inBox!.classList.contains('primary')).toBe(true);
    const inList = [...document.querySelectorAll<HTMLButtonElement>('.step button')].find(
      (b) => b.textContent === label,
    );
    expect(inList?.classList.contains('primary')).toBe(false);
    inBox!.focus();
    inBox!.click();
    inBox!.click();
    await waitFor(() => !document.querySelector('.playground-add'));
    expect(importCalls).toBe(1);
    expect(document.activeElement?.classList.contains('playground')).toBe(true);
    // The checklist's copy of the button is replaced by "Added", not left greyed out.
    const checklist = [...document.querySelectorAll<HTMLButtonElement>('.step button')].find(
      (b) => b.textContent === label,
    );
    expect(checklist).toBeUndefined();
    expect(document.querySelector('.step .badge.ok')?.textContent).toBe(t('packInstalled'));
    expect(document.querySelector('.step')?.classList.contains('done')).toBe(true);
    expect(toastText()).toContain(`${pack.prompts.length} prompts added`);
  });

  it('keeps both buttons usable after a failed add, with a message', async () => {
    failImport = true;
    await loadOnboarding();
    const inBox = document.querySelector<HTMLButtonElement>('.playground-add button')!;
    inBox.click();
    await waitFor(() => toastText().includes(t('packAddFailed')));
    expect(inBox.disabled).toBe(false);
    expect(document.querySelector('.playground-add')).toBeTruthy();
    expect(document.querySelector('.step')?.classList.contains('done')).toBe(false);
  });

  it('asks for a shortcut instead of saying "with not set"', async () => {
    (globalThis.chrome as unknown as Record<string, unknown>).commands = {
      getAll: async () => [{ name: 'open-browse', shortcut: '' }],
    };
    await loadOnboarding();
    const shortcutStep = document.querySelectorAll('.step')[3]!;
    await waitFor(() => shortcutStep.textContent!.includes(t('onbStepShortcutUnset')));
    expect(shortcutStep.textContent).not.toContain(t('shortcutUnset'));
    expect(shortcutStep.textContent).not.toContain(t('onbStepShortcutBody'));
  });

  it('shows the shortcut when one is set', async () => {
    await loadOnboarding();
    const shortcutStep = document.querySelectorAll('.step')[3]!;
    await waitFor(() => shortcutStep.querySelector('kbd')?.textContent === 'Alt+Shift+P');
    expect(shortcutStep.textContent).toContain(t('onbStepShortcutBody'));
  });
});
