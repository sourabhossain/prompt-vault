import { pickStrategy } from './detect';
import type { InsertionResult } from './types';

export type { InsertionResult, InsertionStrategy } from './types';
export { pickStrategy };

/**
 * Insert `text` into `el`, replacing `removeBefore` UTF-16 code units before the caret
 * (`consumed` is that exact text when known). Returns a typed failure (never throws) when
 * the surface is unsupported or detached.
 */
export function insertText(
  el: HTMLElement,
  removeBefore: number,
  text: string,
  consumed?: string,
): InsertionResult {
  const strategy = pickStrategy(el);
  if (!strategy) return { ok: false, reason: 'unsupported' };
  try {
    return strategy.insert(el, removeBefore, text, consumed);
  } catch {
    return { ok: false, reason: 'unsupported' };
  }
}
