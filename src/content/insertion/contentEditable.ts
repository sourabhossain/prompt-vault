import type { InsertionResult, InsertionStrategy } from './types';
import { isUnsupportedEditor } from './unsupportedEditors';
import { isContentEditableHost } from '../trigger/contentEditable';

// Contenteditable insertion using the approved tiered fallback chain. At most ONE
// DOM-mutating tier ever runs, so a framework's async reconciliation can never cause a
// double-insert. Tier order (for an uncanceled beforeinput): execCommand, then manual.

/** Cheap synchronous change signal (length + head/tail avoids copying a huge document). */
function signature(el: HTMLElement): string {
  const text = el.textContent ?? '';
  return `${text.length}:${text.slice(0, 32)}:${text.slice(-32)}`;
}

/** Dispatch a cancelable insertText beforeinput. Returns false if the framework canceled it. */
export function dispatchBeforeInput(el: HTMLElement, text: string): boolean {
  return el.dispatchEvent(
    new InputEvent('beforeinput', {
      bubbles: true,
      cancelable: true,
      inputType: 'insertText',
      data: text,
    }),
  );
}

function trySelection(el: HTMLElement, range: Range): void {
  const sel = el.ownerDocument.defaultView?.getSelection?.();
  if (sel) {
    sel.removeAllRanges();
    sel.addRange(range);
  }
}

function tryExecCommand(el: HTMLElement, text: string): boolean {
  const doc = el.ownerDocument;
  if (typeof doc.execCommand !== 'function') return false;
  try {
    return doc.execCommand('insertText', false, text);
  } catch {
    return false;
  }
}

/** Tier 3: raw Range mutation with a plain text node + input dispatch. Never uses innerHTML. */
export function manualInsertRange(el: HTMLElement, range: Range, text: string): boolean {
  try {
    range.deleteContents();
    const node = el.ownerDocument.createTextNode(text);
    range.insertNode(node);
    range.setStartAfter(node);
    range.collapse(true);
    trySelection(el, range);
    el.dispatchEvent(
      new InputEvent('input', {
        bubbles: true,
        cancelable: false,
        inputType: 'insertText',
        data: text,
      }),
    );
    return true;
  } catch {
    return false;
  }
}

/**
 * Run the tier chain against an explicit range (which should already span the trigger +
 * query to be replaced). Exposed for unit testing; the strategy builds the range from the
 * live selection first.
 */
export function insertIntoContentEditable(
  el: HTMLElement,
  range: Range,
  text: string,
): InsertionResult {
  const before = signature(el);

  // Tier 1: beforeinput probe. Cancellation ALWAYS stops escalation (avoids double-insert).
  if (!dispatchBeforeInput(el, text)) {
    const changed = signature(el) !== before;
    return changed
      ? { ok: true, tier: 1, verified: true }
      : { ok: true, tier: 1, verified: false, frameworkCanceledNoChange: true };
  }

  // Tier 2: execCommand (native input pipeline + undo integration).
  trySelection(el, range);
  if (tryExecCommand(el, text) && signature(el) !== before) {
    return { ok: true, tier: 2, verified: true };
  }

  // Tier 3: manual Range mutation (weakest path; framework registration unknown).
  return manualInsertRange(el, range, text)
    ? { ok: true, tier: 3, verified: false }
    : { ok: false, reason: 'unsupported' };
}

/** Extend the selection backward `count` characters (Chrome). Positions it over trigger+query. */
function extendSelectionBackward(sel: Selection, count: number): void {
  if (count <= 0) return;
  if (typeof sel.modify === 'function') {
    for (let i = 0; i < count; i++) sel.modify('extend', 'backward', 'character');
  }
  // If selection.modify is unavailable (non-Chrome/jsdom), the caret stays collapsed and
  // the trigger text is not removed — Chrome (our target) always provides modify().
}

export class ContentEditableInsertionStrategy implements InsertionStrategy {
  readonly name = 'contenteditable';

  supports(el: Element): boolean {
    return isContentEditableHost(el) && !isUnsupportedEditor(el);
  }

  insert(el: HTMLElement, removeBefore: number, text: string): InsertionResult {
    if (!isContentEditableHost(el)) return { ok: false, reason: 'unsupported' };
    if (!el.isConnected) return { ok: false, reason: 'detached' };

    const sel = el.ownerDocument.defaultView?.getSelection?.();
    if (!sel || sel.rangeCount === 0) return { ok: false, reason: 'unsupported' };
    if (!el.contains(sel.getRangeAt(0).startContainer)) return { ok: false, reason: 'unsupported' };

    extendSelectionBackward(sel, removeBefore);
    const range = sel.getRangeAt(0);
    return insertIntoContentEditable(el, range, text);
  }
}
