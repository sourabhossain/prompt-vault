import { DEFAULT_CATEGORY, SCHEMA_VERSION } from './constants';
import { normalizeShortcut, shortcutKey } from './shortcut';
import type { Category, Prompt, Settings } from './types';

// Pure export/import logic: no DOM, no chrome. Strict validation before any write.

export type ImportMode = 'merge' | 'update' | 'replace';

/** Hard limits that keep a hostile or accidental file from bloating storage. */
export const IMPORT_LIMITS = {
  // A library can fill chrome.storage.local (10 MB); its pretty-printed or encrypted backup
  // (base64 adds a third) must still restore. FILE_BYTES still bounds a hostile file.
  FILE_BYTES: 16 * 1024 * 1024,
  // Above what a library can hold, so a backup the app made always restores.
  PROMPTS: 20_000,
  TITLE_CHARS: 500,
  BODY_CHARS: 100_000,
  TAGS: 50,
  TAG_CHARS: 64,
  SHORTCUT_CHARS: 32,
  ID_CHARS: 128,
  CATEGORIES: 500,
  CATEGORY_NAME_CHARS: 60,
} as const;

export interface ExportFile {
  schemaVersion: number;
  exportedAt: string;
  prompts: Prompt[];
  categories: Category[];
  settings: Settings;
}

export function buildExport(
  data: { prompts: Prompt[]; categories: Category[]; settings: Settings },
  exportedAt: string,
): ExportFile {
  return {
    schemaVersion: SCHEMA_VERSION,
    exportedAt,
    // Trash is not part of a backup; local-only prompts are (the file is the user's own).
    prompts: data.prompts.filter((p) => p.deletedAt === undefined),
    categories: data.categories,
    settings: data.settings,
  };
}

export type ValidationResult =
  | { ok: true; data: { prompts: Prompt[]; categories: Category[]; settings: Settings } }
  | { ok: false; error: string };

function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function checkPrompt(p: unknown, i: number): string | null {
  if (!isObject(p)) return `prompts[${i}] is not an object`;
  const req: Array<[string, 'string' | 'number']> = [
    ['id', 'string'],
    ['title', 'string'],
    ['body', 'string'],
    ['category', 'string'],
    ['createdAt', 'number'],
    ['updatedAt', 'number'],
    ['usageCount', 'number'],
  ];
  for (const [key, type] of req) {
    if (typeof p[key] !== type) return `prompts[${i}].${key} must be a ${type}`;
  }
  if ((p.id as string).trim() === '') return `prompts[${i}].id must not be empty`;
  if ((p.id as string).length > IMPORT_LIMITS.ID_CHARS) return `prompts[${i}].id is too long`;
  // Ids key plain-object maps (usage stats, history, remembered values).
  if (p.id === '__proto__' || (p.id as string) in Object.prototype)
    return `prompts[${i}].id is not allowed`;
  if ((p.title as string).length > IMPORT_LIMITS.TITLE_CHARS) {
    return `prompts[${i}].title is longer than ${IMPORT_LIMITS.TITLE_CHARS} characters`;
  }
  if ((p.body as string).length > IMPORT_LIMITS.BODY_CHARS) {
    return `prompts[${i}].body is longer than ${IMPORT_LIMITS.BODY_CHARS} characters`;
  }
  if (!Array.isArray(p.tags) || p.tags.some((t) => typeof t !== 'string')) {
    return `prompts[${i}].tags must be an array of strings`;
  }
  if (
    p.tags.length > IMPORT_LIMITS.TAGS ||
    p.tags.some((t: string) => t.length > IMPORT_LIMITS.TAG_CHARS)
  ) {
    return `prompts[${i}].tags exceeds the allowed size`;
  }
  if (p.lastUsedAt !== undefined && typeof p.lastUsedAt !== 'number') {
    return `prompts[${i}].lastUsedAt must be a number`;
  }
  if (p.pinned !== undefined && typeof p.pinned !== 'boolean') {
    return `prompts[${i}].pinned must be a boolean`;
  }
  if (p.localOnly !== undefined && typeof p.localOnly !== 'boolean') {
    return `prompts[${i}].localOnly must be a boolean`;
  }
  if (p.deletedAt !== undefined && typeof p.deletedAt !== 'number') {
    return `prompts[${i}].deletedAt must be a number`;
  }
  if (
    p.shortcut !== undefined &&
    (typeof p.shortcut !== 'string' || p.shortcut.length > IMPORT_LIMITS.SHORTCUT_CHARS)
  ) {
    return `prompts[${i}].shortcut must be a short string`;
  }
  return null;
}

function checkCategory(c: unknown, i: number): string | null {
  if (!isObject(c)) return `categories[${i}] is not an object`;
  if (typeof c.id !== 'string') return `categories[${i}].id must be a string`;
  if (typeof c.name !== 'string') return `categories[${i}].name must be a string`;
  if (typeof c.createdAt !== 'number') return `categories[${i}].createdAt must be a number`;
  if (c.id.trim() === '' || c.id.length > IMPORT_LIMITS.ID_CHARS)
    return `categories[${i}].id must be 1 to ${IMPORT_LIMITS.ID_CHARS} characters`;
  if (c.name.trim() === '' || c.name.length > IMPORT_LIMITS.CATEGORY_NAME_CHARS)
    return `categories[${i}].name must be 1 to ${IMPORT_LIMITS.CATEGORY_NAME_CHARS} characters`;
  return null;
}

function checkSettings(s: unknown): string | null {
  if (!isObject(s)) return 'settings is not an object';
  if (typeof s.triggerSequence !== 'string') return 'settings.triggerSequence must be a string';
  if (typeof s.contentEditableEnabled !== 'boolean') {
    return 'settings.contentEditableEnabled must be a boolean';
  }
  const optionalBooleans = [
    'showFocusIcon',
    'backupHintDismissed',
    'expanderEnabled',
    'rememberValues',
    'ratePromptDismissed',
  ];
  for (const key of optionalBooleans) {
    if (s[key] !== undefined && typeof s[key] !== 'boolean')
      return `settings.${key} must be a boolean`;
  }
  const enums: Array<[string, string[]]> = [
    ['focusIconMode', ['allowlist', 'all', 'off']],
    ['acceptKeys', ['enter-tab', 'tab']],
    ['theme', ['auto', 'light', 'dark']],
    ['density', ['compact', 'comfortable']],
  ];
  for (const [key, allowed] of enums) {
    if (s[key] !== undefined && !allowed.includes(s[key] as string)) {
      return `settings.${key} must be one of ${allowed.map((a) => `"${a}"`).join(', ')}`;
    }
  }
  if (
    s.focusIconAllowlist !== undefined &&
    (!Array.isArray(s.focusIconAllowlist) ||
      s.focusIconAllowlist.some((h) => typeof h !== 'string'))
  ) {
    return 'settings.focusIconAllowlist must be an array of strings';
  }
  if (!Array.isArray(s.blocklist) || s.blocklist.some((h) => typeof h !== 'string')) {
    return 'settings.blocklist must be an array of strings';
  }
  return null;
}

/** Strict, whole-file validation. Rejects the entire import on the first malformed field. */
export function validateImport(raw: unknown): ValidationResult {
  if (!isObject(raw)) return { ok: false, error: 'File is not a JSON object' };
  if (typeof raw.schemaVersion !== 'number')
    return { ok: false, error: 'schemaVersion must be a number' };
  if (raw.schemaVersion > SCHEMA_VERSION) {
    return {
      ok: false,
      error: `schemaVersion ${raw.schemaVersion} is newer than supported (${SCHEMA_VERSION})`,
    };
  }
  if (!Array.isArray(raw.prompts)) return { ok: false, error: 'prompts must be an array' };
  if (raw.prompts.length > IMPORT_LIMITS.PROMPTS) {
    return { ok: false, error: `the file has more than ${IMPORT_LIMITS.PROMPTS} prompts` };
  }
  if (!Array.isArray(raw.categories)) return { ok: false, error: 'categories must be an array' };
  if (raw.categories.length > IMPORT_LIMITS.CATEGORIES) {
    return { ok: false, error: `the file has more than ${IMPORT_LIMITS.CATEGORIES} categories` };
  }

  for (let i = 0; i < raw.prompts.length; i++) {
    const err = checkPrompt(raw.prompts[i], i);
    if (err) return { ok: false, error: err };
  }
  for (let i = 0; i < raw.categories.length; i++) {
    const err = checkCategory(raw.categories[i], i);
    if (err) return { ok: false, error: err };
  }
  const settingsErr = checkSettings(raw.settings);
  if (settingsErr) return { ok: false, error: settingsErr };

  return {
    ok: true,
    data: {
      prompts: raw.prompts as Prompt[],
      categories: raw.categories as Category[],
      settings: raw.settings as Settings,
    },
  };
}

export interface MergeResult {
  prompts: Prompt[];
  categories: Category[];
  imported: number;
  updated: number;
  skipped: number;
  trashed: number;
  categoriesAdded: number;
}

/** Copy only known fields (drops unknown keys a file may carry) and normalize defaults. */
function sanitizeIncoming(p: Prompt): Prompt {
  const out: Prompt = {
    id: p.id,
    title: p.title,
    body: p.body,
    category: p.category,
    tags: [...p.tags],
    pinned: p.pinned ?? false,
    createdAt: p.createdAt,
    updatedAt: p.updatedAt,
    lastUsedAt: p.lastUsedAt ?? p.createdAt,
    usageCount: p.usageCount,
  };
  if (p.localOnly) out.localOnly = true;
  // A shortcut the editor would reject is dropped (the prompt itself still imports).
  const shortcut = normalizeShortcut(p.shortcut);
  if (shortcut) out.shortcut = shortcut;
  // Optional v1.2 fields: kept only when well-formed (older backups simply lack them).
  if (typeof p.workspace === 'string' && p.workspace.trim() !== '' && p.workspace.length <= 128)
    out.workspace = p.workspace;
  if (typeof p.sourceUrl === 'string' && /^https?:\/\//.test(p.sourceUrl))
    out.sourceUrl = p.sourceUrl.replace(/[?#].*$/, '').slice(0, 500);
  return out; // deletedAt intentionally dropped: imports arrive active
}

/**
 * Fields added in 1.2 (workspace, source page). A backup made by 1.1 or earlier has no such
 * field at all, which means "unknown", not "none": overwriting a prompt from it must keep the
 * value this library already has. A 1.2 backup (it carries `extras`) records both fields, so
 * there a missing field does mean "none", and a field the file carries always wins.
 */
function keepFieldsTheFileLacks(
  raw: Prompt,
  current: Prompt,
  next: Prompt,
  recordsWorkspaces: boolean,
): void {
  if (recordsWorkspaces) return;
  const has = (k: string): boolean => Object.prototype.hasOwnProperty.call(raw, k);
  if (!has('workspace') && current.workspace) next.workspace = current.workspace;
  if (!has('sourceUrl') && current.sourceUrl) next.sourceUrl = current.sourceUrl;
}

/**
 * Merge incoming prompts/categories into existing ones (pure; the caller persists).
 *  - merge:   add new ids, never overwrite.
 *  - update:  add new ids; overwrite an existing prompt when the incoming copy is newer.
 *  - replace: incoming prompts win; every other active prompt moves to the Trash.
 * Prompts that reference an unknown category are reassigned to General. Settings are never
 * changed by import.
 */
export function mergeImport(
  existing: { prompts: Prompt[]; categories: Category[] },
  incoming: { prompts: Prompt[]; categories: Category[]; recordsWorkspaces?: boolean },
  mode: ImportMode = 'merge',
  now: number = Date.now(),
): MergeResult {
  const recordsWorkspaces = incoming.recordsWorkspaces === true;
  const categories = existing.categories.slice();
  const categoryIds = new Set(categories.map((c) => c.id));
  // A category made separately on another device has the same name but its own id: file its
  // prompts under the existing one instead of adding a second "Work".
  const nameKey = (name: string): string => name.trim().normalize('NFC').toLowerCase();
  const byName = new Map(categories.map((c) => [nameKey(c.name), c.id]));
  const sameAs = new Map<string, string>();
  let categoriesAdded = 0;
  for (const c of incoming.categories) {
    if (categoryIds.has(c.id)) continue;
    const existingId = byName.get(nameKey(c.name));
    if (existingId) {
      sameAs.set(c.id, existingId);
      continue;
    }
    categories.push({ id: c.id, name: c.name, createdAt: c.createdAt });
    categoryIds.add(c.id);
    byName.set(nameKey(c.name), c.id);
    categoriesAdded += 1;
  }

  const prompts = existing.prompts.map((p) => ({ ...p }));
  const index = new Map(prompts.map((p, i) => [p.id, i]));
  const incomingIds = new Set<string>();
  let imported = 0;
  let updated = 0;
  let skipped = 0;
  let trashed = 0;

  const touched = new Set<string>(); // ids added or overwritten by this import
  for (const raw of incoming.prompts) {
    if (incomingIds.has(raw.id)) {
      skipped += 1; // duplicate id inside the file
      continue;
    }
    incomingIds.add(raw.id);
    const next = sanitizeIncoming(raw);
    next.category = sameAs.get(next.category) ?? next.category;
    if (!categoryIds.has(next.category)) next.category = DEFAULT_CATEGORY.id;
    const at = index.get(next.id);
    if (at === undefined) {
      prompts.push(next);
      index.set(next.id, prompts.length - 1);
      touched.add(next.id);
      imported += 1;
      continue;
    }
    const current = prompts[at]!;
    if (current.deletedAt !== undefined) {
      // Same id waiting in the Trash: importing it again means "I want this back" (a starter
      // pack reinstalled, a backup restored). Counting it as skipped made Install do nothing.
      prompts[at] = {
        ...next,
        usageCount: Math.max(next.usageCount, current.usageCount),
        lastUsedAt: Math.max(next.lastUsedAt, current.lastUsedAt),
      };
      if (current.localOnly || next.localOnly) prompts[at].localOnly = true;
      keepFieldsTheFileLacks(raw, current, prompts[at], recordsWorkspaces);
      touched.add(next.id);
      imported += 1;
      continue;
    }
    const newer = next.updatedAt > current.updatedAt;
    if (mode === 'replace' || (mode === 'update' && newer)) {
      prompts[at] = {
        ...next,
        usageCount: Math.max(next.usageCount, current.usageCount),
        lastUsedAt: Math.max(next.lastUsedAt, current.lastUsedAt),
      };
      keepFieldsTheFileLacks(raw, current, prompts[at], recordsWorkspaces);
      // Device-only is a privacy choice made on this device: an older backup (or one from a
      // device where the prompt still synced) must never push the prompt back into Chrome Sync.
      if (current.localOnly || next.localOnly) prompts[at].localOnly = true;
      touched.add(next.id);
      updated += 1;
    } else {
      skipped += 1;
    }
  }

  if (mode === 'replace') {
    for (const p of prompts) {
      if (!incomingIds.has(p.id) && p.deletedAt === undefined) {
        p.deletedAt = now;
        trashed += 1;
      }
    }
  }

  dropCollidingShortcuts(prompts, touched);
  return { prompts, categories, imported, updated, skipped, trashed, categoriesAdded };
}

/**
 * Shortcuts must be unique among active prompts (the expander could not tell two apart). Your
 * existing prompts keep theirs; an imported prompt whose shortcut is already taken keeps
 * everything except the shortcut.
 */
function dropCollidingShortcuts(prompts: Prompt[], touched: Set<string>): void {
  const active = prompts.filter((p) => p.deletedAt === undefined && p.shortcut);
  const taken = new Set(
    active.filter((p) => !touched.has(p.id)).map((p) => shortcutKey(p.shortcut!)),
  );
  for (const p of active) {
    if (!touched.has(p.id)) continue;
    const key = shortcutKey(p.shortcut!);
    if (taken.has(key)) delete p.shortcut;
    else taken.add(key);
  }
}

/**
 * Union two copies of a library, per-prompt last-writer-wins on updatedAt (ties keep `local`).
 * Used when a device returns from local fallback to sync, so neither side's edits are lost.
 */
export function mergeVaultPrompts(
  local: Prompt[],
  remote: Prompt[],
  deletedHere: ReadonlySet<string> = new Set(),
): Prompt[] {
  const changedAt = (p: Prompt): number => Math.max(p.updatedAt, p.deletedAt ?? 0);
  const byId = new Map<string, Prompt>();
  for (const p of remote) if (!deletedHere.has(p.id)) byId.set(p.id, p);
  for (const p of local) {
    const other = byId.get(p.id);
    // A prompt made device-only here always keeps the local copy: a newer remote edit from
    // another device must not turn it back into a synced prompt.
    if (!other || p.localOnly || changedAt(p) >= changedAt(other)) byId.set(p.id, p);
  }
  return [...byId.values()];
}

// A compact, server-free way to hand a prompt to someone: "PV1." + base64url(UTF-8 JSON).
// Importing a share code always creates NEW prompts (fresh ids), so nothing is overwritten.

const SHARE_PREFIX = 'PV1.';
/** A share code carries a few prompts, never a library: at most 5 MB once decoded. */
const SHARE_MAX_CHARS = Math.ceil((5 * 1024 * 1024 * 4) / 3) + SHARE_PREFIX.length;

export interface SharedPrompt {
  title: string;
  body: string;
  tags: string[];
  shortcut?: string;
}

function toBase64Url(bytes: Uint8Array): string {
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(text: string): Uint8Array {
  const b64 = text.replace(/-/g, '+').replace(/_/g, '/');
  const padded = b64 + '='.repeat((4 - (b64.length % 4)) % 4);
  const bin = atob(padded);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export function encodeShareCode(
  prompts: Array<Pick<Prompt, 'title' | 'body' | 'tags' | 'shortcut'>>,
): string {
  const payload: { v: 1; p: SharedPrompt[] } = {
    v: 1,
    p: prompts.map((p) => {
      const s: SharedPrompt = { title: p.title, body: p.body, tags: [...p.tags] };
      if (p.shortcut) s.shortcut = p.shortcut;
      return s;
    }),
  };
  return SHARE_PREFIX + toBase64Url(new TextEncoder().encode(JSON.stringify(payload)));
}

export type ShareDecode = { ok: true; prompts: SharedPrompt[] } | { ok: false; error: string };

export function decodeShareCode(code: string): ShareDecode {
  // Checked before any work, so pasting something enormous cannot freeze the page.
  if (code.length > SHARE_MAX_CHARS * 2) return { ok: false, error: 'the code is too long' };
  const trimmed = code.trim().replace(/\s+/g, '');
  if (trimmed.length > SHARE_MAX_CHARS) return { ok: false, error: 'the code is too long' };
  if (!trimmed.startsWith(SHARE_PREFIX))
    return { ok: false, error: 'not a Prompt Vault share code' };
  let raw: unknown;
  try {
    raw = JSON.parse(new TextDecoder().decode(fromBase64Url(trimmed.slice(SHARE_PREFIX.length))));
  } catch {
    return { ok: false, error: 'the share code is damaged' };
  }
  if (!isObject(raw) || raw.v !== 1 || !Array.isArray(raw.p) || raw.p.length === 0) {
    return { ok: false, error: 'the share code is damaged' };
  }
  const prompts: SharedPrompt[] = [];
  for (const item of raw.p.slice(0, 200)) {
    if (!isObject(item) || typeof item.title !== 'string' || typeof item.body !== 'string') {
      return { ok: false, error: 'the share code is damaged' };
    }
    const tags = Array.isArray(item.tags)
      ? item.tags.filter((t): t is string => typeof t === 'string').slice(0, IMPORT_LIMITS.TAGS)
      : [];
    const shared: SharedPrompt = {
      title: item.title.slice(0, IMPORT_LIMITS.TITLE_CHARS),
      body: item.body.slice(0, IMPORT_LIMITS.BODY_CHARS),
      tags: tags.map((t) => t.slice(0, IMPORT_LIMITS.TAG_CHARS)),
    };
    if (typeof item.shortcut === 'string' && normalizeShortcut(item.shortcut)) {
      shared.shortcut = normalizeShortcut(item.shortcut);
    }
    prompts.push(shared);
  }
  return { ok: true, prompts };
}
