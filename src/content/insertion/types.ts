// One interface for all per-surface insertion strategies. A detector picks the strategy
// for a given element; unsupported surfaces yield a typed failure — insertion never
// throws into the host page.

export type InsertionResult =
  | {
      ok: true;
      /** Which tier of the contenteditable fallback chain performed the insert (unset for input/textarea). */
      tier?: 1 | 2 | 3;
      /** Whether the insert was confirmed by a synchronous content-signature change. */
      verified?: boolean;
      /**
       * Tier 1 only: the framework canceled beforeinput but no synchronous change was
       * observed. Cancellation can mean "handled" OR "rejected" (read-only, filters), and
       * async-flushing editors may apply the change a microtask later, so this is a
       * conservative signal — not a definite failure.
       */
      frameworkCanceledNoChange?: boolean;
    }
  | { ok: false; reason: 'unsupported' | 'detached' };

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
