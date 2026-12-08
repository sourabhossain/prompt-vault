// Pick light or dark for the in-page UI. The user's explicit choice wins; on "auto" we match
// the PAGE, not just the OS: many sites (ChatGPT, GitHub, Slack) have their own dark mode that
// ignores prefers-color-scheme, and a bright popup over a dark app is jarring.

type Rgb = [number, number, number, number];

function parseColor(value: string): Rgb | null {
  const m = value.match(/rgba?\(([^)]+)\)/);
  if (!m) return null;
  const parts = m[1]!
    .split(/[\s,/]+/)
    .filter(Boolean)
    .map(Number);
  if (parts.length < 3 || parts.some((n) => Number.isNaN(n))) return null;
  return [parts[0]!, parts[1]!, parts[2]!, parts[3] ?? 1];
}

/** WCAG relative luminance of an sRGB colour (0 = black, 1 = white). */
export function luminance([r, g, b]: Rgb): number {
  const lin = (c: number): number => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

/** The first opaque background walking up from `el` to the root, or null. */
function effectiveBackground(el: Element | null): Rgb | null {
  const win = (el ?? document.documentElement).ownerDocument.defaultView;
  if (!win) return null;
  for (let node: Element | null = el; node; node = node.parentElement) {
    const color = parseColor(win.getComputedStyle(node).backgroundColor);
    if (color && color[3] > 0.5) return color;
  }
  for (const node of [document.body, document.documentElement]) {
    if (!node) continue;
    const color = parseColor(win.getComputedStyle(node).backgroundColor);
    if (color && color[3] > 0.5) return color;
  }
  return null;
}

/** Resolve the theme for the in-page UI near `anchor` (usually the focused field). */
export function resolvePageTheme(
  preference: 'auto' | 'light' | 'dark',
  anchor: Element | null,
): 'light' | 'dark' {
  if (preference !== 'auto') return preference;
  const bg = effectiveBackground(anchor);
  if (bg) return luminance(bg) < 0.22 ? 'dark' : 'light';
  return globalThis.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}
