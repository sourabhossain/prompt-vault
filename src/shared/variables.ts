// Pure template-variable engine — no DOM, no chrome. Supports {{name}} placeholders plus
// two special tokens: {{clipboard}} (resolved from the clipboard at insert time) and
// {{cursor}} (marks the final caret position; contributes no text).

const TOKEN_SOURCE = '\\{\\{\\s*([a-zA-Z0-9_]+)\\s*\\}\\}';
const CLIPBOARD = 'clipboard';
const CURSOR = 'cursor';

export interface ParsedVariables {
  /** User-input variable names — unique, first-seen order (excludes clipboard/cursor). */
  names: string[];
  hasClipboard: boolean;
  hasCursor: boolean;
}

export function parseVariables(body: string): ParsedVariables {
  const names: string[] = [];
  const seen = new Set<string>();
  let hasClipboard = false;
  let hasCursor = false;

  for (const match of body.matchAll(new RegExp(TOKEN_SOURCE, 'g'))) {
    const name = match[1]!;
    if (name === CLIPBOARD) hasClipboard = true;
    else if (name === CURSOR) hasCursor = true;
    else if (!seen.has(name)) {
      seen.add(name);
      names.push(name);
    }
  }
  return { names, hasClipboard, hasCursor };
}

export interface FillInput {
  values?: Record<string, string>;
  clipboard?: string;
}

export interface FillResult {
  text: string;
  /**
   * UTF-16 index into `text` for the final caret when {{cursor}} is present (first wins).
   * Text fields use it directly; contenteditable converts the tail after it to grapheme
   * clusters (see countGraphemes) because selection.modify walks graphemes.
   */
  cursorOffset?: number;
}

export function fillVariables(body: string, input: FillInput = {}): FillResult {
  const values = input.values ?? {};
  const clipboard = input.clipboard ?? '';

  let out = '';
  let lastIndex = 0;
  let cursorOffset: number | undefined;

  const re = new RegExp(TOKEN_SOURCE, 'g');
  let match: RegExpExecArray | null;
  while ((match = re.exec(body)) !== null) {
    out += body.slice(lastIndex, match.index);
    const name = match[1]!;
    if (name === CURSOR) {
      if (cursorOffset === undefined) cursorOffset = out.length;
    } else if (name === CLIPBOARD) {
      out += clipboard;
    } else {
      out += values[name] ?? '';
    }
    lastIndex = match.index + match[0].length;
  }
  out += body.slice(lastIndex);

  return cursorOffset === undefined ? { text: out } : { text: out, cursorOffset };
}

/**
 * Count grapheme clusters (user-perceived characters) in a string. Used to convert a
 * UTF-16 tail length into the number of backward steps for selection.modify in
 * contenteditable, so emoji and combining sequences (e.g. Bangla conjuncts) move as one.
 */
export function countGraphemes(str: string): number {
  const Segmenter = Intl.Segmenter;
  if (typeof Segmenter === 'function') {
    const segmenter = new Segmenter(undefined, { granularity: 'grapheme' });
    let count = 0;
    for (const _segment of segmenter.segment(str)) count += 1;
    return count;
  }
  // Fallback: code points (still better than UTF-16 units for surrogate pairs).
  return [...str].length;
}
