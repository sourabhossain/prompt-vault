// Pure trigger detection. Kept free of DOM so it can be unit-tested directly.

export interface TriggerMatch {
  /** Text typed after the trigger, up to the caret (may be empty). */
  query: string;
  /** Characters to remove before the caret on insertion (trigger + query length). */
  removeBefore: number;
}

/**
 * Detect an active trigger in the text immediately before the caret.
 *
 * A trigger is active when the trigger sequence appears, is at the start of the field or
 * preceded by whitespace (so `http://…` and `a//b` do NOT false-trigger), and the text
 * between the trigger and the caret contains no whitespace (the query is a single token).
 */
export function matchTrigger(textBeforeCaret: string, trigger: string): TriggerMatch | null {
  if (trigger.length === 0) return null;

  const idx = textBeforeCaret.lastIndexOf(trigger);
  if (idx === -1) return null;

  const charBefore = idx > 0 ? (textBeforeCaret[idx - 1] ?? '') : '';
  if (charBefore !== '' && !/\s/.test(charBefore)) return null;

  const query = textBeforeCaret.slice(idx + trigger.length);
  if (/\s/.test(query)) return null;

  return { query, removeBefore: trigger.length + query.length };
}
