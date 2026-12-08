import { afterEach, describe, expect, it } from 'vitest';
import {
  editingHostOf,
  extractTextBeforeCaret,
  isContentEditableHost,
  matchTriggerCE,
} from '../src/content/trigger/contentEditable';

afterEach(() => {
  document.body.innerHTML = '';
});

function ce(html: string): HTMLElement {
  const host = document.createElement('div');
  host.setAttribute('contenteditable', 'true');
  host.innerHTML = html;
  document.body.appendChild(host);
  return host;
}

function rangeAt(node: Node, offset: number): Range {
  const range = document.createRange();
  range.setStart(node, offset);
  range.collapse(true);
  return range;
}

describe('isContentEditableHost / editingHostOf', () => {
  it('recognizes a contenteditable host via attribute', () => {
    const host = ce('hi');
    expect(isContentEditableHost(host)).toBe(true);
    expect(editingHostOf(host.firstChild)).toBe(host);
  });

  it('rejects non-editable elements', () => {
    const div = document.createElement('div');
    document.body.appendChild(div);
    expect(isContentEditableHost(div)).toBe(false);
    expect(editingHostOf(div)).toBeNull();
  });
});

describe('extractTextBeforeCaret', () => {
  it('extracts text within a single text node', () => {
    const host = ce('hello //gr');
    const text = host.firstChild!;
    expect(extractTextBeforeCaret(host, text, 10)).toBe('hello //gr');
    expect(extractTextBeforeCaret(host, text, 5)).toBe('hello');
  });

  it('joins across split text nodes and nested inline elements', () => {
    // "say " + <b>//</b> + "gr": the trigger spans a nested inline after a re-render.
    const host = ce('say <b>//</b>gr');
    const last = host.lastChild!; // "gr" text node
    expect(extractTextBeforeCaret(host, last, 2)).toBe('say //gr');
  });

  it('skips contenteditable="false" islands', () => {
    const host = ce('a<span contenteditable="false">CHIP</span>//b');
    const last = host.lastChild!; // "//b"
    expect(extractTextBeforeCaret(host, last, 3)).toBe('a//b');
  });

  it('treats block boundaries as whitespace (newlines)', () => {
    const host = ce('<div>first</div><div>//go</div>');
    const secondBlock = host.lastChild!; // <div>//go</div>
    const text = secondBlock.firstChild!; // "//go"
    const extracted = extractTextBeforeCaret(host, text, 4);
    expect(extracted.endsWith('//go')).toBe(true);
    expect(extracted).toContain('\n'); // block boundary
  });
});

describe('matchTriggerCE', () => {
  it('returns the shared TriggerMatch shape from a caret range', () => {
    const host = ce('hello //gr');
    const match = matchTriggerCE(host, rangeAt(host.firstChild!, 10), '//');
    expect(match).toMatchObject({ query: 'gr', removeBefore: 4 });
  });

  it('matches across a nested-inline boundary', () => {
    const host = ce('say <b>//</b>gr');
    const match = matchTriggerCE(host, rangeAt(host.lastChild!, 2), '//');
    expect(match).toMatchObject({ query: 'gr', removeBefore: 4 });
  });

  it('does not trigger across a block boundary (previous line)', () => {
    const host = ce('<div>//x</div><div>plain</div>');
    const second = host.lastChild!.firstChild!; // "plain"
    expect(matchTriggerCE(host, rangeAt(second, 5), '//')).toBeNull();
  });
});
