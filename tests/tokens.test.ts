import { afterEach, describe, expect, it } from 'vitest';
import { injectTokens, tokensCss } from '../src/shared/ui/tokens';
import { POPUP_STYLES } from '../src/content/ui/styles';

afterEach(() => {
  document.getElementById('pv-tokens')?.remove();
});

describe('design tokens — single source consumed everywhere', () => {
  it('defines the accent, spacing scale, radii, and a first-class dark palette', () => {
    const css = tokensCss(':root');
    expect(css).toContain('--pv-accent');
    expect(css).toContain('--pv-space-4: 16px');
    expect(css).toContain('--pv-radius-popup');
    expect(css).toContain('prefers-color-scheme: dark');
    expect(css).toContain('prefers-reduced-motion: reduce');
  });

  it('scopes to the given selector (:root for pages, :host for shadow)', () => {
    expect(tokensCss(':host')).toContain(':host {');
    expect(tokensCss(':root')).toContain(':root {');
  });

  it('is consumed by extension pages via injectTokens (idempotent)', () => {
    injectTokens(document);
    const style = document.getElementById('pv-tokens');
    expect(style?.textContent).toContain('--pv-accent');
    injectTokens(document); // second call must not duplicate
    expect(document.querySelectorAll('#pv-tokens')).toHaveLength(1);
  });

  it('is mirrored into the shadow-DOM content styles, which then consume it', () => {
    expect(POPUP_STYLES).toContain(':host {'); // tokens block prepended
    expect(POPUP_STYLES).toContain('--pv-accent');
    expect(POPUP_STYLES).toContain('var(--pv-'); // components reference the tokens
  });
});
