// The one source of iconography for the whole UI. Every icon is an inline SVG built from
// DOM (no innerHTML, no icon font, no dependency, no unicode/emoji glyphs). All icons share
// a 16px optical box, 1.5px single stroke, round caps/joins, and `currentColor` so they
// inherit text color and adapt to light/dark automatically.
//
// If you need a new glyph anywhere in the product, add it here — this module is the ONLY
// place icons come from (see tests/icons.test.ts, which asserts no text glyphs escape it).

const NS = 'http://www.w3.org/2000/svg';

function frame(doc: Document): SVGSVGElement {
  const svg = doc.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', '0 0 16 16');
  svg.setAttribute('width', '16');
  svg.setAttribute('height', '16');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '1.5');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  return svg;
}

function line(doc: Document, x1: number, y1: number, x2: number, y2: number): SVGLineElement {
  const l = doc.createElementNS(NS, 'line');
  l.setAttribute('x1', String(x1));
  l.setAttribute('y1', String(y1));
  l.setAttribute('x2', String(x2));
  l.setAttribute('y2', String(y2));
  return l;
}

function path(doc: Document, d: string): SVGPathElement {
  const p = doc.createElementNS(NS, 'path');
  p.setAttribute('d', d);
  return p;
}

function circle(doc: Document, cx: number, cy: number, r: number): SVGCircleElement {
  const c = doc.createElementNS(NS, 'circle');
  c.setAttribute('cx', String(cx));
  c.setAttribute('cy', String(cy));
  c.setAttribute('r', String(r));
  return c;
}

function rect(
  doc: Document,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): SVGRectElement {
  const el = doc.createElementNS(NS, 'rect');
  el.setAttribute('x', String(x));
  el.setAttribute('y', String(y));
  el.setAttribute('width', String(w));
  el.setAttribute('height', String(h));
  el.setAttribute('rx', String(r));
  return el;
}

/** The product signature: a crafted double-slash. Icon, empty-state glyph, onboarding motif. */
export function slashMark(doc: Document = document): SVGSVGElement {
  const svg = frame(doc);
  svg.append(line(doc, 5, 12.5, 8, 3.5), line(doc, 9.5, 12.5, 12.5, 3.5));
  return svg;
}

/**
 * Pushpin (tack stuck in a board, tilted ~45°): a round head at top-right with a needle down
 * to a point at bottom-left. Outline = unpinned, filled head = pinned.
 */
export function pinIcon(doc: Document = document, filled = false): SVGSVGElement {
  const svg = frame(doc);
  const head = circle(doc, 10.5, 5.5, 2.4);
  if (filled) head.setAttribute('fill', 'currentColor');
  svg.append(head, line(doc, 8.8, 7.2, 3.7, 12.3));
  return svg;
}

/** Plus — marks the single primary "new" action. */
export function plusIcon(doc: Document = document): SVGSVGElement {
  const svg = frame(doc);
  svg.append(line(doc, 8, 3.5, 8, 12.5), line(doc, 3.5, 8, 12.5, 8));
  return svg;
}

/** Pencil — edit. */
export function pencilIcon(doc: Document = document): SVGSVGElement {
  const svg = frame(doc);
  svg.append(
    path(doc, 'M10.8 3.6 L12.4 5.2 L5.6 12 L3.5 12.5 L4 10.4 Z'),
    line(doc, 9.3, 5.1, 10.9, 6.7),
  );
  return svg;
}

/**
 * Duplicate — layered cards with a small plus: "make another copy inside the vault". The
 * plus disambiguates it from a plain two-sheets glyph so the clipboard icon owns "copy".
 */
export function duplicateIcon(doc: Document = document): SVGSVGElement {
  const svg = frame(doc);
  svg.append(
    rect(doc, 6, 6, 7.5, 7.5, 1.6),
    path(
      doc,
      'M2.7 10.7 C2 10.7 1.4 10.1 1.4 9.4 V2.7 C1.4 2 2 1.4 2.7 1.4 H9.4 C10.1 1.4 10.7 2 10.7 2.7',
    ),
    line(doc, 9.75, 8.1, 9.75, 11.4),
    line(doc, 8.1, 9.75, 11.4, 9.75),
  );
  return svg;
}

/** Clipboard (board + clip tab) — copy the body to the system clipboard. */
export function clipboardIcon(doc: Document = document): SVGSVGElement {
  const svg = frame(doc);
  svg.append(rect(doc, 3.5, 3, 9, 11, 1.6), rect(doc, 6, 1.8, 4, 2.8, 0.9));
  return svg;
}

/** Check — transient "Copied" confirmation. */
export function checkIcon(doc: Document = document): SVGSVGElement {
  const svg = frame(doc);
  svg.append(path(doc, 'M3.5 8.5 L6.8 11.8 L12.5 4.8'));
  return svg;
}

/** Magnifier (search): circle lens with a short handle, on the shared 16px stroke frame. */
export function searchIcon(doc: Document = document): SVGSVGElement {
  const svg = frame(doc);
  svg.append(circle(doc, 7, 7, 4), line(doc, 10, 10, 13.3, 13.3));
  return svg;
}

/** Trash can — delete. */
export function trashIcon(doc: Document = document): SVGSVGElement {
  const svg = frame(doc);
  svg.append(
    line(doc, 2.5, 4.3, 13.5, 4.3),
    path(doc, 'M6.2 4.3 V3.4 A1 1 0 0 1 7.2 2.4 H8.8 A1 1 0 0 1 9.8 3.4 V4.3'),
    path(doc, 'M4.3 4.3 L4.9 12.8 A1.1 1.1 0 0 0 6 13.8 H10 A1.1 1.1 0 0 0 11.1 12.8 L11.7 4.3'),
    line(doc, 6.7, 6.6, 6.9, 11.4),
    line(doc, 9.3, 6.6, 9.1, 11.4),
  );
  return svg;
}
