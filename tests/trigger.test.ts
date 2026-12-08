import { describe, expect, it } from 'vitest';
import { matchTrigger } from '../src/content/trigger/detector';

describe('matchTrigger', () => {
  it('matches at the start of the field', () => {
    expect(matchTrigger('//', '//')).toMatchObject({ query: '', removeBefore: 2 });
    expect(matchTrigger('//gr', '//')).toMatchObject({ query: 'gr', removeBefore: 4 });
  });

  it('matches after whitespace', () => {
    expect(matchTrigger('hello //gr', '//')).toMatchObject({ query: 'gr', removeBefore: 4 });
  });

  it('does not match when whitespace follows the trigger', () => {
    expect(matchTrigger('hello // gr', '//')).toBeNull();
  });

  it('does not false-trigger inside a URL or mid-word', () => {
    expect(matchTrigger('http://example', '//')).toBeNull();
    expect(matchTrigger('word//x', '//')).toBeNull();
  });

  it('returns null when the trigger is absent', () => {
    expect(matchTrigger('no trigger here', '//')).toBeNull();
  });

  it('uses the last valid trigger occurrence', () => {
    expect(matchTrigger('// //b', '//')).toMatchObject({ query: 'b', removeBefore: 3 });
  });

  it('supports a custom trigger sequence', () => {
    expect(matchTrigger(';;cmd', ';;')).toMatchObject({ query: 'cmd', removeBefore: 5 });
    expect(matchTrigger('a;;cmd', ';;')).toBeNull();
  });

  it('returns null for an empty trigger', () => {
    expect(matchTrigger('anything', '')).toBeNull();
  });
});
