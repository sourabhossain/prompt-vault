// Editors we deliberately do NOT touch: they render text on a canvas or manage their own
// text model, so a DOM/Selection insert would either do nothing or corrupt them. Matching
// here makes the strategy return the typed `unsupported` result (graceful no-op).
//
// Heuristics (documented in README known-limitations):
//   - Monaco (VS Code web, many IDEs):        .monaco-editor
//   - CodeMirror 6 / 5:                        .cm-editor / .CodeMirror
//   - Google Docs (canvas-based Kix editor):   .kix-appview-editor, host docs.google.com
import { frameHostname } from '../frameHost';

const UNSUPPORTED_SELECTOR = [
  '.monaco-editor',
  '.cm-editor',
  '.CodeMirror',
  '.kix-appview-editor',
].join(',');

export function isUnsupportedEditor(el: Element): boolean {
  if (el.closest(UNSUPPORTED_SELECTOR)) return true;
  // Docs takes typing in an about:blank iframe, whose own hostname is empty: look through it.
  const win = el.ownerDocument.defaultView;
  if (win && frameHostname(win) === 'docs.google.com') return true;
  return false;
}
