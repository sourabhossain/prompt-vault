import type { InsertionResult, InsertionStrategy } from './types';
import { isUnsupportedEditor } from './unsupportedEditors';
import { isContentEditableHost, selectionFor } from '../trigger/contentEditable';
import { countGraphemes } from '../../shared/variables';

// Contenteditable insertion using the approved tiered fallback chain. At most ONE
// DOM-mutating tier ever runs, so a framework's async reconciliation can never cause a
// double-insert. Tier order (for an uncanceled beforeinput): execCommand, then manual.

/**
 * Synchronous change signal: the whole text. A length + head/tail shortcut missed a
 * same-length replacement in the middle of a long document (`//abcd` -> `Thanks`), which made
 * a successful execCommand look like a failure and the manual tier insert a second copy.
 */
export function signature(el: HTMLElement): string {
  return el.textContent ?? '';
}

/** Editors add or drop spacing and invisible characters (nbsp, zero-width, BOM) around blocks. */
function compact(s: string): string {
  return s.replace(/[\s\u00a0\u200b-\u200d\u2060\ufeff]+/g, '');
}

function occurrences(haystack: string, needle: string): number {
  let n = 0;
  for (let i = haystack.indexOf(needle); i !== -1; i = haystack.indexOf(needle, i + needle.length))
    n++;
  return n;
}

/**
 * Whether one more whole copy of `text` is in the editor than before the insert (spacing and
 * invisible characters ignored). Counting copies keeps a repeated insert of the same prompt, or
 * a prompt whose text was already on the page, from looking inserted when it was not.
 */
export function insertedWhole(el: HTMLElement, before: string, text: string): boolean {
  const want = compact(text);
  if (want === '') return true;
  return occurrences(compact(signature(el)), want) > occurrences(compact(before), want);
}

/** execCommand with a record of whether the editor reported an input (covers a no-op diff). */
function execCommandChanged(el: HTMLElement, text: string, before: string): boolean {
  let inputSeen = false;
  const onInput = (): void => {
    inputSeen = true;
  };
  el.addEventListener('input', onInput, true);
  try {
    return tryExecCommand(el, text) && (inputSeen || signature(el) !== before);
  } finally {
    el.removeEventListener('input', onInput, true);
  }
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

/**
 * Draft.js keeps its own block model. A multi-line execCommand('insertText') makes Chrome split
 * the DOM into new paragraphs behind Draft's back, and Draft's reconciliation then drops the
 * text of the first block (seen on draftjs.org: the user's existing words disappeared). Lexical
 * fails the same way in the middle of a paragraph (playground.lexical.dev: the text before the
 * caret and the first line were lost, the last line doubled). Both handle a plain-text paste
 * themselves and split it into blocks correctly.
 */
function prefersPasteForLines(el: HTMLElement): boolean {
  return (
    el.classList.contains('public-DraftEditor-content') ||
    !!el.closest('.DraftEditor-root') ||
    !!el.closest('[data-lexical-editor="true"]')
  );
}

/**
 * CKEditor 5 ignores a synthetic beforeinput and turns an execCommand change into an insert at its
 * own selection, which lags the DOM selection set just before. The typed trigger stayed in place
 * and, after browsing with text selected, the selected text was replaced (ckeditor.com demo,
 * reproduced without the extension). A plain-text paste after a synchronous selectionchange lands
 * exactly on the given range, for one line or several.
 */
function prefersPasteAlways(el: HTMLElement): boolean {
  return !!el.closest('.ck-editor__editable');
}

/**
 * Offer `text` as a plain-text paste: 'taken' if the editor canceled it, 'offered' if it saw the
 * paste but did not cancel it, 'unavailable' if no paste could be made (nothing was dispatched).
 * Draft reads its selection from React's onSelect, which Chrome's own selectionchange only
 * delivers in a later task; without the synchronous event below, Draft pasted at the old caret
 * and left the typed trigger in place (seen on draftjs.org).
 */
export function dispatchPlainPaste(
  el: HTMLElement,
  text: string,
): 'taken' | 'offered' | 'unavailable' {
  const win = el.ownerDocument.defaultView;
  if (!win || typeof win.ClipboardEvent !== 'function' || typeof win.DataTransfer !== 'function')
    return 'unavailable';
  let ev: ClipboardEvent;
  try {
    el.ownerDocument.dispatchEvent(new win.Event('selectionchange'));
    const data = new win.DataTransfer();
    data.setData('text/plain', text);
    ev = new win.ClipboardEvent('paste', {
      clipboardData: data,
      bubbles: true,
      cancelable: true,
    });
  } catch {
    return 'unavailable';
  }
  try {
    return !el.dispatchEvent(ev) || ev.defaultPrevented ? 'taken' : 'offered';
  } catch {
    return 'offered'; // a page handler threw: it may have inserted part of it
  }
}

function trySelection(el: HTMLElement, range: Range): void {
  const sel = selectionFor(el);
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
 * query to be replaced). Exposed for unit testing; the strategy builds the range first.
 */
export function insertIntoContentEditable(
  el: HTMLElement,
  range: Range,
  text: string,
): InsertionResult {
  const before = signature(el);
  trySelection(el, range);

  // Draft.js or Lexical and multi-line text, or any text in CKEditor 5: let the editor insert it
  // through its own paste handling. Once the paste reached the editor, no other path ever
  // inserts: an editor that inserted it without canceling (at once or a frame later) got a
  // second copy from the chain below (local fixture). Whether the prompt arrived is decided
  // from the content once the editor has settled; if it never does, it goes to the clipboard.
  const viaPaste = prefersPasteAlways(el) || (text.includes('\n') && prefersPasteForLines(el));
  if (viaPaste) {
    const outcome = dispatchPlainPaste(el, text);
    if (signature(el) !== before) {
      return { ok: true, tier: 1, verified: true, editorApplied: true, signatureBefore: before };
    }
    if (outcome !== 'unavailable') {
      return {
        ok: true,
        tier: 1,
        verified: false,
        frameworkCanceledNoChange: true,
        signatureBefore: before,
        editorApplied: true,
      };
    }
  }

  // Tier 1: beforeinput probe. Cancellation ALWAYS stops escalation (avoids double-insert).
  const notCanceled = dispatchBeforeInput(el, text);
  if (notCanceled && signature(el) !== before) {
    // The editor changed the content on a beforeinput it did not cancel: never insert again.
    return { ok: true, tier: 1, verified: true, editorApplied: true, signatureBefore: before };
  }
  if (!notCanceled) {
    const changed = signature(el) !== before;
    return changed
      ? { ok: true, tier: 1, verified: true }
      : {
          ok: true,
          tier: 1,
          verified: false,
          frameworkCanceledNoChange: true,
          signatureBefore: before,
        };
  }

  // Tier 2: execCommand (native input pipeline + undo integration).
  trySelection(el, range);
  if (execCommandChanged(el, text, before)) {
    return { ok: true, tier: 2, verified: true };
  }

  // Tier 3: manual Range mutation (weakest path; framework registration unknown).
  return manualInsertRange(el, range, text)
    ? { ok: true, tier: 3, verified: false }
    : { ok: false, reason: 'unsupported' };
}

function inIsland(node: Node, host: HTMLElement): boolean {
  for (let el = node.parentElement; el && el !== host; el = el.parentElement) {
    if (el.getAttribute('contenteditable') === 'false') return true;
  }
  return false;
}

/** The last editable text node strictly before the boundary point (container, offset). */
function lastTextBefore(host: HTMLElement, container: Node, offset: number): Text | null {
  const doc = host.ownerDocument;
  const walker = doc.createTreeWalker(host, NodeFilter.SHOW_TEXT, {
    acceptNode: (n) => (inIsland(n, host) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT),
  });
  if (offset > 0 && container.childNodes.length > 0) {
    let node: Node = container.childNodes[Math.min(offset, container.childNodes.length) - 1]!;
    while (node.lastChild) node = node.lastChild;
    if (node.nodeType === Node.TEXT_NODE && !inIsland(node, host)) return node as Text;
    walker.currentNode = node;
    return walker.previousNode() as Text | null;
  }
  walker.currentNode = container;
  return walker.previousNode() as Text | null;
}

function normalizeSpaces(s: string): string {
  return s.replace(/\u00a0/g, ' ');
}

/**
 * Build a Range covering exactly the `consumed` text (trigger + query) that ends at the
 * caret, by walking text nodes backward in UTF-16 code units. Returns null when the DOM does
 * not contain exactly that text (the caller then falls back to grapheme stepping).
 *
 * This is what fixes the Bangla/emoji data-loss bug: the old approach extended the selection
 * by `consumed.length` "characters", but selection.modify steps by GRAPHEME, so a query such
 * as "//বাংলা" (7 code units, 4 graphemes) deleted 3 characters of the user's own text.
 */
export function rangeForConsumed(host: HTMLElement, caret: Range, consumed: string): Range | null {
  if (consumed === '') {
    const r = caret.cloneRange();
    r.collapse(true);
    return r;
  }
  let node: Node = caret.startContainer;
  let offset = caret.startOffset;
  if (node.nodeType !== Node.TEXT_NODE) {
    const text = lastTextBefore(host, node, offset);
    if (!text) return null;
    node = text;
    offset = text.length;
  }

  let remaining = consumed.length;
  let current = node as Text;
  let currentOffset = offset;
  while (remaining > currentOffset) {
    remaining -= currentOffset;
    const prev = lastTextBefore(host, current, 0);
    if (!prev) return null;
    current = prev;
    currentOffset = prev.length;
  }
  const range = host.ownerDocument.createRange();
  range.setStart(current, currentOffset - remaining);
  range.setEnd(caret.startContainer, caret.startOffset);
  if (normalizeSpaces(range.toString()) !== normalizeSpaces(consumed)) return null;
  return range;
}

/** Fallback: extend the selection backward by the GRAPHEME count of the consumed text. */
function extendByGraphemes(sel: Selection, consumed: string): void {
  const steps = countGraphemes(consumed);
  if (steps <= 0 || typeof sel.modify !== 'function') return;
  for (let i = 0; i < steps; i++) sel.modify('extend', 'backward', 'character');
}

export class ContentEditableInsertionStrategy implements InsertionStrategy {
  readonly name = 'contenteditable';

  supports(el: Element): boolean {
    return isContentEditableHost(el) && !isUnsupportedEditor(el);
  }

  insert(el: HTMLElement, removeBefore: number, text: string, consumed?: string): InsertionResult {
    if (!isContentEditableHost(el)) return { ok: false, reason: 'unsupported' };
    if (!el.isConnected) return { ok: false, reason: 'detached' };

    const sel = selectionFor(el);
    if (!sel || sel.rangeCount === 0) return { ok: false, reason: 'unsupported' };
    const caret = sel.getRangeAt(0);
    if (!el.contains(caret.startContainer)) return { ok: false, reason: 'unsupported' };

    // The text being replaced. Callers pass it; otherwise reconstruct a best effort.
    const target = consumed ?? '';
    let range = removeBefore > 0 ? rangeForConsumed(el, caret, target) : caret.cloneRange();
    if (!range) {
      // DOM did not match exactly (e.g. an editor re-rendered); step by graphemes instead.
      const collapsed = caret.cloneRange();
      collapsed.collapse(false);
      sel.removeAllRanges();
      sel.addRange(collapsed);
      extendByGraphemes(sel, target || ' '.repeat(removeBefore));
      range = sel.getRangeAt(0);
    }
    return insertIntoContentEditable(el, range, text);
  }
}
