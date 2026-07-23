import { describe, expect, it, vi } from 'vitest';
import type { Message } from '../src/shared/messages';
import type { Prompt, Settings } from '../src/shared/types';

// Regression: the focus icon must come back when the suggestion popup closes while a supported
// field still holds focus, even after the icon's internal field reference was cleared. An overlay
// that takes focus (browse search / variable form) fires a focusout that schedules the grace-hide;
// once that fires, the reference is null, and the old close path (which keyed off it) never
// restored the icon, so it vanished permanently. closePopup now restores from the focused element.

const settings: Settings = {
  triggerSequence: '//',
  contentEditableEnabled: true,
  showFocusIcon: true,
  focusIconMode: 'all',
  focusIconAllowlist: [],
  blocklist: [],
  backupHintDismissed: false,
};

function samplePrompt(): Prompt {
  return {
    id: 'p1',
    title: 'Greeting',
    body: 'Hello!',
    category: 'general',
    tags: [],
    pinned: false,
    createdAt: 1,
    updatedAt: 1,
    lastUsedAt: 1,
    usageCount: 0,
  };
}

(globalThis as unknown as { chrome: unknown }).chrome = {
  runtime: {
    sendMessage: (message: Message) => {
      if (message.type === 'GET_SETTINGS') return Promise.resolve({ type: 'SETTINGS', settings });
      if (message.type === 'GET_PROMPTS')
        return Promise.resolve({ type: 'PROMPTS', prompts: [samplePrompt()] });
      return Promise.resolve({ type: 'OK' });
    },
  },
};

const iconHost = () => document.querySelector('[data-prompt-vault-host][data-pv-icon-visible]');
const listOpen = () => document.querySelector('[data-prompt-vault-host][data-pv-mode="list"]');

function qualifyingField(): HTMLTextAreaElement {
  const el = document.createElement('textarea');
  el.getBoundingClientRect = () => new DOMRect(0, 100, 320, 40);
  document.body.appendChild(el);
  return el;
}

describe('focus icon restored after the popup closes with the field still focused', () => {
  it('reappears on the focused field even after the grace-hide cleared its field reference', async () => {
    await import('../src/content/index');
    const el = qualifyingField();

    // Focus the field: the icon appears.
    el.focus();
    el.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
    await vi.waitFor(() => expect(iconHost()).toBeTruthy());

    // Reproduce the state an overlay leaves behind: a focusout schedules the grace-hide, which
    // then fires and clears the icon's field reference. The element itself keeps focus (as it
    // does once the overlay hands focus back). Wait until the icon is actually hidden.
    el.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
    await vi.waitFor(() => expect(iconHost()).toBeNull());

    // Open the suggestion popup (typed trigger), then dismiss it with Escape. Focus never left
    // the field, and no focusin fires on dismiss, so only closePopup can bring the icon back.
    el.value = '//';
    el.setSelectionRange(2, 2);
    el.dispatchEvent(new InputEvent('input', { bubbles: true }));
    await vi.waitFor(() => expect(listOpen()).toBeTruthy());
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));

    // The icon returns, anchored to the still-focused field (the regression).
    await vi.waitFor(() => expect(iconHost()).toBeTruthy());
  });
});
