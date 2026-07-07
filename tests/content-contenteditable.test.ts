import { describe, expect, it, vi } from 'vitest';
import type { Message } from '../src/shared/messages';
import type { Prompt } from '../src/shared/types';

// Verifies content-level routing of contenteditable when the contentEditableEnabled
// setting is OFF: contenteditable stays inert (Phase-2 behavior, no popup, no prompt
// read), while plain text fields are unaffected.

const sent: Message[] = [];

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
      switch (message.type) {
        case 'GET_SETTINGS':
          return Promise.resolve({
            type: 'SETTINGS',
            // contenteditable disabled
            settings: { triggerSequence: '//', contentEditableEnabled: false, blocklist: [] },
          });
        case 'GET_PROMPTS':
          return Promise.resolve({ type: 'PROMPTS', prompts: [samplePrompt()] });
        default:
          return Promise.resolve({ type: 'OK' });
      }
    },
  },
};

const sentTypes = (): string[] => sent.map((m) => m.type);
const hostExists = (): boolean => !!document.querySelector('[data-prompt-vault-host]');
const tick = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

describe('content routing with contentEditableEnabled = false', () => {
  it('ignores contenteditable but still serves text fields', async () => {
    await import('../src/content/index');

    // contenteditable input with a trigger → must stay inert.
    const editor = document.createElement('div');
    editor.setAttribute('contenteditable', 'true');
    editor.textContent = '//';
    document.body.appendChild(editor);
    editor.dispatchEvent(new InputEvent('input', { bubbles: true }));

    await vi.waitFor(() => expect(sentTypes()).toContain('GET_SETTINGS'));
    await tick(60);
    expect(sentTypes()).not.toContain('GET_PROMPTS'); // CE gated off → no prompt read
    expect(hostExists()).toBe(false); // no popup host

    // A plain textarea is unaffected by the toggle.
    const ta = document.createElement('textarea');
    ta.value = '//';
    document.body.appendChild(ta);
    ta.setSelectionRange(2, 2);
    ta.dispatchEvent(new InputEvent('input', { bubbles: true }));

    await vi.waitFor(() => expect(sentTypes()).toContain('GET_PROMPTS'));
    await vi.waitFor(() => expect(hostExists()).toBe(true));
  });
});
