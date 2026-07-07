import { describe, expect, it, vi } from 'vitest';
import type { Message } from '../src/shared/messages';
import type { Prompt } from '../src/shared/types';

// Verifies the content script's LAZY initialization (important because all_frames injects
// it into every iframe): no storage reads at load, the first read only on first field
// input, and no prompt read / Shadow DOM host / caret mirror until a trigger is typed.

const sent: Message[] = [];

function samplePrompt(): Prompt {
  return {
    id: 'p1',
    title: 'Greeting',
    body: 'Hello there!',
    category: 'general',
    tags: [],
    pinned: false,
    createdAt: 1,
    updatedAt: 1,
    lastUsedAt: 1,
    usageCount: 0,
  };
}

// Install a chrome.runtime.sendMessage mock BEFORE importing the content module.
(globalThis as unknown as { chrome: unknown }).chrome = {
  runtime: {
    sendMessage: (message: Message) => {
      sent.push(message);
      switch (message.type) {
        case 'GET_SETTINGS':
          return Promise.resolve({
            type: 'SETTINGS',
            settings: { triggerSequence: '//', contentEditableEnabled: true, blocklist: [] },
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

function typeInto(el: HTMLTextAreaElement, value: string): void {
  el.value = value;
  el.setSelectionRange(value.length, value.length);
  el.dispatchEvent(new InputEvent('input', { bubbles: true }));
}

describe('content script lazy initialization', () => {
  it('reads storage only on first input, and builds the popup only on a trigger', async () => {
    // Phase 0: module load — a single passive input listener, nothing observable.
    await import('../src/content/index');
    expect(sent).toHaveLength(0);
    expect(hostExists()).toBe(false);

    const ta = document.createElement('textarea');
    document.body.appendChild(ta);

    // Phase 1: first input WITHOUT a trigger — settings read happens, but nothing else.
    typeInto(ta, 'hello');
    await vi.waitFor(() => expect(sentTypes()).toContain('GET_SETTINGS'));
    await tick(60); // let the debounced update run
    expect(sentTypes()).not.toContain('GET_PROMPTS'); // no trigger => no prompt read
    expect(hostExists()).toBe(false); // no Shadow DOM host / caret mirror yet

    // Phase 2: type the trigger — now prompts are fetched and the popup host is created.
    typeInto(ta, '//');
    await vi.waitFor(() => expect(sentTypes()).toContain('GET_PROMPTS'));
    await vi.waitFor(() => expect(hostExists()).toBe(true));
  });
});
