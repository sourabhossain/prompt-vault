import { afterEach, describe, expect, it, vi } from 'vitest';
import { clipboardText, copyPromptBody } from '../src/shared/clipboard';

describe('clipboardText — what goes on the clipboard', () => {
  it('copies {{name}} and {{clipboard}} placeholders VERBATIM (does not resolve)', () => {
    const body = 'Hi {{name}}, paste {{clipboard}} here.';
    expect(clipboardText(body)).toBe('Hi {{name}}, paste {{clipboard}} here.');
  });

  it('strips {{cursor}} (meaningless outside insertion), including spaced variants', () => {
    expect(clipboardText('before{{cursor}}after')).toBe('beforeafter');
    expect(clipboardText('a {{ cursor }} b')).toBe('a  b');
    expect(clipboardText('{{cursor}}{{cursor}}x')).toBe('x');
  });

  it('leaves a plain body untouched', () => {
    expect(clipboardText('just text')).toBe('just text');
  });
});

describe('copyPromptBody', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('writes the stripped body and returns ok on success', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { clipboard: { writeText } });

    const res = await copyPromptBody({ body: 'Draft {{cursor}} for {{name}}' });
    expect(res.ok).toBe(true);
    expect(writeText).toHaveBeenCalledWith('Draft  for {{name}}');
  });

  it('returns { ok: false, error } when the clipboard API rejects (never throws)', async () => {
    const writeText = vi.fn().mockRejectedValue(new Error('denied'));
    vi.stubGlobal('navigator', { clipboard: { writeText } });

    const res = await copyPromptBody({ body: 'x' });
    expect(res.ok).toBe(false);
    expect(res.error).toBe('denied');
  });
});
