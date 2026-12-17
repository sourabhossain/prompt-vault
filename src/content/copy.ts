import { deepActiveElement } from './surface';

/**
 * Second clipboard path for when the async Clipboard API is refused (a page permissions policy,
 * or the document lost focus while the form was open). The text sits in a closed shadow root so
 * the page cannot read it from the DOM, and focus and the page selection are put back afterwards.
 */
export function copyWithSelection(text: string): boolean {
  if (typeof document.execCommand !== 'function') return false;
  const previous = deepActiveElement();
  const selection = document.getSelection();
  const range = selection && selection.rangeCount > 0 ? selection.getRangeAt(0).cloneRange() : null;

  const host = document.createElement('div');
  host.style.cssText =
    'position:fixed;left:-10000px;top:0;width:1px;height:1px;overflow:hidden;opacity:0;pointer-events:none';
  const root = host.attachShadow({ mode: 'closed' });
  const area = document.createElement('textarea');
  area.value = text;
  area.readOnly = true;
  area.addEventListener('copy', (e) => e.stopPropagation());
  root.append(area);
  document.documentElement.append(host);
  try {
    area.focus({ preventScroll: true });
    area.select();
    return document.execCommand('copy');
  } catch {
    return false;
  } finally {
    host.remove();
    if (previous instanceof HTMLElement && previous.isConnected)
      previous.focus({ preventScroll: true });
    const textField =
      previous instanceof HTMLInputElement || previous instanceof HTMLTextAreaElement;
    if (range && selection && !textField) {
      selection.removeAllRanges();
      selection.addRange(range);
    }
  }
}
