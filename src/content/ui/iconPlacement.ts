// Pure geometry rules for the focus icon — no DOM, unit-testable.

export const ICON_MIN_HEIGHT = 24;
export const ICON_MIN_WIDTH = 80;

export interface RectLike {
  width: number;
  height: number;
  top: number;
  bottom: number;
}

/**
 * Whether a field is a sensible target for the focus icon: big enough to not be a
 * search-box-style false positive, and currently within the viewport vertically.
 */
export function qualifiesForFocusIcon(rect: RectLike, viewportHeight: number): boolean {
  if (rect.height < ICON_MIN_HEIGHT || rect.width < ICON_MIN_WIDTH) return false;
  if (rect.bottom <= 0 || rect.top >= viewportHeight) return false;
  return true;
}
