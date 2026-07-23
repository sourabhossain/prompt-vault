import { SCHEMA_VERSION } from './constants';
import type { Category, Prompt, Settings } from './types';

// Pure export/import logic — no DOM, no chrome. Strict validation before any write.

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
    prompts: data.prompts,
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
  if (!Array.isArray(p.tags) || p.tags.some((t) => typeof t !== 'string')) {
    return `prompts[${i}].tags must be an array of strings`;
  }
  if (p.lastUsedAt !== undefined && typeof p.lastUsedAt !== 'number') {
    return `prompts[${i}].lastUsedAt must be a number`;
  }
  if (p.pinned !== undefined && typeof p.pinned !== 'boolean') {
    return `prompts[${i}].pinned must be a boolean`;
  }
  return null;
}

function checkCategory(c: unknown, i: number): string | null {
  if (!isObject(c)) return `categories[${i}] is not an object`;
  if (typeof c.id !== 'string') return `categories[${i}].id must be a string`;
  if (typeof c.name !== 'string') return `categories[${i}].name must be a string`;
  if (typeof c.createdAt !== 'number') return `categories[${i}].createdAt must be a number`;
  return null;
}

function checkSettings(s: unknown): string | null {
  if (!isObject(s)) return 'settings is not an object';
  if (typeof s.triggerSequence !== 'string') return 'settings.triggerSequence must be a string';
  if (typeof s.contentEditableEnabled !== 'boolean') {
    return 'settings.contentEditableEnabled must be a boolean';
  }
  if (s.showFocusIcon !== undefined && typeof s.showFocusIcon !== 'boolean') {
    return 'settings.showFocusIcon must be a boolean';
  }
  if (s.backupHintDismissed !== undefined && typeof s.backupHintDismissed !== 'boolean') {
    return 'settings.backupHintDismissed must be a boolean';
  }
  if (
    s.focusIconMode !== undefined &&
    s.focusIconMode !== 'allowlist' &&
    s.focusIconMode !== 'all' &&
    s.focusIconMode !== 'off'
  ) {
    return 'settings.focusIconMode must be "allowlist", "all", or "off"';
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
  if (!Array.isArray(raw.categories)) return { ok: false, error: 'categories must be an array' };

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
  skipped: number;
}

/**
 * Merge incoming prompts/categories into existing, skipping prompts whose id already
 * exists (never overwrite). Categories referenced by imported prompts are added by id.
 * Settings are intentionally NOT changed by import.
 */
export function mergeImport(
  existing: { prompts: Prompt[]; categories: Category[] },
  incoming: { prompts: Prompt[]; categories: Category[] },
): MergeResult {
  const prompts = existing.prompts.slice();
  const promptIds = new Set(prompts.map((p) => p.id));
  let imported = 0;
  let skipped = 0;
  for (const p of incoming.prompts) {
    if (promptIds.has(p.id)) {
      skipped += 1;
      continue;
    }
    prompts.push({ ...p, lastUsedAt: p.lastUsedAt ?? p.createdAt, pinned: p.pinned ?? false });
    promptIds.add(p.id);
    imported += 1;
  }

  const categories = existing.categories.slice();
  const categoryIds = new Set(categories.map((c) => c.id));
  for (const c of incoming.categories) {
    if (!categoryIds.has(c.id)) {
      categories.push(c);
      categoryIds.add(c.id);
    }
  }

  return { prompts, categories, imported, skipped };
}
