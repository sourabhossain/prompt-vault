import { isTextArea, isTextField, textBeforeCaret, type TextField } from '../insertion/textField';

export { textBeforeCaret };

/** Narrow an element to a supported text field, or null. */
export function asTextField(el: EventTarget | null): TextField | null {
  return el instanceof Element && isTextField(el) ? el : null;
}

// CSS properties copied from the field onto the hidden mirror so its text layout matches.
const MIRROR_PROPS = [
  'box-sizing',
  'width',
  'padding-top',
  'padding-right',
  'padding-bottom',
  'padding-left',
  'border-top-width',
  'border-right-width',
  'border-bottom-width',
  'border-left-width',
  'font-family',
  'font-size',
  'font-weight',
  'font-style',
  'font-variant',
  'font-stretch',
  'line-height',
  'letter-spacing',
  'word-spacing',
  'text-align',
  'text-indent',
  'text-transform',
  'tab-size',
] as const;

/**
 * Compute the caret's bounding rect in viewport coordinates using the "mirror div"
 * technique: a hidden div copies the field's text-layout styles and content up to the
 * caret, and a marker span at the caret position is measured. Returns null when layout
 * cannot be determined (e.g. no window).
 *
 * NOTE: pixel-exact positioning depends on real layout, so it can only be verified
 * manually in a browser (jsdom reports zero offsets) — see MANUAL_TESTING.md.
 */
export function caretRect(el: TextField): DOMRect | null {
  const doc = el.ownerDocument;
  const win = doc.defaultView;
  if (!win) return null;

  const index = el.selectionEnd ?? el.value.length;
  const computed = win.getComputedStyle(el);
  const isArea = isTextArea(el);

  const mirror = doc.createElement('div');
  const s = mirror.style;
  s.position = 'absolute';
  s.visibility = 'hidden';
  s.pointerEvents = 'none';
  s.top = '0';
  s.left = '-9999px';
  s.overflow = 'hidden';
  s.whiteSpace = isArea ? 'pre-wrap' : 'nowrap';
  s.setProperty('word-wrap', isArea ? 'break-word' : 'normal');
  for (const prop of MIRROR_PROPS) s.setProperty(prop, computed.getPropertyValue(prop));

  mirror.textContent = el.value.slice(0, index);
  const marker = doc.createElement('span');
  // Non-empty so it has a measurable box even at end-of-text.
  marker.textContent = el.value.slice(index) || '.';
  mirror.appendChild(marker);
  doc.body.appendChild(mirror);

  const elRect = el.getBoundingClientRect();
  const markerTop = marker.offsetTop;
  const markerLeft = marker.offsetLeft;
  const lineHeight =
    parseFloat(computed.lineHeight) || parseFloat(computed.fontSize) * 1.2 || 16;

  doc.body.removeChild(mirror);

  const x = elRect.left + markerLeft - el.scrollLeft;
  const y = elRect.top + markerTop - el.scrollTop;
  return new DOMRect(x, y, 1, lineHeight);
}
