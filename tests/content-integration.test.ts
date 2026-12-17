import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  acceptSyntheticEventsForTests,
  resetContentStateForTests,
  startContentScript,
} from '../src/content/controller';
import { setDefaultShadowModeForTests } from '../src/content/ui/suggestionPopup';
import { STORAGE_KEYS } from '../src/shared/constants';
import { createPrompt, updateSettings } from '../src/shared/storage';
import type { Settings } from '../src/shared/types';
import { installFakeChrome, tick, waitFor, type FakeChrome } from './helpers/fakeChrome';

// End-to-end content-script behaviour through the REAL router and storage layer:
// content → chrome.runtime.sendMessage → router → storage (fake chrome areas). Covers lazy
// initialization, the typed trigger (Tab/Enter/Escape/IME), the text expander, variable forms,
// the focus icon modes, blocklists (user + managed policy), sensitive-field protection and the
// popup/side-panel → page messages.

setDefaultShadowModeForTests('open');

let fake: FakeChrome;
const clipboard = { written: [] as string[], read: 'CLIPBOARD' };

const types = (): string[] => fake.sent.map((m) => m.type);
const host = (): HTMLElement | null => document.querySelector('[data-prompt-vault-host]');
const shadow = (): ShadowRoot => {
  const root = host()?.shadowRoot;
  if (!root) throw new Error('no popup host');
  return root;
};
const query = (sel: string): HTMLElement[] => [
  ...(host()?.shadowRoot?.querySelectorAll<HTMLElement>(sel) ?? []),
];
const items = (): HTMLElement[] => query('.pv-list .pv-item');
const popupVisible = (): boolean => {
  const el = host()?.shadowRoot?.querySelector<HTMLElement>('.pv-popup');
  return !!el && el.style.display !== 'none';
};
const iconVisible = (): boolean =>
  !!document.querySelector('[data-prompt-vault-host][data-pv-icon-visible]');

function textarea(width = 320, height = 60): HTMLTextAreaElement {
  const el = document.createElement('textarea');
  el.getBoundingClientRect = () => new DOMRect(0, 100, width, height);
  document.body.appendChild(el);
  el.focus();
  return el;
}

function typeInto(
  el: HTMLTextAreaElement | HTMLInputElement,
  value: string,
  init: InputEventInit = {},
): void {
  el.value = value;
  el.setSelectionRange(value.length, value.length);
  el.dispatchEvent(new InputEvent('input', { bubbles: true, ...init }));
}

function key(k: string, init: KeyboardEventInit = {}): KeyboardEvent {
  const ev = new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...init });
  document.activeElement?.dispatchEvent(ev);
  return ev;
}

async function seed(settings: Partial<Settings> = {}): Promise<void> {
  await updateSettings({ focusIconMode: 'off', ...settings });
  await createPrompt({ title: 'Greeting', body: 'Hello there!', shortcut: 'hi' });
  await createPrompt({ title: 'Summarize', body: 'Summarize this text.' });
  fake.sent.length = 0;
}

beforeEach(() => {
  resetContentStateForTests();
  acceptSyntheticEventsForTests(true);
  document.body.innerHTML = '';
  document.querySelectorAll('[data-prompt-vault-host]').forEach((n) => n.remove());
  fake = installFakeChrome();
  clipboard.written = [];
  clipboard.read = 'CLIPBOARD';
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: {
      writeText: vi.fn(async (s: string) => void clipboard.written.push(s)),
      readText: vi.fn(async () => clipboard.read),
    },
  });
  vi.spyOn(document, 'hasFocus').mockReturnValue(true);
});

afterEach(() => {
  resetContentStateForTests();
  vi.restoreAllMocks();
});

describe('lazy initialization', () => {
  it('does no work at load, reads settings on first input and builds UI only on a trigger', async () => {
    await seed();
    startContentScript();
    expect(fake.sent).toHaveLength(0);
    expect(host()).toBeNull();

    const el = textarea();
    typeInto(el, 'plain text');
    await waitFor(() => types().includes('GET_SETTINGS'));
    await tick(80);
    expect(types()).not.toContain('SEARCH');
    expect(host()).toBeNull();

    typeInto(el, 'plain text //');
    await waitFor(() => items().length === 2);
    expect(types()).toContain('SEARCH');
    // Content scripts receive summaries, never full prompt bodies in bulk.
    expect(types()).not.toContain('GET_PROMPT');
  });
});

describe('typed trigger', () => {
  it('Tab inserts the first prompt, replaces the trigger and records usage', async () => {
    await seed();
    startContentScript();
    const el = textarea();
    typeInto(el, 'Note: //');
    await waitFor(() => items().length === 2);

    const ev = key('Tab');
    expect(ev.defaultPrevented).toBe(true);
    await waitFor(
      () => el.value === 'Note: Summarize this text.' || el.value === 'Note: Hello there!',
    );
    await waitFor(() => types().includes('RECORD_USAGE'));
    expect(popupVisible()).toBe(false);
  });

  it('ignores synthetic events a page script dispatches (no list, no insert, no read-back)', async () => {
    await seed();
    acceptSyntheticEventsForTests(false); // behave like real Chrome: only trusted input counts
    startContentScript();
    const el = textarea();
    typeInto(el, 'Note: //');
    await tick(120);
    expect(popupVisible()).toBe(false);
    expect(types()).not.toContain('SEARCH');

    const ev = key('Tab');
    expect(ev.defaultPrevented).toBe(false);
    await tick(120);
    expect(el.value).toBe('Note: //');
    expect(types()).not.toContain('GET_PROMPT');
  });

  it('filters by query and inserts the highlighted match with Enter', async () => {
    await seed();
    startContentScript();
    const el = textarea();
    typeInto(el, '//greet');
    await waitFor(() => items().length === 1);
    expect(items()[0]?.textContent).toContain('Greeting');

    const ev = key('Enter');
    expect(ev.defaultPrevented).toBe(true);
    await waitFor(() => el.value === 'Hello there!');
  });

  it('a second Enter while a stale list refreshes never inserts the stale highlight', async () => {
    // Audit PV-021: the list shows "//greet" results, the user types fast to "//sum" and presses
    // Enter twice before the fresh search returns.
    await seed();
    startContentScript();
    const el = textarea();
    typeInto(el, '//greet');
    await waitFor(() => items().length === 1);
    typeInto(el, '//sum');
    const first = key('Enter');
    const second = key('Enter');
    expect(first.defaultPrevented).toBe(true);
    expect(second.defaultPrevented).toBe(true); // never reaches the page as "send"
    await waitFor(() => el.value === 'Summarize this text.');
    await tick(80);
    expect(el.value).toBe('Summarize this text.');
  });

  // Keys that land while the picked prompt is still being fetched (a few ms; seen on real
  // editors with the CDP harness): the prompt was meant to replace the trigger, so it never goes
  // to wherever the caret is now. The user's typing and caret stay as they are; the prompt is
  // copied with a plain "Copied" toast instead.
  const copiedAfterMove = (): boolean =>
    fake.sent.some(
      (m) =>
        m.type === 'LOG' &&
        (m as { event?: string }).event === 'insert-fallback-copy' &&
        (m as { detail?: string }).detail === 'moved',
    );
  const toastText = (): string =>
    host()?.shadowRoot?.querySelector<HTMLElement>('.pv-toast')?.textContent ?? '';

  it('typing past the trigger before the prompt arrives keeps the typing whole and copies the prompt', async () => {
    await seed();
    startContentScript();
    const el = textarea();
    typeInto(el, 'Note: //greet');
    await waitFor(() => items().length === 1);
    key('Enter');
    typeInto(el, 'Note: //greetQQ'); // the user keeps typing; GET_PROMPT has not answered yet
    await waitFor(() => clipboard.written.includes('Hello there!'));
    await tick(80);
    expect(el.value).toBe('Note: //greetQQ'); // nothing inserted between or after the keys
    expect(el.selectionStart).toBe(el.value.length);
    expect(copiedAfterMove()).toBe(true);
    expect(toastText()).toContain('Copied. Paste it anywhere.');
    expect(types()).not.toContain('RECORD_USAGE'); // not reported as an insertion
  });

  it('copies through a hidden field when the Clipboard API is refused (PV-109)', async () => {
    await seed();
    navigator.clipboard.writeText = vi.fn(async () => {
      throw new DOMException('Denied', 'NotAllowedError');
    });
    const selected: string[] = [];
    vi.spyOn(HTMLTextAreaElement.prototype, 'select').mockImplementation(function (
      this: HTMLTextAreaElement,
    ) {
      selected.push(this.value);
    });
    const exec = vi.fn((command: string) => command === 'copy');
    Object.defineProperty(document, 'execCommand', { configurable: true, value: exec });
    try {
      startContentScript();
      const el = textarea();
      typeInto(el, 'Note: //greet');
      await waitFor(() => items().length === 1);
      key('Enter');
      typeInto(el, 'Note: //greetQQ');
      await waitFor(() => exec.mock.calls.length === 1);
      await tick(20);
      expect(selected).toEqual(['Hello there!']);
      expect(toastText()).toContain('Copied. Paste it anywhere.');
      expect(document.activeElement).toBe(el);
      expect(el.value).toBe('Note: //greetQQ');
      expect(
        document.querySelectorAll('body > div, html > div:not([data-prompt-vault-host])'),
      ).toHaveLength(0);
    } finally {
      delete (document as { execCommand?: unknown }).execCommand;
    }
  });

  it('moving the caret before the prompt arrives leaves the caret there and copies the prompt', async () => {
    await seed();
    startContentScript();
    const el = textarea();
    typeInto(el, 'Note: //greet');
    await waitFor(() => items().length === 1);
    key('Enter');
    el.setSelectionRange(0, 0); // Home, before GET_PROMPT answers
    await waitFor(() => clipboard.written.includes('Hello there!'));
    await tick(80);
    expect(el.value).toBe('Note: //greet');
    expect([el.selectionStart, el.selectionEnd]).toEqual([0, 0]);
    expect(copiedAfterMove()).toBe(true);
  });

  it('keys after the prompt arrived still get the normal replace (no copy)', async () => {
    await seed();
    startContentScript();
    const el = textarea();
    typeInto(el, 'Note: //greet');
    await waitFor(() => items().length === 1);
    key('Enter');
    await waitFor(() => el.value === 'Note: Hello there!');
    typeInto(el, 'Note: Hello there!QQ');
    await tick(80);
    expect(el.value).toBe('Note: Hello there!QQ');
    expect(copiedAfterMove()).toBe(false);
    expect(clipboard.written).toEqual([]);
  });

  it('lets Enter through to the page on an empty query (nothing highlighted)', async () => {
    await seed();
    startContentScript();
    const el = textarea();
    typeInto(el, '//');
    await waitFor(() => items().length === 2);
    const ev = key('Enter');
    expect(ev.defaultPrevented).toBe(false);
    await tick(30);
    expect(el.value).toBe('//');
  });

  it('gives Tab back to the page once the caret has left the trigger (PV-114)', async () => {
    await seed();
    startContentScript();
    const el = textarea();
    typeInto(el, 'Note //greet');
    await waitFor(() => items().length === 1);
    el.setSelectionRange(2, 2); // clicked back into "Note" before the list caught up
    const ev = key('Tab');
    expect(ev.defaultPrevented).toBe(false);
    expect(popupVisible()).toBe(false);
    await tick(40);
    expect(el.value).toBe('Note //greet');
  });

  it('never accepts with Enter when acceptKeys is "tab"', async () => {
    await seed({ acceptKeys: 'tab' });
    startContentScript();
    const el = textarea();
    typeInto(el, '//greet');
    await waitFor(() => items().length === 1);
    expect(key('Enter').defaultPrevented).toBe(false);
    expect(key('Tab').defaultPrevented).toBe(true);
    await waitFor(() => el.value === 'Hello there!');
  });

  it('Escape closes and stays closed for that trigger; a new trigger reopens', async () => {
    await seed();
    startContentScript();
    const el = textarea();
    typeInto(el, '//su');
    await waitFor(() => popupVisible());
    expect(key('Escape').defaultPrevented).toBe(true);
    expect(popupVisible()).toBe(false);

    // Continuing the same token (e.g. a URL path) must not re-pop the list on every key.
    typeInto(el, '//sum');
    await tick(80);
    expect(popupVisible()).toBe(false);

    typeInto(el, '//sum and //'); // a new trigger elsewhere reopens
    await waitFor(() => popupVisible());
  });

  it('Escape stays in force with more than 256 characters before the caret (PV-108)', async () => {
    await seed();
    startContentScript();
    const el = textarea();
    const long = 'x'.repeat(300) + ' ';
    typeInto(el, long + '//su');
    await waitFor(() => popupVisible());
    key('Escape');
    expect(popupVisible()).toBe(false);

    typeInto(el, long + '//sum');
    await tick(80);
    expect(popupVisible()).toBe(false);

    typeInto(el, long + '//sum and //');
    await waitFor(() => popupVisible());
  });

  it('a fresh trigger at the same spot reopens after the page clears the field', async () => {
    // e.g. ChatGPT clears its composer on send without an input event; the user then types
    // "//" quickly enough that both keystrokes land inside one debounce window.
    await seed();
    startContentScript();
    const el = textarea();
    typeInto(el, '//');
    await waitFor(() => popupVisible());
    key('Escape');
    expect(popupVisible()).toBe(false);

    el.value = ''; // programmatic clear: no input event
    typeInto(el, '/');
    typeInto(el, '//'); // second keystroke before the debounced update runs
    await waitFor(() => popupVisible());
  });

  it('ignores keys while an IME is composing', async () => {
    await seed();
    startContentScript();
    const el = textarea();
    typeInto(el, '//greet');
    await waitFor(() => items().length === 1);
    expect(key('Enter', { isComposing: true }).defaultPrevented).toBe(false);
    expect(key('Tab', { keyCode: 229 }).defaultPrevented).toBe(false);
    await tick(30);
    expect(el.value).toBe('//greet');
  });

  it('does not search on input events fired mid-composition', async () => {
    await seed();
    startContentScript();
    const el = textarea();
    typeInto(el, '//', { isComposing: true });
    await tick(80);
    expect(types()).not.toContain('SEARCH');
    el.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true }));
    await waitFor(() => types().includes('SEARCH'));
  });

  it('closes on multi-word prose with no match instead of hijacking typing', async () => {
    await seed();
    startContentScript();
    const el = textarea();
    typeInto(el, 'see https://');
    await tick(80);
    // "//" with an empty query opens; once prose follows with no match, the popup leaves.
    typeInto(el, 'see https://zzqx nothing');
    await tick(80);
    expect(popupVisible()).toBe(false);
  });

  it('picks up a changed trigger live via storage.onChanged', async () => {
    await seed();
    startContentScript();
    const el = textarea();
    typeInto(el, ';;');
    await waitFor(() => types().includes('GET_SETTINGS'));
    await tick(80);
    expect(popupVisible()).toBe(false);

    await updateSettings({ triggerSequence: ';;' });
    typeInto(el, 'x ;;');
    await waitFor(() => popupVisible());
  });

  function typeIntoCE(text: string): HTMLElement {
    const ce = document.createElement('div');
    ce.setAttribute('contenteditable', 'true');
    ce.textContent = text;
    document.body.appendChild(ce);
    ce.focus();
    const range = document.createRange();
    range.setStart(ce.firstChild!, text.length);
    range.collapse(true);
    getSelection()!.removeAllRanges();
    getSelection()!.addRange(range);
    ce.dispatchEvent(new InputEvent('input', { bubbles: true }));
    return ce;
  }

  it('opens on contenteditable surfaces when the CE switch is on', async () => {
    // jsdom has no layout for Ranges; real browsers do.
    const proto = Range.prototype as unknown as Record<string, unknown>;
    proto.getBoundingClientRect = () => new DOMRect(10, 100, 0, 16);
    proto.getClientRects = () => [new DOMRect(10, 100, 0, 16)];
    await seed();
    startContentScript();
    typeIntoCE('hello //');
    await waitFor(() => items().length === 2);
  });

  it('moves the caret to {{cursor}} after an editor that took the input sets its own caret', async () => {
    // Lexical and Slate cancel beforeinput, then set their own caret a frame later; a caret
    // moved at once was put back at the end of the prompt (playground.lexical.dev, slatejs.org).
    const proto = Range.prototype as unknown as Record<string, unknown>;
    proto.getBoundingClientRect = () => new DOMRect(10, 100, 0, 16);
    proto.getClientRects = () => [new DOMRect(10, 100, 0, 16)];
    const log: string[] = [];
    const selProto = Selection.prototype as unknown as Record<string, unknown>;
    const hadModify = 'modify' in selProto;
    const originalModify = selProto.modify;
    selProto.modify = () => void log.push('modify');
    try {
      await updateSettings({ focusIconMode: 'off' });
      await createPrompt({ title: 'Cursor', body: 'Hello {{cursor}}world' });
      startContentScript();
      const ce = typeIntoCE('x //');
      ce.addEventListener('beforeinput', (e) => {
        e.preventDefault();
        ce.textContent = 'x Hello world';
        requestAnimationFrame(() => {
          const r = document.createRange();
          r.setStart(ce.firstChild!, ce.textContent!.length);
          r.collapse(true);
          getSelection()!.removeAllRanges();
          getSelection()!.addRange(r);
          log.push('editor-caret');
        });
      });
      await waitFor(() => items().length === 1);
      key('Tab');
      await waitFor(() => log.filter((s) => s === 'modify').length === 5);
      expect(ce.textContent).toBe('x Hello world');
      expect(log[0]).toBe('editor-caret');
    } finally {
      if (hadModify) selProto.modify = originalModify;
      else delete selProto.modify;
    }
  });

  it('also waits for an editor that reacts to the DOM change before moving to {{cursor}}', async () => {
    // Lexical with one-line text does not cancel beforeinput: it reads the DOM change, then
    // sets its own caret a frame later (playground.lexical.dev).
    const proto = Range.prototype as unknown as Record<string, unknown>;
    proto.getBoundingClientRect = () => new DOMRect(10, 100, 0, 16);
    proto.getClientRects = () => [new DOMRect(10, 100, 0, 16)];
    const log: string[] = [];
    const selProto = Selection.prototype as unknown as Record<string, unknown>;
    const hadModify = 'modify' in selProto;
    const originalModify = selProto.modify;
    selProto.modify = () => void log.push('modify');
    try {
      await updateSettings({ focusIconMode: 'off' });
      await createPrompt({ title: 'Cursor', body: 'Hello {{cursor}}world' });
      startContentScript();
      const ce = typeIntoCE('x //');
      await waitFor(() => items().length === 1);
      ce.addEventListener('input', () => {
        requestAnimationFrame(() => {
          const r = document.createRange();
          r.selectNodeContents(ce);
          r.collapse(false);
          getSelection()!.removeAllRanges();
          getSelection()!.addRange(r);
          log.push('editor-caret');
        });
      });
      key('Tab');
      await waitFor(() => log.filter((s) => s === 'modify').length === 5);
      expect(ce.textContent).toBe('x Hello world');
      expect(log[0]).toBe('editor-caret');
    } finally {
      if (hadModify) selProto.modify = originalModify;
      else delete selProto.modify;
    }
  });

  // Insertion safety: never twice, never a false success, never a stale caret move.
  function layoutForRanges(): void {
    const proto = Range.prototype as unknown as Record<string, unknown>;
    proto.getBoundingClientRect = () => new DOMRect(10, 100, 0, 16);
    proto.getClientRects = () => [new DOMRect(10, 100, 0, 16)];
  }
  const fallbackLogged = (detail: string): boolean =>
    fake.sent.some(
      (m) =>
        m.type === 'LOG' &&
        (m as { event?: string }).event === 'insert-fallback-copy' &&
        (m as { detail?: string }).detail === detail,
    );

  async function insertWith(body: string, editor: (ce: HTMLElement) => void): Promise<HTMLElement> {
    layoutForRanges();
    await updateSettings({ focusIconMode: 'off' });
    await createPrompt({ title: 'Safety', body });
    startContentScript();
    const ce = typeIntoCE('x //');
    editor(ce);
    await waitFor(() => items().length === 1);
    fake.sent.length = 0;
    key('Tab');
    return ce;
  }

  it('an editor that inserts without canceling gets the prompt once, reported as inserted', async () => {
    const ce = await insertWith('বাংলা ক্ষ 🙂\nLine two', (el) => {
      el.addEventListener('beforeinput', (e) => {
        el.textContent = `x ${(e as InputEvent).data ?? ''}`; // inserts, does not cancel
      });
    });
    await waitFor(() => types().includes('RECORD_USAGE'));
    expect(ce.textContent).toBe('x বাংলা ক্ষ 🙂\nLine two');
    expect(types()).not.toContain('LOG');
  });

  it('a partial insert by the editor is not reported as inserted: the whole prompt is copied', async () => {
    const ce = await insertWith('Line one\nLine two', (el) => {
      el.addEventListener('beforeinput', () => {
        el.textContent = 'x Line one'; // keeps only the first line, does not cancel
      });
    });
    await waitFor(() => fallbackLogged('incomplete'));
    expect(clipboard.written).toEqual(['Line one\nLine two']);
    expect(ce.textContent).toBe('x Line one'); // nothing undone, nothing inserted again
    expect(types()).not.toContain('RECORD_USAGE');
  });

  it('a canceled insert that shows up late is reported as inserted, not as failed', async () => {
    // Before: "didn't accept the text, copied" after two frames, then the text appeared too.
    const ce = await insertWith('Late text', (el) => {
      el.addEventListener('beforeinput', (e) => {
        e.preventDefault();
        const data = (e as InputEvent).data ?? '';
        setTimeout(() => (el.textContent = `x ${data}`), 200);
      });
    });
    await waitFor(() => types().includes('RECORD_USAGE'), 2000);
    expect(ce.textContent).toBe('x Late text');
    expect(fallbackLogged('canceled')).toBe(false);
    expect(clipboard.written).toEqual([]);
  });

  it('a canceled insert that never shows up is copied, not inserted, and the field is untouched', async () => {
    const ce = await insertWith('Never', (el) => {
      el.addEventListener('beforeinput', (e) => e.preventDefault());
    });
    await waitFor(() => fallbackLogged('canceled'), 2000);
    expect(clipboard.written).toEqual(['Never']);
    expect(ce.textContent).toBe('x //');
    expect(types()).not.toContain('RECORD_USAGE');
  });

  function spyCaretMoves(): { log: string[]; restore: () => void } {
    const log: string[] = [];
    const selProto = Selection.prototype as unknown as Record<string, unknown>;
    const had = 'modify' in selProto;
    const original = selProto.modify;
    selProto.modify = () => void log.push('modify');
    return {
      log,
      restore: () => {
        if (had) selProto.modify = original;
        else delete selProto.modify;
      },
    };
  }

  it('a key pressed before the editor settles cancels the delayed {{cursor}} move', async () => {
    const spy = spyCaretMoves();
    try {
      const ce = await insertWith('Hello {{cursor}}world', () => undefined);
      await waitFor(() => ce.textContent === 'x Hello world');
      key('a'); // the user is already typing
      await waitFor(() => types().includes('RECORD_USAGE'));
      await tick(80);
      expect(spy.log).toEqual([]);
    } finally {
      spy.restore();
    }
  });

  it('an editor removed before it settles gets no delayed {{cursor}} move', async () => {
    const spy = spyCaretMoves();
    try {
      const ce = await insertWith('Hello {{cursor}}world', () => undefined);
      await waitFor(() => ce.textContent === 'x Hello world');
      ce.remove(); // re-rendered away or the page moved on
      await waitFor(() => types().includes('RECORD_USAGE'));
      await tick(80);
      expect(spy.log).toEqual([]);
    } finally {
      spy.restore();
    }
  });

  it('a caret moved to another editor before it settles is left alone', async () => {
    const spy = spyCaretMoves();
    try {
      const ce = await insertWith('Hello {{cursor}}world', () => undefined);
      await waitFor(() => ce.textContent === 'x Hello world');
      const other = document.createElement('div');
      other.setAttribute('contenteditable', 'true');
      other.textContent = 'other';
      document.body.appendChild(other);
      const r = document.createRange();
      r.setStart(other.firstChild!, 2);
      r.collapse(true);
      getSelection()!.removeAllRanges();
      getSelection()!.addRange(r);
      await waitFor(() => types().includes('RECORD_USAGE'));
      await tick(80);
      expect(spy.log).toEqual([]);
    } finally {
      spy.restore();
    }
  });

  // Slate cancels beforeinput and renders the character itself: no input event follows.
  function slateLike(slate: boolean): HTMLElement {
    const ce = document.createElement('div');
    ce.setAttribute('contenteditable', 'true');
    if (slate) ce.setAttribute('data-slate-editor', 'true');
    ce.textContent = 'hello ';
    document.body.appendChild(ce);
    ce.focus();
    const r = document.createRange();
    r.setStart(ce.firstChild!, 6);
    r.collapse(true);
    getSelection()!.removeAllRanges();
    getSelection()!.addRange(r);
    ce.addEventListener('beforeinput', (e) => {
      e.preventDefault();
      ce.textContent += (e as InputEvent).data ?? '';
      const end = document.createRange();
      end.setStart(ce.firstChild!, ce.textContent!.length);
      end.collapse(true);
      getSelection()!.removeAllRanges();
      getSelection()!.addRange(end);
    });
    return ce;
  }
  const typeChar = (el: HTMLElement, ch: string): void =>
    void el.dispatchEvent(
      new InputEvent('beforeinput', {
        inputType: 'insertText',
        data: ch,
        bubbles: true,
        cancelable: true,
      }),
    );

  it('opens the list right after the trigger in a Slate editor (no input event)', async () => {
    layoutForRanges();
    await seed();
    startContentScript();
    const ce = slateLike(true);
    typeChar(ce, '/');
    typeChar(ce, '/');
    expect(ce.textContent).toBe('hello //');
    await waitFor(() => items().length === 2);
  });

  it('keeps every other editor on the input-event path', async () => {
    layoutForRanges();
    await seed();
    startContentScript();
    const ce = slateLike(false);
    typeChar(ce, '/');
    typeChar(ce, '/');
    await tick(120);
    expect(types()).not.toContain('SEARCH');
  });

  it('ignores contenteditable surfaces when the CE switch is off', async () => {
    await seed({ contentEditableEnabled: false });
    startContentScript();
    typeIntoCE('hello //');
    await waitFor(() => types().includes('GET_SETTINGS'));
    await tick(80);
    expect(types()).not.toContain('SEARCH');
  });
});

describe('protection', () => {
  it('never activates in password, OTP or card fields', async () => {
    await seed();
    startContentScript();
    for (const attrs of [
      { type: 'password' },
      { autocomplete: 'one-time-code' },
      { autocomplete: 'cc-number' },
    ]) {
      const input = document.createElement('input');
      for (const [k, v] of Object.entries(attrs)) input.setAttribute(k, v);
      document.body.appendChild(input);
      input.focus();
      typeInto(input, '//');
    }
    await tick(80);
    expect(types()).not.toContain('SEARCH');
    expect(host()).toBeNull();
  });

  it('stays dormant on a user-blocklisted host', async () => {
    await seed({ blocklist: [location.hostname] });
    startContentScript();
    const el = textarea();
    typeInto(el, '//');
    await waitFor(() => types().includes('GET_SETTINGS'));
    await tick(80);
    expect(types()).not.toContain('SEARCH');
    expect(host()).toBeNull();
  });

  it('honours an admin-forced blocklist from managed storage', async () => {
    await seed();
    await fake.managed.set({ forcedBlocklist: [location.hostname] });
    startContentScript();
    const el = textarea();
    typeInto(el, '//');
    await waitFor(() => types().includes('GET_SETTINGS'));
    await tick(80);
    expect(types()).not.toContain('SEARCH');
  });
});

describe('text expander', () => {
  it('expands "//shortcut␣" in place without opening the list', async () => {
    await seed();
    startContentScript();
    const el = textarea();
    typeInto(el, 'Say //hi ');
    await waitFor(() => el.value === 'Say Hello there!');
    expect(types()).toContain('GET_BY_SHORTCUT');
    await waitFor(() => types().includes('RECORD_USAGE'));
  });

  it('does not expand when the expander is off', async () => {
    await seed({ expanderEnabled: false });
    startContentScript();
    const el = textarea();
    typeInto(el, '//hi ');
    await tick(100);
    expect(el.value).toBe('//hi ');
    expect(types()).not.toContain('GET_BY_SHORTCUT');
  });
});

describe('variables', () => {
  it('shows a form, fills values, inserts and remembers them', async () => {
    await updateSettings({ focusIconMode: 'off' });
    await createPrompt({ title: 'Mail', body: 'Dear {{name}}, re {{topic=billing}}.' });
    fake.sent.length = 0;
    startContentScript();
    const el = textarea();
    typeInto(el, '//mail');
    await waitFor(() => items().length === 1);
    key('Tab');
    await waitFor(() => query('.pv-form').length === 1);

    const inputs = [...shadow().querySelectorAll<HTMLInputElement>('.pv-field-input')];
    expect(inputs).toHaveLength(2);
    expect(inputs[1]?.value).toBe('billing'); // default value prefilled
    inputs[0]!.value = 'Rahim';
    shadow().querySelector<HTMLFormElement>('.pv-form')!.requestSubmit();

    await waitFor(() => el.value === 'Dear Rahim, re billing.');
    await waitFor(() => types().includes('SAVE_VALUES'));
  });

  it('after the form, the trigger is still replaced even if the field was edited (no copy)', async () => {
    // The form path restores the caret to the end of the trigger before inserting, so the
    // "typed past the trigger" copy rule of the direct pick never applies here.
    await updateSettings({ focusIconMode: 'off' });
    await createPrompt({ title: 'Mail', body: 'Dear {{name}}.' });
    fake.sent.length = 0;
    startContentScript();
    const el = textarea();
    typeInto(el, 'Hi //mail');
    await waitFor(() => items().length === 1);
    key('Tab');
    await waitFor(() => query('.pv-form').length === 1);
    el.value = 'Hi //mail and more'; // edited while the form was open
    el.setSelectionRange(el.value.length, el.value.length);
    shadow().querySelector<HTMLInputElement>('.pv-field-input')!.value = 'Rahim';
    shadow().querySelector<HTMLFormElement>('.pv-form')!.requestSubmit();
    await waitFor(() => el.value === 'Hi Dear Rahim. and more');
    expect(clipboard.written).toEqual([]);
  });

  it('Cancel leaves the field untouched', async () => {
    await updateSettings({ focusIconMode: 'off' });
    await createPrompt({ title: 'Mail', body: 'Dear {{name}}' });
    startContentScript();
    const el = textarea();
    typeInto(el, '//mail');
    await waitFor(() => items().length === 1);
    key('Tab');
    await waitFor(() => query('.pv-form').length === 1);
    const cancel = [
      ...shadow().querySelectorAll<HTMLButtonElement>('.pv-form-actions button'),
    ].find((b) => b.type === 'button');
    cancel!.click();
    expect(el.value).toBe('//mail');
    expect(popupVisible()).toBe(false);
  });

  it('stops at the form with the clipboard masked even when {{clipboard}} is the only variable (PV-105)', async () => {
    await updateSettings({ focusIconMode: 'off' });
    await createPrompt({ title: 'Explain', body: 'Explain: {{clipboard}}' });
    startContentScript();
    const el = textarea();
    typeInto(el, '//explain');
    await waitFor(() => items().length === 1);
    key('Tab');
    await waitFor(() => query('.pv-form').length === 1);
    expect(el.value).toBe('//explain');
    expect(shadow().textContent).not.toContain('CLIPBOARD');
    shadow().querySelector<HTMLFormElement>('.pv-form')!.requestSubmit();
    await waitFor(() => el.value === 'Explain: CLIPBOARD');
  });

  it('says so when the clipboard is empty (PV-105)', async () => {
    await updateSettings({ focusIconMode: 'off' });
    await createPrompt({ title: 'Explain', body: 'Explain: {{clipboard}}' });
    clipboard.read = '';
    startContentScript();
    const el = textarea();
    typeInto(el, '//explain');
    await waitFor(() => items().length === 1);
    key('Tab');
    await waitFor(() => query('.pv-form-note').length === 1);
    expect(shadow().querySelector('.pv-form-note')!.textContent).toContain('empty');
  });

  it('copies filled text as is, even when a value contains {{cursor}} (PV-113)', async () => {
    await updateSettings({ focusIconMode: 'off' });
    await createPrompt({ title: 'Explain', body: 'Explain: {{clipboard}} ({{tone=calm}})' });
    clipboard.read = 'put {{cursor}} here';
    startContentScript();
    const el = textarea();
    typeInto(el, '//explain');
    await waitFor(() => items().length === 1);
    key('Tab');
    await waitFor(() => query('.pv-form').length === 1);
    el.remove(); // the page swapped its editor out while the form was open
    shadow().querySelector<HTMLFormElement>('.pv-form')!.requestSubmit();
    await waitFor(() => clipboard.written.length === 1);
    expect(clipboard.written).toEqual(['Explain: put {{cursor}} here (calm)']);
  });

  it('respects the managed "disable clipboard variable" policy', async () => {
    await updateSettings({ focusIconMode: 'off' });
    await createPrompt({ title: 'Explain', body: 'Explain: {{clipboard}}' });
    await fake.managed.set({ disableClipboardVariable: true });
    startContentScript();
    const el = textarea();
    typeInto(el, '//explain');
    await waitFor(() => items().length === 1);
    key('Tab');
    // A note explains why the clipboard is empty; the clipboard is never read.
    await waitFor(() => query('.pv-form-note').length === 1);
    expect(navigator.clipboard.readText).not.toHaveBeenCalled();
  });
});

describe('isolation from host-page key handlers (ChatGPT-style "type to focus")', () => {
  /** A page that, like many chat apps, redirects typing to its composer when "nothing" is focused. */
  function installTypeToFocus(composer: HTMLTextAreaElement): string[] {
    const seen: string[] = [];
    document.addEventListener(
      'keydown',
      (e) => {
        seen.push(e.key);
        const a = document.activeElement;
        const editable =
          a instanceof HTMLInputElement ||
          a instanceof HTMLTextAreaElement ||
          (a as HTMLElement | null)?.isContentEditable;
        if (!editable && e.key.length === 1) composer.focus();
      },
      { capture: true },
    );
    return seen;
  }

  async function openForm(): Promise<{ composer: HTMLTextAreaElement; input: HTMLInputElement }> {
    await updateSettings({ focusIconMode: 'off' });
    await createPrompt({ title: 'Mail', body: 'Dear {{name}}' });
    startContentScript();
    const composer = textarea();
    typeInto(composer, '//mail');
    await waitFor(() => items().length === 1);
    key('Tab');
    await waitFor(() => query('.pv-form').length === 1);
    const input = query('.pv-field-input')[0] as HTMLInputElement;
    return { composer, input };
  }

  it('keys typed into our form never reach page listeners, and focus stays in the form', async () => {
    const { composer, input } = await openForm();
    const seen = installTypeToFocus(composer);
    expect(host()!.shadowRoot!.activeElement).toBe(input);
    for (const k of ['K', 'a', 'r']) {
      input.dispatchEvent(
        new KeyboardEvent('keydown', { key: k, bubbles: true, composed: true, cancelable: true }),
      );
    }
    expect(seen).toEqual([]); // the page never saw the keystrokes
    expect(host()!.shadowRoot!.activeElement).toBe(input); // focus was not redirected
    expect(document.activeElement).toBe(host());
  });

  it('still runs our own key handling for intercepted keys (Enter inserts, Escape cancels)', async () => {
    const { composer, input } = await openForm();
    installTypeToFocus(composer);
    input.value = 'Rahim';
    input.dispatchEvent(
      new KeyboardEvent('keydown', {
        key: 'Enter',
        bubbles: true,
        composed: true,
        cancelable: true,
      }),
    );
    await waitFor(() => composer.value === 'Dear Rahim');
  });

  it('Escape in the form cancels through the guard', async () => {
    const { composer, input } = await openForm();
    input.dispatchEvent(
      new KeyboardEvent('keydown', {
        key: 'Escape',
        bubbles: true,
        composed: true,
        cancelable: true,
      }),
    );
    await waitFor(() => !popupVisible());
    expect(composer.value).toBe('//mail');
  });

  it('takes focus back when a page script steals it without a user click', async () => {
    const { composer, input } = await openForm();
    composer.focus(); // e.g. a timer or blur handler refocusing the chat box
    expect(host()!.shadowRoot!.activeElement).toBe(input);
  });

  it('lets the user click away to the page (an intentional focus change)', async () => {
    const { composer } = await openForm();
    composer.dispatchEvent(new Event('pointerdown', { bubbles: true, composed: true }));
    composer.focus();
    expect(document.activeElement).toBe(composer);
  });

  it('returns focus to the page field after inserting (no reclaim)', async () => {
    const { composer, input } = await openForm();
    input.value = 'Karim';
    shadow().querySelector<HTMLFormElement>('.pv-form')!.requestSubmit();
    await waitFor(() => composer.value === 'Dear Karim');
    expect(document.activeElement).toBe(composer);
  });

  it('ignores messages that do not come from this extension (PV-117)', async () => {
    await seed();
    startContentScript();
    const el = textarea();
    el.focus();
    el.setSelectionRange(0, 0);
    expect(await fake.sendToContent({ type: 'OPEN_BROWSE' }, { id: 'another-extension' })).toBe(
      undefined,
    );
    await tick(40);
    expect(query('.pv-browse-search')).toHaveLength(0);
  });

  it('browse search typing is isolated too and still filters', async () => {
    await seed();
    startContentScript();
    const composer = textarea();
    const seen = installTypeToFocus(composer);
    expect(await fake.sendToContent({ type: 'OPEN_BROWSE' })).toEqual({ ok: true });
    await waitFor(() => query('.pv-results .pv-item').length === 2);
    const search = query('.pv-browse-search')[0] as HTMLInputElement;
    expect(host()!.shadowRoot!.activeElement).toBe(search);
    search.value = 'greet';
    search.dispatchEvent(new KeyboardEvent('keydown', { key: 't', bubbles: true, composed: true }));
    search.dispatchEvent(new InputEvent('input', { bubbles: true, composed: true }));
    await waitFor(() => query('.pv-results .pv-item:not(.pv-action)').length === 1);
    expect(seen).toEqual([]);
    expect(host()!.shadowRoot!.activeElement).toBe(search);
  });
});

describe('browse and the form are not closed by the typed-trigger path', () => {
  it('a page script writing into the field does not close browse', async () => {
    await seed();
    startContentScript();
    const el = textarea();
    el.focus();
    expect(await fake.sendToContent({ type: 'OPEN_BROWSE' })).toEqual({ ok: true });
    await waitFor(() => query('.pv-results .pv-item').length === 2);
    // e.g. a draft-restore script on the host page; no trigger in the text
    el.value = 'restored draft';
    el.dispatchEvent(new InputEvent('input', { bubbles: true, composed: true }));
    await tick(120);
    expect(host()?.getAttribute('data-pv-mode')).toBe('browse');
  });
});

describe('focus icon', () => {
  async function focusField(settings: Partial<Settings>): Promise<HTMLTextAreaElement> {
    await seed(settings);
    startContentScript();
    const el = textarea();
    el.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
    await waitFor(() => types().includes('GET_SETTINGS'));
    await tick(20);
    return el;
  }

  it('mode "all": shows on a qualifying field, not on a small one', async () => {
    await focusField({ focusIconMode: 'all' });
    await waitFor(() => iconVisible());
    const small = textarea(50, 18);
    small.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
    await waitFor(() => !iconVisible());
  });

  it('mode "allowlist": shows only for listed hosts', async () => {
    await focusField({ focusIconMode: 'allowlist', focusIconAllowlist: ['chat.example.com'] });
    expect(iconVisible()).toBe(false);
    resetContentStateForTests();
    fake = installFakeChrome();
    await focusField({ focusIconMode: 'allowlist', focusIconAllowlist: [location.hostname] });
    await waitFor(() => iconVisible());
  });

  it('mode "off": never shows', async () => {
    await focusField({ focusIconMode: 'off' });
    expect(iconVisible()).toBe(false);
    expect(host()).toBeNull();
  });

  it('opens browse on click and comes back after Escape', async () => {
    const el = await focusField({ focusIconMode: 'all' });
    await waitFor(() => iconVisible());
    shadow().querySelector<HTMLButtonElement>('.pv-icon')!.click();
    await waitFor(() => query('.pv-browse-search').length === 1);
    await waitFor(() => query('.pv-results .pv-item').length === 2);
    expect(iconVisible()).toBe(false);

    const search = shadow().querySelector<HTMLInputElement>('.pv-browse-search')!;
    search.focus();
    search.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }),
    );
    await waitFor(() => !popupVisible());
    el.focus();
    await waitFor(() => iconVisible());
  });
});

describe('messages from the popup / side panel / commands', () => {
  function selectParagraph(text: string): void {
    const para = document.createElement('p');
    para.textContent = text;
    document.body.appendChild(para);
    const range = document.createRange();
    range.selectNodeContents(para);
    const sel = getSelection()!;
    sel.removeAllRanges();
    sel.addRange(range);
  }

  it('GET_SELECTION answers with the selected text when the page has focus (shortcut)', async () => {
    startContentScript();
    selectParagraph('বাংলা and English');
    vi.spyOn(document, 'hasFocus').mockReturnValue(true);
    expect(await fake.sendToContent({ type: 'GET_SELECTION' })).toEqual({
      ok: true,
      selection: 'বাংলা and English',
    });
  });

  it('GET_SELECTION still answers when the toolbar popup has taken focus from the page', async () => {
    startContentScript();
    selectParagraph('Selected before clicking the toolbar icon');
    // The popup is its own window: the page's document reports no focus while it is open.
    vi.spyOn(document, 'hasFocus').mockReturnValue(false);
    expect(await fake.sendToContent({ type: 'GET_SELECTION' })).toEqual({
      ok: true,
      selection: 'Selected before clicking the toolbar icon',
    });
  });

  it('INSERT_PROMPT inserts into the focused field', async () => {
    await seed();
    startContentScript();
    const el = textarea();
    typeInto(el, 'Start: ');
    const { prompt } = await createPrompt({ title: 'Sig', body: 'Regards' });
    const res = await fake.sendToContent({ type: 'INSERT_PROMPT', id: prompt.id });
    expect(res).toEqual({ ok: true });
    await waitFor(() => el.value === 'Start: Regards');
  });

  it('{{@Selection}} in any letter case uses the selected text (PV-111)', async () => {
    await seed();
    startContentScript();
    const el = textarea();
    typeInto(el, 'fix this');
    el.setSelectionRange(4, 8);
    const { prompt } = await createPrompt({ title: 'Quote', body: '[{{@Selection}}]' });
    expect(await fake.sendToContent({ type: 'INSERT_PROMPT', id: prompt.id })).toEqual({
      ok: true,
    });
    await new Promise((r) => setTimeout(r, 200));
    expect(el.value).toContain('[this]');
  });

  it('never reads selected text from a one-time-code field (PV-112)', async () => {
    const { currentSelectionText } = await import('../src/content/surface');
    const otp = document.createElement('input');
    otp.name = 'otpInput';
    otp.value = '123456';
    document.body.append(otp);
    otp.focus();
    otp.setSelectionRange(0, 6);
    expect(currentSelectionText()).toBe('');
    otp.remove();
  });

  it('INSERT_PROMPT reports no-field when nothing editable is focused', async () => {
    await seed();
    startContentScript();
    (document.activeElement as HTMLElement | null)?.blur();
    const { prompt } = await createPrompt({ title: 'Sig', body: 'Regards' });
    expect(await fake.sendToContent({ type: 'INSERT_PROMPT', id: prompt.id })).toEqual({
      ok: false,
      reason: 'no-field',
    });
  });

  it('OPEN_BROWSE without a focused field opens browse in copy mode', async () => {
    await seed();
    startContentScript();
    (document.activeElement as HTMLElement | null)?.blur();
    expect(await fake.sendToContent({ type: 'OPEN_BROWSE' })).toEqual({ ok: true });
    await waitFor(() => query('.pv-results .pv-item').length === 2);
    shadow().querySelector<HTMLElement>('.pv-results .pv-item')!.click();
    await waitFor(() => clipboard.written.length === 1);
    expect(['Hello there!', 'Summarize this text.']).toContain(clipboard.written[0]);
    await waitFor(() => types().includes('RECORD_USAGE'));
  });

  it('OPEN_BROWSE is refused on a blocked host', async () => {
    await seed({ blocklist: [location.hostname] });
    startContentScript();
    expect(await fake.sendToContent({ type: 'OPEN_BROWSE' })).toEqual({
      ok: false,
      reason: 'blocked',
    });
  });

  it('re-reads settings after the vault meta changes', async () => {
    await seed();
    startContentScript();
    const el = textarea();
    typeInto(el, 'a');
    await waitFor(() => types().filter((t) => t === 'GET_SETTINGS').length === 1);
    await fake.sync.set({ [STORAGE_KEYS.meta]: { bumped: Date.now() } });
    typeInto(el, 'ab');
    await waitFor(() => types().filter((t) => t === 'GET_SETTINGS').length === 2);
  });
});
