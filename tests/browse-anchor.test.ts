import { afterEach, describe, expect, it } from 'vitest';
import { buildAnchor } from '../src/content/surface';

// Browse (Alt+Shift+P) saves the insertion point before its search box takes focus and puts it
// back before inserting. With text selected in a rich editor nothing was saved, so focusing the
// editor again put the caret at its start and the prompt landed there (real ProseMirror,
// Lexical, Quill and Draft.js demos). The end of the selection is now kept, as in a text field.

afterEach(() => {
  document.body.innerHTML = '';
  getSelection()?.removeAllRanges();
});

function editor(text: string): { host: HTMLElement; node: Text } {
  const host = document.createElement('div');
  host.setAttribute('contenteditable', 'true');
  const p = document.createElement('p');
  const node = document.createTextNode(text);
  p.appendChild(node);
  host.appendChild(p);
  document.body.appendChild(host);
  return { host, node };
}

function select(node: Node, start: number, end: number): void {
  const r = document.createRange();
  r.setStart(node, start);
  r.setEnd(node, end);
  const sel = getSelection()!;
  sel.removeAllRanges();
  sel.addRange(r);
}

function moveSelectionAway(): void {
  const outside = document.createElement('input');
  document.body.appendChild(outside);
  outside.focus();
  getSelection()?.removeAllRanges();
}

describe('browse anchor in a contenteditable editor', () => {
  it('restores the caret at the end of a selection, not at the start of the editor', () => {
    const { host, node } = editor('Keep REPLACEME keep');
    select(node, 5, 14);
    const anchor = buildAnchor({ kind: 'contenteditable', host });
    moveSelectionAway();

    anchor.restore();
    const r = getSelection()!.getRangeAt(0);
    expect(r.collapsed).toBe(true);
    expect(r.startContainer).toBe(node);
    expect(r.startOffset).toBe(14);
  });

  it('still restores a collapsed caret where it was', () => {
    const { host, node } = editor('abc def');
    select(node, 3, 3);
    const anchor = buildAnchor({ kind: 'contenteditable', host });
    moveSelectionAway();

    anchor.restore();
    const r = getSelection()!.getRangeAt(0);
    expect(r.startContainer).toBe(node);
    expect(r.startOffset).toBe(3);
  });

  it('never restores a selection that ended outside the editor', () => {
    const { host } = editor('abc');
    const other = editor('elsewhere');
    select(other.node, 0, 4);
    const anchor = buildAnchor({ kind: 'contenteditable', host });
    moveSelectionAway();

    anchor.restore();
    const r = getSelection()!.rangeCount ? getSelection()!.getRangeAt(0) : null;
    expect(r === null || !(r.startContainer === other.node && r.startOffset === 4)).toBe(true);
  });
});
