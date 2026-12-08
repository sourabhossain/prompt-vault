// One rule for text-expander shortcuts, shared by the editor, file import and share codes, so a
// shortcut that one path accepts can never be one another path rejects.

/**
 * Letters (with their combining marks: Bangla vowel signs such as া and ি are marks), numbers,
 * "_", "-" and "." in any script; 1 to 32 characters.
 */
export const SHORTCUT_RE = /^[\p{L}\p{M}\p{N}_\-.]{1,32}$/u;

export function isValidShortcut(value: string): boolean {
  return SHORTCUT_RE.test(value);
}

/**
 * Comparison key: case-insensitive and Unicode-normalized, so "য়" typed as one code point on
 * one keyboard matches "য" + "়" from another.
 */
export function shortcutKey(value: string): string {
  return value.normalize('NFC').toLowerCase();
}

/** Trimmed shortcut, or undefined when it is empty or not a valid shortcut. */
export function normalizeShortcut(raw: string | undefined): string | undefined {
  const value = raw?.trim().normalize('NFC') ?? '';
  return value !== '' && isValidShortcut(value) ? value : undefined;
}
