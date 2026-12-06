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
      el.disabled = true;
      el.setAttribute('aria-busy', 'true');
      opts
        .run()
        .catch(() => toast(t('toastActionFailed'), { tone: 'error' }))
        .finally(() => {
          running = false;
          el.disabled = false;
          el.removeAttribute('aria-busy');
        });
    },
  });
  return el;
}
