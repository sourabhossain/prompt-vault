// Two persistent live regions for transient screen-reader announcements: a polite one (e.g.
// "Copied") and an assertive one for failures. Lazily created, visually hidden and reused. Pages only; the content script
// gives its own visual feedback inside the shadow root instead of touching the host page.

export function announce(
  message: string,
  doc: Document = document,
  urgency: 'polite' | 'assertive' = 'polite',
): void {
  const id = urgency === 'assertive' ? 'pv-live-alert' : 'pv-live';
  let live = doc.getElementById(id);
  if (!live) {
    live = doc.createElement('div');
    live.id = id;
    live.setAttribute('aria-live', urgency);
    live.setAttribute('role', urgency === 'assertive' ? 'alert' : 'status');
    Object.assign(live.style, {
      position: 'absolute',
      width: '1px',
      height: '1px',
      margin: '-1px',
      padding: '0',
      border: '0',
      overflow: 'hidden',
      clip: 'rect(0 0 0 0)',
      clipPath: 'inset(50%)',
      whiteSpace: 'nowrap',
    });
    (doc.body ?? doc.documentElement).appendChild(live);
  }
  // Clear first so an identical repeated message is still re-announced.
  live.textContent = '';
  live.textContent = message;
}
