import { parseVariables } from './variables';
import { directReferences } from './compose';
import { searchPrompts } from './search';
import type { Prompt, SavedSearch } from './types';

// Smart collections: filtered views over the library. They never copy prompts.

export type SmartCollection =
  | 'recent'
  | 'frequent'
  | 'edited'
  | 'untagged'
  | 'no-shortcut'
  | 'device-only'
  | 'dynamic'
  | 'broken'
  | 'captured';

export const SMART_COLLECTIONS: SmartCollection[] = [
  'recent',
  'frequent',
  'edited',
  'dynamic',
  'untagged',
  'no-shortcut',
  'device-only',
  'captured',
  'broken',
];

const DAY = 86_400_000;

/** True when the body uses fill-in fields, built-ins, the clipboard, blocks or global variables. */
export function isDynamic(body: string): boolean {
  const v = parseVariables(body);
  if (v.fields.length > 0 || v.builtins.length > 0 || v.hasClipboard) return true;
  const refs = directReferences(body);
  return refs.blocks.length > 0 || refs.variables.length > 0;
}

/**
 * Prompts in a smart collection, in that collection's natural order. `broken` needs the set of
 * prompt ids with health errors.
 */
export function smartCollection(
  id: SmartCollection,
  active: readonly Prompt[],
  opts: { now?: number; broken?: ReadonlySet<string> } = {},
): Prompt[] {
  const now = opts.now ?? Date.now();
  switch (id) {
    case 'recent':
      return active
        .filter((p) => p.usageCount > 0 && now - p.lastUsedAt < 30 * DAY)
        .sort((a, b) => b.lastUsedAt - a.lastUsedAt);
    case 'frequent':
      return active
        .filter((p) => p.usageCount >= 3)
        .sort((a, b) => b.usageCount - a.usageCount || b.lastUsedAt - a.lastUsedAt);
    case 'edited':
      return active
        .filter((p) => p.updatedAt > p.createdAt && now - p.updatedAt < 30 * DAY)
        .sort((a, b) => b.updatedAt - a.updatedAt);
    case 'untagged':
      return active.filter((p) => p.tags.length === 0);
    case 'no-shortcut':
      return active.filter((p) => !p.shortcut);
    case 'device-only':
      return active.filter((p) => p.localOnly);
    case 'dynamic':
      return active.filter((p) => isDynamic(p.body));
    case 'captured':
      return active.filter((p) => !!p.sourceUrl).sort((a, b) => b.createdAt - a.createdAt);
    case 'broken':
      return active.filter((p) => opts.broken?.has(p.id));
  }
}

/** Prompts matching a saved search (query + optional category, tag and workspace). */
export function applySavedSearch(s: SavedSearch, active: readonly Prompt[]): Prompt[] {
  let list = active.filter(
    (p) =>
      (!s.category || p.category === s.category) &&
      (!s.tag || p.tags.includes(s.tag)) &&
      (!s.workspace || p.workspace === s.workspace),
  );
  if (s.query.trim() !== '') list = searchPrompts(list, s.query);
  return list;
}
