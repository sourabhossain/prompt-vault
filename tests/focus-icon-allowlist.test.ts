import { describe, expect, it, vi } from 'vitest';
import type { Message } from '../src/shared/messages';
import type { Prompt, Settings } from '../src/shared/types';

// focusIconMode "allowlist": the icon appears only when this frame's hostname matches an
// allowlist entry. jsdom's location.hostname is "localhost", so we list it here and expect
// the icon to appear on a qualifying field.

const settings: Settings = {
  triggerSequence: '//',
  contentEditableEnabled: true,
  showFocusIcon: true,
  focusIconMode: 'allowlist',
  focusIconAllowlist: ['localhost'],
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

describe('focus icon in allowlist mode on a listed host', () => {
  it('shows the icon when the hostname is on the allowlist', async () => {
    await import('../src/content/index');
    const el = document.createElement('textarea');
    el.getBoundingClientRect = () => new DOMRect(0, 100, 320, 40);
    document.body.appendChild(el);
    el.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
    await vi.waitFor(() => expect(iconHost()).toBeTruthy());
  });
});
