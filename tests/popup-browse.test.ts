import { afterEach, describe, expect, it } from 'vitest';
import { SuggestionPopup } from '../src/content/ui/suggestionPopup';
import type { Prompt } from '../src/shared/types';

// Uses the `open` shadow test seam so the closed-in-production popup can be inspected.

afterEach(() => {
  document.querySelectorAll('[data-prompt-vault-host]').forEach((el) => el.remove());
});

function mkPrompt(id: string, title: string): Prompt {
  return {
    id,
    title,
    body: `body of ${title}`,
    category: 'general',
    tags: [],
    pinned: false,
    createdAt: 0,
    updatedAt: 0,
    lastUsedAt: 0,
    usageCount: 0,
  };
}

function shadowOf(): ShadowRoot {
  const host = document.querySelector('[data-prompt-vault-host]');
  if (!host?.shadowRoot) throw new Error('no open shadow root');
  return host.shadowRoot;
}

describe('SuggestionPopup — focus icon', () => {
  it('toggles the icon and reflects it on the host', () => {
    const popup = new SuggestionPopup('open');
    expect(popup.iconVisible).toBe(false);
    popup.showIcon(new DOMRect(0, 100, 300, 40), () => undefined);
    expect(popup.iconVisible).toBe(true);
    expect(document.querySelector('[data-prompt-vault-host][data-pv-icon-visible]')).toBeTruthy();
    popup.hideIcon();
    expect(popup.iconVisible).toBe(false);
    expect(document.querySelector('[data-prompt-vault-host][data-pv-icon-visible]')).toBeNull();
  });
});

describe('SuggestionPopup — browse mode', () => {
  const all = [mkPrompt('1', 'Email reply'), mkPrompt('2', 'Bug report'), mkPrompt('3', 'Standup')];

  it('opens with the full list, filters, and inserts on click', () => {
    const picked: Prompt[] = [];
    const popup = new SuggestionPopup('open');
    popup.showBrowse(
      {
        filter: (q) =>
          q.trim() ? all.filter((p) => p.title.toLowerCase().includes(q.toLowerCase())) : all,
        onPick: (p) => picked.push(p),
        onClose: () => undefined,
      },
      new DOMRect(0, 100, 300, 40),
    );

    const root = shadowOf();
    expect(root.querySelector('.pv-browse-search')).toBeTruthy();
    expect(root.querySelectorAll('.pv-item')).toHaveLength(3); // full list

    const search = root.querySelector<HTMLInputElement>('.pv-browse-search')!;
    search.value = 'bug';
    search.dispatchEvent(new Event('input', { bubbles: true }));
    expect(root.querySelectorAll('.pv-item')).toHaveLength(1);

    root.querySelector<HTMLElement>('.pv-item')!.click();
    expect(picked.map((p) => p.id)).toEqual(['2']);
  });

  it('toggles pin on the selected item with Alt+Enter (not plain Enter)', () => {
    const picked: Prompt[] = [];
    const pinned: Prompt[] = [];
    const popup = new SuggestionPopup('open');
    popup.showBrowse(
      {
        filter: () => all,
        onPick: (p) => picked.push(p),
        onClose: () => undefined,
        onTogglePin: (p) => pinned.push(p),
      },
      new DOMRect(0, 100, 300, 40),
    );
    const search = shadowOf().querySelector<HTMLInputElement>('.pv-browse-search')!;

    // Enter is matched on e.key (Option/Alt never remaps it), with code set for realism.
    search.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', altKey: true, bubbles: true }),
    );
    expect(pinned.map((p) => p.id)).toEqual(['1']); // first item pinned, not inserted
    expect(picked).toHaveLength(0);

    search.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', bubbles: true }),
    );
    expect(picked.map((p) => p.id)).toEqual(['1']); // plain Enter still inserts
    expect(pinned).toHaveLength(1);
  });

  it('copies on Alt+C by physical key code — macOS Option+C sends key "ç" (no leak)', () => {
    const copied: Prompt[] = [];
    const popup = new SuggestionPopup('open');
    popup.showBrowse(
      {
        filter: () => all,
        onPick: () => undefined,
        onClose: () => undefined,
        onCopy: (p) => {
          copied.push(p);
          return Promise.resolve(true);
        },
      },
      new DOMRect(0, 100, 300, 40),
    );
    const search = shadowOf().querySelector<HTMLInputElement>('.pv-browse-search')!;

    // macOS Option+C: key is the accented character, but code is still the physical KeyC.
    const macEvent = new KeyboardEvent('keydown', {
      key: 'ç',
      code: 'KeyC',
      altKey: true,
      bubbles: true,
      cancelable: true,
    });
    search.dispatchEvent(macEvent);

    expect(copied.map((p) => p.id)).toEqual(['1']);
    expect(macEvent.defaultPrevented).toBe(true); // the "ç" never reaches the search box
  });

  it('shows the save-selection row only when a selection is provided', () => {
    const popupNoSel = new SuggestionPopup('open');
    popupNoSel.showBrowse(
      { filter: () => all, onPick: () => undefined, onClose: () => undefined },
      new DOMRect(0, 100, 300, 40),
    );
    // No selection => no save row; the list is unchanged.
    expect(shadowOf().querySelector('.pv-save-item')).toBeNull();
    expect(shadowOf().querySelectorAll('.pv-item')).toHaveLength(3);
    document.querySelectorAll('[data-prompt-vault-host]').forEach((el) => el.remove());

    let saved = 0;
    const popup = new SuggestionPopup('open');
    popup.showBrowse(
      {
        filter: () => all,
        onPick: () => undefined,
        onClose: () => undefined,
        saveSelection: { preview: 'some selected text', onSave: () => (saved += 1) },
      },
      new DOMRect(0, 100, 300, 40),
    );
    const root = shadowOf();
    const saveRow = root.querySelector<HTMLElement>('.pv-save-item');
    expect(saveRow).toBeTruthy();
    expect(saveRow?.textContent).toContain('Save selected text as prompt');
    expect(saveRow?.textContent).toContain('some selected text');
    // The row sits above the prompts and is reflected on the host for state visibility.
    expect(document.querySelector('[data-prompt-vault-host][data-pv-save-row]')).toBeTruthy();

    // Clicking the row triggers the (reused) save action.
    saveRow!.click();
    expect(saved).toBe(1);
  });

  it('keeps Enter inserting the top prompt; ArrowUp reaches the save row, Enter saves', () => {
    const picked: Prompt[] = [];
    let saved = 0;
    const popup = new SuggestionPopup('open');
    popup.showBrowse(
      {
        filter: () => all,
        onPick: (p) => picked.push(p),
        onClose: () => undefined,
        saveSelection: { preview: 'clip', onSave: () => (saved += 1) },
      },
      new DOMRect(0, 100, 300, 40),
    );
    const search = shadowOf().querySelector<HTMLInputElement>('.pv-browse-search')!;

    // Default selection is the first PROMPT, so Enter inserts it (save row does not hijack Enter).
    search.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    expect(picked.map((p) => p.id)).toEqual(['1']);
    expect(saved).toBe(0);

    // ArrowUp moves to the save row; Enter now runs the save action, not an insert.
    search.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true }));
    search.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    expect(saved).toBe(1);
    expect(picked).toHaveLength(1); // no extra insert
  });

  it('reports the close reason from Escape', () => {
    let reason = '';
    const popup = new SuggestionPopup('open');
    popup.showBrowse(
      { filter: () => all, onPick: () => undefined, onClose: (r) => (reason = r) },
      new DOMRect(),
    );
    shadowOf()
      .querySelector<HTMLInputElement>('.pv-browse-search')!
      .dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(reason).toBe('escape');
  });
});
