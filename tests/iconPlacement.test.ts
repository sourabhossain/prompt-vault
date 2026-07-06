import { describe, expect, it } from 'vitest';
import { qualifiesForFocusIcon } from '../src/content/ui/iconPlacement';

const VH = 800;

describe('qualifiesForFocusIcon', () => {
  it('accepts a normal-sized, in-view field', () => {
    expect(qualifiesForFocusIcon({ width: 300, height: 40, top: 100, bottom: 140 }, VH)).toBe(true);
  });

  it('rejects short fields (search-box false positives)', () => {
    expect(qualifiesForFocusIcon({ width: 300, height: 20, top: 100, bottom: 120 }, VH)).toBe(
      false,
    );
  });

  it('rejects narrow fields', () => {
    expect(qualifiesForFocusIcon({ width: 60, height: 40, top: 100, bottom: 140 }, VH)).toBe(false);
  });

  it('rejects fields scrolled out of view', () => {
    expect(qualifiesForFocusIcon({ width: 300, height: 40, top: -80, bottom: -40 }, VH)).toBe(
      false,
    );
    expect(
      qualifiesForFocusIcon({ width: 300, height: 40, top: VH + 5, bottom: VH + 45 }, VH),
    ).toBe(false);
  });
});
