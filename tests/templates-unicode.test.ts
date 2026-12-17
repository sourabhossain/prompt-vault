import { afterEach, describe, expect, it, vi } from 'vitest';
import { rangeForConsumed } from '../src/content/insertion/contentEditable';
import { replaceBeforeCaret } from '../src/content/insertion/textField';
import { buildVariableForm } from '../src/content/ui/variableForm';
import { extractTextBeforeCaret } from '../src/content/trigger/contentEditable';
import {
  fillVariables,
  formatDateTime,
  parseToken,
  parseVariables,
  tokenizeTemplate,
} from '../src/shared/variables';

// Template engine v2 (typed fields, built-ins), Unicode-exact replacement of the trigger text
// (Bangla conjuncts, emoji ZWJ sequences) and the fill-in form's v2 controls.

afterEach(() => {
  document.body.innerHTML = '';
  vi.restoreAllMocks();
});

describe('template v2 grammar', () => {
  it('parses defaults, long fields and choices', () => {
    expect(parseToken('name=Rahim')).toEqual({
      kind: 'field',
      field: { name: 'name', kind: 'text', default: 'Rahim', options: [] },
    });
    expect(parseToken('notes:long')).toMatchObject({ field: { kind: 'long' } });
    expect(parseToken('tone:formal|casual|friendly=casual')).toMatchObject({
      field: { kind: 'choice', default: 'casual', options: ['formal', 'casual', 'friendly'] },
    });
    // An unknown default falls back to the first option.
    expect(parseToken('tone:a|b=zzz')).toMatchObject({ field: { default: 'a' } });
  });

  it('accepts Bangla names and leaves non-tokens verbatim', () => {
    expect(parseVariables('প্রিয় {{নাম}}, {{10:30}} {{ }}').names).toEqual(['নাম']);
    expect(fillVariables('at {{10:30}} sharp').text).toBe('at {{10:30}} sharp');
    expect(parseToken('@weather')).toBeNull();
    expect(parseToken('x:single')).toBeNull(); // a one-option "choice" is not valid
  });

  it('uses defaults when a value is missing and the first occurrence defines a field', () => {
    const body = 'Hi {{name=friend}}, tone {{tone:a|b}}; again {{name}}';
    expect(parseVariables(body).fields.map((f) => f.name)).toEqual(['name', 'tone']);
    expect(fillVariables(body).text).toBe('Hi friend, tone a; again friend');
    expect(fillVariables(body, { values: { name: 'Karim', tone: 'b' } }).text).toBe(
      'Hi Karim, tone b; again Karim',
    );
  });

  it('{{@url}} leaves out the query and fragment; {{@url:full}} keeps them (PV-126)', () => {
    const ctx = { url: 'https://example.com/reset?token=[PLACEHOLDER]#step' };
    expect(fillVariables('{{@url}}', { context: ctx }).text).toBe('https://example.com/reset');
    expect(fillVariables('{{@url:full}}', { context: ctx }).text).toBe(ctx.url);
  });

  it('resolves built-ins from the page context and formats dates predictably', () => {
    const now = new Date(2026, 11, 6, 9, 5, 7);
    const ctx = { now, url: 'https://example.com/a', title: 'Page', locale: 'en-US' };
    expect(fillVariables('{{@url}} | {{@title}}', { context: ctx }).text).toBe(
      'https://example.com/a | Page',
    );
    expect(fillVariables('{{@date:YYYY-MM-DD}} {{@time:HH:mm:ss}}', { context: ctx }).text).toBe(
      '2026-12-06 09:05:07',
    );
    expect(formatDateTime(now, 'D MMM [at] h A', 'en-US')).toBe('6 Dec at 9 AM');
    expect(formatDateTime(now, 'MMMM', 'bn')).toBe(
      new Intl.DateTimeFormat('bn', { month: 'long' }).format(now),
    );
  });

  it('tokenizes for editor highlighting without losing any text', () => {
    const body = 'A {{x}} {{@date}} {{cursor}} {{10:30}}';
    const segs = tokenizeTemplate(body);
    expect(segs.map((s) => s.text).join('')).toBe(body);
    expect(segs.filter((s) => s.type !== 'text').map((s) => s.type)).toEqual([
      'field',
      'builtin',
      'special',
    ]);
  });
});

describe('Unicode-exact trigger replacement (contenteditable)', () => {
  function ceWith(...parts: string[]): { host: HTMLElement; caret: Range } {
    const host = document.createElement('div');
    host.setAttribute('contenteditable', 'true');
    for (const part of parts) {
      const span = document.createElement('span');
      span.textContent = part;
      host.appendChild(span);
    }
    document.body.appendChild(host);
    const last = host.lastChild!.firstChild as Text;
    const caret = document.createRange();
    caret.setStart(last, last.length);
    caret.collapse(true);
    return { host, caret };
  }

  const cases: Array<[string, string[], string]> = [
    ['Bangla conjuncts + vowel signs', ['আমি ', '//ক্ষমা'], '//ক্ষমা'],
    ['emoji ZWJ family', ['hi ', '//👨‍👩‍👧'], '//👨‍👩‍👧'],
    ['flag + skin tone', ['x ', '//🇧🇩👍🏽'], '//🇧🇩👍🏽'],
    ['trigger split across nodes', ['say /', '/সা', 'হায্য'], '//সাহায্য'],
  ];

  for (const [name, parts, consumed] of cases) {
    it(`selects exactly the consumed text: ${name}`, () => {
      const { host, caret } = ceWith(...parts);
      const range = rangeForConsumed(host, caret, consumed);
      expect(range?.toString()).toBe(consumed);
    });
  }

  it('returns null (never deletes the wrong text) when the DOM no longer matches', () => {
    const { host, caret } = ceWith('hello //abc');
    expect(rangeForConsumed(host, caret, '//xyz')).toBeNull();
    expect(rangeForConsumed(host, caret, 'way too long to be here //abc')).toBeNull();
  });

  it('treats a non-breaking space like a space (editors insert U+00A0)', () => {
    const { host, caret } = ceWith('a //b c');
    expect(rangeForConsumed(host, caret, '//b c')?.toString()).toBe('//b c');
  });

  it('property: for random multi-node text, the consumed suffix is always recovered', () => {
    const alphabet = ['a', 'ক', 'ি', '্', 'ষ', '👍', '🏽', ' ', '/', 'é', '‍'];
    let seed = 7;
    const rand = (n: number): number => {
      seed = (seed * 1103515245 + 12345) & 0x7fffffff;
      return seed % n;
    };
    for (let run = 0; run < 60; run++) {
      const parts = Array.from({ length: 1 + rand(4) }, () =>
        Array.from({ length: 1 + rand(6) }, () => alphabet[rand(alphabet.length)]).join(''),
      );
      const { host, caret } = ceWith(...parts);
      const full = extractTextBeforeCaret(host, caret.startContainer, caret.startOffset);
      expect(full).toBe(parts.join(''));
      const take = 1 + rand(full.length);
      const consumed = full.slice(full.length - take);
      expect(rangeForConsumed(host, caret, consumed)?.toString(), JSON.stringify(parts)).toBe(
        consumed,
      );
      host.remove();
    }
  });
});

describe('text field replacement', () => {
  it('prefers execCommand("insertText") so the edit lands on the undo stack', () => {
    const el = document.createElement('textarea');
    document.body.appendChild(el);
    el.value = 'Hi //greet';
    el.setSelectionRange(el.value.length, el.value.length);
    const exec = vi.fn((_cmd: string, _ui: boolean, text: string) => {
      const s = el.selectionStart!;
      el.value = el.value.slice(0, s) + text + el.value.slice(el.selectionEnd!);
      return true;
    });
    (document as unknown as { execCommand: typeof exec }).execCommand = exec;
    const inputs: Event[] = [];
    el.addEventListener('input', (e) => inputs.push(e));
    replaceBeforeCaret(el, 7, 'Hello');
    expect(exec).toHaveBeenCalledWith('insertText', false, 'Hello');
    expect(el.value).toBe('Hi Hello');
    expect(inputs).toHaveLength(0); // the native pipeline fires its own events; no duplicate
    delete (document as unknown as { execCommand?: unknown }).execCommand;
  });

  it('falls back to the native setter + input event when execCommand does nothing', () => {
    const el = document.createElement('input');
    document.body.appendChild(el);
    el.value = 'x //হ্যালো';
    el.setSelectionRange(el.value.length, el.value.length);
    (document as unknown as { execCommand: () => boolean }).execCommand = () => false;
    const inputs: InputEvent[] = [];
    el.addEventListener('input', (e) => inputs.push(e as InputEvent));
    replaceBeforeCaret(el, '//হ্যালো'.length, 'নমস্কার');
    expect(el.value).toBe('x নমস্কার');
    expect(el.selectionStart).toBe(el.value.length);
    expect(inputs).toHaveLength(1);
    delete (document as unknown as { execCommand?: unknown }).execCommand;
  });
});

describe('variable form v2', () => {
  function form(
    fields: Parameters<typeof buildVariableForm>[1],
    extra: Partial<Parameters<typeof buildVariableForm>[2]> = {},
  ) {
    const onSubmit = vi.fn();
    const onCancel = vi.fn();
    const f = buildVariableForm(document, fields, { onSubmit, onCancel, ...extra });
    document.body.appendChild(f.element);
    return { f, onSubmit, onCancel };
  }

  it('renders the right control per field kind with defaults and remembered values', () => {
    const { f } = form(
      [
        { name: 'name', kind: 'text', default: 'friend', options: [] },
        { name: 'notes', kind: 'long', default: '', options: [] },
        { name: 'tone', kind: 'choice', default: 'b', options: ['a', 'b'] },
      ],
      { initialValues: { name: 'Remembered' } },
    );
    expect(f.element.querySelector('input')!.value).toBe('Remembered');
    expect(f.element.querySelector('textarea')).toBeTruthy();
    expect(f.element.querySelector('select')!.value).toBe('b');
  });

  it('Enter in a textarea adds a newline; Ctrl/Cmd+Enter submits', () => {
    const { f, onSubmit } = form([{ name: 'notes', kind: 'long', default: '', options: [] }]);
    const area = f.element.querySelector('textarea')!;
    area.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }),
    );
    expect(onSubmit).not.toHaveBeenCalled();
    area.dispatchEvent(
      new KeyboardEvent('keydown', {
        key: 'Enter',
        ctrlKey: true,
        bubbles: true,
        cancelable: true,
      }),
    );
    expect(onSubmit).toHaveBeenCalledTimes(1);
  });

  it('Enter on the Cancel button cancels instead of inserting', () => {
    const { f, onSubmit } = form(['name']);
    const cancel = [...f.element.querySelectorAll('button')].find((b) => b.type === 'button')!;
    const ev = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true });
    cancel.dispatchEvent(ev);
    expect(ev.defaultPrevented).toBe(false); // left to the button's native activation
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('ignores Enter while an IME is composing', () => {
    const { f, onSubmit } = form(['name']);
    const input = f.element.querySelector('input')!;
    const ev = { key: 'Enter', isComposing: true, bubbles: true, cancelable: true };
    input.dispatchEvent(new KeyboardEvent('keydown', ev));
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('masks the clipboard preview until the user reveals it', () => {
    const { f } = form([], { clipboardPreview: 'otp-[PLACEHOLDER]' });
    const value = f.element.querySelector('.pv-clip-value')!;
    expect(value.textContent).not.toContain('[PLACEHOLDER]');
    const toggle = f.element.querySelector<HTMLButtonElement>('.pv-link')!;
    toggle.click();
    expect(value.textContent).toBe('otp-[PLACEHOLDER]');
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    toggle.click();
    expect(value.textContent).not.toContain('[PLACEHOLDER]');
  });
});
