import { describe, expect, it } from 'vitest';
import { normalizeHostname, validateTriggerSequence } from '../src/shared/settingsRules';

describe('validateTriggerSequence', () => {
  it('rejects empty, whitespace, and too-long sequences', () => {
    expect(validateTriggerSequence('').ok).toBe(false);
    expect(validateTriggerSequence('a b').ok).toBe(false);
    expect(validateTriggerSequence('  ').ok).toBe(false);
    expect(validateTriggerSequence('////').ok).toBe(false); // 4 chars
  });

  it('accepts 1–3 char sequences', () => {
    expect(validateTriggerSequence('//').ok).toBe(true);
    expect(validateTriggerSequence(';;').ok).toBe(true);
    expect(validateTriggerSequence('/p').ok).toBe(true);
  });

  it('warns for a single common character but still accepts it', () => {
    const r = validateTriggerSequence('/');
    expect(r.ok).toBe(true);
    expect(r.warning).toBeTruthy();
  });

  it('does not warn for a non-common single character', () => {
    expect(validateTriggerSequence('q')).toEqual({ ok: true });
  });
});

describe('normalizeHostname', () => {
  it('strips scheme, path, query, hash, and port and lowercases', () => {
    expect(normalizeHostname('https://Example.com/path?q=1#x')).toBe('example.com');
    expect(normalizeHostname('Example.COM')).toBe('example.com');
    expect(normalizeHostname('http://localhost:3000/app')).toBe('localhost');
    expect(normalizeHostname('sub.Domain.co.uk/page')).toBe('sub.domain.co.uk');
  });

  it('returns null for empty input', () => {
    expect(normalizeHostname('')).toBeNull();
    expect(normalizeHostname('   ')).toBeNull();
  });
});
