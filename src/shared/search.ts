import { fuzzyMatch } from './fuzzy';
import type { Prompt } from './types';

export type SortMode = 'recent' | 'most-used' | 'alphabetical';

/** Relative weights when scoring a prompt against a query. */
const WEIGHTS = { title: 3, tags: 2, body: 5 } as const;

interface ScoredPrompt {
  prompt: Prompt;
  score: number;
}

/**
 * Search prompts across title (fuzzy), tags (fuzzy), and body (case-insensitive
 * substring), returning matches sorted by descending relevance. An empty/whitespace
 * query returns a copy of all prompts unsorted — the caller applies the chosen sort.
 */
export function searchPrompts(prompts: Prompt[], query: string): Prompt[] {
  const q = query.trim();
  if (q === '') return prompts.slice();
  const qLower = q.toLowerCase();

  const scored: ScoredPrompt[] = [];
  for (const prompt of prompts) {
    const titleR = fuzzyMatch(q, prompt.title);
    const tagScore = prompt.tags.reduce<number>((best, tag) => {
      const r = fuzzyMatch(q, tag);
      return r.matched ? Math.max(best, r.score) : best;
    }, 0);
    const bodyHit = prompt.body.toLowerCase().includes(qLower);

    let score = 0;
    if (titleR.matched) score += titleR.score * WEIGHTS.title;
    if (tagScore > 0) score += tagScore * WEIGHTS.tags;
    if (bodyHit) score += WEIGHTS.body;

    if (titleR.matched || tagScore > 0 || bodyHit) {
      scored.push({ prompt, score });
    }
  }

  scored.sort((a, b) => b.score - a.score);
  return scored.map((s) => s.prompt);
}

/**
 * Stable-partition pinned prompts to the front, preserving each group's existing order.
 * Apply as the final step after sortPrompts/searchPrompts so pinned items lead everywhere.
 */
export function pinnedFirst(prompts: Prompt[]): Prompt[] {
  const pinned: Prompt[] = [];
  const rest: Prompt[] = [];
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
      copy.sort((a, b) => b.usageCount - a.usageCount);
      break;
    case 'alphabetical':
      copy.sort((a, b) => a.title.localeCompare(b.title));
      break;
  }
  return copy;
}
