import { describe, expect, it, vi } from 'vitest';
import type { Message } from '../src/shared/messages';
import type { Settings } from '../src/shared/types';

// focusIconMode = "off" → no icon on any field (settings still read once).

const sent: Message[] = [];
const settings: Settings = {
  triggerSequence: '//',
  contentEditableEnabled: true,
  showFocusIcon: false,
  focusIconMode: 'off',
  focusIconAllowlist: [],
  blocklist: [],
  backupHintDismissed: false,
};

(globalThis as unknown as { chrome: unknown }).chrome = {
  runtime: {
    sendMessage: (message: Message) => {
      sent.push(message);
      if (message.type === 'GET_SETTINGS') return Promise.resolve({ type: 'SETTINGS', settings });
      return Promise.resolve({ type: 'OK' });
    },
  },
};

describe('focus icon disabled via settings', () => {
  it('never shows the icon but still reads settings', async () => {
    await import('../src/content/index');
    const ta = document.createElement('textarea');
    ta.getBoundingClientRect = () => new DOMRect(0, 100, 320, 40);
    document.body.appendChild(ta);
    ta.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));

    await vi.waitFor(() => expect(sent.map((m) => m.type)).toContain('GET_SETTINGS'));
    await new Promise((r) => setTimeout(r, 40));
    expect(document.querySelector('[data-prompt-vault-host]')).toBeNull();
  });
});
