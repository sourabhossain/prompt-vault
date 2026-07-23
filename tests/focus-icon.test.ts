import { describe, expect, it, vi } from 'vitest';
import type { Message } from '../src/shared/messages';
import type { Prompt, Settings } from '../src/shared/types';

// Content-integration test for the focus icon when it is enabled for this site (mode
// "all", so the jsdom hostname qualifies). One module per file (Vitest isolates files),
// so lazy-init "before first focus" can be asserted cleanly.

const sent: Message[] = [];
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
      sent.push(message);
      if (message.type === 'GET_SETTINGS') return Promise.resolve({ type: 'SETTINGS', settings });
      if (message.type === 'GET_PROMPTS')
        return Promise.resolve({ type: 'PROMPTS', prompts: [samplePrompt()] });
      return Promise.resolve({ type: 'OK' });
    },
  },
};

const iconHost = () => document.querySelector('[data-prompt-vault-host][data-pv-icon-visible]');
const anyHost = () => document.querySelector('[data-prompt-vault-host]');

function field(width: number, height: number, tag: 'textarea' | 'input'): HTMLElement {
  const el = document.createElement(tag);
  if (tag === 'input') (el as HTMLInputElement).type = 'text';
  el.getBoundingClientRect = () => new DOMRect(0, 100, width, height);
  document.body.appendChild(el);
  return el;
}

describe('focus icon (enabled for this site)', () => {
  it('does nothing before focus, shows on a qualifying field, hides on a small field', async () => {
    await import('../src/content/index');
    // Lazy: no work before first focus.
    expect(sent).toHaveLength(0);
    expect(anyHost()).toBeNull();

    // Qualifying field → settings read + icon shown.
    field(320, 40, 'textarea').dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
    await vi.waitFor(() => expect(iconHost()).toBeTruthy());
    expect(sent.map((m) => m.type)).toContain('GET_SETTINGS');
    expect(sent.map((m) => m.type)).not.toContain('GET_PROMPTS'); // browse not opened yet

    // Small (search-box-like) field → icon suppressed.
    field(50, 18, 'input').dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
    await vi.waitFor(() => expect(iconHost()).toBeNull());
  });
});
