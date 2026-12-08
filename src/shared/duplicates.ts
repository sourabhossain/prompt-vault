import { shortcutKey } from './shortcut';
import type { Prompt } from './types';

// Duplicate detection for new and captured prompts. Pure and local. Nothing is merged, replaced
// or deleted here; callers show the matches and let the user decide.

export type DuplicateReason = 'exact' | 'title' | 'similar' | 'shortcut';

export interface DuplicateMatch {
  prompt: Prompt;
  reason: DuplicateReason;
  /** 0..1 content similarity (1 for exact). */
  similarity: number;
}

/** Comparable form: NFC, lower case, whitespace collapsed. */
export function normalizeForCompare(text: string): string {
  return text.normalize('NFC').toLocaleLowerCase().replace(/\s+/g, ' ').trim();
}

const MAX_COMPARE = 6_000;

function trigrams(text: string): Set<string> {
  const s = ` ${text.slice(0, MAX_COMPARE)} `;
  const set = new Set<string>();
  const chars = [...s];
  for (let i = 0; i + 2 < chars.length; i++) set.add(chars[i]! + chars[i + 1]! + chars[i + 2]!);
  return set;
}

/** Jaccard similarity of character trigrams (robust to small edits and reordering). */
export function similarity(a: string, b: string): number {
  const na = normalizeForCompare(a);
  const nb = normalizeForCompare(b);
  if (na === nb) return 1;
  if (na === '' || nb === '') return 0;
  const ta = trigrams(na);
  const tb = trigrams(nb);
  let inter = 0;
  for (const g of ta) if (tb.has(g)) inter++;
  return inter / (ta.size + tb.size - inter);
}

export const SIMILAR_THRESHOLD = 0.82;

/**
 * Prompts that look like the candidate, strongest first. `candidate.id` (when editing) is
 * excluded. Trashed prompts are ignored.
 */
export function findDuplicates(
  candidate: { id?: string; title: string; body: string; shortcut?: string },
  prompts: readonly Prompt[],
  limit = 5,
): DuplicateMatch[] {
  const body = normalizeForCompare(candidate.body);
  const title = normalizeForCompare(candidate.title);
  const sk = candidate.shortcut ? shortcutKey(candidate.shortcut) : '';
  const out: DuplicateMatch[] = [];
  for (const p of prompts) {
    if (p.id === candidate.id || p.deletedAt) continue;
    const pb = normalizeForCompare(p.body);
    if (body !== '' && pb === body) {
      out.push({ prompt: p, reason: 'exact', similarity: 1 });
      continue;
    }
    if (sk && p.shortcut && shortcutKey(p.shortcut) === sk) {
      out.push({ prompt: p, reason: 'shortcut', similarity: 0 });
      continue;
    }
    // Cheap length gate before the trigram pass.
    const ratio = Math.min(pb.length, body.length) / Math.max(pb.length, body.length, 1);
    const sim = body.length > 20 && ratio > 0.6 ? similarity(pb, body) : 0;
    if (sim >= SIMILAR_THRESHOLD) {
      out.push({ prompt: p, reason: 'similar', similarity: sim });
      continue;
    }
    if (title !== '' && normalizeForCompare(p.title) === title)
      out.push({ prompt: p, reason: 'title', similarity: sim });
  }
  const rank: Record<DuplicateReason, number> = { exact: 0, shortcut: 1, similar: 2, title: 3 };
  return out
    .sort((a, b) => rank[a.reason] - rank[b.reason] || b.similarity - a.similarity)
    .slice(0, limit);
}
