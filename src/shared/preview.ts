import { countGraphemes, parseToken, tokenizeTemplate } from './variables';

// The one-line body preview shown under a prompt's title: in the toolbar popup, the side panel,
// the options library (promptRow) and the in-page list (the worker's search summaries).
//
// A greeting line such as "Hi {{name}}," says nothing about the prompt, so a line with fewer than
// MIN_CHARS characters once its fill-ins, punctuation and spaces are left out is skipped for the
// next one. When every line is that short, the first one is shown. Fill-ins appear by name
// ({{length:short|long}} reads "length") so the caller can style them; {{cursor}} and the
// {{#if}} / {{else}} / {{/if}} marks are structure, not content, and are left out.

/** A line needs at least this many characters (graphemes) of its own to describe the prompt. */
export const PREVIEW_MIN_CHARS = 12;
/** Longest preview, in characters (graphemes); a longer one ends in "…". */
export const PREVIEW_MAX_CHARS = 140;

export interface PreviewPart {
  text: string;
  /** A fill-in, shown by its name in a lighter style. */
  variable?: true;
}

const NOT_COUNTED = /[\p{P}\p{S}\s]/gu;
/** Visible ASCII: one character per UTF-16 unit, so its length is its character count. */
const PLAIN_ASCII = /^[\x21-\x7e]*$/;

/** The visible parts of one line, with whitespace collapsed and the ends trimmed. */
function lineParts(line: string): PreviewPart[] {
  const parts: PreviewPart[] = [];
  const pushText = (text: string): void => {
    const last = parts.at(-1);
    if (last && !last.variable) last.text += text;
    else parts.push({ text });
  };
  for (const segment of tokenizeTemplate(line)) {
    if (segment.type === 'text') {
      pushText(segment.text);
      continue;
    }
    const token = parseToken(segment.text.slice(2, -2));
    if (token?.kind === 'field') parts.push({ text: token.field.name, variable: true });
    else if (token?.kind === 'builtin') parts.push({ text: token.name, variable: true });
    else if (token?.kind === 'clipboard') parts.push({ text: 'clipboard', variable: true });
    // cursor and the conditional marks show nothing
  }
  for (const part of parts) if (!part.variable) part.text = part.text.replace(/\s+/g, ' ');
  const first = parts[0];
  if (first && !first.variable) first.text = first.text.trimStart();
  const last = parts.at(-1);
  if (last && !last.variable) last.text = last.text.trimEnd();
  return parts.filter((p) => p.text !== '');
}

/** True when the line's own text (fill-ins, punctuation and spaces left out) is long enough. */
function describes(parts: PreviewPart[]): boolean {
  let own = '';
  for (const part of parts) if (!part.variable) own += part.text.replace(NOT_COUNTED, '');
  // A character is at least one UTF-16 unit, so a shorter string cannot reach the minimum, and
  // the minimum always fits in a short slice: a very long line is never counted in full.
  if (own.length < PREVIEW_MIN_CHARS) return false;
  if (PLAIN_ASCII.test(own)) return true;
  return countGraphemes(own.slice(0, PREVIEW_MIN_CHARS * 16)) >= PREVIEW_MIN_CHARS;
}

let segmenter: Intl.Segmenter | null | undefined;

/** The first `n` characters (graphemes) of `s`, never splitting one, and how many it took. */
function takeGraphemes(s: string, n: number): { text: string; count: number } {
  segmenter ??=
    typeof Intl.Segmenter === 'function'
      ? new Intl.Segmenter(undefined, { granularity: 'grapheme' })
      : null;
  const pieces = segmenter
    ? (function* (it: Intl.Segments) {
        for (const { segment } of it) yield segment;
      })(segmenter.segment(s))
    : s[Symbol.iterator]();
  let text = '';
  let count = 0;
  for (const piece of pieces) {
    if (count === n) break;
    text += piece;
    count += 1;
  }
  return { text, count };
}

/** Cut the parts to PREVIEW_MAX_CHARS characters, ending a cut preview with "…". */
function clip(parts: PreviewPart[]): PreviewPart[] {
  // A character is at least one UTF-16 unit: a preview this short needs no cutting or counting.
  if (parts.reduce((units, part) => units + part.text.length, 0) <= PREVIEW_MAX_CHARS) return parts;
  const out: PreviewPart[] = [];
  let room = PREVIEW_MAX_CHARS;
  for (const part of parts) {
    const { text, count } = takeGraphemes(part.text, room);
    const cut = text.length < part.text.length;
    room -= count;
    if (text) out.push(part.variable ? { text, variable: true } : { text });
    if (cut || room === 0) {
      if (cut || part !== parts.at(-1)) out.push({ text: '…' });
      break;
    }
  }
  return out;
}

/** The preview of a prompt body as parts (text and fill-in names); empty for an empty body. */
export function previewParts(body: string): PreviewPart[] {
  let fallback: PreviewPart[] | null = null;
  let start = 0;
  while (start <= body.length) {
    let end = body.indexOf('\n', start);
    if (end === -1) end = body.length;
    const parts = lineParts(body.slice(start, end));
    if (parts.length > 0) {
      if (describes(parts)) return clip(parts);
      fallback ??= parts;
    }
    start = end + 1;
  }
  return fallback ? clip(fallback) : [];
}

/** The preview as plain text, plus where each fill-in name sits in it ([start, end) indexes). */
export function flattenPreview(parts: PreviewPart[]): {
  text: string;
  variables: Array<[number, number]>;
} {
  let text = '';
  const variables: Array<[number, number]> = [];
  for (const part of parts) {
    if (part.variable) variables.push([text.length, text.length + part.text.length]);
    text += part.text;
  }
  return { text, variables };
}

/** The preview as plain text. */
export function previewText(body: string): string {
  return flattenPreview(previewParts(body)).text;
}
