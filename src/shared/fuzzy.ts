export interface FuzzyResult {
  matched: boolean;
  score: number;
  /** Indices in `text` of the matched characters (ascending). */
  positions: number[];
}

const WORD_BOUNDARIES = new Set([' ', '-', '_', '/', '.', ':', '(', '[', '"', "'"]);
const NO_MATCH: FuzzyResult = { matched: false, score: 0, positions: [] };

function isWordStart(t: string, i: number, original: string): boolean {
  if (i === 0) return true;
  const prev = t[i - 1]!;
  if (WORD_BOUNDARIES.has(prev)) return true;
  // camelCase boundary in the original text ("myPrompt" → "P").
  const ch = original[i]!;
  const p = original[i - 1]!;
  return ch !== ch.toLowerCase() && p === p.toLowerCase() && p !== p.toUpperCase();
}

function scorePositions(t: string, original: string, positions: number[]): number {
  let score = 0;
  let streak = 0;
  for (let k = 0; k < positions.length; k++) {
    const i = positions[k]!;
    let s = 1;
    if (k > 0 && positions[k - 1] === i - 1) {
      streak += 1;
      s += streak * 2; // contiguous-run bonus
    } else {
      streak = 0;
      if (k > 0) s -= Math.min(3, (i - positions[k - 1]! - 1) * 0.25); // gap penalty
    }
    if (isWordStart(t, i, original)) s += 3; // word-start bonus
    score += s;
  }
  score -= Math.min(2, positions[0]! * 0.05); // late start penalty
  score += Math.max(0, 10 - t.length / 10); // prefer denser (shorter) text
  return score;
}

/**
 * Case-insensitive fuzzy match.
 *  1. A contiguous substring match wins outright (strong bonus, more at a word start).
 *  2. Otherwise an in-order subsequence: found greedily forward, then tightened backward to
 *     the shortest window ending at that point (fzf v1), and scored for contiguity, word
 *     starts and gaps.
 * Short queries (≤ 3 characters) only match as a substring or as word-start initials, so a
 * two-letter query no longer lights up unrelated titles. Long, scattered matches whose window
 * is much wider than the query are rejected. An empty query matches everything with score 0.
 */
export function fuzzyMatch(query: string, text: string): FuzzyResult {
  const q = query.toLowerCase();
  if (q.length === 0) return { matched: true, score: 0, positions: [] };
  const t = text.toLowerCase();
  if (t.length === 0 || q.length > t.length) return NO_MATCH;

  // 1. Substring.
  const at = t.indexOf(q);
  if (at !== -1) {
    // Prefer an occurrence at a word start if there is one.
    let best = at;
    for (let i = at; i !== -1; i = t.indexOf(q, i + 1)) {
      if (isWordStart(t, i, text)) {
        best = i;
        break;
      }
    }
    const positions = Array.from({ length: q.length }, (_v, k) => best + k);
    const bonus = 8 + (isWordStart(t, best, text) ? 8 : 0) + (best === 0 ? 4 : 0);
    return { matched: true, score: scorePositions(t, text, positions) + bonus, positions };
  }

  // 2. Subsequence: forward pass to find a feasible end…
  let qi = 0;
  let end = -1;
  for (let ti = 0; ti < t.length; ti++) {
    if (t[ti] === q[qi]) {
      qi += 1;
      if (qi === q.length) {
        end = ti;
        break;
      }
    }
  }
  if (end === -1) return NO_MATCH;
  // …then a backward pass to the shortest window ending there.
  const positions: number[] = new Array<number>(q.length);
  qi = q.length - 1;
  for (let ti = end; ti >= 0 && qi >= 0; ti--) {
    if (t[ti] === q[qi]) {
      positions[qi] = ti;
      qi -= 1;
    }
  }

  const allWordStarts = positions.every((i) => isWordStart(t, i, text));
  if (q.length <= 3 && !allWordStarts) return NO_MATCH;
  const window = positions[positions.length - 1]! - positions[0]! + 1;
  if (!allWordStarts && window > Math.max(q.length * 3, q.length + 8)) return NO_MATCH;

  return {
    matched: true,
    score: scorePositions(t, text, positions) + (allWordStarts ? 4 : 0),
    positions,
  };
}
