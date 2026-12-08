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

/** Close (Lucide "x"): dismiss a toast or panel. */
export function closeIcon(doc: Document = document): SVGSVGElement {
  const svg = frame(doc);
  svg.append(line(doc, 18, 6, 6, 18), line(doc, 6, 6, 18, 18));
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

/** Side panel (Lucide "panel-right"): open the library in Chrome's side panel. */
export function panelIcon(doc: Document = document): SVGSVGElement {
  const svg = frame(doc);
  svg.append(rect(doc, 3, 3, 18, 18, 2), line(doc, 15, 3, 15, 21));
  return svg;
}

/** Sliders (Lucide "settings-2"): open settings and the full library. */
export function settingsIcon(doc: Document = document): SVGSVGElement {
  const svg = frame(doc);
  svg.append(
    path(doc, 'M20 7h-9'),
    path(doc, 'M14 17H5'),
    circle(doc, 17, 17, 3),
    circle(doc, 7, 7, 3),
  );
  return svg;
}

/** Stacked layers (Lucide "layers"): the whole library. */
export function layersIcon(doc: Document = document): SVGSVGElement {
  const svg = frame(doc);
  svg.append(
    path(
      doc,
      'm12.83 2.18a2 2 0 0 0-1.66 0L2.6 6.08a1 1 0 0 0 0 1.83l8.58 3.91a2 2 0 0 0 1.66 0l8.58-3.9a1 1 0 0 0 0-1.83Z',
    ),
    path(doc, 'm22 17.65-9.17 4.16a2 2 0 0 1-1.66 0L2 17.65'),
    path(doc, 'm22 12.65-9.17 4.16a2 2 0 0 1-1.66 0L2 12.65'),
  );
  return svg;
}

/** Dashed circle (Lucide "circle-dashed"): prompts never used yet. */
export function dashedCircleIcon(doc: Document = document): SVGSVGElement {
  const svg = frame(doc);
  for (const d of [
    'M10.1 2.182a10 10 0 0 1 3.8 0',
    'M13.9 21.818a10 10 0 0 1-3.8 0',
    'M17.609 3.721a10 10 0 0 1 2.69 2.7',
    'M2.182 13.9a10 10 0 0 1 0-3.8',
    'M20.279 17.609a10 10 0 0 1-2.7 2.69',
    'M21.818 10.1a10 10 0 0 1 0 3.8',
    'M3.721 6.391a10 10 0 0 1 2.7-2.69',
    'M6.391 20.279a10 10 0 0 1-2.69-2.7',
  ])
    svg.append(path(doc, d));
  return svg;
}

/** Tag (Lucide "tag"): categories. */
export function tagIcon(doc: Document = document): SVGSVGElement {
  const svg = frame(doc);
  svg.append(
    path(
      doc,
      'M12.586 2.586A2 2 0 0 0 11.172 2H4a2 2 0 0 0-2 2v7.172a2 2 0 0 0 .586 1.414l8.704 8.704a2.426 2.426 0 0 0 3.42 0l6.58-6.58a2.426 2.426 0 0 0 0-3.42z',
    ),
    circle(doc, 7.5, 7.5, 1),
  );
  return svg;
}

/** Circular arrows (Lucide "refresh-cw"): data, backups and sync. */
export function syncIcon(doc: Document = document): SVGSVGElement {
  const svg = frame(doc);
  svg.append(
    path(doc, 'M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8'),
    path(doc, 'M21 3v5h-5'),
    path(doc, 'M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16'),
    path(doc, 'M8 16H3v5'),
  );
  return svg;
}

/** Info (Lucide "info"): about. */
export function infoIcon(doc: Document = document): SVGSVGElement {
  const svg = frame(doc);
  svg.append(circle(doc, 12, 12, 10), path(doc, 'M12 16v-4'), path(doc, 'M12 8h.01'));
  return svg;
}

/** Layout template (Lucide "layout-template"): the template gallery. */
export function templateIcon(doc: Document = document): SVGSVGElement {
  const svg = frame(doc);
  svg.append(rect(doc, 3, 3, 18, 7, 1), rect(doc, 3, 14, 9, 7, 1), rect(doc, 16, 14, 5, 7, 1));
  return svg;
}

/** Puzzle piece (Lucide "puzzle"): reusable blocks. */
export function blockIcon(doc: Document = document): SVGSVGElement {
  const svg = frame(doc);
  svg.append(
    path(
      doc,
      'M15.39 4.39a1 1 0 0 0 1.68-.474 2.5 2.5 0 1 1 3.014 3.015 1 1 0 0 0-.474 1.68l1.683 1.682a2.414 2.414 0 0 1 0 3.414L19.61 15.39a1 1 0 0 1-1.68-.474 2.5 2.5 0 1 0-3.014 3.015 1 1 0 0 1 .474 1.68l-1.683 1.682a2.414 2.414 0 0 1-3.414 0L8.61 19.61a1 1 0 0 0-1.68.474 2.5 2.5 0 1 1-3.014-3.015 1 1 0 0 0 .474-1.68l-1.683-1.682a2.414 2.414 0 0 1 0-3.414L4.39 8.61a1 1 0 0 1 1.68.474 2.5 2.5 0 1 0 3.014-3.015 1 1 0 0 1-.474-1.68l1.683-1.682a2.414 2.414 0 0 1 3.414 0z',
    ),
  );
  return svg;
}

/** Braces (Lucide "braces"): global variables. */
export function bracesIcon(doc: Document = document): SVGSVGElement {
  const svg = frame(doc);
  svg.append(
    path(doc, 'M8 3H7a2 2 0 0 0-2 2v5a2 2 0 0 1-2 2 2 2 0 0 1 2 2v5c0 1.1.9 2 2 2h1'),
    path(doc, 'M16 21h1a2 2 0 0 0 2-2v-5c0-1.1.9-2 2-2a2 2 0 0 1-2-2V5a2 2 0 0 0-2-2h-1'),
  );
  return svg;
}

/** List with order (Lucide "list-ordered"): workflows. */
export function workflowIcon(doc: Document = document): SVGSVGElement {
  const svg = frame(doc);
  svg.append(
    line(doc, 10, 12, 21, 12),
    line(doc, 10, 18, 21, 18),
    line(doc, 10, 6, 21, 6),
    path(doc, 'M4 10h2'),
    path(doc, 'M4 6h1v4'),
    path(doc, 'M6 18H4c0-1 2-2 2-3s-1-1.5-2-1'),
  );
  return svg;
}

/** Play in a square (Lucide "square-play"): the playground. */
export function playIcon(doc: Document = document): SVGSVGElement {
  const svg = frame(doc);
  svg.append(
    rect(doc, 3, 3, 18, 18, 2),
    path(doc, 'M9 8.5v7a.5.5 0 0 0 .75.43l6-3.5a.5.5 0 0 0 0-.86l-6-3.5A.5.5 0 0 0 9 8.5z'),
  );
  return svg;
}

/** Heart pulse (Lucide "activity"): the health check. */
export function healthIcon(doc: Document = document): SVGSVGElement {
  const svg = frame(doc);
  svg.append(
    path(
      doc,
      'M22 12h-2.48a2 2 0 0 0-1.93 1.46l-2.35 8.36a.25.25 0 0 1-.48 0L9.24 2.18a.25.25 0 0 0-.48 0l-2.35 8.36A2 2 0 0 1 4.49 12H2',
    ),
  );
  return svg;
}

/** Bar chart (Lucide "chart-column"): insights. */
export function chartIcon(doc: Document = document): SVGSVGElement {
  const svg = frame(doc);
  svg.append(
    path(doc, 'M3 3v16a2 2 0 0 0 2 2h16'),
    path(doc, 'M18 17V9'),
    path(doc, 'M13 17V5'),
    path(doc, 'M8 17v-3'),
  );
  return svg;
}

/** Globe (Lucide "globe"): sites and shortcuts. */
export function globeIcon(doc: Document = document): SVGSVGElement {
  const svg = frame(doc);
  svg.append(
    circle(doc, 12, 12, 10),
    path(doc, 'M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20'),
    path(doc, 'M2 12h20'),
  );
  return svg;
}

/** Shield (Lucide "shield"): privacy. */
export function shieldIcon(doc: Document = document): SVGSVGElement {
  const svg = frame(doc);
  svg.append(
    path(
      doc,
      'M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z',
    ),
  );
  return svg;
}

/** Folder (Lucide "folder"): workspaces. */
export function folderIcon(doc: Document = document): SVGSVGElement {
  const svg = frame(doc);
  svg.append(
    path(
      doc,
      'M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z',
    ),
  );
  return svg;
}

/** Chevron up (Lucide "chevron-up"): move up. */
export function chevronUpIcon(doc: Document = document): SVGSVGElement {
  const svg = frame(doc);
  svg.append(path(doc, 'm18 15-6-6-6 6'));
  return svg;
}

/** Chevron down (Lucide "chevron-down"): move down. */
export function chevronDownIcon(doc: Document = document): SVGSVGElement {
  const svg = frame(doc);
  svg.append(path(doc, 'm6 9 6 6 6-6'));
  return svg;
}

/** Grip (Lucide "grip-vertical"): drag handle. */
export function gripIcon(doc: Document = document): SVGSVGElement {
  const svg = frame(doc);
  for (const [cx, cy] of [
    [9, 12],
    [9, 5],
    [9, 19],
    [15, 12],
    [15, 5],
    [15, 19],
  ] as const)
    svg.append(circle(doc, cx, cy, 1));
  return svg;
}

/** Text cursor in a dashed frame (Lucide "text-select" style): Quick Capture of a selection. */
export function captureIcon(doc: Document = document): SVGSVGElement {
  const svg = frame(doc);
  svg.append(
    path(doc, 'M5 3a2 2 0 0 0-2 2'),
    path(doc, 'M19 3a2 2 0 0 1 2 2'),
    path(doc, 'M21 19a2 2 0 0 1-2 2'),
    path(doc, 'M5 21a2 2 0 0 1-2-2'),
    path(doc, 'M9 3h1'),
    path(doc, 'M9 21h1'),
    path(doc, 'M14 3h1'),
    path(doc, 'M14 21h1'),
    path(doc, 'M3 9v1'),
    path(doc, 'M21 9v1'),
    path(doc, 'M3 14v1'),
    path(doc, 'M21 14v1'),
    path(doc, 'M7 8h10'),
    path(doc, 'M7 12h10'),
    path(doc, 'M7 16h6'),
  );
  return svg;
}

/** Counter-clockwise arrow (Lucide "rotate-ccw"): insert the last used prompt again. */
export function replayIcon(doc: Document = document): SVGSVGElement {
  const svg = frame(doc);
  svg.append(path(doc, 'M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8'), path(doc, 'M3 3v5h5'));
  return svg;
}
