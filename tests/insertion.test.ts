import { afterEach, describe, expect, it } from 'vitest';
import { insertText, pickStrategy } from '../src/content/insertion';

afterEach(() => {
  document.body.innerHTML = '';
});

describe('insertText', () => {
  it('inserts into a textarea, replacing the trigger + query', () => {
    const el = document.createElement('textarea');
    el.value = 'say //gr';
    document.body.appendChild(el);
    el.setSelectionRange(8, 8); // caret at end; "//gr" is 4 chars

    let capturedInputType: string | undefined;
    el.addEventListener('input', (e) => {
      capturedInputType = (e as InputEvent).inputType;
    });

    const result = insertText(el, 4, 'Hello');
    expect(result).toEqual({ ok: true });
    expect(el.value).toBe('say Hello');
    expect(el.selectionStart).toBe('say Hello'.length);
    expect(capturedInputType).toBe('insertText');
  });

  it('inserts with removeBefore 0 (browse mode) without removing surrounding text', () => {
    const el = document.createElement('textarea');
    el.value = 'hi ';
    document.body.appendChild(el);
    el.setSelectionRange(3, 3);
    const result = insertText(el, 0, 'there');
    expect(result).toEqual({ ok: true });
    expect(el.value).toBe('hi there');
  });

  it('inserts into a text input', () => {
    const el = document.createElement('input');
    el.type = 'text';
    el.value = '//e';
    document.body.appendChild(el);
    el.setSelectionRange(3, 3);

    const result = insertText(el, 3, 'expanded');
    expect(result).toEqual({ ok: true });
    expect(el.value).toBe('expanded');
  });

  it('returns unsupported for a non-editable element', () => {
    const div = document.createElement('div');
    document.body.appendChild(div);
    expect(insertText(div, 0, 'x')).toEqual({ ok: false, reason: 'unsupported' });
    expect(pickStrategy(div)).toBeNull();
  });

  it('returns detached for a disconnected field (never throws)', () => {
    const el = document.createElement('textarea');
    expect(insertText(el, 0, 'x')).toEqual({ ok: false, reason: 'detached' });
  });

  it('does not treat a password input as insertable', () => {
    const el = document.createElement('input');
    el.type = 'password';
    document.body.appendChild(el);
    expect(pickStrategy(el)).toBeNull();
  });
});
