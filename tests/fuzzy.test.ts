import { describe, expect, it } from 'vitest';
import { fuzzyMatch } from '../src/shared/fuzzy';

describe('fuzzyMatch', () => {
  it('matches an in-order subsequence', () => {
    expect(fuzzyMatch('gr', 'Great').matched).toBe(true);
    expect(fuzzyMatch('gt', 'Great').matched).toBe(true);
    expect(fuzzyMatch('rev', 'code review').matched).toBe(true);
  });

  it('fails when characters are missing or out of order', () => {
    expect(fuzzyMatch('xyz', 'Great').matched).toBe(false);
    expect(fuzzyMatch('trg', 'Great').matched).toBe(false);
  });

  it('is case-insensitive', () => {
    expect(fuzzyMatch('GREAT', 'great').matched).toBe(true);
  });

  it('treats an empty query as a match with zero score', () => {
    expect(fuzzyMatch('', 'anything')).toEqual({ matched: true, score: 0 });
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
