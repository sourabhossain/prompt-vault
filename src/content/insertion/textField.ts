// Shared helpers for <input> and <textarea> insertion.

export type TextField = HTMLInputElement | HTMLTextAreaElement;

// Input types that support both text insertion AND the selection API (selectionStart /
// setSelectionRange). Deliberately excludes email/number (selection API throws on them)
// and password (inserting prompts into a password field makes no sense).
const INSERTABLE_INPUT_TYPES = new Set(['text', 'search', 'url', 'tel', '']);

export function isTextInput(el: Element): el is HTMLInputElement {
  return el instanceof HTMLInputElement && INSERTABLE_INPUT_TYPES.has(el.type);
}

export function isTextArea(el: Element): el is HTMLTextAreaElement {
  return el instanceof HTMLTextAreaElement;
}

export function isTextField(el: Element): el is TextField {
  return isTextInput(el) || isTextArea(el);
}

/**
 * React/Vue-safe value assignment. Frameworks override the element's `value` setter to
 * track state; calling the *native prototype* setter and then dispatching an InputEvent
 * makes them observe the change.
 */
export function setNativeValue(el: TextField, value: string): void {
  const proto =
    el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
  if (setter) setter.call(el, value);
  else el.value = value;
}

/** Text from the start of the field up to the caret — used for trigger detection. */
export function textBeforeCaret(el: TextField): string {
  const end = el.selectionEnd ?? el.value.length;
  return el.value.slice(0, end);
}

function dispatchInput(el: TextField, text: string): void {
  el.dispatchEvent(
    new InputEvent('input', {
      bubbles: true,
      cancelable: false,
      inputType: 'insertText',
      data: text,
    }),
  );
}

/**
 * Replace `removeBefore` chars before the caret with `text` and leave the caret after it.
 *
 * Preferred path: select the range and run execCommand('insertText'). That goes through the
 * browser's native editing pipeline, so the change lands on the field's UNDO stack (Ctrl+Z
 * restores the user's "//query"), fires real beforeinput/input events, and frameworks see a
 * genuine user edit. If execCommand is unavailable or did not change the value (some pages
 * or test DOMs), fall back to the native value setter + a synthetic input event.
 */
export function replaceBeforeCaret(el: TextField, removeBefore: number, text: string): void {
  const end = el.selectionEnd ?? el.value.length;
  const start = Math.max(0, end - removeBefore);
  const expected = el.value.slice(0, start) + text + el.value.slice(end);

  const doc = el.ownerDocument;
  if (typeof doc.execCommand === 'function') {
    try {
      el.focus({ preventScroll: true });
      el.setSelectionRange(start, end);
      const before = el.value;
      const done = doc.execCommand('insertText', false, text);
      if (done && el.value !== before) return; // native pipeline handled caret + events
      if (el.value !== before) return; // changed without reporting success: trust the DOM
    } catch {
      /* fall through to the manual path */
    }
  }

  setNativeValue(el, expected);
  const caret = start + text.length;
  el.setSelectionRange(caret, caret);
  dispatchInput(el, text);
}
