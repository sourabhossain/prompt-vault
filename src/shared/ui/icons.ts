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

/** The product signature: a crafted double-slash. Icon, empty-state glyph, onboarding motif. */
export function slashMark(doc: Document = document): SVGSVGElement {
  const svg = frame(doc);
  svg.append(line(doc, 5, 12.5, 8, 3.5), line(doc, 9.5, 12.5, 12.5, 3.5));
  return svg;
}

/** Pin / favorite indicator. Outline = not pinned, filled = pinned. */
export function pinIcon(doc: Document = document, filled = false): SVGSVGElement {
  const svg = frame(doc);
  const drop = path(doc, 'M8 2.25c-2.2 0-4 1.8-4 4 0 2.9 4 7.5 4 7.5s4-4.6 4-7.5c0-2.2-1.8-4-4-4z');
  if (filled) {
    drop.setAttribute('fill', 'currentColor');
    svg.append(drop);
  } else {
    svg.append(drop, circle(doc, 8, 6.25, 1.35));
  }
  return svg;
}

/** Plus — used to mark the single primary "new" action. */
export function plusIcon(doc: Document = document): SVGSVGElement {
  const svg = frame(doc);
  svg.append(line(doc, 8, 3.5, 8, 12.5), line(doc, 3.5, 8, 12.5, 8));
  return svg;
}
