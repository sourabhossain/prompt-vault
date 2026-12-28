// Single source of truth for the design system. Consumed by the extension pages
// (injected into <head> via injectTokens) and mirrored into the content UI's closed
// Shadow DOM (prepended to POPUP_STYLES). No component hardcodes colors/sizes/durations;
// everything references a --pv-* custom property defined here.
//
// Identity, "Ink & Jamdani green":
//   - cool green-grey paper and graphite ink (not warm cream) carry ~90% of every surface;
//   - one deep Bangladesh green (#00684A, near the flag's #006A4E) marks the primary action,
//     selection and focus, and nothing else;
//   - the `//` mark is the single signature element (logo, shortcut keycaps, empty states);
//   - extension pages use Anek Bangla, one variable family drawn for Bangla AND Latin, so
//     mixed-script text shares one voice. The in-page UI uses the system stack (fonts cannot
//     be declared inside a closed shadow root without touching the host page).

import { BRAND_ACCENT } from '../constants';

/** Bundled family for extension pages (declared in fonts.css). */
const PAGE_FONT = `'PV Anek', system-ui, -apple-system, 'Segoe UI', Roboto, 'Noto Sans Bengali',
    'Nirmala UI', 'Vrinda', sans-serif`;
/** System stack for the in-page UI on third-party sites. */
const SYSTEM_FONT = `system-ui, -apple-system, 'Segoe UI', Roboto, 'Noto Sans Bengali',
    'Hind Siliguri', 'Nirmala UI', 'Vrinda', sans-serif`;

// Mode-independent tokens: spacing (4px scale), radius, elevation, motion.
const STRUCTURE = `
  --pv-space-1: 4px;
  --pv-space-2: 8px;
  --pv-space-3: 12px;
  --pv-space-4: 16px;
  --pv-space-5: 20px;
  --pv-space-6: 24px;
  --pv-space-7: 32px;
  --pv-space-8: 48px;

  /* Radius follows hierarchy: small things are tighter, floating things rounder. Inline is for
     marks inside a line of text (search hits, diff, fill-in names) and focus outlines; a bar,
     meter or switch is fully round (999px). */
  --pv-radius-inline: 4px;
  --pv-radius-chip: 6px;
  --pv-radius-control: 8px;
  --pv-radius-card: 12px;
  --pv-radius-popup: 14px;

  /* Three weights on the variable face: medium for controls and chips, semibold for labels
     and section titles, bold for page titles and the brand. Body text stays at 400. */
  --pv-fw-medium: 540;
  --pv-fw-semibold: 600;
  --pv-fw-bold: 680;

  --pv-dur: 160ms;
  --pv-dur-fast: 90ms;
  --pv-ease: cubic-bezier(0.2, 0.8, 0.2, 1);
  /* A small overshoot for physical controls (switch thumb, pressed keycaps). */
  --pv-ease-spring: cubic-bezier(0.34, 1.36, 0.64, 1);
`;

// Type scale for extension pages. Anek Bangla has a compact em box, so sizes sit one step
// above the system-font scale for the same optical size. In rem (px / 16), so the pages follow
// Chrome's font size setting; at the default size they render exactly as the px values did.
const PAGE_TYPE = `
  --pv-font: ${PAGE_FONT};
  --pv-fs-meta: 0.75rem;
  --pv-fs-secondary: 0.8125rem;
  --pv-fs-body: 0.875rem;
  --pv-fs-emphasis: 0.9375rem;
  --pv-fs-title: 1.0625rem;
  --pv-fs-page: 1.625rem;
  --pv-lh: 1.5;
  --pv-control-h: 2.125rem;
  --pv-row-h: 3rem;
`;

// Type scale for the in-page UI (system font, denser: it floats over someone else's page).
const INPAGE_TYPE = `
  --pv-font: ${SYSTEM_FONT};
  --pv-fs-meta: 11px;
  --pv-fs-secondary: 12px;
  --pv-fs-body: 13px;
  --pv-fs-emphasis: 14px;
  --pv-fs-title: 16px;
  --pv-fs-page: 22px;
  --pv-lh: 1.45;
  --pv-control-h: 30px;
  --pv-row-h: 44px;
`;

// Light palette. Every text/background pair below is WCAG AA (4.5:1) or better; muted and
// subtle text were checked on bg, surface and elevated.
const LIGHT = `
  --pv-bg: #f6f8f7;
  --pv-surface: #eef2f0;
  --pv-surface-hover: #e6ebe8;
  --pv-elevated: #ffffff;
  --pv-border: #dfe5e2;
  --pv-border-strong: #c5cdc9;
  /* Text field outlines: 3:1 or better on bg, surface and elevated (WCAG 1.4.11). */
  --pv-field-edge: #7d8883;
  --pv-field-edge-hover: #5f6a65;
  --pv-divider: rgba(20, 32, 25, 0.08);
  --pv-fill-hover: rgba(20, 32, 25, 0.045);
  --pv-fill-selected: rgba(20, 32, 25, 0.07);
  --pv-scrollbar-thumb: rgba(20, 32, 25, 0.2);
  --pv-surface-blur: rgba(255, 255, 255, 0.96);
  --pv-fg: #142019;
  --pv-fg-muted: #4f5b55;
  --pv-fg-subtle: #59645f;
  --pv-accent: ${BRAND_ACCENT};
  --pv-accent-hover: #005a40;
  --pv-accent-fg: #ffffff;
  --pv-accent-tint: #e3f1eb;
  --pv-accent-line: rgba(0, 104, 74, 0.32);
  --pv-danger: #b4232b;
  --pv-danger-hover: #9c1d24;
  --pv-danger-fg: #ffffff;
  --pv-danger-tint: #fcebec;
  /* The explicit "Delete" confirm button: a solid fill in light. */
  --pv-danger-btn-bg: #b4232b;
  --pv-danger-btn-hover: #9c1d24;
  --pv-danger-btn-fg: #ffffff;
  --pv-danger-btn-line: transparent;
  --pv-warn-bg: #fbf1dc;
  --pv-warn-fg: #6f4a0c;
  --pv-ok-bg: #e3f1eb;
  --pv-ok-fg: #0b5a3e;
  --pv-info-bg: #eef2f0;
  --pv-info-fg: #4f5b55;
  --pv-builtin-bg: #e8eef7;
  --pv-builtin-line: rgba(46, 88, 140, 0.3);
  --pv-focus-ring: ${BRAND_ACCENT};
  /* The soft halo around a focused field (its accent border is the indicator). */
  --pv-focus-halo: rgba(0, 104, 74, 0.15);
  --pv-key-bg: #ffffff;
  --pv-key-edge: #c5cdc9;
  --pv-shadow-resting: 0 1px 2px rgba(16, 32, 25, 0.06), 0 0 0 1px rgba(16, 32, 25, 0.02);
  --pv-shadow-raised: 0 1px 2px rgba(16, 32, 25, 0.06), 0 4px 12px -4px rgba(16, 32, 25, 0.1);
  --pv-shadow-floating: 0 16px 40px -16px rgba(12, 28, 21, 0.32),
    0 4px 12px -4px rgba(12, 28, 21, 0.12), 0 0 0 1px rgba(12, 28, 21, 0.05);
  --pv-backdrop: rgba(14, 24, 19, 0.36);
`;

// Dark palette, designed independently (not an inversion): green-black graphite with a
// lighter jade that carries contrast on dark. AA verified.
const DARK = `
  --pv-bg: #0f1513;
  --pv-surface: #151c19;
  --pv-surface-hover: #1d2622;
  --pv-elevated: #1a2320;
  --pv-border: #28322e;
  --pv-border-strong: #36423d;
  --pv-field-edge: #66736d;
  --pv-field-edge-hover: #84918b;
  --pv-divider: rgba(228, 235, 231, 0.08);
  /* White-on-dark overlays read fainter than black-on-light at equal alpha, so the dark
     hover/selected fills are nudged up slightly for perceptual parity with the light spec. */
  --pv-fill-hover: rgba(228, 235, 231, 0.05);
  --pv-fill-selected: rgba(228, 235, 231, 0.085);
  --pv-scrollbar-thumb: rgba(228, 235, 231, 0.2);
  --pv-surface-blur: rgba(26, 35, 32, 0.96);
  --pv-fg: #e4ebe7;
  --pv-fg-muted: #a2aea8;
  --pv-fg-subtle: #8a9690;
  --pv-accent: #5ec79e;
  --pv-accent-hover: #78d4b0;
  --pv-accent-fg: #04281b;
  --pv-accent-tint: #16302a;
  --pv-accent-line: rgba(94, 199, 158, 0.38);
  --pv-danger: #f2777a;
  --pv-danger-hover: #f58c8f;
  --pv-danger-fg: #2a0b0c;
  --pv-danger-tint: #3a1a1c;
  /* On dark a solid light-red fill is the loudest thing on screen; the confirm button is a
     dark red wash with red text and edge instead (5.7:1). */
  --pv-danger-btn-bg: #3a1a1c;
  --pv-danger-btn-hover: color-mix(in srgb, #f2777a 14%, #3a1a1c);
  --pv-danger-btn-fg: #f2777a;
  --pv-danger-btn-line: rgba(242, 119, 122, 0.5);
  --pv-warn-bg: #2e2612;
  --pv-warn-fg: #e9c77b;
  --pv-ok-bg: #16302a;
  --pv-ok-fg: #8fdbb9;
  --pv-info-bg: #1d2622;
  --pv-info-fg: #a2aea8;
  --pv-builtin-bg: #1a2636;
  --pv-builtin-line: rgba(140, 180, 230, 0.32);
  --pv-focus-ring: #5ec79e;
  /* Stronger than light's: at 15% the jade turned a muddy grey-green on graphite. */
  --pv-focus-halo: rgba(94, 199, 158, 0.28);
  --pv-key-bg: #1d2622;
  --pv-key-edge: #3c4943;
  --pv-shadow-resting: 0 1px 2px rgba(0, 0, 0, 0.3);
  --pv-shadow-raised: 0 1px 2px rgba(0, 0, 0, 0.32), 0 6px 16px -6px rgba(0, 0, 0, 0.45);
  --pv-shadow-floating: 0 18px 44px -14px rgba(0, 0, 0, 0.62), 0 4px 12px -4px rgba(0, 0, 0, 0.4),
    0 0 0 1px rgba(228, 235, 231, 0.1);
  --pv-backdrop: rgba(0, 0, 0, 0.55);
`;

// Comfortable density: larger controls/rows and type for users who prefer more air.
const COMFORTABLE_PAGE = `
  --pv-fs-meta: 0.8125rem;
  --pv-fs-secondary: 0.875rem;
  --pv-fs-body: 0.9375rem;
  --pv-fs-emphasis: 1rem;
  --pv-fs-title: 1.125rem;
  --pv-lh: 1.6;
  --pv-control-h: 2.375rem;
  --pv-row-h: 3.5rem;
`;
const COMFORTABLE_INPAGE = `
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
  const inPage = selector === ':host';
  const attr = (a: string): string => (inPage ? `:host([${a}])` : `${selector}[${a}]`);
  return `
${selector} {
  color-scheme: light dark;
  ${STRUCTURE}
  ${inPage ? INPAGE_TYPE : PAGE_TYPE}
  ${LIGHT}
}
@media (prefers-color-scheme: dark) {
  ${selector} { ${DARK} }
}
${attr('data-theme="light"')} { color-scheme: light; ${LIGHT} }
${attr('data-theme="dark"')} { color-scheme: dark; ${DARK} }
${attr('data-density="comfortable"')} { ${inPage ? COMFORTABLE_INPAGE : COMFORTABLE_PAGE} }
${inPage ? ':host(:lang(bn))' : `${selector}:lang(bn)`} { --pv-lh: 1.62; }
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
