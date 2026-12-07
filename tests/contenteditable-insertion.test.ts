import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { pickStrategy } from '../src/content/insertion';
import {
  dispatchBeforeInput,
  insertedWhole,
  insertIntoContentEditable,
  manualInsertRange,
} from '../src/content/insertion/contentEditable';

afterEach(() => {
  document.body.innerHTML = '';
});

function ce(text: string): HTMLElement {
  const host = document.createElement('div');
  host.setAttribute('contenteditable', 'true');
  host.textContent = text;
  document.body.appendChild(host);
  return host;
}

function caretAtEnd(host: HTMLElement): Range {
  const node = host.firstChild ?? host;
  const range = document.createRange();
  const offset =
    node.nodeType === Node.TEXT_NODE ? (node.nodeValue?.length ?? 0) : node.childNodes.length;
  range.setStart(node, offset);
  range.collapse(true);
  return range;
}

describe('strategy routing', () => {
  it('routes a contenteditable host to the contenteditable strategy', () => {
    expect(pickStrategy(ce('hi'))?.name).toBe('contenteditable');
  });

  it('routes contenteditable="false" to no strategy (unsupported)', () => {
    const el = document.createElement('div');
    el.setAttribute('contenteditable', 'false');
    document.body.appendChild(el);
    expect(pickStrategy(el)).toBeNull();
  });

  it('routes known unsupported editors (Monaco) to no strategy', () => {
    const el = ce('code');
    el.classList.add('monaco-editor');
    expect(pickStrategy(el)).toBeNull();
  });

  it('leaves input/textarea routing unchanged', () => {
    const input = document.createElement('input');
    input.type = 'text';
    const textarea = document.createElement('textarea');
    document.body.append(input, textarea);
    expect(pickStrategy(input)?.name).toBe('input');
    expect(pickStrategy(textarea)?.name).toBe('textarea');
  });
});

describe('dispatchBeforeInput', () => {
  it('dispatches a cancelable insertText beforeinput and reports cancellation', () => {
    const host = ce('hi');
    let captured: InputEvent | undefined;
    host.addEventListener('beforeinput', (e) => {
      captured = e as InputEvent;
    });
    expect(dispatchBeforeInput(host, 'Z')).toBe(true);
    expect(captured?.inputType).toBe('insertText');
    expect(captured?.data).toBe('Z');
    expect(captured?.cancelable).toBe(true);

    host.addEventListener('beforeinput', (e) => e.preventDefault());
    expect(dispatchBeforeInput(host, 'Z')).toBe(false);
  });
});

describe('insertIntoContentEditable tiers', () => {
  it('Tier 1: a canceled beforeinput stops escalation and does not mutate the DOM', () => {
    const host = ce('hi');
    let inputFired = false;
    host.addEventListener('beforeinput', (e) => e.preventDefault());
    host.addEventListener('input', () => {
      inputFired = true;
    });

    const result = insertIntoContentEditable(host, caretAtEnd(host), 'X');
    expect(result).toMatchObject({
      ok: true,
      tier: 1,
      verified: false,
      frameworkCanceledNoChange: true,
    });
    expect(result.ok && result.signatureBefore).toBeTruthy(); // enables the deferred re-check
    expect(host.textContent).toBe('hi'); // no mutation
    expect(inputFired).toBe(false); // no input event
  });

  it('Tier 1: canceled + a synchronous change reports verified:true', () => {
    const host = ce('hi');
    host.addEventListener('beforeinput', (e) => {
      e.preventDefault();
      host.textContent = 'hiX'; // simulate a framework applying the insert synchronously
    });
    const result = insertIntoContentEditable(host, caretAtEnd(host), 'X');
    expect(result).toEqual({ ok: true, tier: 1, verified: true });
  });

  it('Tier 3: uncanceled beforeinput falls through to a manual insert (jsdom has no execCommand)', () => {
    const host = ce('hi');
    let inputType: string | undefined;
    host.addEventListener('input', (e) => {
      inputType = (e as InputEvent).inputType;
    });

    const result = insertIntoContentEditable(host, caretAtEnd(host), 'X');
    expect(result).toEqual({ ok: true, tier: 3, verified: false });
    expect(host.textContent).toBe('hiX');
    expect(inputType).toBe('insertText');
  });

  it('never inserts again after an editor changed the content on a beforeinput it did not cancel', () => {
    // A second copy came from the next tier before (same class as the paste duplicate).
    const host = ce('hi');
    host.addEventListener('beforeinput', (e) => {
      host.textContent = `hi${(e as InputEvent).data ?? ''}`; // inserts, does not cancel
    });
    let inputs = 0;
    host.addEventListener('input', () => inputs++);

    const result = insertIntoContentEditable(host, caretAtEnd(host), 'X');
    expect(result).toMatchObject({ ok: true, tier: 1, editorApplied: true, signatureBefore: 'hi' });
    expect(host.textContent).toBe('hiX');
    expect(inputs).toBe(0); // neither execCommand nor the manual tier ran
  });
});

describe('insertedWhole', () => {
  it('confirms a whole prompt, ignoring spacing and invisible characters editors add', () => {
    const host = ce('Hi\u00a0Line one\u200b\n\nLine two');
    expect(insertedWhole(host, 'Hi', 'Line one\nLine two')).toBe(true);
  });

  it('reports a partial insert and a prompt that was already on the page', () => {
    const host = ce('Hi Line one');
    expect(insertedWhole(host, 'Hi', 'Line one\nLine two')).toBe(false);
    const again = ce('Line one Line one');
    expect(insertedWhole(again, 'Line one', 'Line one')).toBe(true); // one more copy
    expect(insertedWhole(again, 'Line one Line one', 'Line one')).toBe(false); // none added
  });
});

describe('manualInsertRange', () => {
  it('inserts a plain text node and dispatches an insertText input event', () => {
    const host = ce('ab');
    let data: string | undefined;
    host.addEventListener('input', (e) => {
      data = (e as InputEvent).data ?? undefined;
    });
    expect(manualInsertRange(host, caretAtEnd(host), 'CD')).toBe(true);
    expect(host.textContent).toBe('abCD');
    expect(data).toBe('CD');
  });
});

// Draft.js drops the first block's text when a multi-line execCommand('insertText') splits the
// DOM behind its model (reproduced on draftjs.org with the release package). Multi-line text
// for a Draft editor goes through a plain-text paste, which Draft handles itself.
describe('Draft.js multi-line insertion', () => {
  class FakeDataTransfer {
    private readonly data = new Map<string, string>();
    setData(type: string, value: string): void {
      this.data.set(type, value);
    }
    getData(type: string): string {
      return this.data.get(type) ?? '';
    }
  }
  class FakeClipboardEvent extends Event {
    readonly clipboardData: FakeDataTransfer | null;
    constructor(type: string, init: EventInit & { clipboardData?: FakeDataTransfer } = {}) {
      super(type, init);
      this.clipboardData = init.clipboardData ?? null;
    }
  }
  const win = window as unknown as Record<string, unknown>;
  const saved = { ce: win.ClipboardEvent, dt: win.DataTransfer };
  beforeEach(() => {
    win.ClipboardEvent = FakeClipboardEvent;
    win.DataTransfer = FakeDataTransfer;
  });
  afterEach(() => {
    win.ClipboardEvent = saved.ce;
    win.DataTransfer = saved.dt;
  });

  function draft(text: string): HTMLElement {
    const root = document.createElement('div');
    root.className = 'DraftEditor-root';
    const host = ce(text);
    host.className = 'notranslate public-DraftEditor-content';
    root.appendChild(host);
    document.body.appendChild(root);
    return host;
  }
  function track(host: HTMLElement): { paste: number; beforeinput: number; input: number } {
    const seen = { paste: 0, beforeinput: 0, input: 0 };
    for (const type of ['paste', 'beforeinput', 'input'] as const)
      host.addEventListener(type, () => {
        seen[type]++;
      });
    return seen;
  }

  it('hands multi-line text to Draft as a paste and runs no other tier', () => {
    const host = draft('Existing words. //multi');
    const seen = track(host);
    const order: string[] = [];
    const onSelChange = (): void => {
      order.push('selectionchange');
    };
    document.addEventListener('selectionchange', onSelChange);
    host.addEventListener('paste', () => order.push('paste'));
    host.addEventListener('paste', (e) => {
      e.preventDefault();
      const pasted = (e as FakeClipboardEvent).clipboardData?.getData('text/plain') ?? '';
      host.textContent = `Existing words. ${pasted}`; // Draft replaces the selection
    });
    const range = document.createRange();
    range.setStart(host.firstChild!, 16);
    range.setEnd(host.firstChild!, 23);

    const result = insertIntoContentEditable(host, range, 'First line\nSecond line\n');
    expect(result).toMatchObject({ ok: true, tier: 1, verified: true, editorApplied: true });
    expect(host.textContent).toBe('Existing words. First line\nSecond line\n');
    expect(seen).toEqual({ paste: 1, beforeinput: 0, input: 0 });
    // Draft must learn the new selection (the typed trigger) before the paste arrives.
    expect(order).toEqual(['selectionchange', 'paste']);
    document.removeEventListener('selectionchange', onSelChange);
  });

  it('inserts nothing else when Draft sees the paste but does not take it', () => {
    // It may still insert it later; a second path could add a second copy. The controller
    // decides from the content once the editor settles (clipboard if nothing arrives).
    const host = draft('hi');
    const seen = track(host);
    const result = insertIntoContentEditable(host, caretAtEnd(host), 'a\nb');
    expect(result).toMatchObject({
      ok: true,
      frameworkCanceledNoChange: true,
      editorApplied: true,
    });
    expect(host.textContent).toBe('hi');
    expect(seen).toEqual({ paste: 1, beforeinput: 0, input: 0 });
  });

  it('uses the normal chain when no paste can be made at all', () => {
    const win = window as unknown as Record<string, unknown>;
    win.ClipboardEvent = undefined;
    const host = draft('hi');
    const seen = track(host);
    const result = insertIntoContentEditable(host, caretAtEnd(host), 'a\nb');
    expect(result).toEqual({ ok: true, tier: 3, verified: false });
    expect(host.textContent).toBe('hia\nb');
    expect(seen).toEqual({ paste: 0, beforeinput: 1, input: 1 });
  });

  it('never inserts twice when an editor inserts the paste a frame later without canceling', () => {
    // Local fixture: the chain inserted at once, then the editor's late insert added a copy.
    const root = ce('hi');
    root.setAttribute('data-lexical-editor', 'true');
    const seen = track(root);
    let late: (() => void) | null = null;
    root.addEventListener('paste', (e) => {
      const pasted = (e as FakeClipboardEvent).clipboardData?.getData('text/plain') ?? '';
      late = () => (root.textContent += pasted);
    });
    insertIntoContentEditable(root, caretAtEnd(root), 'a\nb');
    expect(root.textContent).toBe('hi'); // nothing inserted by us
    late!();
    expect(root.textContent).toBe('hia\nb'); // the editor's own copy is the only one
    expect(seen).toEqual({ paste: 1, beforeinput: 0, input: 0 });
  });

  it('hands multi-line text to Lexical as a paste too', () => {
    // Lexical lost the text before the caret and the first line in the middle of a paragraph
    // (playground.lexical.dev, reproduced without the extension).
    const root = ce('AAA BBB');
    root.setAttribute('data-lexical-editor', 'true');
    const seen = track(root);
    root.addEventListener('paste', (e) => {
      e.preventDefault();
      const pasted = (e as FakeClipboardEvent).clipboardData?.getData('text/plain') ?? '';
      root.textContent = `AAA${pasted} BBB`;
    });
    const range = document.createRange();
    range.setStart(root.firstChild!, 3);
    range.collapse(true);

    const result = insertIntoContentEditable(root, range, 'Line one\nLine two');
    expect(result).toMatchObject({ ok: true, tier: 1, verified: true, editorApplied: true });
    expect(root.textContent).toBe('AAALine one\nLine two BBB');
    expect(seen).toEqual({ paste: 1, beforeinput: 0, input: 0 });
  });

  it('hands one-line and multi-line text to CKEditor 5 as a paste', () => {
    // CKEditor 5 inserted at its own stale selection: the typed trigger stayed, and a selected
    // word was replaced after browsing (ckeditor.com demo, reproduced without the extension).
    for (const text of ['one line', 'Line one\nLine two']) {
      const root = ce('AAA //q BBB');
      root.className = 'ck ck-content ck-editor__editable';
      const seen = track(root);
      root.addEventListener('paste', (e) => {
        e.preventDefault();
        const pasted = (e as FakeClipboardEvent).clipboardData?.getData('text/plain') ?? '';
        root.textContent = `AAA ${pasted} BBB`;
      });
      const range = document.createRange();
      range.setStart(root.firstChild!, 4);
      range.setEnd(root.firstChild!, 7);

      const result = insertIntoContentEditable(root, range, text);
      expect(result).toMatchObject({ ok: true, tier: 1, verified: true, editorApplied: true });
      expect(root.textContent).toBe(`AAA ${text} BBB`);
      expect(seen).toEqual({ paste: 1, beforeinput: 0, input: 0 });
    }
  });

  it('inserts nothing else when CKEditor 5 sees the paste but does not take it', () => {
    const root = ce('hi');
    root.className = 'ck ck-content ck-editor__editable';
    const seen = track(root);
    const result = insertIntoContentEditable(root, caretAtEnd(root), ' there');
    expect(result).toMatchObject({
      ok: true,
      frameworkCanceledNoChange: true,
      editorApplied: true,
    });
    expect(seen).toEqual({ paste: 1, beforeinput: 0, input: 0 });
    expect(root.textContent).toBe('hi');
  });

  it('never inserts a second copy when an editor inserts the paste without canceling it', () => {
    // Local fixture: the prompt landed twice (paste, then the normal chain).
    const root = ce('AAA //q BBB');
    root.setAttribute('data-lexical-editor', 'true');
    const seen = track(root);
    root.addEventListener('paste', (e) => {
      const pasted = (e as FakeClipboardEvent).clipboardData?.getData('text/plain') ?? '';
      root.textContent = `AAA ${pasted} BBB`; // inserted, not canceled
    });
    const range = document.createRange();
    range.setStart(root.firstChild!, 4);
    range.setEnd(root.firstChild!, 7);

    const result = insertIntoContentEditable(root, range, 'Line one\nLine two');
    expect(result).toMatchObject({ ok: true, tier: 1, editorApplied: true });
    expect(root.textContent).toBe('AAA Line one\nLine two BBB');
    expect(seen).toEqual({ paste: 1, beforeinput: 0, input: 0 });
  });

  it('reports a canceled paste with no change for the deferred check, inserting nothing', () => {
    const root = ce('AAA //q BBB');
    root.className = 'ck ck-content ck-editor__editable';
    const seen = track(root);
    root.addEventListener('paste', (e) => e.preventDefault()); // accepted, nothing inserted
    const range = document.createRange();
    range.setStart(root.firstChild!, 4);
    range.setEnd(root.firstChild!, 7);

    const result = insertIntoContentEditable(root, range, 'বাংলা ক্ষ 🙂');
    expect(result).toMatchObject({
      ok: true,
      frameworkCanceledNoChange: true,
      editorApplied: true,
      signatureBefore: 'AAA //q BBB',
    });
    expect(root.textContent).toBe('AAA //q BBB');
    expect(seen).toEqual({ paste: 1, beforeinput: 0, input: 0 });
  });

  it('keeps single-line text and other editors on the normal chain', () => {
    const draftHost = draft('hi');
    const draftSeen = track(draftHost);
    insertIntoContentEditable(draftHost, caretAtEnd(draftHost), 'one line');
    expect(draftSeen.paste).toBe(0);

    const plain = ce('hi');
    const plainSeen = track(plain);
    insertIntoContentEditable(plain, caretAtEnd(plain), 'a\nb');
    expect(plainSeen.paste).toBe(0);
    expect(plain.textContent).toBe('hia\nb');
  });
});
