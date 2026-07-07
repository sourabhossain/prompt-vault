import { describe, expect, it } from 'vitest';
import { formatRelativeTime } from '../src/shared/relativeTime';

const NOW = Date.UTC(2025, 5, 15, 12, 0, 0); // fixed reference "now"
const ago = (ms: number): number => NOW - ms;

describe('formatRelativeTime', () => {
  it('reads recent moments as "just now"', () => {
    expect(formatRelativeTime(ago(0), NOW)).toBe('just now');
    expect(formatRelativeTime(ago(1_000), NOW)).toBe('just now');
    expect(formatRelativeTime(ago(44_000), NOW)).toBe('just now');
  });

  it('guards against future timestamps (clock skew) with "just now"', () => {
    expect(formatRelativeTime(NOW + 60_000, NOW)).toBe('just now');
    expect(formatRelativeTime(NOW + 10 * 24 * 3_600_000, NOW)).toBe('just now');
  });

  it('formats minutes', () => {
    expect(formatRelativeTime(ago(5 * 60_000), NOW)).toBe('5m ago');
    expect(formatRelativeTime(ago(59 * 60_000), NOW)).toBe('59m ago');
  });

  it('formats hours', () => {
    expect(formatRelativeTime(ago(2 * 3_600_000), NOW)).toBe('2h ago');
    expect(formatRelativeTime(ago(23 * 3_600_000), NOW)).toBe('23h ago');
  });

  it('formats days up to 30', () => {
    expect(formatRelativeTime(ago(3 * 86_400_000), NOW)).toBe('3d ago');
    expect(formatRelativeTime(ago(30 * 86_400_000), NOW)).toBe('30d ago');
  });

  it('falls back to a short absolute date beyond 30 days (same year)', () => {
    const from = ago(40 * 86_400_000);
    const expected = new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric' }).format(
      new Date(from),
    );
    const out = formatRelativeTime(from, NOW);
    expect(out).toBe(expected);
    expect(out).not.toContain('ago');
  });

  it('includes the year in the fallback when it differs', () => {
    const from = Date.UTC(2024, 0, 10, 12, 0, 0); // ~17 months earlier
    expect(formatRelativeTime(from, NOW)).toContain('2024');
  });
});
