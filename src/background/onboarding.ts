// Onboarding is shown once, on fresh install only (not on update). Updates get a quiet
// "What's new" badge instead, and only for feature releases (major/minor), never patches.
// Kept as tiny pure helpers so the rules are unit-testable without the chrome runtime.

export const ONBOARDING_PATH = 'src/onboarding/index.html';

export function shouldOpenOnboarding(reason: string): boolean {
  return reason === 'install';
}

function majorMinor(version: string | undefined): string {
  const [major = '0', minor = '0'] = (version ?? '').split('.');
  return `${major}.${minor}`;
}

export function shouldAnnounceUpdate(
  reason: string,
  previousVersion: string | undefined,
  currentVersion: string,
): boolean {
  if (reason !== 'update' || !previousVersion) return false;
  return majorMinor(previousVersion) !== majorMinor(currentVersion);
}
