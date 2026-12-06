// Single source of truth for the design system. Consumed by the extension pages
// (injected into <head> via injectTokens) and mirrored into the content UI's closed
// Shadow DOM (prepended to POPUP_STYLES). No component hardcodes colors/sizes/durations —
// everything references a --pv-* custom property defined here.
//
// Identity: a warm-graphite neutral ramp does ~90% of the work; a single burnt-amber
// accent (evoking a highlighter marking text — the product's core act) is used ONLY for the
// primary action, selection, and focus. No violet, no gradients, no pills.

// Mode-independent tokens: spacing (4px scale), radius, type scale, density, elevation, motion.
const STRUCTURE = `
  /* Bangla-capable fallbacks follow the Latin stack so mixed-script text renders cleanly. */
  --pv-font: system-ui, -apple-system, 'Segoe UI', Roboto, 'Noto Sans Bengali', 'Hind Siliguri',
    'Nirmala UI', 'Vrinda', sans-serif;
  --pv-font-mono: ui-monospace, SFMono-Regular, Menlo, 'Cascadia Code', monospace;

  --pv-space-1: 4px;
  --pv-space-2: 8px;
  --pv-space-3: 12px;
  --pv-space-4: 16px;
  --pv-space-5: 20px;
  --pv-space-6: 24px;
  --pv-space-7: 32px;

  --pv-fs-meta: 11px;
  --pv-fs-secondary: 12px;
  --pv-fs-body: 13px;
  --pv-fs-emphasis: 14px;
  --pv-fs-title: 16px;
  --pv-lh: 1.45;

  /* Dense by design (premium productivity UI is compact). */
  --pv-control-h: 28px;
  --pv-row-h: 44px;

  --pv-radius-control: 6px;
  --pv-radius-card: 8px;
  --pv-radius-popup: 10px;

  /* One refined floating shadow for popups; nothing else casts a shadow. */
  --pv-shadow-resting: 0 1px 2px rgba(0, 0, 0, 0.06);
  --pv-shadow-floating: 0 6px 24px -6px rgba(0, 0, 0, 0.22), 0 2px 6px -3px rgba(0, 0, 0, 0.12);

  --pv-dur: 140ms;
  --pv-dur-fast: 80ms;
  --pv-ease: cubic-bezier(0.2, 0, 0, 1);
`;

// Light palette — warm graphite neutrals + one burnt-amber accent. AA verified for body and
// muted metadata text on bg/surface.
const LIGHT = `
  --pv-bg: #fcfcfb;
  --pv-surface: #f4f3f1;
  --pv-surface-hover: #eceae6;
  --pv-elevated: #ffffff;
  --pv-border: #e6e4e0;
  --pv-border-strong: #d3d0ca;
  --pv-divider: rgba(28, 27, 26, 0.08);
  --pv-fill-hover: rgba(28, 27, 26, 0.04);
  --pv-fill-selected: rgba(28, 27, 26, 0.06);
  --pv-scrollbar-thumb: rgba(28, 27, 26, 0.18);
  --pv-surface-blur: rgba(244, 243, 241, 0.98);
  --pv-fg: #1c1b1a;
  --pv-fg-muted: #57544f;
  --pv-fg-subtle: #6f6b64;
  --pv-accent: #b45309;
  --pv-accent-fg: #ffffff;
  --pv-accent-tint: #f9efe2;
  --pv-danger: #b42318;
  --pv-danger-fg: #ffffff;
  --pv-warn-bg: #fbf0df;
  --pv-warn-fg: #7a4b12;
  --pv-ok-bg: #e7f0e4;
  --pv-ok-fg: #2f5233;
  --pv-info-bg: #eceae6;
  --pv-info-fg: #57544f;
  --pv-focus-ring: #b45309;
`;

// Dark palette — designed independently (not an inversion); warm near-black graphite with a
// lighter amber that carries contrast on dark. AA verified.
const DARK = `
  --pv-bg: #191817;
  --pv-surface: #201f1d;
  --pv-surface-hover: #2a2825;
  --pv-elevated: #24221f;
  --pv-border: #34322e;
  --pv-border-strong: #45423d;
  --pv-divider: rgba(237, 235, 231, 0.09);
  /* White-on-dark overlays read fainter than black-on-light at equal alpha, so the dark
     hover/selected fills are nudged up slightly for perceptual parity with the light spec. */
  --pv-fill-hover: rgba(237, 235, 231, 0.06);
  --pv-fill-selected: rgba(237, 235, 231, 0.09);
  --pv-scrollbar-thumb: rgba(237, 235, 231, 0.2);
  --pv-surface-blur: rgba(32, 31, 29, 0.98);
  --pv-fg: #edebe7;
  --pv-fg-muted: #a8a39b;
  --pv-fg-subtle: #8b857c;
  --pv-accent: #e8a44c;
  --pv-accent-fg: #191817;
  --pv-accent-tint: #362a1a;
  --pv-danger: #f97066;
  --pv-danger-fg: #191817;
  --pv-warn-bg: #3a2c12;
  --pv-warn-fg: #f5ce85;
  --pv-ok-bg: #16281a;
  --pv-ok-fg: #b4dab8;
  --pv-info-bg: #2a2825;
  --pv-info-fg: #a8a39b;
  --pv-focus-ring: #e8a44c;
`;

// Comfortable density: larger controls/rows and type for users who prefer more air.
const COMFORTABLE = `
  --pv-fs-meta: 12px;
  --pv-fs-secondary: 13px;
  --pv-fs-body: 14px;
  --pv-fs-emphasis: 15px;
  --pv-fs-title: 17px;
  --pv-lh: 1.55;
  --pv-control-h: 32px;
  --pv-row-h: 52px;
`;

/**
 * Build the token block for a given root selector (`:root` for pages, `:host` for shadow).
 *
 * Theme: follows the OS by default; `[data-theme="light"|"dark"]` on the root forces one.
 * Density: `[data-density="comfortable"]` enlarges type and controls. Bangla text gets a
 * slightly taller line-height via `:lang(bn)` because its conjuncts and vowel signs stack.
 */
export function tokensCss(selector: string): string {
  const attr = (a: string): string =>
    selector === ':host' ? `:host([${a}])` : `${selector}[${a}]`;
  return `
${selector} {
  color-scheme: light dark;
  ${STRUCTURE}
  ${LIGHT}
}
@media (prefers-color-scheme: dark) {
  ${selector} { ${DARK} }
}
${attr('data-theme="light"')} { color-scheme: light; ${LIGHT} }
${attr('data-theme="dark"')} { color-scheme: dark; ${DARK} }
${attr('data-density="comfortable"')} { ${COMFORTABLE} }
${selector === ':host' ? ':host(:lang(bn))' : `${selector}:lang(bn)`} { --pv-lh: 1.6; }
@media (prefers-reduced-motion: reduce) {
  ${selector} { --pv-dur: 0ms; --pv-dur-fast: 0ms; }
}`;
}

/** Apply the user's theme/density preference to an extension page root. */
export function applyAppearance(
  root: HTMLElement,
  theme: 'auto' | 'light' | 'dark',
  density: 'compact' | 'comfortable',
): void {
  if (theme === 'auto') root.removeAttribute('data-theme');
  else root.setAttribute('data-theme', theme);
  if (density === 'comfortable') root.setAttribute('data-density', 'comfortable');
  else root.removeAttribute('data-density');
}

/** Inject the tokens into an extension page's <head> (idempotent). */
export function injectTokens(doc: Document = document): void {
  if (doc.getElementById('pv-tokens')) return;
  const style = doc.createElement('style');
  style.id = 'pv-tokens';
  style.textContent = tokensCss(':root');
  doc.head.appendChild(style);
}
