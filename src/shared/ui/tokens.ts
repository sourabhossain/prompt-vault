// Single source of truth for the design system. Consumed by the extension pages
// (injected into <head> via injectTokens) and mirrored into the content UI's closed
// Shadow DOM (prepended to POPUP_STYLES). No component hardcodes colors/sizes/durations —
// everything references a --pv-* custom property defined here.

// Mode-independent tokens: spacing (4px scale), radius, type scale, elevation, motion, font.
const STRUCTURE = `
  --pv-font: system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif;
  --pv-font-mono: ui-monospace, SFMono-Regular, Menlo, monospace;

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

  --pv-radius-control: 6px;
  --pv-radius-card: 8px;
  --pv-radius-popup: 10px;

  --pv-shadow-resting: 0 1px 2px rgba(0, 0, 0, 0.08);
  --pv-shadow-floating: 0 8px 28px rgba(0, 0, 0, 0.16);

  --pv-dur: 140ms;
  --pv-ease: cubic-bezier(0.16, 1, 0.3, 1);
`;

// Light palette (verified for AA body-text contrast on bg/surface).
const LIGHT = `
  --pv-bg: #ffffff;
  --pv-surface: #f5f5f8;
  --pv-surface-hover: #ececf0;
  --pv-elevated: #ffffff;
  --pv-border: #e3e3e9;
  --pv-border-strong: #cfcfd8;
  --pv-info-bg: #e6e6fb;
  --pv-info-fg: #363680;
  --pv-fg: #1a1a1f;
  --pv-fg-muted: #56565f;
  --pv-fg-subtle: #83838d;
  --pv-accent: #5b5bd6;
  --pv-accent-fg: #ffffff;
  --pv-accent-tint: #ececfb;
  --pv-danger: #c62b2b;
  --pv-danger-fg: #ffffff;
  --pv-warn-bg: #fef3c7;
  --pv-warn-fg: #6b3f0f;
  --pv-ok-bg: #dcfce7;
  --pv-ok-fg: #14532d;
  --pv-focus-ring: #5b5bd6;
`;

// Dark palette (first-class, not inverted; AA verified).
const DARK = `
  --pv-bg: #17171b;
  --pv-surface: #1e1e24;
  --pv-surface-hover: #2a2a33;
  --pv-elevated: #26262d;
  --pv-border: #33333d;
  --pv-border-strong: #45454f;
  --pv-info-bg: #23234d;
  --pv-info-fg: #c9c9f7;
  --pv-fg: #ececf1;
  --pv-fg-muted: #a6a6b0;
  --pv-fg-subtle: #7c7c88;
  --pv-accent: #8b8bf0;
  --pv-accent-fg: #17171b;
  --pv-accent-tint: #2a2a55;
  --pv-danger: #f47174;
  --pv-danger-fg: #17171b;
  --pv-warn-bg: #3f2708;
  --pv-warn-fg: #fbe08a;
  --pv-ok-bg: #0a2e18;
  --pv-ok-fg: #b7f0cb;
  --pv-focus-ring: #8b8bf0;
`;

/** Build the token block for a given root selector (`:root` for pages, `:host` for shadow). */
export function tokensCss(selector: string): string {
  return `
${selector} {
  color-scheme: light dark;
  ${STRUCTURE}
  ${LIGHT}
}
@media (prefers-color-scheme: dark) {
  ${selector} { ${DARK} }
}
@media (prefers-reduced-motion: reduce) {
  ${selector} { --pv-dur: 0ms; }
}`;
}

/** Inject the tokens into an extension page's <head> (idempotent). */
export function injectTokens(doc: Document = document): void {
  if (doc.getElementById('pv-tokens')) return;
  const style = doc.createElement('style');
  style.id = 'pv-tokens';
  style.textContent = tokensCss(':root');
  doc.head.appendChild(style);
}
