import { describe, expect, it, vi } from 'vitest';
import type { Message } from '../src/shared/messages';
import type { Prompt, Settings } from '../src/shared/types';

// Feature C: the global-shortcut OPEN_BROWSE message. Verifies the message contract
// (a listener is registered) and the two outcomes: no-op with no focused field, open
// browse when a supported field is focused. One module per file (Vitest isolation).

const sent: Message[] = [];
let messageListener: ((m: unknown) => void) | null = null;
const settings: Settings = {
  triggerSequence: '//',
  contentEditableEnabled: true,
  showFocusIcon: true,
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
    onMessage: {
      addListener: (cb: (m: unknown) => void) => {
        messageListener = cb;
      },
    },
  },
};

const anyHost = () => document.querySelector('[data-prompt-vault-host]');
const tick = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

describe('OPEN_BROWSE command', () => {
  it('registers a listener, no-ops with no focused field, opens browse when one is focused', async () => {
    await import('../src/content/index');
    expect(typeof messageListener).toBe('function');

    // No editable field focused → do nothing visible.
    messageListener!({ type: 'OPEN_BROWSE' });
    await tick(30);
    expect(sent.map((m) => m.type)).not.toContain('GET_PROMPTS');
    expect(anyHost()).toBeNull();

    // Focus a supported field → browse opens (same pipeline as the icon click).
    const ta = document.createElement('textarea');
    document.body.appendChild(ta);
    ta.focus();
    messageListener!({ type: 'OPEN_BROWSE' });
    await vi.waitFor(() => expect(sent.map((m) => m.type)).toContain('GET_PROMPTS'));
    await vi.waitFor(() => expect(anyHost()).toBeTruthy());
  });
});
