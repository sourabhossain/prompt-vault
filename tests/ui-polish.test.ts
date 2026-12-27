import { afterEach, describe, expect, it, vi } from 'vitest';
import bnMessages from '../public/_locales/bn/messages.json';
import { categoryDisplayName } from '../src/shared/categoryName';
import { formatNumber, t } from '../src/shared/i18n';
import { renderEditor } from '../src/shared/ui/editor';
import { DEFAULT_SETTINGS } from '../src/shared/constants';
import { emptyExtras } from '../src/shared/extras';
import type { OptionsContext } from '../src/options/context';
import { installFakeChrome, tick } from './helpers/fakeChrome';

// UI polish, step "ka": names and numbers people see follow the interface language, while the
// stored data stays exactly as it was.

type Messages = Record<string, { message: string }>;
const bn = bnMessages as Messages;

/** Run with the Bangla messages and a Bangla UI locale (tests/setup.ts merges this in). */
function useBangla(): void {
  (globalThis as { chrome?: unknown }).chrome = {
    i18n: {
      getMessage: (key: string): string => bn[key]?.message ?? '',
      getUILanguage: (): string => 'bn',
    },
  };
}

afterEach(() => {
  (globalThis as { chrome?: unknown }).chrome = {};
});

describe('the built-in category is shown in the interface language', () => {
  const general = { id: 'general', name: 'General', createdAt: 0 };

  it('shows "General" in English and "সাধারণ" in Bangla', () => {
    expect(categoryDisplayName(general)).toBe('General');
    useBangla();
    expect(categoryDisplayName(general)).toBe('সাধারণ');
    expect(categoryDisplayName(general)).toBe(t('categoryGeneral'));
  });

  it('keeps a name the user chose, and other categories, as they are', () => {
    useBangla();
    expect(categoryDisplayName({ ...general, name: 'Inbox' })).toBe('Inbox');
    expect(categoryDisplayName({ id: 'c2', name: 'General' })).toBe('General');
    expect(categoryDisplayName({ id: 'c3', name: 'কাজ' })).toBe('কাজ');
  });

  it('the editor lists it by the shown name but keeps the stored id as the value', () => {
    useBangla();
    const editor = renderEditor({
      prompt: null,
      categories: [general],
      takenShortcuts: new Set<string>(),
      onSave: () => undefined,
      onCancel: () => undefined,
    });
    const option = [...editor.element.querySelectorAll('option')].find(
      (o) => o.value === 'general',
    );
    expect(option?.textContent).toBe('সাধারণ');
    expect(general.name).toBe('General');
  });
});

describe('no other category can look like the built-in one', () => {
  it('in Bangla, "সাধারণ" names the built-in category for a new name and a rename', async () => {
    installFakeChrome();
    const c = globalThis.chrome as unknown as Record<string, unknown>;
    c.i18n = {
      getMessage: (key: string): string => bn[key]?.message ?? '',
      getUILanguage: (): string => 'bn',
    };
    const { createCategory, readVault, renameCategory } = await import('../src/shared/storage');
    expect((await createCategory('সাধারণ')).category.id).toBe('general');
    const work = (await createCategory('কাজ')).category;
    const renamed = await renameCategory(work.id, ' সাধারণ ');
    expect(renamed.duplicate).toBe(true);
    expect((await readVault()).data.categories.map((x) => x.name)).toEqual(['General', 'কাজ']);
    // The built-in category itself may still be renamed to its shown name.
    expect((await renameCategory('general', 'সাধারণ')).category?.name).toBe('সাধারণ');
  });
});

describe('numbers follow the interface language', () => {
  it('uses Bangla digits in Bangla and Western digits in English', () => {
    expect(formatNumber(1234)).toBe('1,234');
    useBangla();
    expect(formatNumber(12)).toBe('১২');
  });

  it('a number passed to t() is formatted, so no caller needs String()', () => {
    useBangla();
    expect(t('aiDownloading', 45)).toContain('৪৫');
  });
});

describe('workflows: one title, and the empty state offers "New workflow"', () => {
  const en = (key: string): string =>
    (
      globalThis as unknown as { chrome: { i18n: { getMessage(k: string): string } } }
    ).chrome.i18n.getMessage(key);

  async function mount(workflows: unknown[]): Promise<HTMLElement> {
    vi.resetModules();
    installFakeChrome();
    const { buildWorkflows } = await import('../src/options/workflows');
    const host = document.createElement('div');
    document.body.append(host);
    const extras = emptyExtras();
    extras.workflows = workflows as typeof extras.workflows;
    const ctx = {
      state: {
        all: [],
        categories: [],
        settings: { ...DEFAULT_SETTINGS },
        extras,
        active: { workspaceId: null, profileId: null },
      } as unknown as OptionsContext['state'],
      reload: async () => {},
      render: () => host.replaceChildren(buildWorkflows(ctx)),
      note: () => {},
      navigate: () => {},
    } as OptionsContext;
    ctx.render();
    for (let i = 0; i < 5; i++) await tick();
    return host;
  }

  const headings = (host: HTMLElement): string[] =>
    [...host.querySelectorAll('h1, h2')].map((x) => x.textContent ?? '');
  const newButtons = (host: HTMLElement): HTMLButtonElement[] =>
    [...host.querySelectorAll('button')].filter((b) => b.textContent === en('workflowNew'));

  it('with no workflows: the title once, and the button inside the empty state', async () => {
    const host = await mount([]);
    expect(headings(host).filter((x) => x === en('navWorkflows'))).toHaveLength(1);
    const buttons = newButtons(host);
    expect(buttons).toHaveLength(1);
    expect(buttons[0]!.closest('.empty')).not.toBeNull();
    expect(buttons[0]!.classList.contains('primary')).toBe(true);
    buttons[0]!.click();
    const name = host.querySelector<HTMLInputElement>('.wf-editor input');
    expect(name).not.toBeNull();
    expect(document.activeElement).toBe(name);
    host.remove();
  });

  it('with workflows: the button stays in the page head and the list has its own title', async () => {
    const host = await mount([
      {
        id: 'w1',
        name: 'Article',
        steps: [{ id: 's1', title: 'Draft' }],
        createdAt: 1,
        updatedAt: 1,
      },
    ]);
    expect(headings(host)).toEqual([en('navWorkflows'), en('workflowsYours')]);
    const buttons = newButtons(host);
    expect(buttons).toHaveLength(1);
    expect(buttons[0]!.closest('.page-head')).not.toBeNull();
    host.remove();
  });
});
