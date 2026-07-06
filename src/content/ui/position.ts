export interface Placement {
  left: number;
  top: number;
}

/**
 * Position the popup relative to the caret rect, in viewport (fixed) coordinates.
 * Prefers below the caret; flips above when it would overflow the bottom; clamps to the
 * left/right edges. All inputs and outputs are viewport pixels.
 */
export function positionPopup(
  caret: DOMRect,
  popupWidth: number,
  popupHeight: number,
  viewportWidth: number,
  viewportHeight: number,
  gap = 4,
): Placement {
  let top = caret.bottom + gap;
  if (top + popupHeight > viewportHeight) {
    const above = caret.top - gap - popupHeight;
    top = above >= 0 ? above : Math.max(0, viewportHeight - popupHeight);
  }

  let left = caret.left;
  if (left + popupWidth > viewportWidth) {
    left = Math.max(0, viewportWidth - popupWidth - gap);
  }
  if (left < 0) left = 0;

  return { left, top };
}
