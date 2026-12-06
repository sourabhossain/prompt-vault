// Pure trigger detection. Kept free of DOM so it can be unit-tested directly.

export interface TriggerMatch {
  /** Text typed after the trigger, up to the caret (may be empty). */
  query: string;
  /** UTF-16 code units to remove before the caret on insertion (trigger + query length). */
  removeBefore: number;
  /** The exact text that will be replaced (trigger + query). */
  consumed: string;
}

export interface TriggerOptions {
  /**
   * Allow single spaces inside the query (multi-word search). The content script enables this
   * only while the popup is already open with results, so ordinary prose never re-opens it.
   */
  allowSpaces?: boolean;
}

/** Longest query we keep tracking; beyond this the user is clearly typing prose. */
export const MAX_QUERY_LENGTH = 64;

/**
 * Detect an active trigger in the text immediately before the caret.
 *
 * A trigger is active when the trigger sequence appears, is at the start of the field or
 * preceded by whitespace (so `http://…` and `a//b` do NOT false-trigger), and the text
 * between the trigger and the caret is a single token. With `allowSpaces`, it may also be words
 * separated by single spaces (no leading space, no double space, no line break).
 */
export function matchTrigger(
  textBeforeCaret: string,
  trigger: string,
  options: TriggerOptions = {},
): TriggerMatch | null {
  if (trigger.length === 0) return null;

  const idx = textBeforeCaret.lastIndexOf(trigger);
  if (idx === -1) return null;

  const charBefore = idx > 0 ? (textBeforeCaret[idx - 1] ?? '') : '';
  if (charBefore !== '' && !/\s/.test(charBefore)) return null;

  const query = textBeforeCaret.slice(idx + trigger.length);
  if (query.length > MAX_QUERY_LENGTH) return null;
  if (options.allowSpaces) {
    if (/^\s/.test(query) || /[\n\r\t]/.test(query) || /\s\s/.test(query)) return null;
  } else if (/\s/.test(query)) {
    return null;
  }

  return { query, removeBefore: trigger.length + query.length, consumed: trigger + query };
}
