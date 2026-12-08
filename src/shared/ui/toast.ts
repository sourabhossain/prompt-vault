import { t } from '../i18n';
import { h } from './dom';
import { closeIcon } from './icons';
import { announce } from './live';

// Page toasts: one at a time, bottom-centre, with an optional action (e.g. Undo). Announced to
// screen readers through the shared polite live region.

let current: { el: HTMLElement; timer: ReturnType<typeof setTimeout> } | null = null;

export interface ToastOptions {
  tone?: 'ok' | 'info' | 'error';
  action?: { label: string; run: () => void };
  /** Milliseconds before auto-dismiss (actions get longer by default). */
  duration?: number;
}

export function dismissToast(): void {
  if (!current) return;
  clearTimeout(current.timer);
  current.el.remove();
  current = null;
}

export function toast(message: string, options: ToastOptions = {}, doc: Document = document): void {
  dismissToast();
  // Not a live region itself: the persistent regions in live.ts speak the message exactly once.
  const el = h('div', { class: `toast toast-${options.tone ?? 'info'}` });
  el.append(h('span', { class: 'toast-text', text: message }));
  if (options.action) {
    const { label, run } = options.action;
    const btn = h('button', { class: 'toast-action', text: label, attrs: { type: 'button' } });
    btn.addEventListener('click', () => {
      dismissToast();
      run();
    });
    el.append(btn);
  }
  const close = h('button', {
    class: 'toast-close',
    attrs: { type: 'button', 'aria-label': t('actionDismiss'), title: t('actionDismiss') },
  });
  close.append(closeIcon(doc));
  close.addEventListener('click', dismissToast);
  el.append(close);
  (doc.body ?? doc.documentElement).append(el);
  announce(message, doc, options.tone === 'error' ? 'assertive' : 'polite');
  const duration = options.duration ?? (options.action ? 7000 : 3200);
  current = { el, timer: setTimeout(dismissToast, duration) };
}
