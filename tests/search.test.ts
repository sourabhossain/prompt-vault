import { describe, expect, it } from 'vitest';
import { pinnedFirst, searchPrompts, sortPrompts } from '../src/shared/search';
import type { Prompt } from '../src/shared/types';

function p(partial: Partial<Prompt> & { id: string; title: string }): Prompt {
  return {
    body: '',
    category: 'general',
    tags: [],
    pinned: false,
    createdAt: 0,
    updatedAt: 0,
    lastUsedAt: 0,
    usageCount: 0,
    ...partial,
  };
}

describe('searchPrompts', () => {
  const prompts = [
    p({ id: '1', title: 'Email reply', body: 'Hi there', tags: ['work', 'email'] }),
    p({ id: '2', title: 'Bug report', body: 'steps to reproduce', tags: ['dev'] }),
    p({ id: '3', title: 'Standup notes', body: 'yesterday today blockers', tags: ['work'] }),
  ];

  it('returns a copy of all prompts for an empty query', () => {
    const result = searchPrompts(prompts, '   ');
    expect(result).toHaveLength(3);
    expect(result).not.toBe(prompts);
  });

  it('matches by fuzzy title', () => {
    expect(searchPrompts(prompts, 'bug')[0]?.id).toBe('2');
  });

  it('matches by tag', () => {
    expect(searchPrompts(prompts, 'dev').map((x) => x.id)).toContain('2');
  });

  it('matches by body substring', () => {
    expect(searchPrompts(prompts, 'blockers').map((x) => x.id)).toContain('3');
  });

  it('ranks a title+tag match first', () => {
    expect(searchPrompts(prompts, 'email')[0]?.id).toBe('1');
  });

  it('excludes non-matches', () => {
    expect(searchPrompts(prompts, 'zzzzz')).toHaveLength(0);
  });
});

describe('sortPrompts', () => {
  const prompts = [
    p({ id: 'a', title: 'Charlie', usageCount: 1, lastUsedAt: 300 }),
    p({ id: 'b', title: 'alpha', usageCount: 5, lastUsedAt: 100 }),
    p({ id: 'c', title: 'Bravo', usageCount: 3, lastUsedAt: 200 }),
  ];

  it('sorts by recently used (lastUsedAt desc)', () => {
    expect(sortPrompts(prompts, 'recent').map((x) => x.id)).toEqual(['a', 'c', 'b']);
  });

  it('sorts by most used (usageCount desc)', () => {
    expect(sortPrompts(prompts, 'most-used').map((x) => x.id)).toEqual(['b', 'c', 'a']);
  });

  it('sorts alphabetically (case-insensitive)', () => {
    expect(sortPrompts(prompts, 'alphabetical').map((x) => x.title)).toEqual([
      'alpha',
      'Bravo',
      'Charlie',
    ]);
  });

  it('does not mutate the input', () => {
    const before = prompts.map((x) => x.id);
    sortPrompts(prompts, 'recent');
    expect(prompts.map((x) => x.id)).toEqual(before);
  });
});

describe('pinnedFirst', () => {
  it('moves pinned items to the front, preserving order within each group', () => {
    const list = [
      p({ id: 'a', title: 'A' }),
      p({ id: 'b', title: 'B', pinned: true }),
      p({ id: 'c', title: 'C' }),
      p({ id: 'd', title: 'D', pinned: true }),
    ];
    expect(pinnedFirst(list).map((x) => x.id)).toEqual(['b', 'd', 'a', 'c']);
  });

  it('composes with the active sort: pinned first, then the rest by sort', () => {
    const list = [
      p({ id: 'a', title: 'A', usageCount: 1, pinned: true }),
      p({ id: 'b', title: 'B', usageCount: 5 }),
      p({ id: 'c', title: 'C', usageCount: 3 }),
    ];
    expect(pinnedFirst(sortPrompts(list, 'most-used')).map((x) => x.id)).toEqual(['a', 'b', 'c']);
  });
});
