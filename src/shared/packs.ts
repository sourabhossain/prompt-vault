import { directReferences } from './compose';
import { IMPORT_LIMITS } from './importExport';
import { normalizeShortcut } from './shortcut';
import { BLOCK_KEY_RE } from './extras';
import type { Block, Category, Prompt } from './types';

// Prompt packs: a shareable file with selected prompts and the blocks they use. A pack never
// carries personal data: device-only prompts and blocks are left out, global variable VALUES
// are never included (only the names a prompt expects), and usage counts, timestamps of use,
// workspaces and source pages are stripped.

export const PACK_FORMAT = 'prompt-vault-pack';

export interface PackPrompt {
  id: string;
  title: string;
  body: string;
  category: string;
  tags: string[];
  shortcut?: string;
}

export interface PackFile {
  format: typeof PACK_FORMAT;
  version: 1;
  name: string;
  description?: string;
  createdAt: string;
  prompts: PackPrompt[];
  categories: Array<{ id: string; name: string }>;
  blocks: Array<{ key: string; title: string; body: string }>;
  /** Global variable names the prompts use; the importer fills in their own values. */
  variables: string[];
}

export interface BuildPackResult {
  pack: PackFile;
  /** Device-only prompts left out. */
  skippedDeviceOnly: number;
  /** Referenced blocks that are device-only or missing (their references stay as text). */
  skippedBlocks: string[];
}

export function buildPack(
  name: string,
  prompts: readonly Prompt[],
  categories: readonly Category[],
  blocks: readonly Block[],
  createdAt = new Date().toISOString(),
): BuildPackResult {
  const shareable = prompts.filter((p) => !p.localOnly && p.deletedAt === undefined);
  const byKey = new Map(blocks.map((b) => [b.key, b]));
  const wanted = new Set<string>();
  const variables = new Set<string>();
  const skipped = new Set<string>();
  const visit = (body: string, depth: number): void => {
    const refs = directReferences(body);
    for (const v of refs.variables) variables.add(v);
    if (depth > 8) return;
    for (const k of refs.blocks) {
      const b = byKey.get(k);
      if (!b || b.localOnly) {
        skipped.add(k);
        continue;
      }
      if (wanted.has(k)) continue;
      wanted.add(k);
      visit(b.body, depth + 1);
    }
  };
  for (const p of shareable) visit(p.body, 0);
  const usedCats = new Set(shareable.map((p) => p.category));
  return {
    pack: {
      format: PACK_FORMAT,
      version: 1,
      name: name.trim().slice(0, 80) || 'Prompt pack',
      createdAt,
      prompts: shareable.map((p) => ({
        id: p.id,
        title: p.title,
        body: p.body,
        category: p.category,
        tags: [...p.tags],
        ...(p.shortcut ? { shortcut: p.shortcut } : {}),
      })),
      categories: categories
        .filter((c) => usedCats.has(c.id))
        .map((c) => ({ id: c.id, name: c.name })),
      blocks: [...wanted].map((k) => {
        const b = byKey.get(k)!;
        return { key: b.key, title: b.title, body: b.body };
      }),
      variables: [...variables].sort(),
    },
    skippedDeviceOnly: prompts.length - shareable.length,
    skippedBlocks: [...skipped].sort(),
  };
}

const isObj = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);
const str = (v: unknown, max: number): string | null =>
  typeof v === 'string' && v.length <= max ? v : null;

/** Strictly validate a pack file. Invalid entries are dropped; a non-pack is rejected. */
export function parsePack(
  raw: unknown,
): { ok: true; pack: PackFile } | { ok: false; error: string } {
  if (!isObj(raw) || raw.format !== PACK_FORMAT) return { ok: false, error: 'not a prompt pack' };
  if (raw.version !== 1) return { ok: false, error: 'unsupported pack version' };
  const prompts: PackPrompt[] = [];
  const seen = new Set<string>();
  for (const p of Array.isArray(raw.prompts) ? raw.prompts.slice(0, IMPORT_LIMITS.PROMPTS) : []) {
    if (!isObj(p)) continue;
    const id = str(p.id, IMPORT_LIMITS.ID_CHARS);
    const title = str(p.title, IMPORT_LIMITS.TITLE_CHARS);
    const body = str(p.body, IMPORT_LIMITS.BODY_CHARS);
    if (!id || id.trim() === '' || id === '__proto__' || id in Object.prototype) continue;
    if (title === null || body === null || seen.has(id)) continue;
    seen.add(id);
    const tags = (Array.isArray(p.tags) ? p.tags : [])
      .filter((tg): tg is string => typeof tg === 'string' && tg.length <= IMPORT_LIMITS.TAG_CHARS)
      .slice(0, IMPORT_LIMITS.TAGS);
    const shortcut = normalizeShortcut(typeof p.shortcut === 'string' ? p.shortcut : undefined);
    prompts.push({
      id,
      title,
      body,
      category: str(p.category, IMPORT_LIMITS.ID_CHARS) ?? 'general',
      tags,
      ...(shortcut ? { shortcut } : {}),
    });
  }
  const categories = (Array.isArray(raw.categories) ? raw.categories : [])
    .filter(isObj)
    .map((c) => ({ id: str(c.id, IMPORT_LIMITS.ID_CHARS), name: str(c.name, 60) }))
    .filter((c): c is { id: string; name: string } => !!c.id && !!c.name?.trim());
  const blocks = (Array.isArray(raw.blocks) ? raw.blocks.slice(0, 200) : [])
    .filter(isObj)
    .map((b) => ({
      key: typeof b.key === 'string' ? b.key : '',
      title: str(b.title, 120) ?? '',
      body: str(b.body, 20_000),
    }))
    .filter(
      (b): b is { key: string; title: string; body: string } =>
        BLOCK_KEY_RE.test(b.key) && b.body !== null,
    );
  // A pack with nothing usable is damaged (or not really a pack): say so instead of offering
  // an empty import.
  if (prompts.length === 0 && blocks.length === 0) return { ok: false, error: 'empty' };
  const variables = (Array.isArray(raw.variables) ? raw.variables : [])
    .filter((v): v is string => typeof v === 'string' && /^[a-z0-9][a-z0-9_-]{0,39}$/.test(v))
    .slice(0, 100);
  return {
    ok: true,
    pack: {
      format: PACK_FORMAT,
      version: 1,
      name: str(raw.name, 80) ?? 'Prompt pack',
      ...(typeof raw.description === 'string'
        ? { description: raw.description.slice(0, 500) }
        : {}),
      createdAt: str(raw.createdAt, 40) ?? '',
      prompts,
      categories,
      blocks,
      variables,
    },
  };
}

/** Turn selected pack prompts into importable prompts (fresh usage, active, synced). */
export function packPromptsToImport(
  pack: PackFile,
  selected: ReadonlySet<string>,
  now = Date.now(),
): { prompts: Prompt[]; categories: Category[] } {
  const prompts: Prompt[] = pack.prompts
    .filter((p) => selected.has(p.id))
    .map((p) => ({
      id: p.id,
      title: p.title,
      body: p.body,
      category: p.category,
      tags: [...p.tags],
      pinned: false,
      createdAt: now,
      updatedAt: now,
      lastUsedAt: now,
      usageCount: 0,
      ...(p.shortcut ? { shortcut: p.shortcut } : {}),
    }));
  const used = new Set(prompts.map((p) => p.category));
  return {
    prompts,
    categories: pack.categories
      .filter((c) => used.has(c.id))
      .map((c) => ({ id: c.id, name: c.name, createdAt: now })),
  };
}
