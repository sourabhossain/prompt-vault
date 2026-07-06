export interface FuzzyResult {
  matched: boolean;
  score: number;
}

const WORD_BOUNDARIES = new Set([' ', '-', '_', '/', '.', ':']);

/**
 * Case-insensitive subsequence fuzzy match.
 *
 * `query` matches `text` when its characters appear in order (not necessarily
 * contiguously) within `text`. The score rewards contiguous runs and matches at word
 * starts and slightly favours shorter (denser) text, so tighter matches rank higher.
 * An empty query matches everything with score 0.
 */
export function fuzzyMatch(query: string, text: string): FuzzyResult {
  const q = query.toLowerCase();
  if (q.length === 0) return { matched: true, score: 0 };
  const t = text.toLowerCase();
  if (t.length === 0) return { matched: false, score: 0 };

  let qi = 0;
  let score = 0;
  let streak = 0;
  let prevMatchIdx = -1;

  for (let ti = 0; ti < t.length && qi < q.length; ti++) {
    if (t[ti] !== q[qi]) continue;

    let charScore = 1;
    if (prevMatchIdx === ti - 1) {
      streak += 1;
      charScore += streak * 2; // contiguous-run bonus
    } else {
      streak = 0;
    }
    const prev = ti > 0 ? t[ti - 1] : undefined;
    if (ti === 0 || (prev !== undefined && WORD_BOUNDARIES.has(prev))) {
      charScore += 3; // word-start bonus
    }
    score += charScore;
    prevMatchIdx = ti;
    qi += 1;
  }

  if (qi < q.length) return { matched: false, score: 0 };
  score += Math.max(0, 10 - t.length / 10); // prefer denser matches
  return { matched: true, score };
}
