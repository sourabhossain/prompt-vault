import { describe, expect, it } from 'vitest';
import { renderEditor } from '../src/shared/ui/editor';

describe('editor Escape and an open menu', () => {
  it('Escape from an option of an open menu closes only the menu, not the editor', () => {
    let cancelled = 0;
    const h = renderEditor({
      prompt: null,
      categories: [{ id: 'general', name: 'General', createdAt: 0 }],
      takenShortcuts: new Set<string>(),
      onSave: () => undefined,
      onCancel: () => {
        cancelled += 1;
      },
    });
    document.body.append(h.element);
    // A customizable select sends keys from the <option> under the keyboard.
    for (const option of h.element.querySelectorAll('select option'))
      option.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(cancelled).toBe(0);
    const body = h.element.querySelector('textarea') as HTMLTextAreaElement;
    body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(cancelled).toBe(1);
    h.element.remove();
  });
});
