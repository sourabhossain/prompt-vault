// Pure template engine — no DOM, no chrome.
//
// Grammar (inside double braces; whitespace around the parts is ignored):
//   {{name}}                  a text field the user fills in
//   {{name=default}}          …with a pre-filled default
//   {{name:long}}             a multi-line field            ({{name:long=default}} works too)
//   {{name:a|b|c}}            a choice (first option is the default unless =default names one)
//   {{clipboard}}             the clipboard text at insert time
//   {{cursor}}                where the caret lands after insertion (contributes no text)
//   {{@date}} {{@date:FMT}}   today's date (FMT tokens: YYYY YY MMMM MMM MM M DD D dddd ddd)
//   {{@time}} {{@time:FMT}}   the current time (FMT tokens: HH H hh h mm ss A)
//   {{@url}}  {{@title}}      the current page's address / title
// Names may use any letters (Bangla included), digits, spaces, "_" and "-". Anything that does
// not parse — e.g. {{10:30}} — is left in the text verbatim, exactly as before.

export type FieldKind = 'text' | 'long' | 'choice';

export interface VariableField {
  name: string;
  kind: FieldKind;
  default: string;
  /** Choice options (kind "choice" only). */
  options: string[];
}

export type Builtin = 'date' | 'time' | 'url' | 'title';
const BUILTINS: ReadonlySet<string> = new Set<Builtin>(['date', 'time', 'url', 'title']);

type Token =
  | { kind: 'clipboard' }
  | { kind: 'cursor' }
  | { kind: 'builtin'; name: Builtin; format?: string }
  | { kind: 'field'; field: VariableField };

const TOKEN_SOURCE = '\\{\\{([^{}]{1,200})\\}\\}';
const NAME_RE = /^[\p{L}\p{M}\p{N}_\- ]+$/u;

/** Parse the inside of one {{…}}; null when it is not a valid token (left verbatim). */
export function parseToken(inner: string): Token | null {
  const s = inner.trim();
  if (s === '') return null;
  if (s === 'clipboard') return { kind: 'clipboard' };
  if (s === 'cursor') return { kind: 'cursor' };

  if (s.startsWith('@')) {
    const colon = s.indexOf(':');
    const name = (colon === -1 ? s.slice(1) : s.slice(1, colon)).trim().toLowerCase();
    if (!BUILTINS.has(name)) return null;
    const format = colon === -1 ? undefined : s.slice(colon + 1).trim();
    return format
      ? { kind: 'builtin', name: name as Builtin, format }
      : { kind: 'builtin', name: name as Builtin };
  }

  const eq = s.indexOf('=');
  const left = eq === -1 ? s : s.slice(0, eq);
  const defaultValue = eq === -1 ? undefined : s.slice(eq + 1).trim();
  const colon = left.indexOf(':');
  const name = (colon === -1 ? left : left.slice(0, colon)).trim();
  if (!NAME_RE.test(name) || name.trim() === '') return null;
  if (name === 'clipboard' || name === 'cursor') return null;
  const spec = colon === -1 ? null : left.slice(colon + 1).trim();

  if (spec === null) {
    return {
      kind: 'field',
      field: { name, kind: 'text', default: defaultValue ?? '', options: [] },
    };
  }
  if (spec.toLowerCase() === 'long') {
    return {
      kind: 'field',
      field: { name, kind: 'long', default: defaultValue ?? '', options: [] },
    };
  }
  if (spec.includes('|')) {
    const options = spec
      .split('|')
      .map((o) => o.trim())
      .filter((o) => o !== '');
    if (options.length < 2) return null;
    const def =
      defaultValue !== undefined && options.includes(defaultValue) ? defaultValue : options[0]!;
    return { kind: 'field', field: { name, kind: 'choice', default: def, options } };
  }
  return null;
}

export interface ParsedVariables {
  /** User-input field names — unique, first-seen order. */
  names: string[];
  /** Full field descriptions in the same order (first occurrence defines the field). */
  fields: VariableField[];
  hasClipboard: boolean;
  hasCursor: boolean;
  builtins: Builtin[];
}

export function parseVariables(body: string): ParsedVariables {
  const fields: VariableField[] = [];
  const seen = new Set<string>();
  const builtins = new Set<Builtin>();
  let hasClipboard = false;
  let hasCursor = false;

  for (const match of body.matchAll(new RegExp(TOKEN_SOURCE, 'g'))) {
    const token = parseToken(match[1]!);
    if (!token) continue;
    if (token.kind === 'clipboard') hasClipboard = true;
    else if (token.kind === 'cursor') hasCursor = true;
    else if (token.kind === 'builtin') builtins.add(token.name);
    else if (!seen.has(token.field.name)) {
      seen.add(token.field.name);
      fields.push(token.field);
    }
  }
  return {
    names: fields.map((f) => f.name),
    fields,
    hasClipboard,
    hasCursor,
    builtins: [...builtins],
  };
}

/** True when inserting this body needs any resolution at all. */
export function needsResolution(parsed: ParsedVariables): boolean {
  return (
    parsed.fields.length > 0 ||
    parsed.hasClipboard ||
    parsed.hasCursor ||
    parsed.builtins.length > 0
  );
}

export interface FillContext {
  now?: Date;
  url?: string;
  title?: string;
  /** BCP-47 locale for month/day names and the default date/time formats. */
  locale?: string;
}

export interface FillInput {
  values?: Record<string, string>;
  clipboard?: string;
  context?: FillContext;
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

function pad(n: number, width = 2): string {
  return String(n).padStart(width, '0');
}

/** Format a date with a small, predictable token set. Text in [brackets] is literal. */
export function formatDateTime(date: Date, format: string, locale = 'en'): string {
  const re = /\[([^\]]*)\]|YYYY|YY|MMMM|MMM|MM|M|dddd|ddd|DD|D|HH|H|hh|h|mm|ss|A/g;
  return format.replace(re, (token: string, literal?: string) => {
    if (literal !== undefined) return literal;
    const h = date.getHours();
    switch (token) {
      case 'YYYY':
        return String(date.getFullYear());
      case 'YY':
        return pad(date.getFullYear() % 100);
      case 'MMMM':
        return new Intl.DateTimeFormat(locale, { month: 'long' }).format(date);
      case 'MMM':
        return new Intl.DateTimeFormat(locale, { month: 'short' }).format(date);
      case 'MM':
        return pad(date.getMonth() + 1);
      case 'M':
        return String(date.getMonth() + 1);
      case 'dddd':
        return new Intl.DateTimeFormat(locale, { weekday: 'long' }).format(date);
      case 'ddd':
        return new Intl.DateTimeFormat(locale, { weekday: 'short' }).format(date);
      case 'DD':
        return pad(date.getDate());
      case 'D':
        return String(date.getDate());
      case 'HH':
        return pad(h);
      case 'H':
        return String(h);
      case 'hh':
        return pad(h % 12 === 0 ? 12 : h % 12);
      case 'h':
        return String(h % 12 === 0 ? 12 : h % 12);
      case 'mm':
        return pad(date.getMinutes());
      case 'ss':
        return pad(date.getSeconds());
      case 'A':
        return h < 12 ? 'AM' : 'PM';
      default:
        return token;
    }
  });
}

function resolveBuiltin(name: Builtin, format: string | undefined, context: FillContext): string {
  const now = context.now ?? new Date();
  const locale = context.locale ?? 'en';
  switch (name) {
    case 'date':
      return format
        ? formatDateTime(now, format, locale)
        : new Intl.DateTimeFormat(locale, { dateStyle: 'medium' }).format(now);
    case 'time':
      return format
        ? formatDateTime(now, format, locale)
        : new Intl.DateTimeFormat(locale, { timeStyle: 'short' }).format(now);
    case 'url':
      return context.url ?? '';
    case 'title':
      return context.title ?? '';
  }
}

export function fillVariables(body: string, input: FillInput = {}): FillResult {
  const values = input.values ?? {};
  const clipboard = input.clipboard ?? '';
  const context = input.context ?? {};
  const fields = new Map(parseVariables(body).fields.map((f) => [f.name, f]));

  let out = '';
  let lastIndex = 0;
  let cursorOffset: number | undefined;

  const re = new RegExp(TOKEN_SOURCE, 'g');
  let match: RegExpExecArray | null;
  while ((match = re.exec(body)) !== null) {
    const token = parseToken(match[1]!);
    if (!token) continue; // not a token: leave verbatim (it stays in the next slice)
    out += body.slice(lastIndex, match.index);
    if (token.kind === 'cursor') {
      if (cursorOffset === undefined) cursorOffset = out.length;
    } else if (token.kind === 'clipboard') {
      out += clipboard;
    } else if (token.kind === 'builtin') {
      out += resolveBuiltin(token.name, token.format, context);
    } else {
      const name = token.field.name;
      out += values[name] ?? fields.get(name)?.default ?? '';
    }
    lastIndex = match.index + match[0].length;
  }
  out += body.slice(lastIndex);

  return cursorOffset === undefined ? { text: out } : { text: out, cursorOffset };
}

export type TemplateSegmentType = 'text' | 'field' | 'builtin' | 'special';

/** Split a body into highlightable segments (editor syntax highlighting). */
export function tokenizeTemplate(body: string): Array<{ text: string; type: TemplateSegmentType }> {
  const out: Array<{ text: string; type: TemplateSegmentType }> = [];
  let lastIndex = 0;
  for (const match of body.matchAll(new RegExp(TOKEN_SOURCE, 'g'))) {
    const token = parseToken(match[1]!);
    if (!token) continue;
    const at = match.index;
    if (at > lastIndex) out.push({ text: body.slice(lastIndex, at), type: 'text' });
    const type: TemplateSegmentType =
      token.kind === 'field' ? 'field' : token.kind === 'builtin' ? 'builtin' : 'special';
    out.push({ text: match[0], type });
    lastIndex = at + match[0].length;
  }
  if (lastIndex < body.length) out.push({ text: body.slice(lastIndex), type: 'text' });
  return out;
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
