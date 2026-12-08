import { describe, expect, it } from 'vitest';
import { isInjectableTab, shouldInjectIntoOpenTabs } from '../src/background/injectOpenTabs';

describe('injecting into tabs that are already open', () => {
  it('runs after install and update only', () => {
    expect(shouldInjectIntoOpenTabs('install')).toBe(true);
    expect(shouldInjectIntoOpenTabs('update')).toBe(true);
    expect(shouldInjectIntoOpenTabs('chrome_update')).toBe(false);
    expect(shouldInjectIntoOpenTabs('shared_module_update')).toBe(false);
  });

  it('targets web pages and local files', () => {
    expect(isInjectableTab({ id: 1, url: 'https://chatgpt.com/' })).toBe(true);
    expect(isInjectableTab({ id: 2, url: 'http://intranet.local/form' })).toBe(true);
    expect(isInjectableTab({ id: 3, url: 'file:///home/me/notes.html' })).toBe(true);
  });

  it('skips pages Chrome would refuse, unknown URLs and discarded tabs', () => {
    expect(isInjectableTab({ id: 4, url: 'chrome://settings/' })).toBe(false);
    expect(isInjectableTab({ id: 5, url: 'chrome-extension://abc/src/options/index.html' })).toBe(
      false,
    );
    expect(isInjectableTab({ id: 6, url: 'about:blank' })).toBe(false);
    expect(isInjectableTab({ id: 7 })).toBe(false);
    expect(isInjectableTab({ url: 'https://example.com/' })).toBe(false);
    expect(isInjectableTab({ id: 8, url: 'https://example.com/', discarded: true })).toBe(false);
  });
});
