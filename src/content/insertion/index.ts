import { pickStrategy } from './detect';
import type { InsertionResult } from './types';

export type { InsertionResult, InsertionStrategy } from './types';
export { pickStrategy };

/**
 * Insert `text` into `el`, replacing `removeBefore` characters before the caret.
 * Returns a typed failure (never throws) when the surface is unsupported or detached.
 */
export function insertText(el: HTMLElement, removeBefore: number, text: string): InsertionResult {
  const strategy = pickStrategy(el);
  if (!strategy) return { ok: false, reason: 'unsupported' };
  return strategy.insert(el, removeBefore, text);
}
