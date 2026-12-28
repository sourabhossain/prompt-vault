import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mutateExtras, setActiveContext } from '../src/shared/extras';
import { humanizeLabel } from '../src/shared/humanize';
import { createPrompt, listPrompts } from '../src/shared/storage';
import { renderPromptRow } from '../src/shared/ui/promptRow';
import { installFakeChrome, waitFor, type FakeChrome } from './helpers/fakeChrome';

// "Fill in and copy" from the toolbar popup and the side panel: a prompt with fill-ins opens a
// form instead of copying the raw template. Every value is made up for the test.

let fake: FakeChrome;
const clipboardWrites: string[] = [];
let readText: ReturnType<typeof vi.fn>;
let tab: { id: number; url?: string; title?: string };

const en = (key: string): string =>
  (globalThis as unknown as { chrome: { i18n: { getMessage(k: string): string } } }).chrome.i18n
    .getMessage(key)
    .replace(/\{0\}/g, '');

const dialog = (): HTMLDialogElement | null =>
  document.querySelector<HTMLDialogElement>('dialog.fill-dialog');
const copyBtn = (title: string): HTMLButtonElement => {
  const row = [...document.querySelectorAll<HTMLElement>('.card')].find(
    (c) => c.querySelector('.card-title')?.textContent === title,
  );
  if (!row) throw new Error(`no row ${title}`);
  return row.querySelector<HTMLButtonElement>(`button[aria-label="${en('actionCopy')}"]`)!;
};
const inDialog = (label: string): HTMLButtonElement => {
  const b = [...dialog()!.querySelectorAll('button')].find((x) => x.textContent?.trim() === label);
  if (!b) throw new Error(`no button ${label}`);
  return b;
};
/** The control whose label reads `shown` (with or without the required mark). */
const labelled = (shown: string): HTMLInputElement | HTMLTextAreaElement => {
  const label = [...dialog()!.querySelectorAll('label')].find(
    (l) => l.textContent === shown || l.textContent?.startsWith(`${shown} (`),
  );
  if (!label) throw new Error(`no field ${shown}`);
  const forId = label.getAttribute('for');
  return (forId ? document.getElementById(forId) : label.querySelector('input')) as never;
};
/** The control for fill-in `name`: its label is the name in words ("Topic"). */
const field = (name: string): HTMLInputElement | HTMLTextAreaElement =>
  labelled(humanizeLabel(name));
const type = (el: HTMLInputElement | HTMLTextAreaElement, value: string): void => {
  el.value = value;
  el.dispatchEvent(new Event('input', { bubbles: true }));
};
const storeSnapshot = (): string =>
  JSON.stringify([...fake.local.__store, ...fake.sync.__store].filter(([k]) => k !== 'pv:ui'));

beforeEach(() => {
  vi.resetModules();
  document.body.innerHTML = '<main id="app"></main>';
  document.body.dataset.surface = 'popup';
  fake = installFakeChrome();
  clipboardWrites.length = 0;
  tab = { id: 7, url: 'https://example.test/docs/page?token=[FAKE]#part', title: 'Docs page' };
  const c = globalThis.chrome as unknown as Record<string, unknown>;
  c.tabs = {
    query: async () => [tab],
    sendMessage: async () => undefined,
    create: async () => ({}),
  };
  c.commands = { getAll: async () => [] };
  c.action = { setBadgeText: async () => undefined };
  readText = vi.fn(async () => 'should never be read');
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: { writeText: async (s: string) => void clipboardWrites.push(s), readText },
  });
  // jsdom has no modal dialogs: enough of <dialog> for the form to open and close.
  Object.assign(HTMLDialogElement.prototype, {
    showModal(this: HTMLDialogElement) {
      this.setAttribute('open', '');
    },
    close(this: HTMLDialogElement) {
      if (!this.hasAttribute('open')) return;
      this.removeAttribute('open');
      this.dispatchEvent(new Event('close'));
    },
  });
  vi.spyOn(window, 'close').mockImplementation(() => undefined);
});

afterEach(() => {
  vi.restoreAllMocks();
});

async function loadPopup(title: string): Promise<void> {
  await import('../src/popup/main');
  await waitFor(() =>
    [...document.querySelectorAll('.card-title')].some((e) => e.textContent === title),
  );
}
const settle = (): Promise<void> => new Promise((r) => setTimeout(r, 20));

describe('popup Copy with fill-ins', () => {
  it('copies a prompt without fill-ins in one click, as before', async () => {
    await createPrompt({ title: 'Plain', body: 'Plain text{{cursor}} only' });
    await loadPopup('Plain');
    copyBtn('Plain').click();
    await waitFor(() => clipboardWrites.length === 1);
    expect(clipboardWrites).toEqual(['Plain text only']);
    expect(dialog()).toBeNull();
  });

  it('opens a form with "Fill in and copy" and "Copy template" and copies nothing yet', async () => {
    await createPrompt({ title: 'Greet', body: 'Hi {{name!}}, about {{topic=pricing}}.' });
    await loadPopup('Greet');
    copyBtn('Greet').click();
    await waitFor(() => !!dialog());
    expect(clipboardWrites).toEqual([]);
    const primary = inDialog(en('actionFillCopy'));
    expect(primary.classList.contains('primary')).toBe(true);
    // The main action comes first (top of the row) in both reading and Tab order.
    expect(
      [...dialog()!.querySelectorAll('.fill-actions button')].map((x) => x.textContent),
    ).toEqual([en('actionFillCopy'), en('actionCancel'), en('actionCopyTemplate')]);
    expect(field('topic').value).toBe('pricing');
    expect(document.activeElement).toBe(field('name'));
  });

  it('fills in and copies without saving the values or counting a use', async () => {
    await createPrompt({
      title: 'Greet',
      body: 'Hi {{name!}},{{cursor}} about {{topic=pricing}}.',
    });
    await loadPopup('Greet');
    const before = storeSnapshot();
    const typed = `Name-${Math.random().toString(36).slice(2, 9)}`;
    copyBtn('Greet').click();
    await waitFor(() => !!dialog());
    type(field('name'), typed);
    inDialog(en('actionFillCopy')).click();
    await waitFor(() => clipboardWrites.length === 1);
    expect(clipboardWrites[0]).toBe(`Hi ${typed}, about pricing.`);
    await waitFor(() => !dialog());
    await waitFor(() => document.activeElement === copyBtn('Greet'));
    await settle();
    expect(storeSnapshot()).toBe(before);
    expect(storeSnapshot()).not.toContain(typed);
    const [p] = await listPrompts();
    expect(p!.usageCount).toBe(0);
  });

  it('"Copy template" keeps the placeholders, as the old Copy did', async () => {
    await createPrompt({ title: 'Greet', body: 'Hi {{name!}},{{cursor}} paste {{clipboard}}.' });
    await loadPopup('Greet');
    copyBtn('Greet').click();
    await waitFor(() => !!dialog());
    inDialog(en('actionCopyTemplate')).click();
    await waitFor(() => clipboardWrites.length === 1);
    expect(clipboardWrites[0]).toBe('Hi {{name!}}, paste {{clipboard}}.');
    await waitFor(() => !dialog());
  });

  it('refuses to fill in while a required field is empty, except inside a closed {{#if}}', async () => {
    await createPrompt({
      title: 'Req',
      body: 'Hi {{name!}}.{{#if extra}} Also {{detail!}}.{{/if}}',
    });
    await loadPopup('Req');
    copyBtn('Req').click();
    await waitFor(() => !!dialog());
    inDialog(en('actionFillCopy')).click();
    await settle();
    expect(clipboardWrites).toEqual([]);
    const name = field('name');
    expect(document.activeElement).toBe(name);
    expect(name.getAttribute('aria-invalid')).toBe('true');
    expect(document.getElementById(name.getAttribute('aria-describedby')!)?.textContent).toBe(
      en('formRequiredCopy'),
    );
    expect(field('detail').hasAttribute('aria-invalid')).toBe(false);
    type(name, 'Rahim');
    inDialog(en('actionFillCopy')).click();
    await waitFor(() => clipboardWrites.length === 1);
    expect(clipboardWrites[0]).toBe('Hi Rahim.');
  });

  it('resolves blocks and profile variables, as an insert does', async () => {
    await mutateExtras((x) => {
      x.blocks.push({
        id: 'b1',
        key: 'sign',
        title: 'Signature',
        body: 'Best, Team',
        createdAt: 1,
        updatedAt: 1,
      });
      x.profiles.push({ id: 'prof', name: 'Work', values: { company: 'Example Ltd' } });
      return { value: null };
    });
    await setActiveContext({ profileId: 'prof' });
    await createPrompt({
      title: 'Mail',
      body: 'Dear {{name}} at {{profile.company}}.\n{{block:sign}}',
    });
    await loadPopup('Mail');
    copyBtn('Mail').click();
    await waitFor(() => !!dialog());
    type(field('name'), 'Karim');
    inDialog(en('actionFillCopy')).click();
    await waitFor(() => clipboardWrites.length === 1);
    expect(clipboardWrites[0]).toBe('Dear Karim at Example Ltd.\nBest, Team');
  });

  it('asks for {{clipboard}} and {{@selection}} instead of reading them', async () => {
    await createPrompt({ title: 'Ctx', body: 'Fix: {{clipboard}} | Sel: {{@selection}}' });
    await loadPopup('Ctx');
    copyBtn('Ctx').click();
    await waitFor(() => !!dialog());
    // These boxes are labelled with a sentence in the interface language, shown as it is.
    type(labelled(en('varClipboard')), 'pasted text');
    type(labelled(en('varSelection')), 'chosen words');
    inDialog(en('actionFillCopy')).click();
    await waitFor(() => clipboardWrites.length === 1);
    expect(clipboardWrites[0]).toBe('Fix: pasted text | Sel: chosen words');
    expect(readText).not.toHaveBeenCalled();
  });

  it('shows the admin note instead of a {{clipboard}} field when the policy turns it off', async () => {
    await fake.managed.set({ disableClipboardVariable: true });
    await createPrompt({ title: 'Ctx', body: 'Fix: [{{clipboard}}] for {{name}}' });
    await loadPopup('Ctx');
    copyBtn('Ctx').click();
    await waitFor(() => !!dialog());
    expect(dialog()!.textContent).toContain(en('noteClipboardPolicy'));
    expect(() => labelled(en('varClipboard'))).toThrow();
    type(field('name'), 'x');
    inDialog(en('actionFillCopy')).click();
    await waitFor(() => clipboardWrites.length === 1);
    expect(clipboardWrites[0]).toBe('Fix: [] for x');
    expect(readText).not.toHaveBeenCalled();
  });

  it('takes {{@title}} and {{@url}} from the active tab, without query or fragment', async () => {
    await createPrompt({ title: 'Page', body: '{{@title}} | {{@url}} | {{@url:full}}' });
    await loadPopup('Page');
    copyBtn('Page').click();
    await waitFor(() => !!dialog());
    inDialog(en('actionFillCopy')).click();
    await waitFor(() => clipboardWrites.length === 1);
    expect(clipboardWrites[0]).toBe(
      'Docs page | https://example.test/docs/page | https://example.test/docs/page?token=[FAKE]#part',
    );
  });

  it('gives no address for a page that is not a web page', async () => {
    tab = { id: 7, url: 'file:///home/user/notes.txt?x=1', title: 'notes.txt' };
    await createPrompt({ title: 'Page', body: '[{{@url}}]' });
    await loadPopup('Page');
    copyBtn('Page').click();
    await waitFor(() => !!dialog());
    inDialog(en('actionFillCopy')).click();
    await waitFor(() => clipboardWrites.length === 1);
    expect(clipboardWrites[0]).toBe('[]');
  });

  it('closes on Escape with focus back on Copy, copying nothing', async () => {
    await createPrompt({ title: 'Greet', body: 'Hi {{name}}' });
    await loadPopup('Greet');
    copyBtn('Greet').click();
    await waitFor(() => !!dialog());
    const esc = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
    field('name').dispatchEvent(esc);
    await waitFor(() => !dialog());
    await waitFor(() => document.activeElement === copyBtn('Greet'));
    expect(clipboardWrites).toEqual([]);
    expect(window.close).not.toHaveBeenCalled();
  });

  it('does not open the editor when "n" is pressed inside the form', async () => {
    await createPrompt({ title: 'Greet', body: 'Hi {{name}}' });
    await loadPopup('Greet');
    copyBtn('Greet').click();
    await waitFor(() => !!dialog());
    inDialog(en('actionCopyTemplate')).focus();
    document.activeElement!.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'n', bubbles: true, cancelable: true }),
    );
    await settle();
    expect(document.querySelector('.editor-view')).toBeNull();
  });

  it('works the same in the side panel', async () => {
    document.body.dataset.surface = 'sidepanel';
    await createPrompt({ title: 'Greet', body: 'Hi {{name}}' });
    await loadPopup('Greet');
    copyBtn('Greet').click();
    await waitFor(() => !!dialog());
    type(field('name'), 'Rahim');
    inDialog(en('actionFillCopy')).click();
    await waitFor(() => clipboardWrites.length === 1);
    expect(clipboardWrites[0]).toBe('Hi Rahim');
  });

  it('keeps the insert fallback copying the template', async () => {
    await createPrompt({ title: 'Greet', body: 'Hi {{name}}' });
    await loadPopup('Greet');
    document.querySelector<HTMLElement>('.card')!.click(); // insert: no field on the page
    await waitFor(() => clipboardWrites.length === 1);
    expect(clipboardWrites[0]).toBe('Hi {{name}}');
    expect(dialog()).toBeNull();
  });
});

describe('rows without the fill-in form (options library)', () => {
  it('still copies the template in one click', async () => {
    const p = {
      id: 'x',
      title: 'Greet',
      body: 'Hi {{name}}{{cursor}}',
      category: 'general',
      tags: [],
      pinned: false,
      createdAt: 1,
      updatedAt: 1,
      lastUsedAt: 1,
      usageCount: 0,
    };
    const noop = (): void => {};
    const row = renderPromptRow(
      p,
      { onOpen: noop, onEdit: noop, onDuplicate: noop, onTogglePin: noop, onDelete: noop },
      { categoryName: 'General', now: 2, openLabel: 'Open' },
    );
    document.body.append(row);
    row.querySelector<HTMLButtonElement>(`button[aria-label="${en('actionCopy')}"]`)!.click();
    await waitFor(() => clipboardWrites.length === 1);
    expect(clipboardWrites[0]).toBe('Hi {{name}}');
    expect(dialog()).toBeNull();
    row.remove();
  });
});
