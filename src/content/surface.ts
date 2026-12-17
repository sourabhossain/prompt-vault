import type { TextField } from './insertion/textField';
import { frameHostname } from './frameHost';
import { isUnsupportedEditor } from './insertion/unsupportedEditors';
import { asTextField, caretRect, textBeforeCaret } from './trigger/caret';
import {
  caretRectCE,
  editingHostOf,
  extractTextBeforeCaret,
  selectionFor,
} from './trigger/contentEditable';

// Everything about "the field the user is typing in": resolving it through shadow DOM,
// excluding fields we must never touch (payment/OTP/password), reading the caret, detecting
// the trigger, and restoring focus after our own UI borrowed it.

export type Surface =
  { kind: 'textfield'; el: TextField } | { kind: 'contenteditable'; host: HTMLElement };

export function surfaceElement(surface: Surface): HTMLElement {
  return surface.kind === 'textfield' ? surface.el : surface.host;
}

/**
 * The real event target, looking through OPEN shadow roots (web components such as Lit or
 * Salesforce LWC retarget events to their host). Closed roots stay opaque by design.
 */
export function eventTarget(ev: Event): EventTarget | null {
  const path = typeof ev.composedPath === 'function' ? ev.composedPath() : [];
  return path[0] ?? ev.target;
}

/** document.activeElement, descending into open shadow roots. */
export function deepActiveElement(doc: Document = document): Element | null {
  let el: Element | null = doc.activeElement;
  while (el?.shadowRoot?.activeElement) el = el.shadowRoot.activeElement;
  return el;
}

// Fields where inserting saved text is never appropriate and where we do not even want to
// read the value: payment card data, one-time codes and passwords. Matched on the standard
// autocomplete tokens first, then on common name/id conventions as a fallback. This is a
// heuristic: it cannot recognize every such field, and it errs toward leaving chat composers
// usable (a Slack channel called #otp-support must not disable the extension).
const SENSITIVE_AUTOCOMPLETE =
  /(^|\s)(cc-[a-z-]+|one-time-code|current-password|new-password)(\s|$)/i;
const SENSITIVE_NAME =
  /(^|[^a-z])(cc[-_]?num(ber)?|card[-_]?num(ber)?|cardnumber|card[-_]?holder|cvv|cvc|csc|card[-_]?code|otp|totp|one[-_]?time|pin[-_]?code|pin[-_]?number|passcode|password|passwd|pwd|ssn|iban|security[-_]?code|verification[-_]?code|2fa|mfa)([^a-z]|$)/i;
/** "pin" alone is too common a word (pin a note, Pin AI); it counts only as the whole value. */
const SENSITIVE_PIN = /^\s*(enter\s+(your\s+)?)?(user[-_ ]?)?pin\s*$/i;
/** Prose labels longer than this are composer prompts, not the label of a secret field. */
const MAX_LABEL_CHARS = 40;

/** True for a payment, OTP or password-like field that Prompt Vault must ignore entirely. */
export function isSensitiveField(el: Element): boolean {
  if (el instanceof HTMLInputElement && el.type === 'password') return true;
  const autocomplete = el.getAttribute('autocomplete') ?? '';
  if (SENSITIVE_AUTOCOMPLETE.test(autocomplete)) return true;
  const ids = [el.getAttribute('name'), el.id].filter(
    (v): v is string => typeof v === 'string' && v !== '',
  );
  // Prose labels only for single-line inputs: a "show password" toggle turns type=password
  // into type=text, and many such fields are labelled only by their placeholder. Textareas and
  // rich editors are composers whose labels are free text ("Message #otp-support").
  const labels =
    el instanceof HTMLInputElement
      ? [el.getAttribute('aria-label'), el.getAttribute('placeholder')].filter(
          (v): v is string => typeof v === 'string' && v !== '' && v.length <= MAX_LABEL_CHARS,
        )
      : [];
  // camelCase names ("otpInput", "cvvField") become "otp-Input" so the word boundaries match.
  const hints = [...ids, ...labels].map((v) => v.replace(/([a-z0-9])([A-Z])/g, '$1-$2'));
  return hints.some((v) => SENSITIVE_NAME.test(v) || SENSITIVE_PIN.test(v));
}

/** Cheap pre-filter (no settings needed): is the target editable at all? */
export function isEditableTarget(target: EventTarget | null): boolean {
  if (asTextField(target)) return true;
  return target instanceof Element && editingHostOf(target) !== null;
}

/** Resolve the concrete surface, honoring the contenteditable toggle and the exclusions. */
export function resolveSurface(
  target: EventTarget | null,
  contentEditableEnabled: boolean,
): Surface | null {
  const tf = asTextField(target);
  if (tf) {
    if (tf.readOnly || tf.disabled || isSensitiveField(tf)) return null;
    return { kind: 'textfield', el: tf };
  }
  if (!contentEditableEnabled || !(target instanceof Element)) return null;
  const host = editingHostOf(target);
  if (!host || isUnsupportedEditor(host) || isSensitiveField(host)) return null;
  return { kind: 'contenteditable', host };
}

/** The collapsed caret range inside a contenteditable host, or null. */
export function ceRange(host: HTMLElement): Range | null {
  const sel = selectionFor(host);
  if (!sel || sel.rangeCount === 0) return null;
  const range = sel.getRangeAt(0);
  if (!range.collapsed || !host.contains(range.startContainer)) return null;
  return range;
}

export function currentRect(surface: Surface): DOMRect | null {
  if (surface.kind === 'textfield') return caretRect(surface.el);
  const range = ceRange(surface.host);
  return range ? caretRectCE(range) : null;
}

/**
 * The (bounded) text immediately before a collapsed caret, or null when the caret is not
 * collapsed (the user is selecting, not typing a trigger).
 */
export function textBefore(surface: Surface): string | null {
  if (surface.kind === 'textfield') {
    const el = surface.el;
    if (el.selectionStart !== el.selectionEnd) return null;
    return textBeforeCaret(el).slice(-256);
  }
  const range = ceRange(surface.host);
  return range
    ? extractTextBeforeCaret(surface.host, range.startContainer, range.startOffset)
    : null;
}

export interface Anchor {
  restore(): void;
}

/** Capture the insertion point so it can be restored after our UI takes focus. */
export function buildAnchor(surface: Surface): Anchor {
  if (surface.kind === 'textfield') {
    const el = surface.el;
    const start = el.selectionStart;
    const end = el.selectionEnd;
    return {
      restore() {
        el.focus({ preventScroll: true });
        if (start !== null && end !== null) {
          try {
            el.setSelectionRange(start, end);
          } catch {
            /* field type changed underneath us */
          }
        }
      },
    };
  }
  const host = surface.host;
  // A selection counts too: keep its end, so the prompt goes right after the selected text and
  // the selection stays, as in a text field. ceRange() only accepts a collapsed caret, and a
  // selection used to leave nothing saved, so the prompt landed at the start of the editor
  // (seen on ProseMirror, Lexical, Quill and Draft.js demos).
  const sel = selectionFor(host);
  let saved: Range | null = null;
  if (sel && sel.rangeCount > 0) {
    const live = sel.getRangeAt(0);
    if (host.contains(live.endContainer)) {
      saved = live.cloneRange();
      saved.collapse(false);
    }
  }
  return {
    restore() {
      host.focus({ preventScroll: true });
      if (saved && host.contains(saved.startContainer)) {
        const sel = selectionFor(host);
        if (sel) {
          sel.removeAllRanges();
          sel.addRange(saved);
        }
      }
    },
  };
}

/**
 * The current selection as plain text. A selection inside an <input>/<textarea> is not part
 * of the document Selection, so read it from the field; everything else from getSelection.
 */
export function currentSelectionText(): string {
  const active = deepActiveElement();
  if (active && isSensitiveField(active)) return '';
  const tf = asTextField(active);
  if (tf && tf.selectionStart !== null && tf.selectionEnd !== null) {
    const value = tf.value.slice(tf.selectionStart, tf.selectionEnd);
    if (value !== '') return value;
  }
  const sel = active ? selectionFor(active) : window.getSelection();
  return sel?.toString() ?? '';
}

/** The hostname this frame acts for (see frameHostname); empty when nothing identifies it. */
export function pageHostname(): string {
  return frameHostname(window);
}

/** The top-level page's hostname when this frame is embedded (Chrome's ancestorOrigins). */
export function topHostname(): string | null {
  if (window.top === window) return null;
  const origins = location.ancestorOrigins;
  const top = origins && origins.length > 0 ? origins[origins.length - 1] : undefined;
  if (!top) return null;
  try {
    return new URL(top).hostname;
  } catch {
    return null;
  }
}
