import { describe, expect, it } from 'vitest';
import { fuzzyMatch } from '../src/shared/fuzzy';

describe('fuzzyMatch', () => {
  it('matches an in-order subsequence (longer queries) and substrings', () => {
    expect(fuzzyMatch('gr', 'Great').matched).toBe(true);
    expect(fuzzyMatch('grat', 'Great').matched).toBe(true);
    expect(fuzzyMatch('rev', 'code review').matched).toBe(true);
  });

  it('keeps short queries strict: substring or word-start initials only', () => {
    // A 2–3 letter query scattered across a title is noise, not intent.
    expect(fuzzyMatch('gt', 'Great').matched).toBe(false);
    expect(fuzzyMatch('em', 'Weekly team meeting').matched).toBe(false);
    expect(fuzzyMatch('em', 'Email reply').matched).toBe(true);
    expect(fuzzyMatch('cr', 'Code review').matched).toBe(true); // initials
  });

  it('reports matched character positions for highlighting', () => {
    expect(fuzzyMatch('rev', 'code review').positions).toEqual([5, 6, 7]);
  });

  it('fails when characters are missing or out of order', () => {
    expect(fuzzyMatch('xyz', 'Great').matched).toBe(false);
    expect(fuzzyMatch('trg', 'Great').matched).toBe(false);
  });

  it('is case-insensitive', () => {
    expect(fuzzyMatch('GREAT', 'great').matched).toBe(true);
  });

  it('treats an empty query as a match with zero score', () => {
    expect(fuzzyMatch('', 'anything')).toEqual({ matched: true, score: 0, positions: [] });
  });

  it('scores word-start matches higher than mid-word matches', () => {
    expect(fuzzyMatch('rev', 'review notes').score).toBeGreaterThan(
      fuzzyMatch('rev', 'preview').score,
    );
  });

  it('scores contiguous matches higher than scattered ones', () => {
    expect(fuzzyMatch('code', 'code').score).toBeGreaterThan(fuzzyMatch('code', 'c-o-d-e').score);
  });
});
