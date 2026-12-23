import { t } from '../i18n';
import type { VariableField } from '../variables';
import { field, h, selectEl } from './dom';

// One control per fill-in field ({{name}}, {{long:notes}}, {{choice:a|b}}, {{bool:x}},
// {{number:n}}, {{date:d}}), shared by the Playground and the workflow runner. The caller keeps
// the values; this module never stores them anywhere.

export type FieldInput = HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement;

export interface FieldControl {
  /** The row to place in the form. */
  element: HTMLElement;
  /** The control itself, for focus. */
  input: FieldInput;
  /** Show a reason next to the field (tied to it for screen readers), or clear it with null. */
  setError: (message: string | null) => void;
}

let errorSeq = 0;

/**
 * A control for `f` starting at `current`. `onChange` gets the new value on every edit; a yes/no
 * field reports "yes" or an empty string.
 */
export function fieldControl(
  f: VariableField,
  current: string,
  onChange: (value: string) => void,
): FieldControl {
  let input: FieldInput;
  let element: HTMLElement;
  if (f.kind === 'bool') {
    const box = h('input', { attrs: { type: 'checkbox' } });
    box.checked = current !== '' && !/^(no|false|0|off)$/i.test(current);
    box.addEventListener('change', () => onChange(box.checked ? 'yes' : ''));
    input = box;
    element = h('label', { class: 'toggle-inline' }, box, h('span', { text: f.name }));
  } else {
    if (f.kind === 'choice') {
      input = selectEl(
        f.options.map((o) => ({ value: o, label: o })),
        current,
        undefined,
        'input',
      );
    } else if (f.kind === 'long') {
      input = h('textarea', { class: 'input', attrs: { rows: '3' } });
      input.value = current;
    } else {
      input = h('input', {
        class: 'input',
        attrs: { type: f.kind === 'number' ? 'number' : f.kind === 'date' ? 'date' : 'text' },
      });
      input.value = current;
    }
    const target = input;
    target.addEventListener('input', () => onChange(target.value));
    target.addEventListener('change', () => onChange(target.value));
    element = field(f.required ? `${f.name} (${t('formRequired')})` : f.name, target);
  }

  let error: HTMLElement | null = null;
  const setError = (message: string | null): void => {
    if (message === null) {
      error?.remove();
      error = null;
      input.removeAttribute('aria-invalid');
      input.removeAttribute('aria-describedby');
      return;
    }
    if (!error) {
      error = h('span', {
        class: 'inline-error field-error',
        attrs: { id: `pv-ferr-${++errorSeq}` },
      });
      element.append(error);
    }
    error.textContent = message;
    input.setAttribute('aria-invalid', 'true');
    input.setAttribute('aria-describedby', error.id);
  };
  return { element, input, setError };
}
