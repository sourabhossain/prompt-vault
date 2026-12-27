import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_SETTINGS } from '../src/shared/constants';
import type { OptionsContext } from '../src/options/context';
import { installFakeChrome, tick } from './helpers/fakeChrome';

// The Insights part reads this device's statistics after each render of its page. A failed
// read must not leave the part on "Loading" for good, and must not retry in a loop.

const en = (key: string): string =>
  (
    globalThis as unknown as { chrome: { i18n: { getMessage(k: string): string } } }
  ).chrome.i18n.getMessage(key);

afterEach(() => {
  vi.doUnmock('../src/shared/localData');
  vi.resetModules();
});

describe('Insights when its numbers cannot be read', () => {
  it('says so instead of "Loading" forever, and does not retry in a loop', async () => {
    vi.resetModules();
    installFakeChrome();
    const readInsights = vi.fn(async () => {
      throw new Error('read failed');
    });
    vi.doMock('../src/shared/localData', async (importOriginal) => ({
      ...(await importOriginal<typeof import('../src/shared/localData')>()),
      readInsights,
    }));
    const { buildInsights } = await import('../src/options/insights');
    const host = document.createElement('div');
    let renders = 0;
    const ctx = {
      state: { settings: { ...DEFAULT_SETTINGS, statsEnabled: true }, all: [], categories: [] },
      render: () => {
        renders++;
        host.replaceChildren(buildInsights(ctx));
      },
    } as unknown as OptionsContext;
    ctx.render();
    for (let i = 0; i < 10; i++) await tick(5);
    expect(host.textContent).toContain(en('toastActionFailed'));
    expect(host.querySelector('[aria-busy="true"]')).toBeNull();
    expect(renders).toBe(2);
    expect(readInsights).toHaveBeenCalledTimes(1);
    // The next render of the page (any later action) tries again.
    ctx.render();
    for (let i = 0; i < 10; i++) await tick(5);
    expect(readInsights).toHaveBeenCalledTimes(2);
  });
});
