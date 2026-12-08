import type { Category, Prompt, Workspace } from './types';

// CSV, Markdown and plain-text export, and CSV import parsing. No dependency.
//
// Spreadsheet formula injection: a cell starting with = + - @ (or a tab / carriage return) is
// run as a formula by Excel, Sheets and LibreOffice. Exported cells that start that way get a
// leading apostrophe, the standard neutralizer; import removes exactly that apostrophe again so
// an export re-imports unchanged.

const FORMULA_START = /^[=+\-@\t\r]/;

export function csvCell(value: string): string {
  const safe = FORMULA_START.test(value) ? `'${value}` : value;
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
] as const;
export type CsvColumn = (typeof CSV_COLUMNS)[number];

export function promptsToCsv(
  prompts: readonly Prompt[],
  categories: readonly Category[],
  workspaces: readonly Workspace[] = [],
): string {
  const cat = new Map(categories.map((c) => [c.id, c.name]));
  const ws = new Map(workspaces.map((w) => [w.id, w.name]));
  const rows = [CSV_COLUMNS.map((c) => csvCell(c)).join(',')];
  for (const p of prompts) {
    rows.push(
      [
        p.title,
        p.body,
        cat.get(p.category) ?? '',
        p.tags.join(', '),
        p.shortcut ?? '',
        p.pinned ? 'yes' : '',
        p.workspace ? (ws.get(p.workspace) ?? '') : '',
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
  return value.startsWith("'") && FORMULA_START.test(value.slice(1)) ? value.slice(1) : value;
}

/** Guess which column holds which field from the header row. */
export function guessMapping(header: readonly string[]): Partial<Record<CsvColumn, number>> {
  const aliases: Record<CsvColumn, string[]> = {
    title: ['title', 'name', 'prompt name', 'act', 'শিরোনাম'],
    body: ['body', 'prompt', 'text', 'content', 'template', 'প্রম্পট'],
    category: ['category', 'folder', 'group', 'বিভাগ'],
    tags: ['tags', 'tag', 'labels', 'ট্যাগ'],
    shortcut: ['shortcut', 'keyword', 'abbreviation'],
    pinned: ['pinned', 'favorite', 'favourite', 'star'],
    workspace: ['workspace', 'project'],
  };
  const out: Partial<Record<CsvColumn, number>> = {};
  header.forEach((h, idx) => {
    const k = h.trim().toLowerCase();
    for (const col of CSV_COLUMNS)
      if (out[col] === undefined && aliases[col].includes(k)) out[col] = idx;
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
    }))
    .filter((r) => r.body.trim() !== '');
}

/** A fence longer than any backtick run in the body, so the body cannot close it. */
function fenceFor(body: string): string {
  const longest = Math.max(2, ...(body.match(/`+/g) ?? []).map((m) => m.length));
  return '`'.repeat(longest + 1);
}

export function promptsToMarkdown(
  prompts: readonly Prompt[],
  categories: readonly Category[],
): string {
  const cat = new Map(categories.map((c) => [c.id, c.name]));
  return prompts
    .map((p) => {
      const meta = [cat.get(p.category), ...p.tags.map((t) => `#${t}`)].filter(Boolean).join(', ');
      const fence = fenceFor(p.body);
      return `## ${p.title.replace(/\n/g, ' ')}\n\n${meta ? `${meta}\n\n` : ''}${fence}\n${p.body}\n${fence}\n`;
    })
    .join('\n');
}

export function promptsToText(prompts: readonly Prompt[]): string {
  return prompts
    .map((p) => `${p.title}\n${'='.repeat(Math.min(60, Math.max(3, p.title.length)))}\n${p.body}\n`)
    .join('\n');
}
