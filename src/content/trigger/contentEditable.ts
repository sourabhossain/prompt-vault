import { matchTrigger, type TriggerMatch, type TriggerOptions } from './detector';

// Contenteditable trigger detection + caret geometry. The extraction functions are pure
// DOM traversals (testable in jsdom); matchTrigger itself is reused unchanged so all
// downstream filtering/popup logic is identical to the input/textarea path.

/** True for an element that is (or is declared as) an editing host. */
export function isContentEditableHost(el: Element): el is HTMLElement {
  if (!(el instanceof HTMLElement)) return false;
  if (el.isContentEditable) return true; // real browsers
  const attr = el.getAttribute('contenteditable');
  return attr === '' || attr === 'true' || attr === 'plaintext-only';
}

/** The topmost editable ancestor of a node (its editing host), or null. */
export function editingHostOf(node: Node | null): HTMLElement | null {
  let el: Element | null = node instanceof Element ? node : (node?.parentElement ?? null);
  let host: HTMLElement | null = null;
  while (el) {
    if (isContentEditableHost(el)) host = el;
    el = el.parentElement;
  }
  return host;
}

/**
 * The Selection that owns `node`. Inside an open shadow root Chrome exposes the real
 * selection only through ShadowRoot.getSelection(); the document's selection is retargeted.
 */
export function selectionFor(node: Node): Selection | null {
  const root = node.getRootNode();
  const shadowSel = (root as ShadowRoot & { getSelection?: () => Selection | null }).getSelection;
  if (
    typeof ShadowRoot !== 'undefined' &&
    root instanceof ShadowRoot &&
    typeof shadowSel === 'function'
  ) {
    return shadowSel.call(root);
  }
  return node.ownerDocument?.defaultView?.getSelection?.() ?? null;
}

// prettier-ignore
export const BLOCK_TAGS = new Set([
  'ADDRESS', 'ARTICLE', 'ASIDE', 'BLOCKQUOTE', 'DETAILS', 'DIV', 'DL', 'DD', 'DT',
  'FIELDSET', 'FIGCAPTION', 'FIGURE', 'FOOTER', 'FORM', 'H1', 'H2', 'H3', 'H4', 'H5',
  'H6', 'HEADER', 'HR', 'LI', 'MAIN', 'NAV', 'OL', 'P', 'PRE', 'SECTION', 'TABLE',
  'TR', 'UL',
]);

export function isSkippableIsland(node: Node): boolean {
  // contenteditable="false" chips/islands: ignore their text for trigger purposes.
  return node instanceof HTMLElement && node.getAttribute('contenteditable') === 'false';
}

/**
 * Text immediately before the caret within the editing host, walking across text-node
 * boundaries and nested inline elements, treating block/`<br>` boundaries as `\n`, and
 * skipping `contenteditable="false"` islands. Bounded to the last `limit` characters.
 *
 * Walks BACKWARD from the caret and stops as soon as `limit` characters are collected, so the
 * cost is independent of how long the document is (a long email or doc no longer costs an
 * O(n) traversal per keystroke). The result is identical to concatenating the host's text
 * from the start and keeping the last `limit` characters.
 */
export function extractTextBeforeCaret(
  host: HTMLElement,
  caretNode: Node,
  caretOffset: number,
  limit = 256,
): string {
  const parts: string[] = []; // collected in reverse order
  let length = 0;
  const full = (): boolean => length >= limit;
  const prepend = (s: string): void => {
    if (s === '') return;
    parts.push(s);
    length += s.length;
  };

  /** Emit a node that lies entirely before the caret (in reverse). Returns true when full. */
  const emitWhole = (node: Node): boolean => {
    if (isSkippableIsland(node)) return false;
    if (node.nodeType === Node.TEXT_NODE) {
      prepend(node.nodeValue ?? '');
      return full();
    }
    if (!(node instanceof Element)) return false;
    if (node.tagName === 'BR') {
      prepend('\n');
      return full();
    }
    if (BLOCK_TAGS.has(node.tagName)) prepend('\n'); // a finished block ends with a break
    if (full()) return true;
    for (let child = node.lastChild; child; child = child.previousSibling) {
      if (emitWhole(child)) return true;
    }
    return false;
  };

  // 1. The partial content at the caret position itself.
  let cursor: Node = caretNode;
  if (caretNode.nodeType === Node.TEXT_NODE) {
    prepend((caretNode.nodeValue ?? '').slice(0, caretOffset));
  } else if (caretNode instanceof Element && caretNode.tagName !== 'BR') {
    const children = caretNode.childNodes;
    for (let i = Math.min(caretOffset, children.length) - 1; i >= 0 && !full(); i--) {
      if (emitWhole(children[i]!)) break;
    }
  }

  // 2. Climb to the host, emitting each ancestor's earlier siblings (ancestors themselves
  //    contain the caret, so they contribute no trailing break).
  while (!full() && cursor !== host && cursor.parentNode) {
    for (let sib = cursor.previousSibling; sib && !full(); sib = sib.previousSibling) {
      if (emitWhole(sib)) break;
    }
    cursor = cursor.parentNode;
  }

  const text = parts.reverse().join('');
  return text.length > limit ? text.slice(text.length - limit) : text;
}

/** Detect a trigger from a collapsed caret range, returning the shared TriggerMatch shape. */
export function matchTriggerCE(
  host: HTMLElement,
  range: Range,
  trigger: string,
  options: TriggerOptions = {},
): TriggerMatch | null {
  const text = extractTextBeforeCaret(host, range.startContainer, range.startOffset);
  return matchTrigger(text, trigger, options);
}

function isEmptyRect(r: DOMRect): boolean {
  return r.width === 0 && r.height === 0 && r.top === 0 && r.left === 0;
}

/**
 * Caret rect in viewport coordinates for a collapsed range. The mirror-div technique does
 * not apply to contenteditable, so we use Range.getBoundingClientRect with fallbacks. The
 * last-resort temporary zero-width span is inserted and removed synchronously with NO
 * event dispatch (see README: this can nudge a framework's MutationObserver).
 */
export function caretRectCE(range: Range): DOMRect | null {
  const collapsed = range.cloneRange();
  collapsed.collapse(true);

  let rect = collapsed.getBoundingClientRect();
  if (isEmptyRect(rect)) {
    const rects = collapsed.getClientRects();
    if (rects.length > 0) rect = rects[0]!;
  }
  if (isEmptyRect(rect)) {
    const doc = collapsed.startContainer.ownerDocument;
    if (doc) {
      const span = doc.createElement('span');
      span.textContent = String.fromCharCode(0x200b); // zero-width space marker
      const probe = collapsed.cloneRange();
      probe.insertNode(span);
      rect = span.getBoundingClientRect();
      const parent = span.parentNode;
      parent?.removeChild(span);
      parent?.normalize(); // merge text nodes split by insertNode; no events dispatched
    }
  }
  return isEmptyRect(rect) ? null : rect;
}
