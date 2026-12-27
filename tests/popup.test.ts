import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createPrompt } from '../src/shared/storage';
import { installFakeChrome, waitFor, type FakeChrome } from './helpers/fakeChrome';

// Integration test for the toolbar popup / side panel app, driven through the real DOM in jsdom
// against the in-memory chrome fake. Exercises render → create → delete/undo → quick insert.

let fake: FakeChrome;
let tabResponse: unknown;
const tabMessages: unknown[] = [];
const clipboardWrites: string[] = [];

function findButton(label: string, root: ParentNode = document): HTMLButtonElement {
  const btn = [...root.querySelectorAll('button')].find((b) => b.textContent?.trim() === label);
  if (!btn) throw new Error(`button "${label}" not found`);
  return btn;
}

function findByLabel(label: string, root: ParentNode = document): HTMLButtonElement {
  const btn = root.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`);
  if (!btn) throw new Error(`button [aria-label="${label}"] not found`);
  return btn;
}

const titles = (): string[] =>
  [...document.querySelectorAll('.card-title')].map((e) => e.textContent ?? '');
/** The pending Quick Capture, once the popup has stored it. */
async function captured(): Promise<unknown> {
  for (let i = 0; i < 200; i++) {
    const value = (await chrome.storage.local.get('pv:capture'))['pv:capture'];
    if (value) return value;
    await new Promise((r) => setTimeout(r, 10));
  }
  return null;
}

const toastText = (): string => document.querySelector('.toast-text')?.textContent ?? '';

beforeEach(() => {
  vi.resetModules();
  document.body.innerHTML = '<main id="app"></main>';
  document.body.dataset.surface = 'popup';
  fake = installFakeChrome();
  tabResponse = undefined;
  tabMessages.length = 0;
  clipboardWrites.length = 0;
  const c = globalThis.chrome as unknown as Record<string, unknown>;
  c.tabs = {
    query: async () => [{ id: 7 }],
    sendMessage: async (_id: number, message: unknown) => {
      tabMessages.push(message);
      return tabResponse;
    },
    create: async () => ({}),
  };
  c.commands = { getAll: async () => [{ name: 'open-browse', shortcut: 'Alt+Shift+P' }] };
  c.action = { setBadgeText: async () => undefined };
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: {
      writeText: async (s: string) => void clipboardWrites.push(s),
      readText: async () => '',
    },
  });
  vi.spyOn(window, 'close').mockImplementation(() => undefined);
});

afterEach(() => {
  vi.restoreAllMocks();
});

// The popup reloads 150 ms after a storage change (src/popup/main.ts), and that read can wait up
// to 2 x 200 ms for a torn sync record plus 150 ms for the extras. Let a reload the last tests
// started finish while jsdom is still up: under load it could otherwise resume after teardown
// and fail the run with "document is not defined", although every test passed.
afterAll(() => new Promise<void>((resolve) => setTimeout(resolve, 800)));

async function loadPopup(): Promise<void> {
  await import('../src/popup/main');
  await waitFor(() => !!document.querySelector('.list-view'));
}

async function createPromptViaUi(title: string, body = 'Some body'): Promise<void> {
  findButton('New prompt').click();
  await waitFor(() => !!document.querySelector('.editor-view'));
  const titleInput = document.querySelector<HTMLInputElement>('.editor-view input.input')!;
  titleInput.value = title;
  titleInput.dispatchEvent(new Event('input', { bubbles: true }));
  const body_ = document.querySelector<HTMLTextAreaElement>('.editor-view textarea.body-input')!;
  body_.value = body;
  body_.dispatchEvent(new Event('input', { bubbles: true }));
  findButton('Create prompt').click();
  await waitFor(() => titles().includes(title));
}

describe('popup', () => {
  it('shows no sync status in the header while everything is synced', async () => {
    await loadPopup();
    await waitFor(() => !!document.querySelector('.header-actions'));
    expect(document.querySelector('.header-actions .pill')).toBeNull();
  });

  it('shows the sync status in the header when prompts stay on this device', async () => {
    await fake.managed.set({ disableSync: true });
    await loadPopup();
    await waitFor(() => !!document.querySelector('.header-actions .pill'));
    const pill = document.querySelector<HTMLElement>('.header-actions .pill')!;
    expect(pill.classList.contains('pill-warn')).toBe(true);
    expect(pill.textContent).toBe(chrome.i18n.getMessage('syncManaged'));
  });

  it('renders a helpful empty state with a create action on first load', async () => {
    await loadPopup();
    expect(document.querySelector('.empty')).toBeTruthy();
    expect(findButton('Create your first prompt')).toBeTruthy();
    expect(document.documentElement.lang).not.toBe('');
  });

  it('creates a prompt through the editor and shows it in the list', async () => {
    await loadPopup();
    await createPromptViaUi('My prompt');
    expect(titles()).toEqual(['My prompt']);
    expect(document.querySelector('.editor-view')).toBeNull();
  });

  it('refuses to save an empty prompt', async () => {
    await loadPopup();
    findButton('New prompt').click();
    await waitFor(() => !!document.querySelector('.editor-view'));
    findButton('Create prompt').click();
    await new Promise((r) => setTimeout(r, 30));
    expect(document.querySelector('.editor-view')).toBeTruthy();
  });

  it('keeps an edit as a new prompt when the original was deleted elsewhere (PV-100)', async () => {
    await loadPopup();
    await createPromptViaUi('Original', 'first text');
    findByLabel('Edit', document.querySelector('.card')!).click();
    await waitFor(() => !!document.querySelector('.editor-view'));
    const { listPrompts, deletePrompt, emptyTrash } = await import('../src/shared/storage');
    const [stored] = await listPrompts();
    await deletePrompt(stored!.id);
    await emptyTrash();
    const body = document.querySelector<HTMLTextAreaElement>('.editor-view textarea.body-input')!;
    body.value = 'my careful edit';
    body.dispatchEvent(new Event('input', { bubbles: true }));
    findButton('Save changes').click();
    await waitFor(() => document.querySelector('.editor-view') === null);
    const after = await listPrompts();
    expect(after.map((p) => p.body)).toEqual(['my careful edit']);
    expect(after[0]!.id).not.toBe(stored!.id);
    expect(toastText()).toContain('new prompt');
  });

  it('moves a prompt to the trash and restores it with Undo', async () => {
    await loadPopup();
    await createPromptViaUi('Doomed');
    findByLabel('Delete', document.querySelector('.card')!).click();
    await waitFor(() => titles().length === 0);
    expect(toastText()).toContain('Doomed');

    document.querySelector<HTMLButtonElement>('.toast-action')!.click();
    await waitFor(() => titles().includes('Doomed'));
  });

  it('quick insert sends INSERT_PROMPT to the active tab and closes on success', async () => {
    await createPrompt({ title: 'Hello', body: 'Hello world' });
    tabResponse = { ok: true };
    await loadPopup();
    await waitFor(() => titles().includes('Hello'));
    document.querySelector<HTMLElement>('.card')!.click();
    await waitFor(() => tabMessages.length === 1);
    expect(tabMessages[0]).toMatchObject({ type: 'INSERT_PROMPT' });
    await waitFor(
      () => (window.close as unknown as { mock: { calls: unknown[] } }).mock.calls.length === 1,
    );
    expect(clipboardWrites).toEqual([]);
  });

  it('falls back to the clipboard (never a dead end) when no field is focused', async () => {
    await createPrompt({ title: 'Hello', body: 'Hello world' });
    tabResponse = { ok: false, reason: 'no-field' };
    await loadPopup();
    await waitFor(() => titles().includes('Hello'));
    document.querySelector<HTMLElement>('.card')!.click();
    await waitFor(() => clipboardWrites.length === 1);
    expect(clipboardWrites[0]).toBe('Hello world');
    expect(toastText()).toMatch(/copied/i);
    expect(window.close).not.toHaveBeenCalled();
  });

  it('falls back to the clipboard on restricted pages (no content script)', async () => {
    await createPrompt({ title: 'Hello', body: 'Hello world' });
    const c = globalThis.chrome as unknown as { tabs: { sendMessage: unknown } };
    c.tabs.sendMessage = async () => {
      throw new Error('Could not establish connection. Receiving end does not exist.');
    };
    await loadPopup();
    await waitFor(() => titles().includes('Hello'));
    document.querySelector<HTMLElement>('.card')!.click();
    await waitFor(() => clipboardWrites.length === 1);
  });

  it('Quick Capture takes the page selection over a stray one in an embedded frame', async () => {
    const asked: unknown[] = [];
    const c = globalThis.chrome as unknown as Record<string, Record<string, unknown>>;
    // Broadcast: an ad frame with a leftover selection answers first. Top frame: the user's text.
    c.tabs!.sendMessage = async (_id: number, _m: unknown, options?: { frameId?: number }) => {
      asked.push(options?.frameId ?? 'all');
      return options?.frameId === 0
        ? { ok: true, selection: 'Text the user selected' }
        : { ok: true, selection: 'Advert text' };
    };
    c.windows = { create: async () => ({}) };
    await loadPopup();
    findByLabel('Save selected text as a prompt').click();
    const stored = (await captured()) as { text: string };
    expect(stored.text).toBe('Text the user selected');
    expect(asked[0]).toBe(0);
  });

  it('Quick Capture asks every frame when the top frame has no selection', async () => {
    const c = globalThis.chrome as unknown as Record<string, Record<string, unknown>>;
    c.tabs!.sendMessage = async (_id: number, _m: unknown, options?: { frameId?: number }) => {
      if (options?.frameId === 0) throw new Error('The message port closed before a response.');
      return { ok: true, selection: 'Text inside the editor frame' };
    };
    c.windows = { create: async () => ({}) };
    await loadPopup();
    findByLabel('Save selected text as a prompt').click();
    const stored = (await captured()) as { text: string };
    expect(stored.text).toBe('Text inside the editor frame');
  });

  it('says before first use that Chrome will download its on-device model', async () => {
    const g = globalThis as { LanguageModel?: unknown };
    for (const [state, shown] of [
      ['downloadable', true],
      ['available', false],
    ] as const) {
      g.LanguageModel = { availability: async () => state, create: async () => ({}) };
      try {
        vi.resetModules();
        document.body.innerHTML = '<main id="app"></main>';
        await loadPopup();
        findButton('New prompt').click();
        await waitFor(() => !!document.querySelector('.editor-view'));
        await new Promise((r) => setTimeout(r, 20));
        const text = document.querySelector('.editor-view')!.textContent ?? '';
        expect(text.includes('Improve'), state).toBe(true);
        const visibleNote = [...document.querySelectorAll('.editor-view span')].some(
          (el) => (el.textContent ?? '').includes('one-time download') && !el.closest('.hidden'),
        );
        expect(visibleNote, state).toBe(shown);
      } finally {
        delete g.LanguageModel;
      }
    }
  });

  it('shows the model download progress and a Cancel that stops the request', async () => {
    const g = globalThis as { LanguageModel?: unknown };
    let monitorTarget: EventTarget | null = null;
    let seenSignal: AbortSignal | undefined;
    g.LanguageModel = {
      availability: async () => 'downloadable',
      create: (opts: { monitor?: (m: EventTarget) => void; signal?: AbortSignal }) => {
        seenSignal = opts.signal;
        monitorTarget = new EventTarget();
        opts.monitor?.(monitorTarget);
        // Never resolves on its own: the model is "downloading" until cancelled.
        return new Promise((_res, rej) =>
          opts.signal?.addEventListener('abort', () => rej(new Error('aborted'))),
        );
      },
    };
    try {
      vi.resetModules();
      document.body.innerHTML = '<main id="app"></main>';
      await loadPopup();
      findButton('New prompt').click();
      await waitFor(() => !!document.querySelector('.editor-view'));
      const body = document.querySelector<HTMLTextAreaElement>('.editor-view textarea')!;
      body.value = 'Write a reply to {{name}}.';
      body.dispatchEvent(new Event('input', { bubbles: true }));
      await new Promise((r) => setTimeout(r, 20));
      findButton('Improve').click();
      await waitFor(() => monitorTarget !== null);
      const progress = Object.assign(new Event('downloadprogress'), { loaded: 0.42 });
      monitorTarget!.dispatchEvent(progress);
      await waitFor(() =>
        (document.querySelector('.editor-view')!.textContent ?? '').includes('42%'),
      );
      findButton('Stop').click();
      expect(seenSignal?.aborted).toBe(true);
      await waitFor(
        () => !(document.querySelector('.editor-view')!.textContent ?? '').includes('42%'),
      );
    } finally {
      delete g.LanguageModel;
    }
  });

  it('does not claim a download when the model is already on this computer', async () => {
    // Chrome fires downloadprogress 0 and 1 from every create(), downloaded model or not.
    const g = globalThis as { LanguageModel?: unknown };
    let release: (() => void) | null = null;
    g.LanguageModel = {
      availability: async () => 'available',
      create: (opts: { monitor?: (m: EventTarget) => void }) => {
        const target = new EventTarget();
        opts.monitor?.(target);
        for (const loaded of [0, 1]) {
          target.dispatchEvent(Object.assign(new Event('downloadprogress'), { loaded }));
        }
        return new Promise((res) => {
          release = () => res({ prompt: async () => 'Better text', destroy: () => {} });
        });
      },
    };
    try {
      vi.resetModules();
      document.body.innerHTML = '<main id="app"></main>';
      await loadPopup();
      findButton('New prompt').click();
      await waitFor(() => !!document.querySelector('.editor-view'));
      const editorText = (): string => document.querySelector('.editor-view')!.textContent ?? '';
      const note = [...document.querySelectorAll('.editor-view span')].find((n) =>
        n.textContent?.includes('one-time download'),
      );
      await waitFor(() => note!.classList.contains('hidden'));
      const body = document.querySelector<HTMLTextAreaElement>('.editor-view textarea')!;
      body.value = 'Write a reply to {{name}}.';
      body.dispatchEvent(new Event('input', { bubbles: true }));
      await new Promise((r) => setTimeout(r, 20));
      findButton('Improve').click();
      await waitFor(() => release !== null);
      await new Promise((r) => setTimeout(r, 20));
      expect(editorText()).toContain('Thinking on your device');
      expect(editorText()).not.toMatch(/downloading|Model downloaded/i);
      release!();
      await waitFor(() => editorText().includes('Better text'));
    } finally {
      delete g.LanguageModel;
    }
  });

  it('filters the list with the search box', async () => {
    await createPrompt({ title: 'Email reply', body: 'a' });
    await createPrompt({ title: 'Bug report', body: 'b' });
    await loadPopup();
    await waitFor(() => titles().length === 2);
    const search = document.querySelector<HTMLInputElement>('input.search')!;
    search.value = 'bug';
    search.dispatchEvent(new Event('input', { bubbles: true }));
    await waitFor(() => titles().length === 1);
    expect(titles()[0]).toContain('Bug');
  });

  it('nudges a backup only once the library is worth protecting, and remembers a dismiss', async () => {
    for (let i = 1; i <= 4; i++) await createPrompt({ title: `P${i}`, body: 'x' });
    await loadPopup();
    await waitFor(() => titles().length === 4);
    expect(document.body.textContent).not.toContain('Keep a backup');

    await createPrompt({ title: 'P5', body: 'x' });
    vi.resetModules();
    document.body.innerHTML = '<main id="app"></main>';
    await loadPopup();
    await waitFor(() => titles().length === 5);
    const note = [...document.querySelectorAll('.card-note')].find((n) =>
      n.textContent?.includes('Keep a backup'),
    );
    expect(note).toBeTruthy();
    findButton('Dismiss', note!).click();
    await waitFor(() => !document.body.textContent?.includes('Keep a backup'));
    expect(fake.sent).toEqual([]); // the popup talks to storage directly, not via the worker
  });
});

describe('popup shortcuts and an open menu', () => {
  it('ignores "n" and "/" typed into an open menu (keys come from the option)', async () => {
    await loadPopup();
    const option = document.querySelector('select.control option') as HTMLOptionElement;
    for (const key of ['n', '/'])
      option.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
    await new Promise((r) => setTimeout(r, 50));
    expect(document.querySelector('textarea')).toBeNull();
    expect(document.querySelector('.list-view')).not.toBeNull();
  });
});
