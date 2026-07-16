// The one source of iconography for the whole UI. Every icon is an inline SVG built from
// DOM (no innerHTML, no icon font, no dependency, no remote resource, no unicode/emoji
// glyphs). Geometry is copied from the Lucide icon set (MIT licensed, path data only) onto a
// shared 24x24 grid so the whole set reads as one family: 1.5px single stroke, round
// caps/joins, and `currentColor` so icons inherit text color and adapt to light/dark.
//
// If you need a new glyph anywhere in the product, add it here (this module is the ONLY place
// icons come from; see tests/icons.test.ts, which asserts no text glyphs escape it).

const NS = 'http://www.w3.org/2000/svg';

function frame(doc: Document): SVGSVGElement {
  const svg = doc.createElementNS(NS, 'svg');
  // 24x24 viewBox is the Lucide authoring grid; width/height keep the optical render size.
  svg.setAttribute('viewBox', '0 0 24 24');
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

/**
 * The product signature: a crafted double-slash. Icon, empty-state glyph, onboarding motif.
 * Not a Lucide glyph; its bespoke geometry is scaled to the shared 24x24 grid.
 */
export function slashMark(doc: Document = document): SVGSVGElement {
  const svg = frame(doc);
  svg.append(line(doc, 7.5, 18.75, 12, 5.25), line(doc, 14.25, 18.75, 18.75, 5.25));
  return svg;
}

/**
 * Pushpin (Lucide "pin"): an upright thumbtack seen head-on. Outline when unpinned; the body
 * fills with currentColor when pinned.
 */
export function pinIcon(doc: Document = document, filled = false): SVGSVGElement {
  const svg = frame(doc);
  const body = path(
    doc,
    'M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z',
  );
  if (filled) body.setAttribute('fill', 'currentColor');
  svg.append(path(doc, 'M12 17v5'), body);
  return svg;
}

/** Plus (Lucide "plus"): the single primary "new" action. */
export function plusIcon(doc: Document = document): SVGSVGElement {
  const svg = frame(doc);
  svg.append(line(doc, 5, 12, 19, 12), line(doc, 12, 5, 12, 19));
  return svg;
}

/** Pencil (Lucide "pencil"): edit. */
export function pencilIcon(doc: Document = document): SVGSVGElement {
  const svg = frame(doc);
  svg.append(
    path(doc, 'M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z'),
    line(doc, 15, 5, 19, 9),
  );
  return svg;
}

/** Duplicate (Lucide "copy"): two overlapping cards, make another copy inside the vault. */
export function duplicateIcon(doc: Document = document): SVGSVGElement {
  const svg = frame(doc);
  svg.append(
    rect(doc, 8, 8, 14, 14, 2),
    path(doc, 'M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2'),
  );
  return svg;
}

/** Clipboard (Lucide "clipboard"): copy the body to the system clipboard. */
export function clipboardIcon(doc: Document = document): SVGSVGElement {
  const svg = frame(doc);
  svg.append(
    rect(doc, 8, 2, 8, 4, 1),
    path(doc, 'M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2'),
  );
  return svg;
}

/** Check (Lucide "check"): transient "Copied" confirmation. */
export function checkIcon(doc: Document = document): SVGSVGElement {
  const svg = frame(doc);
  svg.append(path(doc, 'M20 6 9 17l-5-5'));
  return svg;
}

/** Magnifier (Lucide "search"): circle lens with a short handle. */
export function searchIcon(doc: Document = document): SVGSVGElement {
  const svg = frame(doc);
  svg.append(circle(doc, 11, 11, 8), line(doc, 21, 21, 16.65, 16.65));
  return svg;
}

/** Trash can (Lucide "trash-2"): delete. */
export function trashIcon(doc: Document = document): SVGSVGElement {
  const svg = frame(doc);
  svg.append(
    path(doc, 'M3 6h18'),
    path(doc, 'M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6'),
    path(doc, 'M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2'),
    line(doc, 10, 11, 10, 17),
    line(doc, 14, 11, 14, 17),
  );
  return svg;
}
