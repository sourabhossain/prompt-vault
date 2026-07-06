// Onboarding is shown once, on fresh install only (not on update). Kept as a tiny pure
// helper so the "install reason only" rule is unit-testable without the chrome runtime.

export const ONBOARDING_PATH = 'src/onboarding/index.html';

export function shouldOpenOnboarding(reason: string): boolean {
  return reason === 'install';
}
