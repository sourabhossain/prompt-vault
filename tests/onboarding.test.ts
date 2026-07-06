import { describe, expect, it } from 'vitest';
import { ONBOARDING_PATH, shouldOpenOnboarding } from '../src/background/onboarding';

describe('shouldOpenOnboarding', () => {
  it('opens only on a fresh install', () => {
    expect(shouldOpenOnboarding('install')).toBe(true);
    expect(shouldOpenOnboarding('update')).toBe(false);
    expect(shouldOpenOnboarding('chrome_update')).toBe(false);
  });

  it('points at a bundled extension page', () => {
    expect(ONBOARDING_PATH).toBe('src/onboarding/index.html');
  });
});
