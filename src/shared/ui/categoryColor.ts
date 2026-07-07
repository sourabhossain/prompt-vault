// Categories carry no color in the schema (frozen), but a quiet 6px dot reads far better
// than a loud pill. We derive a STABLE, LOW-saturation hue from the category id so each
// category gets a calm, consistent dot without any storage change. Saturation is kept low
// on purpose — the palette stays neutral-dominant; the dot is a locator, not decoration.

function hash(id: string): number {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0;
  return h;
}

/** A calm, deterministic dot color for a category id (uses light/dark-neutral lightness). */
export function categoryDotColor(id: string): string {
  // The default "general" category reads as truly neutral (no hue).
  if (id === 'general') return 'var(--pv-fg-subtle)';
  const hue = hash(id) % 360;
  return `hsl(${hue}, 32%, 52%)`;
}
