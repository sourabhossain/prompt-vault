import { ContentEditableInsertionStrategy } from './contentEditable';
import { InputInsertionStrategy } from './input';
import { TextareaInsertionStrategy } from './textarea';
import type { InsertionStrategy } from './types';

// A detector picks the strategy for an element. Input/textarea come first (most specific);
// contenteditable is last and self-excludes canvas/custom-model editors (Monaco,
// CodeMirror, Google Docs) via isUnsupportedEditor, so those resolve to null (graceful).
const STRATEGIES: InsertionStrategy[] = [
  new InputInsertionStrategy(),
  new TextareaInsertionStrategy(),
  new ContentEditableInsertionStrategy(),
];

export function pickStrategy(el: Element): InsertionStrategy | null {
  return STRATEGIES.find((s) => s.supports(el)) ?? null;
}
