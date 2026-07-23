import { describe, expect, it, vi } from 'vitest';
import type { Message } from '../src/shared/messages';
import type { Prompt, Settings } from '../src/shared/types';

// focusIconMode "allowlist" with a list that does NOT include this host (jsdom hostname is
// "localhost"). The floating icon must NOT appear, but the typed slash trigger must still
// open the popup: the trigger works on every site regardless of the icon mode.

const sent: Message[] = [];
const settings: Settings = {
  triggerSequence: '//',
  contentEditableEnabled: true,
  showFocusIcon: true,
  focusIconMode: 'allowlist',
  focusIconAllowlist: ['claude.ai'], // not "localhost"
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
      sent.push(message);
      if (message.type === 'GET_SETTINGS') return Promise.resolve({ type: 'SETTINGS', settings });
      if (message.type === 'GET_PROMPTS')
        return Promise.resolve({ type: 'PROMPTS', prompts: [samplePrompt()] });
      return Promise.resolve({ type: 'OK' });
    },
  },
};

const iconHost = () => document.querySelector('[data-prompt-vault-host][data-pv-icon-visible]');
const listOpen = () => document.querySelector('[data-prompt-vault-host][data-pv-mode="list"]');

describe('focus icon in allowlist mode on a non-listed host', () => {
  it('shows no icon on focus, but the typed trigger still opens the popup', async () => {
    await import('../src/content/index');
    const el = document.createElement('textarea');
    el.getBoundingClientRect = () => new DOMRect(0, 100, 320, 40);
    document.body.appendChild(el);

    // Focus: settings are read, but the host is not on the allowlist, so NO icon appears.
    el.focus();
    el.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
    await vi.waitFor(() => expect(sent.map((m) => m.type)).toContain('GET_SETTINGS'));
    await new Promise((r) => setTimeout(r, 40));
    expect(iconHost()).toBeNull();

    // The slash trigger works everywhere, independent of the icon mode.
    el.value = '//';
    el.setSelectionRange(2, 2);
    el.dispatchEvent(new InputEvent('input', { bubbles: true }));
    await vi.waitFor(() => expect(listOpen()).toBeTruthy());
  });
});
