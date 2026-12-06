import { afterEach, describe, expect, it } from 'vitest';
import { pickStrategy } from '../src/content/insertion';
import { isUnsupportedEditor } from '../src/content/insertion/unsupportedEditors';
import {
  editingHostOf,
  extractTextBeforeCaret,
  isContentEditableHost,
  matchTriggerCE,
} from '../src/content/trigger/contentEditable';

// Regression guard for the claude.ai / chatgpt.com class of editor (ProseMirror): a
// contenteditable host with block <p> children. Proves the surface-qualification,
// unsupported-heuristic, extraction, and routing logic all handle it correctly — so a
// live failure there is NOT in this logic (it points upstream, e.g. the content script
// not executing). See MANUAL_TESTING §2.

afterEach(() => {
  document.body.innerHTML = '';
});

/** Approximates claude/chatgpt's editor: <div contenteditable class="ProseMirror"><p>…</p></div>. */
function proseMirror(text: string): { host: HTMLElement; textNode: Text } {
  const host = document.createElement('div');
  host.className = 'ProseMirror';
  host.setAttribute('contenteditable', 'true');
  host.setAttribute('role', 'textbox');
  const p = document.createElement('p');
  const node = document.createTextNode(text);
  p.appendChild(node);
  host.appendChild(p);
  document.body.appendChild(host);
  return { host, textNode: node };
}

describe('ProseMirror editor surface (claude.ai / chatgpt.com shape)', () => {
  it('is recognized as an editing host', () => {
    const { host, textNode } = proseMirror('hello');
    expect(isContentEditableHost(host)).toBe(true);
    expect(editingHostOf(textNode)).toBe(host); // caret text node resolves to the host
  });

  it('is NOT caught by the unsupported-editor heuristic', () => {
    const { host } = proseMirror('hello');
    expect(isUnsupportedEditor(host)).toBe(false);
  });

  it('routes to the contenteditable insertion strategy (not null)', () => {
    const { host } = proseMirror('hello');
    expect(pickStrategy(host)?.name).toBe('contenteditable');
  });

  it('extracts text before the caret across the <p> child', () => {
    const { host, textNode } = proseMirror('hello //gr');
    expect(extractTextBeforeCaret(host, textNode, 10)).toBe('hello //gr');
  });

  it('detects the // trigger from a caret range inside the paragraph', () => {
    const { host, textNode } = proseMirror('hello //gr');
    const range = document.createRange();
    range.setStart(textNode, 10);
    range.collapse(true);
    expect(matchTriggerCE(host, range, '//')).toMatchObject({ query: 'gr', removeBefore: 4 });
  });
});
