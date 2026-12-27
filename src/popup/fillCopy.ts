import { copyPromptBody, type CopyResult } from '../shared/clipboard';
import { t, uiLocale } from '../shared/i18n';
import type { Prompt } from '../shared/types';
import { h } from '../shared/ui/dom';
import { fieldControl, type FieldControl } from '../shared/ui/variableFields';
import {
  fillVariables,
  isFieldActive,
  missingRequired,
  parseVariables,
  type VariableField,
} from '../shared/variables';

// "Fill in and copy" for the toolbar popup and the side panel: a prompt with fill-ins opens this
// form instead of copying the raw template. "Copy template" keeps the old one-click result.
// The typed values live only in this dialog: nothing is saved, and copying is not a "use".
// {{clipboard}} and {{@selection}} are typed in, never read from the system or the page.

export interface FillCopyPage {
  /** The active tab's address; only http(s) pages give {{@url}} a value. */
  url: string;
  title: string;
  /** The admin policy turned {{clipboard}} off: it stays empty. */
  clipboardDisabled: boolean;
}

let dialogSeq = 0;

function webAddress(url: string): string {
  try {
    const u = new URL(url);
    return u.protocol === 'http:' || u.protocol === 'https:' ? url : '';
  } catch {
    return '';
  }
}

/** A plain multi-line box for a value the form asks for instead of reading it. */
function contextField(label: string, onChange: (value: string) => void): FieldControl {
  // The label is already a sentence in the interface language: shown as it is.
  return fieldControl({ name: label, kind: 'long', default: '', options: [] }, '', onChange, {
    rawName: true,
  });
}

/**
 * Open the form for `prompt` (blocks and profile variables already expanded). Resolves with the
 * copy result, or null when the form was closed without copying.
 */
export function fillCopyDialog(prompt: Prompt, page: FillCopyPage): Promise<CopyResult | null> {
  return new Promise((resolve) => {
    const body = prompt.body;
    const parsed = parseVariables(body);
    const values = Object.create(null) as Record<string, string>;
    let clipboard = '';
    let selection = '';
    const current = (): Record<string, string> => {
      const out = Object.create(null) as Record<string, string>;
      for (const f of parsed.fields)
        out[f.name] = Object.hasOwn(values, f.name) ? values[f.name]! : f.default;
      return out;
    };

    const controls: Array<{ field: VariableField; control: FieldControl }> = [];
    for (const f of parsed.fields) {
      const control = fieldControl(f, f.default, (next) => {
        values[f.name] = next;
        if (next.trim() !== '') control.setError(null);
      });
      controls.push({ field: f, control });
    }
    const extra: HTMLElement[] = [];
    let firstInput: HTMLElement | null = controls[0]?.control.input ?? null;
    const addContext = (label: string, onChange: (value: string) => void): void => {
      const c = contextField(label, onChange);
      extra.push(c.element);
      firstInput ??= c.input;
    };
    if (parsed.hasClipboard) {
      if (page.clipboardDisabled)
        extra.push(h('p', { class: 'inline-warn', text: t('noteClipboardPolicy') }));
      else addContext(t('varClipboard'), (v) => (clipboard = v));
    }
    if (parsed.builtins.includes('selection'))
      addContext(t('varSelection'), (v) => (selection = v));

    const titleId = `pv-fill-${++dialogSeq}-title`;
    const fillBtn = h('button', {
      class: 'btn primary',
      text: t('actionFillCopy'),
      attrs: { type: 'submit' },
    });
    const templateBtn = h('button', {
      class: 'btn',
      text: t('actionCopyTemplate'),
      attrs: { type: 'button' },
    });
    const cancelBtn = h('button', {
      class: 'btn',
      text: t('actionCancel'),
      attrs: { type: 'button' },
    });
    const form = h(
      'form',
      { attrs: { novalidate: '' } },
      h('h2', {
        class: 'dialog-title',
        text: prompt.title || t('untitled'),
        attrs: { id: titleId },
      }),
      h('p', { class: 'dialog-text', text: t('fillCopyHelp') }),
      ...controls.map((c) => c.control.element),
      ...extra,
      // Main action first (on top, full width), then Cancel and Copy template side by side; the
      // row stays at the bottom of the form while the fields scroll.
      h('div', { class: 'dialog-actions fill-actions' }, fillBtn, cancelBtn, templateBtn),
    );
    const dialog = h(
      'dialog',
      { class: 'dialog fill-dialog', attrs: { 'aria-labelledby': titleId } },
      form,
    );

    let settled = false;
    const finish = (result: CopyResult | null): void => {
      if (settled) return;
      settled = true;
      dialog.close();
      dialog.remove();
      resolve(result);
    };

    /** Required fields that matter and are still empty get a reason; the first takes focus. */
    const ready = (): boolean => {
      const now = current();
      const missing = new Set(missingRequired(body, now));
      let first: HTMLElement | null = null;
      for (const { field, control } of controls) {
        const blocked = missing.has(field.name) && isFieldActive(field, now);
        control.setError(blocked ? t('formRequiredCopy') : null);
        if (blocked) first ??= control.input;
      }
      first?.focus();
      return first === null;
    };

    form.addEventListener('submit', (e) => {
      e.preventDefault();
      if (!ready()) return;
      const text = fillVariables(body, {
        values: current(),
        clipboard: page.clipboardDisabled ? '' : clipboard,
        context: {
          url: webAddress(page.url),
          title: page.title,
          selection,
          locale: uiLocale(),
          language: navigator.language,
        },
      }).text;
      void navigator.clipboard.writeText(text).then(
        () => finish({ ok: true }),
        (err: unknown) =>
          finish({ ok: false, error: err instanceof Error ? err.message : String(err) }),
      );
    });
    templateBtn.addEventListener('click', () => void copyPromptBody(prompt).then(finish));
    cancelBtn.addEventListener('click', () => finish(null));
    // Escape closes the form (and only the form: the popup itself stays open).
    dialog.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      e.stopPropagation();
      finish(null);
    });
    dialog.addEventListener('cancel', (e) => {
      e.preventDefault();
      finish(null);
    });

    document.body.append(dialog);
    dialog.showModal();
    (firstInput ?? fillBtn).focus();
  });
}
