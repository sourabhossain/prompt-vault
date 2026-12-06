// The hostname a frame acts for. about:blank, srcdoc and sandboxed frames (reached through
// match_origin_as_fallback) have an empty location.hostname; they act for whoever created them:
// the embedding page, or the page that window.open()ed them. Google Docs, for one, takes typing
// in an about:blank iframe, so per-site rules must look through it.

type FrameWindow = Pick<Window, 'location' | 'opener' | 'document'>;

const hostOf = (url: string | undefined | null): string => {
  if (!url) return '';
  try {
    return new URL(url).hostname;
  } catch {
    return '';
  }
};

/** The frame's own hostname, else its parent's, else its opener's, else its referrer's; '' if none. */
export function frameHostname(win: FrameWindow = window): string {
  if (win.location.hostname !== '') return win.location.hostname;
  const origins = win.location.ancestorOrigins;
  const parent = origins && origins.length > 0 ? hostOf(origins[0]) : '';
  if (parent) return parent;
  try {
    const opener = (win.opener as Window | null)?.location.hostname;
    if (opener) return opener;
  } catch {
    /* a cross-origin opener: fall through */
  }
  return hostOf(win.document.referrer);
}
