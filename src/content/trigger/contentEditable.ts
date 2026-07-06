import { matchTrigger, type TriggerMatch } from './detector';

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

// prettier-ignore
const BLOCK_TAGS = new Set([
  'ADDRESS', 'ARTICLE', 'ASIDE', 'BLOCKQUOTE', 'DETAILS', 'DIV', 'DL', 'DD', 'DT',
  'FIELDSET', 'FIGCAPTION', 'FIGURE', 'FOOTER', 'FORM', 'H1', 'H2', 'H3', 'H4', 'H5',
  'H6', 'HEADER', 'HR', 'LI', 'MAIN', 'NAV', 'OL', 'P', 'PRE', 'SECTION', 'TABLE',
  'TR', 'UL',
]);

function isSkippableIsland(node: Node): boolean {
  // contenteditable="false" chips/islands: ignore their text for trigger purposes.
  return node instanceof HTMLElement && node.getAttribute('contenteditable') === 'false';
}

/**
 * Text immediately before the caret within the editing host, walking across text-node
 * boundaries and nested inline elements, treating block/`<br>` boundaries as `\n`, and
 * skipping `contenteditable="false"` islands. Bounded to the last `limit` characters.
 *
 * Because matchTrigger treats `\n` as whitespace, this naturally scopes detection to the
 * caret's current line even though the whole host is traversed.
 */
export function extractTextBeforeCaret(
  host: HTMLElement,
  caretNode: Node,
  caretOffset: number,
  limit = 256,
): string {
  let out = '';
  let done = false;

  const walk = (node: Node): void => {
    if (done) return;
    if (isSkippableIsland(node)) return;

    if (node.nodeType === Node.TEXT_NODE) {
      const text = node.nodeValue ?? '';
      if (node === caretNode) {
        out += text.slice(0, caretOffset);
        done = true;
      } else {
        out += text;
      }
      return;
    }

    if (node instanceof Element) {
      if (node.tagName === 'BR') {
        if (node === caretNode) {
          done = true;
          return;
        }
        out += '\n';
        return;
      }
      const children = Array.from(node.childNodes);
      for (let i = 0; i < children.length; i++) {
        if (node === caretNode && i === caretOffset) {
          done = true;
          return;
        }
        walk(children[i]!);
        if (done) return;
      }
      if (node === caretNode && caretOffset >= children.length) {
        done = true;
        return;
      }
      if (BLOCK_TAGS.has(node.tagName)) out += '\n';
    }
  };

  walk(host);
  return out.length > limit ? out.slice(out.length - limit) : out;
}

/** Detect a trigger from a collapsed caret range, returning the shared TriggerMatch shape. */
export function matchTriggerCE(
  host: HTMLElement,
  range: Range,
  trigger: string,
): TriggerMatch | null {
  const text = extractTextBeforeCaret(host, range.startContainer, range.startOffset);
  return matchTrigger(text, trigger);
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
