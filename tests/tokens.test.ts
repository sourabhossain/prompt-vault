import { afterEach, describe, expect, it } from 'vitest';
import { injectTokens, tokensCss } from '../src/shared/ui/tokens';
import { POPUP_STYLES } from '../src/content/ui/styles';

afterEach(() => {
  document.getElementById('pv-tokens')?.remove();
});

describe('design tokens: single source consumed everywhere', () => {
  it('defines the accent, spacing scale, radii, and a first-class dark palette', () => {
    const css = tokensCss(':root');
    expect(css).toContain('--pv-accent');
    expect(css).toContain('--pv-space-4: 16px');
    expect(css).toContain('--pv-radius-popup');
    expect(css).toContain('prefers-color-scheme: dark');
    expect(css).toContain('prefers-reduced-motion: reduce');
  });

  it("extension pages follow the browser's text size; the in-page UI keeps fixed sizes", () => {
    // Chrome's "Font size" setting changes the root size: rem follows it, px does not. Inside
    // someone else's page, rem would follow that site's root size instead, so it stays px.
    const page = tokensCss(':root');
    for (const token of ['fs-meta', 'fs-body', 'fs-title', 'fs-page', 'control-h', 'row-h'])
      expect(page).toMatch(new RegExp(`--pv-${token}: [\\d.]+rem;`));
    expect(page).not.toMatch(/--pv-fs-[a-z]+: \d+px/);
    expect(tokensCss(':host')).toMatch(/--pv-fs-body: 13px/);
    expect(tokensCss(':host')).not.toMatch(/--pv-fs-[a-z]+: [\d.]+rem/);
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

// WCAG 1.4.11 (non-text contrast): a text field's outline is the cue that it is a field, so it
// needs 3:1 against every surface a field sits on, in both palettes (PV-036).
describe('form field outlines', () => {
  const appCss = Object.values(
    import.meta.glob<string>('../src/shared/ui/app.css', {
      query: '?raw',
      import: 'default',
      eager: true,
    }),
  )[0]!;
  const optionsCss = Object.values(
    import.meta.glob<string>('../src/options/options.css', {
      query: '?raw',
      import: 'default',
      eager: true,
    }),
  )[0]!;

  const luminance = (hex: string): number => {
    const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
    const [r, g, b] = c.map((x) => (x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
  };
  const ratio = (a: string, b: string): number => {
    const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p);
    return (x! + 0.05) / (y! + 0.05);
  };
  const palette = (theme: 'light' | 'dark'): Record<string, string> => {
    const css = tokensCss(':root');
    const block = css.slice(css.indexOf(`[data-theme="${theme}"]`));
    const body = block.slice(block.indexOf('{') + 1, block.indexOf('}'));
    return Object.fromEntries(
      [...body.matchAll(/(--pv-[\w-]+):\s*(#[0-9a-f]{6})\b/gi)].map((m) => [m[1], m[2]]),
    );
  };

  for (const theme of ['light', 'dark'] as const) {
    it(`reaches 3:1 against every page surface (${theme})`, () => {
      const p = palette(theme);
      const edge = p['--pv-field-edge'];
      expect(edge, '--pv-field-edge must be a hex colour').toMatch(/^#[0-9a-f]{6}$/i);
      for (const surface of ['--pv-bg', '--pv-surface', '--pv-surface-hover', '--pv-elevated'])
        expect(ratio(edge!, p[surface]!), `${theme} ${surface}`).toBeGreaterThanOrEqual(3);
    });
  }

  for (const theme of ['light', 'dark'] as const) {
    it(`gives the Delete confirm button readable text (${theme})`, () => {
      const p = palette(theme);
      const [fg, bg] = [p['--pv-danger-btn-fg'], p['--pv-danger-btn-bg']];
      expect(fg, '--pv-danger-btn-fg must be a hex colour').toMatch(/^#[0-9a-f]{6}$/i);
      expect(bg, '--pv-danger-btn-bg must be a hex colour').toMatch(/^#[0-9a-f]{6}$/i);
      expect(ratio(fg!, bg!)).toBeGreaterThanOrEqual(4.5);
    });
  }

  it('is the outline of page fields, in-page fields and the library search', () => {
    const rule = (css: string, selector: string): string => {
      const at = css.indexOf(selector);
      return css.slice(at, css.indexOf('}', at));
    };
    expect(rule(appCss, '.input,\n.control {')).toContain('border: 1px solid var(--pv-field-edge)');
    expect(rule(POPUP_STYLES, '.pv-field-input {')).toContain(
      'border: 1px solid var(--pv-field-edge)',
    );
    expect(rule(optionsCss, '.list-pane .search {')).toContain(
      'border-color: var(--pv-field-edge)',
    );
  });
});
