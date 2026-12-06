import { fuzzyMatch } from './fuzzy';
import type { Prompt } from './types';

export type SortMode = 'recent' | 'most-used' | 'alphabetical' | 'created';

/** Relative weights when scoring a prompt against one query token. */
const WEIGHTS = { title: 3, tags: 2, body: 5, shortcutExact: 60, shortcutPrefix: 20 } as const;

export interface SearchHit {
  prompt: Prompt;
  score: number;
  /** Matched character indices in the title (union over all query tokens). */
  titlePositions: number[];
}

/** Split a query into lowercase tokens (whitespace-separated, all must match). */
export function queryTokens(query: string): string[] {
  return query
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter((t) => t !== '');
}

function tieBreak(a: Prompt, b: Prompt): number {
  return b.usageCount - a.usageCount || b.lastUsedAt - a.lastUsedAt;
}

/**
 * Search prompts across title (fuzzy), tags (fuzzy), shortcut (exact/prefix) and body
 * (case-insensitive substring). Every whitespace-separated token must match somewhere (AND).
 * Results are sorted by relevance; ties go to the more used, then more recently used prompt.
 * An empty/whitespace query returns every prompt with score 0 in the input order.
 */
export function searchWithMatches(prompts: Prompt[], query: string): SearchHit[] {
  const tokens = queryTokens(query);
  if (tokens.length === 0)
    return prompts.map((prompt) => ({ prompt, score: 0, titlePositions: [] }));

  const hits: SearchHit[] = [];
  for (const prompt of prompts) {
    let total = 0;
    const titlePositions = new Set<number>();
    let allMatched = true;
    const body = prompt.body.toLowerCase();
    const shortcut = prompt.shortcut?.toLowerCase();

    for (const token of tokens) {
      let score = 0;
      const titleR = fuzzyMatch(token, prompt.title);
      if (titleR.matched) {
        score += titleR.score * WEIGHTS.title;
        for (const p of titleR.positions) titlePositions.add(p);
      }
      let tagScore = 0;
      for (const tag of prompt.tags) {
        const r = fuzzyMatch(token, tag);
        if (r.matched) tagScore = Math.max(tagScore, r.score);
      }
      score += tagScore * WEIGHTS.tags;
      if (shortcut) {
        if (shortcut === token) score += WEIGHTS.shortcutExact;
        else if (shortcut.startsWith(token)) score += WEIGHTS.shortcutPrefix;
      }
      if (body.includes(token)) score += WEIGHTS.body;
      if (score <= 0) {
        allMatched = false;
        break;
      }
      total += score;
    }
    if (allMatched) {
      hits.push({
        prompt,
        score: total,
        titlePositions: [...titlePositions].sort((a, b) => a - b),
      });
    }
  }

  hits.sort((a, b) => b.score - a.score || tieBreak(a.prompt, b.prompt));
  return hits;
}

/** Relevance-ordered prompts for a query (see searchWithMatches). */
export function searchPrompts(prompts: Prompt[], query: string): Prompt[] {
  return searchWithMatches(prompts, query).map((h) => h.prompt);
}

/**
 * Stable-partition pinned prompts to the front, preserving each group's existing order.
 * Apply as the final step after sortPrompts/searchPrompts so pinned items lead everywhere.
 */
export function pinnedFirst<T extends { pinned: boolean }>(prompts: T[]): T[] {
  const pinned: T[] = [];
  const rest: T[] = [];
  for (const p of prompts) (p.pinned ? pinned : rest).push(p);
  return [...pinned, ...rest];
}

/** Returns a sorted copy for the given mode. Non-mutating. */
export function sortPrompts(prompts: Prompt[], mode: SortMode): Prompt[] {
  const copy = prompts.slice();
  switch (mode) {
    case 'recent':
      copy.sort((a, b) => b.lastUsedAt - a.lastUsedAt);
      break;
    case 'most-used':
      copy.sort((a, b) => b.usageCount - a.usageCount || b.lastUsedAt - a.lastUsedAt);
      break;
    case 'alphabetical':
      copy.sort((a, b) => a.title.localeCompare(b.title));
      break;
    case 'created':
      copy.sort((a, b) => b.createdAt - a.createdAt);
      break;
  }
  return copy;
}

const HOUR = 60 * 60 * 1000;

/**
 * Empty-query ordering for the in-page list: most recently used first, with a bounded boost
 * for prompts this device has used on the current site (local, per-device learning).
 */
export function rankForSite(prompts: Prompt[], hostUses: (id: string) => number): Prompt[] {
  const key = (p: Prompt): number => p.lastUsedAt + Math.min(hostUses(p.id), 10) * 12 * HOUR;
  return prompts.slice().sort((a, b) => key(b) - key(a));
}
