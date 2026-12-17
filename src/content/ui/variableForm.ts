import { humanizeLabel } from '../../shared/humanize';
import { t } from '../../shared/i18n';
import { isFieldActive, isTruthy, type VariableField } from '../../shared/variables';

// The fill-in form shown (inside the popup's closed Shadow DOM) when a chosen prompt contains
// {{variables}}. Built as a real <form> so Enter/submit behavior is native and testable.
//
// Field kinds: text (<input>), long (<textarea>; Ctrl/Cmd+Enter inserts), choice (<select>),
// bool (checkbox: inserts "yes" or nothing), number and date (native inputs). Required fields
// ({{name!}}) block Insert until filled, with the reason shown next to the field. Each field starts from the value the user typed last time (when remembering is
// on), else the template's default.

export interface VariableFormOptions {
  onSubmit: (values: Record<string, string>) => void;
  onCancel: () => void;
  /** Prompt title, shown as the form header so the user knows what they're filling. */
  title?: string;
  /** Captured clipboard text (when the body uses {{clipboard}}); shown masked by default. */
  clipboardPreview?: string | null;
  /** Inline warning (e.g. clipboard access denied). */
  note?: string | null;
  /** Values remembered from the last insertion of this prompt. */
  initialValues?: Record<string, string>;
}

export interface VariableForm {
  element: HTMLFormElement;
  focusFirst: () => void;
  /**
   * The form's keyboard handler. Also attached to the form itself; exposed so the content
   * script's event guard can deliver keys that it intercepted before the host page saw them.
   */
  handleKeydown: (e: KeyboardEvent, target: Element | null) => void;
}

type FieldControl = HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement;

const CLIP_PREVIEW_MAX = 120;

function toField(f: string | VariableField): VariableField {
  return typeof f === 'string' ? { name: f, kind: 'text', default: '', options: [] } : f;
}

const isMac = (): boolean => /Mac|iPhone|iPad/.test(globalThis.navigator?.platform ?? '');

export function buildVariableForm(
  doc: Document,
  rawFields: ReadonlyArray<string | VariableField>,
  options: VariableFormOptions,
): VariableForm {
  const fields = rawFields.map(toField);
  const form = doc.createElement('form');
  form.className = 'pv-form';
  form.setAttribute('novalidate', '');
  form.setAttribute('role', 'dialog');
  form.setAttribute('aria-modal', 'true');
  form.setAttribute('aria-label', t('formAriaLabel'));

  if (options.title) {
    const header = doc.createElement('div');
    header.className = 'pv-form-title';
    header.id = 'pv-form-title';
    header.textContent = options.title;
    form.appendChild(header);
    form.setAttribute('aria-labelledby', header.id);
  }

  const controls = new Map<string, FieldControl>();
  fields.forEach((field, index) => {
    const row = doc.createElement('label');
    row.className = 'pv-field';

    const caption = doc.createElement('span');
    caption.className = 'pv-field-label';
    const humanized = humanizeLabel(field.name);
    caption.textContent = humanized;
    row.appendChild(caption);
    if (field.required) {
      const req = doc.createElement('span');
      req.className = 'pv-field-required';
      req.textContent = t('formRequired');
      row.appendChild(req);
    }

    // Show the raw variable only when the label is more than a re-cased copy of it
    // ("yesterday" → "Yesterday" needs no hint; "q3_rev" → "Q3 rev" might).
    const squash = (v: string): string => v.toLowerCase().replace(/[\s_-]+/g, '');
    if (squash(humanized) !== squash(field.name)) {
      const hint = doc.createElement('span');
      hint.className = 'pv-field-hint';
      hint.textContent = `{{${field.name}}}`;
      row.appendChild(hint);
    }

    // Own keys only: a field named like an Object.prototype member ({{constructor}}) must not
    // be prefilled with that member.
    const saved = options.initialValues;
    const initial =
      (saved && Object.hasOwn(saved, field.name) ? saved[field.name] : undefined) ?? field.default;
    let control: FieldControl;
    if (field.kind === 'choice') {
      const select = doc.createElement('select');
      select.className = 'pv-field-input pv-field-select';
      for (const option of field.options) {
        const opt = doc.createElement('option');
        opt.value = option;
        opt.textContent = option;
        select.appendChild(opt);
      }
      select.value = field.options.includes(initial) ? initial : field.default;
      control = select;
    } else if (field.kind === 'bool') {
      const box = doc.createElement('input');
      box.type = 'checkbox';
      box.className = 'pv-field-check';
      box.checked = isTruthy(initial);
      row.classList.add('pv-field-inline');
      control = box;
    } else if (field.kind === 'number' || field.kind === 'date') {
      const input = doc.createElement('input');
      input.type = field.kind;
      input.className = 'pv-field-input';
      input.autocomplete = 'off';
      if (field.kind === 'number') {
        input.step = 'any';
        input.inputMode = 'decimal';
      }
      input.value = initial;
      control = input;
    } else if (field.kind === 'long') {
      const area = doc.createElement('textarea');
      area.className = 'pv-field-input pv-field-area';
      area.rows = 3;
      area.value = initial;
      area.setAttribute('aria-description', t('formLongHint', isMac() ? '⌘' : 'Ctrl'));
      control = area;
    } else {
      const input = doc.createElement('input');
      input.type = 'text';
      input.className = 'pv-field-input';
      input.autocomplete = 'off';
      input.value = initial;
      control = input;
    }
    control.name = field.name;
    control.id = `pv-field-${index}`;
    if (field.required) control.setAttribute('aria-required', 'true');
    controls.set(field.name, control);
    row.appendChild(control);
    const error = doc.createElement('span');
    error.className = 'pv-field-error';
    error.id = `pv-field-error-${index}`;
    error.hidden = true;
    row.appendChild(error);
    form.appendChild(row);
  });

  if (options.clipboardPreview) {
    form.appendChild(buildClipboardPreview(doc, options.clipboardPreview));
  }

  if (options.note) {
    const note = doc.createElement('div');
    note.className = 'pv-form-note';
    note.setAttribute('role', 'note');
    note.textContent = options.note;
    form.appendChild(note);
  }

  const actions = doc.createElement('div');
  actions.className = 'pv-form-actions';
  const cancel = doc.createElement('button');
  cancel.type = 'button';
  cancel.className = 'pv-btn';
  cancel.textContent = t('formCancel');
  const submit = doc.createElement('button');
  submit.type = 'submit';
  submit.className = 'pv-btn pv-primary';
  submit.textContent = t('formInsert');
  actions.append(cancel, submit);
  form.appendChild(actions);

  function collect(): Record<string, string> {
    // Null prototype: assigning values['__proto__'] must store the typed text, not be dropped.
    const values: Record<string, string> = Object.create(null) as Record<string, string>;
    for (const [name, control] of controls)
      values[name] =
        control instanceof HTMLInputElement && control.type === 'checkbox'
          ? control.checked
            ? 'yes'
            : ''
          : control.value;
    return values;
  }

  /** Required fields still empty get an inline message; the first one takes focus. */
  function validate(values: Record<string, string>): boolean {
    let first: FieldControl | null = null;
    fields.forEach((field) => {
      const control = controls.get(field.name);
      const error = control?.parentElement?.querySelector<HTMLElement>('.pv-field-error');
      if (!control || !error) return;
      const missing =
        field.required === true &&
        isFieldActive(field, values) &&
        (values[field.name] ?? '').trim() === '';
      error.hidden = !missing;
      error.textContent = missing ? t('formRequiredMissing') : '';
      if (missing) {
        control.setAttribute('aria-invalid', 'true');
        control.setAttribute('aria-describedby', error.id);
        first ??= control;
      } else {
        control.removeAttribute('aria-invalid');
        control.removeAttribute('aria-describedby');
      }
    });
    if (first) (first as FieldControl).focus();
    return first === null;
  }

  function submitIfValid(): void {
    const values = collect();
    if (validate(values)) options.onSubmit(values);
  }

  // Submit must reach OUR handler only, never a host-page form ancestor.
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    e.stopPropagation();
    submitIfValid();
  });

  function handleKeydown(e: KeyboardEvent, target: Element | null): void {
    // An open dropdown owns its keys: Escape closes only the list, Enter picks the option
    // under the keyboard, letters jump to a match. With a customizable select those keys come
    // from the focused <option>, so the form must neither cancel nor submit from there.
    if (fromOpenMenu(target)) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      options.onCancel();
      return;
    }
    if (e.key === 'Enter') {
      if (e.isComposing) return; // IME candidate confirmation, not a submit
      // Buttons act natively: Enter on Cancel cancels, Enter on Insert submits once.
      if (target instanceof HTMLButtonElement) return;
      if (target instanceof HTMLTextAreaElement && !(e.ctrlKey || e.metaKey)) return; // newline
      e.preventDefault();
      e.stopPropagation();
      submitIfValid();
      return;
    }
    if (e.key === 'Tab') {
      const focusables = [...form.querySelectorAll<HTMLElement>('input, textarea, select, button')];
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      if (!first || !last) return;
      if (e.shiftKey && target === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && target === last) {
        e.preventDefault();
        first.focus();
      }
    }
  }
  form.addEventListener('keydown', (e) => handleKeydown(e, e.target as Element | null));
  cancel.addEventListener('click', () => options.onCancel());

  return {
    element: form,
    handleKeydown,
    focusFirst: () => {
      const first = controls.values().next().value;
      if (first) {
        first.focus();
        if (
          (first instanceof HTMLInputElement && first.type === 'text') ||
          first instanceof HTMLTextAreaElement
        )
          first.select();
      } else {
        submit.focus();
      }
    },
  };
}

/** The key came from inside an open dropdown list (customizable select). */
function fromOpenMenu(target: Element | null): boolean {
  if (!target) return false;
  // Options only take focus while the list is open.
  if (target.closest('option')) return true;
  const select = target.closest('select');
  if (!select) return false;
  try {
    return select.matches(':open');
  } catch {
    return false; // Chrome without :open: the native list never sends keys to the page
  }
}

/**
 * The clipboard is often sensitive (passwords, OTPs, card numbers), so its preview is masked
 * until the user explicitly reveals it.
 */
function buildClipboardPreview(doc: Document, text: string): HTMLElement {
  const box = doc.createElement('div');
  box.className = 'pv-clip-preview';
  const label = doc.createElement('span');
  label.className = 'pv-clip-label';
  label.textContent = t('formClipboardLabel');
  const value = doc.createElement('span');
  value.className = 'pv-clip-value';
  const masked = t('formClipboardMasked', [...text].length);
  const shown = text.length > CLIP_PREVIEW_MAX ? `${text.slice(0, CLIP_PREVIEW_MAX)}…` : text;
  value.textContent = masked;
  const toggle = doc.createElement('button');
  toggle.type = 'button';
  toggle.className = 'pv-link';
  toggle.textContent = t('formClipboardShow');
  toggle.setAttribute('aria-expanded', 'false');
  toggle.addEventListener('click', () => {
    const reveal = toggle.getAttribute('aria-expanded') !== 'true';
    toggle.setAttribute('aria-expanded', String(reveal));
    value.textContent = reveal ? shown : masked;
    toggle.textContent = reveal ? t('formClipboardHide') : t('formClipboardShow');
  });
  box.append(label, value, toggle);
  return box;
}
