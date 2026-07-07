// A single polite live region for transient screen-reader announcements (e.g. "Copied").
// Lazily created and visually hidden; reused across calls. Pages only — the content script
// gives its own visual feedback inside the shadow root instead of touching the host page.

export function announce(message: string, doc: Document = document): void {
  let live = doc.getElementById('pv-live');
  if (!live) {
    live = doc.createElement('div');
    live.id = 'pv-live';
    live.setAttribute('aria-live', 'polite');
    live.setAttribute('role', 'status');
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
