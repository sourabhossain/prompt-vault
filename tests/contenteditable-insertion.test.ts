import { afterEach, describe, expect, it } from 'vitest';
import { pickStrategy } from '../src/content/insertion';
import {
  dispatchBeforeInput,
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
