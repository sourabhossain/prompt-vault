// Humanize a variable name for display: snake_case / camelCase / kebab-case → Title Case
// words. Non-ASCII (e.g. Bangla) is passed through unchanged. Pure and unit-tested.

export function humanizeLabel(name: string): string {
  const spaced = name
    .replace(/[_-]+/g, ' ') // snake_case / kebab-case
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2') // camelCase boundary
    .replace(/\s+/g, ' ')
    .trim();
  if (spaced === '') return name;
  return spaced
    .split(' ')
    .map((word) => {
      const first = word.charAt(0);
      const upper = first.toUpperCase();
      // Only title-case ASCII letters; leave scripts without case (Bangla, etc.) untouched.
      return upper !== first ? upper + word.slice(1) : word;
    })
    .join(' ');
}
