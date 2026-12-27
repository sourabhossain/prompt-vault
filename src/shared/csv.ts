import type { Category, Prompt, Workspace } from './types';

// CSV, Markdown and plain-text export, and CSV import parsing. No dependency.
//
// Spreadsheet formula injection: a cell starting with = + - @ (or a tab / carriage return) is
// run as a formula by Excel, Sheets and LibreOffice. Exported cells that start that way get a
// leading apostrophe, the standard neutralizer; import removes exactly that apostrophe again so
// an export re-imports unchanged.

const FORMULA_START = /^[=+\-@\t\r]/;

/** Starts like a formula, possibly behind apostrophes that are part of the text. */
function formulaLike(value: string): boolean {
  return FORMULA_START.test(value.replace(/^'+/, ''));
}

export function csvCell(value: string): string {
  const safe = formulaLike(value) ? `'${value}` : value;
  return `"${safe.replace(/"/g, '""')}"`;
}

export const CSV_COLUMNS = [
  'title',
  'body',
  'category',
  'tags',
  'shortcut',
  'pinned',
  'workspace',
  'device only',
] as const;
export type CsvColumn = (typeof CSV_COLUMNS)[number];

/** The language exported files are written in: the UI language. */
export type ExportLanguage = 'en' | 'bn';

/**
 * Column titles for the header row, and the labels in a Markdown export. Both languages live
 * here, not in the message files, because import must recognize a file written in either one
 * whatever language the importing browser uses.
 */
export const CSV_HEADERS: Record<ExportLanguage, Record<CsvColumn, string>> = {
  en: {
    title: 'Title',
    body: 'Prompt',
    category: 'Category',
    tags: 'Tags',
    shortcut: 'Shortcut',
    pinned: 'Pinned',
    workspace: 'Workspace',
    'device only': 'Device only',
  },
  bn: {
    title: 'শিরোনাম',
    body: 'প্রম্পট',
    category: 'ক্যাটাগরি',
    tags: 'ট্যাগ',
    shortcut: 'শর্টকাট',
    pinned: 'পিন করা',
    workspace: 'ওয়ার্কস্পেস',
    'device only': 'শুধু এই ডিভাইসে',
  },
};

const YES: Record<ExportLanguage, string> = { en: 'Yes', bn: 'হ্যাঁ' };
const NO: Record<ExportLanguage, string> = { en: 'No', bn: 'না' };

export function promptsToCsv(
  prompts: readonly Prompt[],
  categories: readonly Category[],
  workspaces: readonly Workspace[] = [],
  lang: ExportLanguage = 'en',
): string {
  const cat = new Map(categories.map((c) => [c.id, c.name]));
  const ws = new Map(workspaces.map((w) => [w.id, w.name]));
  const yesNo = (on: boolean | undefined): string => (on ? YES[lang] : NO[lang]);
  const rows = [CSV_COLUMNS.map((c) => csvCell(CSV_HEADERS[lang][c])).join(',')];
  for (const p of prompts) {
    rows.push(
      [
        p.title,
        p.body,
        cat.get(p.category) ?? '',
        p.tags.join(', '),
        p.shortcut ?? '',
        yesNo(p.pinned),
        p.workspace ? (ws.get(p.workspace) ?? '') : '',
        // Kept, so importing the file again does not start syncing a device-only prompt.
        yesNo(p.localOnly),
      ]
        .map(csvCell)
        .join(','),
    );
  }
  // CRLF and a BOM: what spreadsheet apps expect for UTF-8 (Bangla) text.
  return `\uFEFF${rows.join('\r\n')}\r\n`;
}

/** RFC 4180 parser: quoted fields, doubled quotes, CRLF or LF, a leading BOM. */
export function parseCsv(text: string, maxRows = 20_001): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  let i = text.charCodeAt(0) === 0xfeff ? 1 : 0;
  for (; i < text.length; i++) {
    const ch = text[i]!;
    if (quoted) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i++;
        } else quoted = false;
      } else cell += ch;
      continue;
    }
    if (ch === '"' && cell === '') quoted = true;
    else if (ch === ',') {
      row.push(cell);
      cell = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
      if (rows.length >= maxRows) return rows;
    } else cell += ch;
  }
  if (cell !== '' || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }
  return rows.filter((r) => r.some((c) => c.trim() !== ''));
}

/** Undo csvCell's neutralizing apostrophe. */
export function uncsvCell(value: string): string {
  return value.startsWith("'") && formulaLike(value.slice(1)) ? value.slice(1) : value;
}

/** Header names compare without case, outer spaces or Unicode form differences. */
function headerKey(name: string): string {
  return name.trim().normalize('NFC').toLowerCase();
}

/** Guess which column holds which field from the header row. */
export function guessMapping(header: readonly string[]): Partial<Record<CsvColumn, number>> {
  const others: Record<CsvColumn, string[]> = {
    title: ['name', 'prompt name', 'act'],
    body: ['body', 'text', 'content', 'template', 'prompt text', 'প্রম্পটের লেখা'],
    category: ['folder', 'group', 'বিভাগ'],
    tags: ['tag', 'labels'],
    shortcut: ['keyword', 'abbreviation'],
    pinned: ['favorite', 'favourite', 'star'],
    workspace: ['project'],
    'device only': ['device-only', 'local only', 'this device'],
  };
  // Lower-case column ids are what earlier versions wrote; the titles are what this one writes.
  const aliases = (col: CsvColumn): string[] =>
    [col, CSV_HEADERS.en[col], CSV_HEADERS.bn[col], ...others[col]].map(headerKey);
  const out: Partial<Record<CsvColumn, number>> = {};
  header.forEach((h, idx) => {
    const k = headerKey(h);
    for (const col of CSV_COLUMNS)
      if (out[col] === undefined && aliases(col).includes(k)) out[col] = idx;
  });
  return out;
}

export interface CsvRow {
  title: string;
  body: string;
  category: string;
  tags: string[];
  shortcut: string;
  pinned: boolean;
  workspace: string;
  localOnly: boolean;
}

export function rowsFromCsv(
  rows: readonly string[][],
  mapping: Partial<Record<CsvColumn, number>>,
): CsvRow[] {
  const get = (r: readonly string[], col: CsvColumn): string =>
    mapping[col] === undefined ? '' : uncsvCell(r[mapping[col]] ?? '');
  return rows
    .map((r) => ({
      title: get(r, 'title').trim(),
      body: get(r, 'body'),
      category: get(r, 'category').trim(),
      tags: get(r, 'tags')
        .split(/[,;]/)
        .map((t) => t.trim())
        .filter((t) => t !== ''),
      shortcut: get(r, 'shortcut').trim(),
      pinned: /^(yes|true|1|x|হ্যাঁ)$/i.test(get(r, 'pinned').trim().normalize('NFC')),
      workspace: get(r, 'workspace').trim(),
      localOnly: /^(yes|true|1|x|হ্যাঁ)$/i.test(get(r, 'device only').trim().normalize('NFC')),
    }))
    .filter((r) => r.body.trim() !== '');
}

/** A fence longer than any backtick run in the body, so the body cannot close it. */
function fenceFor(body: string): string {
  const longest = Math.max(2, ...(body.match(/`+/g) ?? []).map((m) => m.length));
  return '`'.repeat(longest + 1);
}

export interface DocumentExportOptions {
  /** Names for workspace ids. */
  workspaces?: readonly Workspace[];
  /** Language of the labels in the file. */
  lang?: ExportLanguage;
  /** A title and a one-line summary at the top of the file. */
  heading?: { title: string; summary: string };
  /** Shown for a prompt with no title. */
  untitled?: string;
}

function titleOf(p: Prompt, untitled: string | undefined): string {
  const title = p.title.replace(/\s+/g, ' ').trim();
  return title || untitled || p.title;
}

export function promptsToMarkdown(
  prompts: readonly Prompt[],
  categories: readonly Category[],
  options: DocumentExportOptions = {},
): string {
  const lang = options.lang ?? 'en';
  const label = CSV_HEADERS[lang];
  const cat = new Map(categories.map((c) => [c.id, c.name]));
  const ws = new Map((options.workspaces ?? []).map((w) => [w.id, w.name]));
  const sections = prompts.map((p) => {
    const details: Array<[CsvColumn, string | undefined]> = [
      ['category', cat.get(p.category)],
      ['tags', p.tags.map((t) => `#${t}`).join(', ')],
      ['shortcut', p.shortcut && (p.shortcut.includes('`') ? p.shortcut : `\`${p.shortcut}\``)],
      ['workspace', p.workspace ? ws.get(p.workspace) : undefined],
      ['pinned', p.pinned ? YES[lang] : undefined],
      ['device only', p.localOnly ? YES[lang] : undefined],
    ];
    // Names can come from an imported file with line breaks in them: keep each on its own list
    // line, so a name cannot start a heading or a list item of its own (the title does the same).
    const list = details
      .map(([col, value]) => [col, value?.replace(/\s+/g, ' ').trim()] as const)
      .filter(([, value]) => value)
      .map(([col, value]) => `- **${label[col]}:** ${value}`)
      .join('\n');
    const fence = fenceFor(p.body);
    return `## ${titleOf(p, options.untitled)}\n\n${list ? `${list}\n\n` : ''}${fence}\n${p.body}\n${fence}\n`;
  });
  const top = options.heading ? [`# ${options.heading.title}\n\n${options.heading.summary}\n`] : [];
  return [...top, ...sections].join('\n');
}

/** Visible characters, so a Bangla title gets an underline of about its own width. */
function visibleLength(text: string): number {
  try {
    return [...new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(text)].length;
  } catch {
    return [...text].length;
  }
}

export function promptsToText(
  prompts: readonly Prompt[],
  options: Pick<DocumentExportOptions, 'untitled'> = {},
): string {
  return prompts
    .map((p) => {
      const title = titleOf(p, options.untitled);
      const rule = '='.repeat(Math.min(60, Math.max(3, visibleLength(title))));
      return `${title}\n${rule}\n\n${p.body}\n`;
    })
    .join('\n\n');
}
