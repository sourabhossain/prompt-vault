import { t } from '../i18n';
import { button } from './dom';
import { toast } from './toast';

// Async UI actions with two guarantees: a double click never runs the work twice, and a
// failure (storage quota, sync throttling, a refused write) always tells the user instead of
// vanishing as an unhandled rejection.

/** Run async work behind a handler; failures become an error toast. */
export function guarded(run: () => Promise<void>): () => void {
  return () => {
    run().catch(() => toast(t('toastActionFailed'), { tone: 'error' }));
  };
}

function restoreFocus(el: HTMLElement): void {
  const a = document.activeElement;
  const lost =
    a === null || a === document.body || !a.isConnected || a.closest('dialog:not([open])') !== null;
  if (lost && el.isConnected) el.focus({ preventScroll: true });
}

/** A button whose click runs async work, one run at a time, disabled while it runs. */
export function actionButton(
  label: string | Node,
  opts: { class?: string; title?: string; disabled?: boolean; run: () => Promise<void> },
): HTMLButtonElement {
  let running = false;
  const el = button(label, {
    class: opts.class,
    title: opts.title,
    disabled: opts.disabled,
    onClick: () => {
      if (running) return;
      running = true;
      const hadFocus = document.activeElement === el;
      el.disabled = true;
      el.setAttribute('aria-busy', 'true');
      opts
        .run()
        .catch(() => toast(t('toastActionFailed'), { tone: 'error' }))
        .finally(() => {
          running = false;
          el.disabled = false;
          el.removeAttribute('aria-busy');
          // Disabling a focused button drops focus to the page, and a dialog it opened cannot
          // hand focus back to it on close. Give it back unless the action moved focus on.
          // Checked after this task: a closing dialog still holds focus while its close
          // event runs, and is removed right after.
          if (hadFocus) setTimeout(() => restoreFocus(el), 0);
        });
    },
  });
  return el;
}
