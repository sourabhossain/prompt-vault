// One interface for all per-surface insertion strategies. A detector picks the strategy
// for a given element; unsupported surfaces yield a typed failure — insertion never
// throws into the host page.

export type InsertionResult = { ok: true } | { ok: false; reason: 'unsupported' | 'detached' };

export interface InsertionStrategy {
  /** Stable identifier for logging/tests. */
  readonly name: string;
  /** Whether this strategy can operate on the given element. */
  supports(el: Element): boolean;
  /**
   * Replace `removeBefore` characters immediately before the caret with `text`,
   * dispatching proper input events so frameworks detect the change.
   */
  insert(el: HTMLElement, removeBefore: number, text: string): InsertionResult;
}
