import type { InsertionResult, InsertionStrategy } from './types';
import { isTextArea, replaceBeforeCaret } from './textField';

/** Insertion into <textarea> elements. */
export class TextareaInsertionStrategy implements InsertionStrategy {
  readonly name = 'textarea';

  supports(el: Element): boolean {
    return isTextArea(el);
  }

  insert(el: HTMLElement, removeBefore: number, text: string): InsertionResult {
    if (!isTextArea(el)) return { ok: false, reason: 'unsupported' };
    if (!el.isConnected) return { ok: false, reason: 'detached' };
    replaceBeforeCaret(el, removeBefore, text);
    return { ok: true };
  }
}
