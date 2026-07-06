import type { InsertionResult, InsertionStrategy } from './types';
import { isTextInput, replaceBeforeCaret } from './textField';

/** Insertion into text-like <input> elements. */
export class InputInsertionStrategy implements InsertionStrategy {
  readonly name = 'input';

  supports(el: Element): boolean {
    return isTextInput(el);
  }

  insert(el: HTMLElement, removeBefore: number, text: string): InsertionResult {
    if (!isTextInput(el)) return { ok: false, reason: 'unsupported' };
    if (!el.isConnected) return { ok: false, reason: 'detached' };
    replaceBeforeCaret(el, removeBefore, text);
    return { ok: true };
  }
}
