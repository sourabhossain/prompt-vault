import { InputInsertionStrategy } from './input';
import { TextareaInsertionStrategy } from './textarea';
import type { InsertionStrategy } from './types';

// Order matters only if strategies overlap; these don't. contenteditable and canvas /
// custom-model editors (Google Docs, Monaco) are intentionally absent in Phase 2 — they
// resolve to null (unsupported) and the caller fails gracefully. contenteditable arrives
// in Phase 3.
const STRATEGIES: InsertionStrategy[] = [
  new InputInsertionStrategy(),
  new TextareaInsertionStrategy(),
];

export function pickStrategy(el: Element): InsertionStrategy | null {
  return STRATEGIES.find((s) => s.supports(el)) ?? null;
}
