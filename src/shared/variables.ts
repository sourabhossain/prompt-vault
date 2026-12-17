// Pure template engine: no DOM, no chrome.
//
// Grammar (inside double braces; whitespace around the parts is ignored):
//   {{name}}                  a text field the user fills in
//   {{name=default}}          …with a pre-filled default
//   {{name!}}                 …that must be filled in (works with every kind: {{name!:long}})
//   {{name:long}}             a multi-line field            ({{name:long=default}} works too)
//   {{name:a|b|c}}            a choice (first option is the default unless =default names one)
//   {{name:bool}}             a yes/no switch (inserts "yes" or nothing)
//   {{name:number}}           a number field
//   {{name:date}}             a date picker (inserts YYYY-MM-DD)
//   {{name|upper}}            a text field whose value is transformed: upper, lower,
//                             capitalize, trim
//   {{#if name}}…{{else}}…{{/if}}   text kept only when the field is filled in (not "no",
//   {{#unless name}}…{{/unless}}    "false", "0" or "off"); unless is the opposite. Nests.
//   {{clipboard}}             the clipboard text at insert time
//   {{cursor}}                where the caret lands after insertion (contributes no text)
//   {{@date}} {{@date:FMT}}   today's date (FMT tokens: YYYY YY MMMM MMM MM M DD D dddd ddd)
//   {{@time}} {{@time:FMT}}   the current time (FMT tokens: HH H hh h mm ss A)
//   {{@url}}  {{@title}}      the current page's address / title ({{@page.url}}, {{@page.title}})
//   {{@selection}}            the text selected on the page when the prompt is inserted
//   {{@language}}             the browser's language (e.g. "en-US")
// Reusable blocks ({{block:key}}) and global variables ({{profile.key}}) are expanded before
// this engine runs (see compose.ts). Names may use any letters (Bangla included), digits,
// spaces, "_" and "-". Anything that does not parse (e.g. {{10:30}}) is left in the text
// verbatim, exactly as before.

export type FieldKind = 'text' | 'long' | 'choice' | 'bool' | 'number' | 'date';

export type TextFilter = 'upper' | 'lower' | 'capitalize' | 'trim';
const FILTERS: ReadonlySet<string> = new Set<TextFilter>(['upper', 'lower', 'capitalize', 'trim']);

export interface VariableField {
  name: string;
  kind: FieldKind;
  default: string;
  /** Choice options (kind "choice" only). */
  options: string[];
  /** The form refuses to insert until this field has a value. */
  required?: boolean;
  /**
   * Set when every use of the field sits inside {{#if}} / {{#unless}} sections: one list of
   * conditions per use. The field matters only while one of those lists holds.
   */
  activeWhen?: Condition[][];
}

/** One enclosing section: the switch `name` must be truthy (or, if `truthy` is false, not). */
export interface Condition {
  name: string;
  truthy: boolean;
}

/** False when the field is used only inside sections that the current values switch off. */
export function isFieldActive(field: VariableField, values: Record<string, string>): boolean {
  if (!field.activeWhen) return true;
  return field.activeWhen.some((conditions) =>
    conditions.every((c) => isTruthy(values[c.name]) === c.truthy),
  );
}

/**
 * The value a preview shows for a field before the user fills it: its default, or "[name]".
 * A yes/no field starts as the form starts it (unchecked unless it has a default), so a preview
 * picks the same {{#if}} branch as a real insert.
 */
export function previewFieldValue(field: VariableField): string {
  if (field.kind === 'bool') return field.default;
  return field.default || `[${field.name}]`;
}

export type Builtin = 'date' | 'time' | 'url' | 'title' | 'selection' | 'language';
const BUILTIN_ALIASES: Readonly<Record<string, Builtin>> = {
  date: 'date',
  time: 'time',
  url: 'url',
  title: 'title',
  'page.url': 'url',
  'page.title': 'title',
  selection: 'selection',
  language: 'language',
};

type Token =
  | { kind: 'clipboard' }
  | { kind: 'cursor' }
  | { kind: 'builtin'; name: Builtin; format?: string }
  | { kind: 'field'; field: VariableField; filter?: TextFilter }
  | { kind: 'if'; name: string; negate: boolean }
  | { kind: 'else' }
  | { kind: 'endif'; negate: boolean };

const TOKEN_SOURCE = '\\{\\{([^{}]{1,1000})\\}\\}';
const NAME_RE = /^[\p{L}\p{M}\p{N}_\- ]+$/u;
const CONDITION_RE = /^#(if|unless)\s+(.+)$/;

/** Apply a text filter ({{name|upper}}, {{profile.key|lower}}). */
export function applyFilter(value: string, filter: TextFilter | undefined): string {
  switch (filter) {
    case 'upper':
      return value.toLocaleUpperCase();
    case 'lower':
      return value.toLocaleLowerCase();
    case 'capitalize':
      return value.replace(
        /(^|\s)(\p{L})/gu,
        (_m, sp: string, ch: string) => sp + ch.toLocaleUpperCase(),
      );
    case 'trim':
      return value.trim();
    default:
      return value;
  }
}

/** Truthiness of a field value inside {{#if}}. */
export function isTruthy(value: string | undefined): boolean {
  const v = (value ?? '').trim();
  return v !== '' && !/^(no|false|0|off)$/i.test(v);
}

/** Parse the inside of one {{…}}; null when it is not a valid token (left verbatim). */
export function parseToken(inner: string): Token | null {
  const s = inner.trim();
  if (s === '') return null;
  if (s === 'clipboard') return { kind: 'clipboard' };
  if (s === 'cursor') return { kind: 'cursor' };
  if (s === 'else') return { kind: 'else' };
  if (s === '/if') return { kind: 'endif', negate: false };
  if (s === '/unless') return { kind: 'endif', negate: true };

  const cond = CONDITION_RE.exec(s);
  if (cond) {
    const name = cond[2]!.trim();
    if (!NAME_RE.test(name) || name === 'clipboard' || name === 'cursor') return null;
    return { kind: 'if', name, negate: cond[1] === 'unless' };
  }

  if (s.startsWith('@')) {
    const colon = s.indexOf(':');
    const raw = (colon === -1 ? s.slice(1) : s.slice(1, colon)).trim().toLowerCase();
    const name = Object.hasOwn(BUILTIN_ALIASES, raw) ? BUILTIN_ALIASES[raw] : undefined;
    if (!name) return null;
    const format = colon === -1 ? undefined : s.slice(colon + 1).trim();
    if (format && name !== 'date' && name !== 'time' && !(name === 'url' && format === 'full'))
      return null;
    return format ? { kind: 'builtin', name, format } : { kind: 'builtin', name };
  }

  // {{name|filter}} / {{name!|filter}}: a text field with a transform. Only when the pipe comes
  // before any ":" or "=", so choices ({{tone:a|b}}) and defaults keep their meaning.
  const pipe = s.indexOf('|');
  const firstSpecial = Math.min(
    ...[s.indexOf(':'), s.indexOf('=')].map((i) => (i === -1 ? Infinity : i)),
  );
  if (pipe !== -1 && pipe < firstSpecial) {
    const filter = s
      .slice(pipe + 1)
      .trim()
      .toLowerCase();
    if (!FILTERS.has(filter)) return null;
    const head = parseToken(s.slice(0, pipe));
    if (!head || head.kind !== 'field' || head.filter || head.field.kind !== 'text') return null;
    return { ...head, filter: filter as TextFilter };
  }

  const eq = s.indexOf('=');
  const left = eq === -1 ? s : s.slice(0, eq);
  const defaultValue = eq === -1 ? undefined : s.slice(eq + 1).trim();
  const colon = left.indexOf(':');
  let name = (colon === -1 ? left : left.slice(0, colon)).trim();
  let required = false;
  if (name.endsWith('!')) {
    required = true;
    name = name.slice(0, -1).trim();
  }
  if (!NAME_RE.test(name) || name.trim() === '') return null;
  if (name === 'clipboard' || name === 'cursor') return null;
  const spec = colon === -1 ? null : left.slice(colon + 1).trim();
  const make = (kind: FieldKind, def: string, options: string[] = []): Token => {
    const field: VariableField = { name, kind, default: def, options };
    if (required) field.required = true;
    return { kind: 'field', field };
  };

  if (spec === null) return make('text', defaultValue ?? '');
  const lower = spec.toLowerCase();
  if (lower === 'long') return make('long', defaultValue ?? '');
  if (lower === 'bool') return make('bool', isTruthy(defaultValue) ? 'yes' : '');
  if (lower === 'number') {
    const def =
      defaultValue !== undefined && /^-?\d+(\.\d+)?$/.test(defaultValue) ? defaultValue : '';
    return make('number', def);
  }
  if (lower === 'date') {
    const def =
      defaultValue !== undefined && /^\d{4}-\d{2}-\d{2}$/.test(defaultValue) ? defaultValue : '';
    return make('date', def);
  }
  if (spec.includes('|')) {
    const options = spec
      .split('|')
      .map((o) => o.trim())
      .filter((o) => o !== '');
    if (options.length < 2) return null;
    const def =
      defaultValue !== undefined && options.includes(defaultValue) ? defaultValue : options[0]!;
    return make('choice', def, options);
  }
  return null;
}

interface CondNode {
  kind: 'cond';
  name: string;
  negate: boolean;
  then: Array<string | CondNode>;
  otherwise: Array<string | CondNode>;
}

/**
 * Parse {{#if}}/{{else}}/{{/if}} structure. Returns null when the tags are unbalanced, in which
 * case the body is used verbatim (and the health check reports it).
 */
function parseConditionals(body: string): Array<string | CondNode> | null {
  const root: Array<string | CondNode> = [];
  const stack: Array<{ node: CondNode; inElse: boolean }> = [];
  const target = (): Array<string | CondNode> => {
    const top = stack[stack.length - 1];
    return top ? (top.inElse ? top.node.otherwise : top.node.then) : root;
  };
  let last = 0;
  for (const match of body.matchAll(new RegExp(TOKEN_SOURCE, 'g'))) {
    const token = parseToken(match[1]!);
    if (!token || (token.kind !== 'if' && token.kind !== 'else' && token.kind !== 'endif'))
      continue;
    if (match.index > last) target().push(body.slice(last, match.index));
    last = match.index + match[0].length;
    if (token.kind === 'if') {
      const node: CondNode = {
        kind: 'cond',
        name: token.name,
        negate: token.negate,
        then: [],
        otherwise: [],
      };
      target().push(node);
      stack.push({ node, inElse: false });
      if (stack.length > 20) return null;
    } else if (token.kind === 'else') {
      const top = stack[stack.length - 1];
      if (!top || top.inElse) return null;
      top.inElse = true;
    } else {
      const top = stack.pop();
      if (!top || top.node.negate !== token.negate) return null;
    }
  }
  if (stack.length > 0) return null;
  if (last < body.length) root.push(body.slice(last));
  return root;
}

function renderConditionals(
  nodes: Array<string | CondNode>,
  truthy: (name: string) => boolean,
): string {
  let out = '';
  for (const n of nodes) {
    if (typeof n === 'string') out += n;
    else {
      const on = truthy(n.name) !== n.negate;
      out += renderConditionals(on ? n.then : n.otherwise, truthy);
    }
  }
  return out;
}

/** True when every {{#if}}/{{#unless}} has its closing tag (and {{else}} is in place). */
export function conditionalsBalanced(body: string): boolean {
  return parseConditionals(body) !== null;
}

export interface ParsedVariables {
  /** User-input field names: unique, first-seen order. */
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
  const conditionNames: string[] = [];
  const open: { name: string; negate: boolean; inElse: boolean }[] = [];
  const uses = new Map<string, Condition[][]>();

  for (const match of body.matchAll(new RegExp(TOKEN_SOURCE, 'g'))) {
    const token = parseToken(match[1]!);
    if (!token) continue;
    if (token.kind === 'clipboard') hasClipboard = true;
    else if (token.kind === 'cursor') hasCursor = true;
    else if (token.kind === 'builtin') builtins.add(token.name);
    else if (token.kind === 'if') {
      conditionNames.push(token.name);
      open.push({ name: token.name, negate: token.negate, inElse: false });
    } else if (token.kind === 'else') {
      const top = open.at(-1);
      if (top) top.inElse = !top.inElse;
    } else if (token.kind === 'endif') open.pop();
    else if (token.kind === 'field') {
      const name = token.field.name;
      const conditions = open.map((c) => ({ name: c.name, truthy: c.negate === c.inElse }));
      const list = uses.get(name);
      if (list) list.push(conditions);
      else uses.set(name, [conditions]);
      if (!seen.has(name)) {
        seen.add(name);
        fields.push({ ...token.field });
      }
    }
  }
  for (const field of fields) {
    const lists = uses.get(field.name) ?? [];
    if (lists.length > 0 && lists.every((l) => l.length > 0)) field.activeWhen = lists;
  }
  // A name used only in {{#if name}} is a yes/no switch the form asks for.
  for (const name of conditionNames) {
    if (seen.has(name)) continue;
    seen.add(name);
    fields.push({ name, kind: 'bool', default: '', options: [] });
  }
  return {
    names: fields.map((f) => f.name),
    fields,
    hasClipboard,
    hasCursor,
    builtins: [...builtins],
  };
}

export interface FillContext {
  now?: Date;
  url?: string;
  title?: string;
  /** Text selected on the page at insert time ({{@selection}}). */
  selection?: string;
  /** Browser language ({{@language}}). */
  language?: string;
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

/** Origin and path of a page address, without query, fragment or sign-in details. */
function pageAddress(href: string): string {
  try {
    const u = new URL(href);
    return u.protocol === 'http:' || u.protocol === 'https:' ? `${u.origin}${u.pathname}` : href;
  } catch {
    return href;
  }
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
      // The query and fragment often carry tokens (password resets, sign-in codes) and the
      // prompt usually goes to another site: only {{@url:full}} includes them.
      return format === 'full' ? (context.url ?? '') : pageAddress(context.url ?? '');
    case 'title':
      return context.title ?? '';
    case 'selection':
      return context.selection ?? '';
    case 'language':
      return context.language ?? '';
  }
}

export function fillVariables(template: string, input: FillInput = {}): FillResult {
  const values = input.values ?? {};
  const clipboard = input.clipboard ?? '';
  const context = input.context ?? {};
  const fields = new Map(parseVariables(template).fields.map((f) => [f.name, f]));
  const valueOf = (name: string): string => {
    const own = Object.hasOwn(values, name) ? values[name] : undefined;
    return own ?? fields.get(name)?.default ?? '';
  };

  // Conditionals first; unbalanced tags leave the template untouched.
  const tree = parseConditionals(template);
  const body = tree ? renderConditionals(tree, (name) => isTruthy(valueOf(name))) : template;

  let out = '';
  let lastIndex = 0;
  let cursorOffset: number | undefined;

  const re = new RegExp(TOKEN_SOURCE, 'g');
  let match: RegExpExecArray | null;
  while ((match = re.exec(body)) !== null) {
    const token = parseToken(match[1]!);
    if (!token) continue; // not a token: leave verbatim (it stays in the next slice)
    // Condition tags survive only in unbalanced templates, which stay verbatim.
    if (token.kind === 'if' || token.kind === 'else' || token.kind === 'endif') continue;
    out += body.slice(lastIndex, match.index);
    if (token.kind === 'cursor') {
      if (cursorOffset === undefined) cursorOffset = out.length;
    } else if (token.kind === 'clipboard') {
      out += clipboard;
    } else if (token.kind === 'builtin') {
      out += resolveBuiltin(token.name, token.format, context);
    } else {
      out += applyFilter(valueOf(token.field.name), token.filter);
    }
    lastIndex = match.index + match[0].length;
  }
  out += body.slice(lastIndex);

  return cursorOffset === undefined ? { text: out } : { text: out, cursorOffset };
}

/** Required fields still empty in `values` (the form blocks insertion until they are set). */
export function missingRequired(template: string, values: Record<string, string>): string[] {
  return parseVariables(template)
    .fields.filter((f) => f.required)
    .filter(
      (f) => ((Object.hasOwn(values, f.name) ? values[f.name] : f.default) ?? '').trim() === '',
    )
    .map((f) => f.name);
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
