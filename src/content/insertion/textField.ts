// Shared helpers for <input> and <textarea> insertion. These are the two surfaces
// supported in Phase 2 (contenteditable is Phase 3).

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

/**
 * Replace `removeBefore` chars before the caret with `text`, move the caret to the end
 * of the inserted text, and dispatch an insertText InputEvent.
 */
export function replaceBeforeCaret(el: TextField, removeBefore: number, text: string): void {
  const end = el.selectionEnd ?? el.value.length;
  const start = Math.max(0, end - removeBefore);
  const next = el.value.slice(0, start) + text + el.value.slice(end);
  setNativeValue(el, next);
  const caret = start + text.length;
  el.setSelectionRange(caret, caret);
  el.dispatchEvent(
    new InputEvent('input', {
      bubbles: true,
      cancelable: false,
      inputType: 'insertText',
      data: text,
    }),
  );
}
