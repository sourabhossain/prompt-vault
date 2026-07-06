// Pure validation/normalization for settings inputs. No DOM, no chrome — unit-testable.

const COMMON_SINGLE = new Set(['/', '@', '#', '.', ',', ';', ':', '-', '_', '!', '?']);

export interface TriggerValidation {
  ok: boolean;
  error?: string;
  /** Non-blocking caution (e.g. a single common char likely to fire accidentally). */
  warning?: string;
}

/** Trigger must be 1–3 visible characters, no whitespace, non-empty. */
export function validateTriggerSequence(sequence: string): TriggerValidation {
  if (sequence.length === 0) return { ok: false, error: 'Trigger cannot be empty.' };
  if (/\s/.test(sequence)) return { ok: false, error: 'Trigger cannot contain whitespace.' };
  const codePoints = [...sequence];
  if (codePoints.length > 3) return { ok: false, error: 'Trigger must be 1–3 characters.' };
  if (codePoints.length === 1 && COMMON_SINGLE.has(codePoints[0]!)) {
    return {
      ok: true,
      warning: `"${sequence}" is a single common character and may fire while you type normally.`,
    };
  }
  return { ok: true };
}

/**
 * Normalize a blocklist entry to a bare hostname (strip scheme/path/query/port,
 * lowercase). Returns null when nothing usable remains. The content script gates on
 * `location.hostname`, so entries must match that shape.
 */
export function normalizeHostname(input: string): string | null {
  let value = input.trim().toLowerCase();
  if (value === '') return null;
  value = value.replace(/^[a-z][a-z0-9+.-]*:\/\//, ''); // scheme://
  value = value.split('/')[0] ?? value; // path
  value = value.split('?')[0] ?? value; // query
  value = value.split('#')[0] ?? value; // hash
  value = value.split(':')[0] ?? value; // port
  return value === '' ? null : value;
}
