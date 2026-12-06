import { t } from '../i18n';
import { h } from './dom';

// Accessible modal dialogs built on the native <dialog> element (focus trapping, Escape and
// the top layer come for free). Each helper resolves when the dialog closes.

function open(dialog: HTMLDialogElement): void {
  document.body.append(dialog);
  dialog.addEventListener('close', () => dialog.remove(), { once: true });
  dialog.showModal();
}

/** A confirm dialog. Resolves true only when the confirm button is used. */
export function confirmDialog(options: {
  title: string;
  message: string;
  confirmLabel: string;
  danger?: boolean;
}): Promise<boolean> {
  return new Promise((resolve) => {
    const confirm = h('button', {
      class: options.danger ? 'btn danger' : 'btn primary',
      text: options.confirmLabel,
      attrs: { type: 'submit', value: 'confirm' },
    });
    const cancel = h('button', {
      class: 'btn',
      text: t('actionCancel'),
      attrs: { type: 'submit', value: 'cancel', formnovalidate: '' },
    });
    const form = h(
      'form',
      { attrs: { method: 'dialog' } },
      h('h2', { class: 'dialog-title', text: options.title, attrs: { id: 'pv-dialog-title' } }),
      h('p', { class: 'dialog-text', text: options.message }),
      h('div', { class: 'dialog-actions' }, cancel, confirm),
    );
    const dialog = h(
      'dialog',
      { class: 'dialog', attrs: { 'aria-labelledby': 'pv-dialog-title' } },
      form,
    );
    dialog.addEventListener('close', () => resolve(dialog.returnValue === 'confirm'));
    open(dialog);
    cancel.focus(); // the safe choice has initial focus for destructive actions
  });
}

/**
 * Ask for a passphrase. With `confirm`, the user types it twice (export). Resolves null when
 * cancelled.
 */
export function passphraseDialog(options: {
  title: string;
  message: string;
  submitLabel: string;
  confirm?: boolean;
  error?: string;
}): Promise<string | null> {
  return new Promise((resolve) => {
    const pass = h('input', {
      class: 'input',
      attrs: {
        type: 'password',
        autocomplete: 'new-password',
        required: '',
        minlength: '8',
        id: 'pv-pass',
      },
    });
    const again = h('input', {
      class: 'input',
      attrs: { type: 'password', autocomplete: 'new-password', required: '', id: 'pv-pass2' },
    });
    const error = h('div', { class: 'inline-error', attrs: { role: 'alert' } });
    if (options.error) error.textContent = options.error;
    const submit = h('button', {
      class: 'btn primary',
      text: options.submitLabel,
      attrs: { type: 'submit' },
    });
    const cancel = h('button', {
      class: 'btn',
      text: t('actionCancel'),
      attrs: { type: 'button' },
    });
    const form = h(
      'form',
      {},
      h('h2', { class: 'dialog-title', text: options.title, attrs: { id: 'pv-dialog-title' } }),
      h('p', { class: 'dialog-text', text: options.message }),
      h('label', { class: 'field-label', text: t('passphraseLabel'), attrs: { for: 'pv-pass' } }),
      pass,
      options.confirm
        ? h('label', {
            class: 'field-label',
            text: t('passphraseConfirmLabel'),
            attrs: { for: 'pv-pass2' },
          })
        : null,
      options.confirm ? again : null,
      error,
      h('div', { class: 'dialog-actions' }, cancel, submit),
    );
    const dialog = h(
      'dialog',
      { class: 'dialog', attrs: { 'aria-labelledby': 'pv-dialog-title' } },
      form,
    );
    let result: string | null = null;
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      if (pass.value.length < 8) {
        error.textContent = t('passphraseTooShort');
        pass.focus();
        return;
      }
      if (options.confirm && pass.value !== again.value) {
        error.textContent = t('passphraseMismatch');
        again.focus();
        return;
      }
      result = pass.value;
      dialog.close();
    });
    cancel.addEventListener('click', () => dialog.close());
    dialog.addEventListener('close', () => resolve(result));
    open(dialog);
    pass.focus();
  });
}
