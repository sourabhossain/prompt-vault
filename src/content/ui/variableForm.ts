import { humanizeLabel } from '../../shared/humanize';

// The fill-in form shown (inside the popup's closed Shadow DOM) when a chosen prompt
// contains {{variables}}. Built as a real <form> so Enter/submit behavior is testable.

export interface VariableFormOptions {
  onSubmit: (values: Record<string, string>) => void;
  onCancel: () => void;
  /** Prompt title, shown as the form header so the user knows what they're filling. */
  title?: string;
  /** Captured clipboard content preview (when the body uses {{clipboard}}). */
  clipboardPreview?: string | null;
  /** Inline warning shown when clipboard access was denied. */
  note?: string | null;
}

export interface VariableForm {
  element: HTMLFormElement;
  focusFirst: () => void;
}

const CLIP_PREVIEW_MAX = 80;

export function buildVariableForm(
  doc: Document,
  fields: string[],
  options: VariableFormOptions,
): VariableForm {
  const form = doc.createElement('form');
  form.className = 'pv-form';
  form.setAttribute('novalidate', '');
  form.setAttribute('role', 'dialog');
  form.setAttribute('aria-modal', 'true');
  form.setAttribute('aria-label', 'Fill in prompt variables');

  if (options.title) {
    const header = doc.createElement('div');
    header.className = 'pv-form-title';
    header.textContent = options.title;
    form.appendChild(header);
  }

  const inputs = new Map<string, HTMLInputElement>();
  for (const field of fields) {
    const row = doc.createElement('label');
    row.className = 'pv-field';

    const caption = doc.createElement('span');
    caption.className = 'pv-field-label';
    const humanized = humanizeLabel(field);
    caption.textContent = humanized;
    row.appendChild(caption);

    // Show the raw name as a muted mono hint only when it differs from the humanized label.
    if (humanized !== field) {
      const hint = doc.createElement('span');
      hint.className = 'pv-field-hint';
      hint.textContent = `{{${field}}}`;
      row.appendChild(hint);
    }

    const input = doc.createElement('input');
    input.type = 'text';
    input.className = 'pv-field-input';
    input.name = field;
    input.autocomplete = 'off';
    inputs.set(field, input);
    row.appendChild(input);
    form.appendChild(row);
  }

  if (options.clipboardPreview) {
    const clip = doc.createElement('div');
    clip.className = 'pv-clip-preview';
    const text = options.clipboardPreview;
    const shown = text.length > CLIP_PREVIEW_MAX ? `${text.slice(0, CLIP_PREVIEW_MAX)}…` : text;
    clip.textContent = `Clipboard: ${shown}`;
    form.appendChild(clip);
  }

  if (options.note) {
    const note = doc.createElement('div');
    note.className = 'pv-form-note';
    note.textContent = options.note;
    form.appendChild(note);
  }

  const actions = doc.createElement('div');
  actions.className = 'pv-form-actions';
  const submit = doc.createElement('button');
  submit.type = 'submit';
  submit.className = 'pv-btn pv-primary';
  submit.textContent = 'Insert';
  const cancel = doc.createElement('button');
  cancel.type = 'button';
  cancel.className = 'pv-btn';
  cancel.textContent = 'Cancel';
  actions.append(submit, cancel);
  form.appendChild(actions);

  function collect(): Record<string, string> {
    const values: Record<string, string> = {};
    for (const [name, input] of inputs) values[name] = input.value;
    return values;
  }

  // Enter/submit must trigger OUR onSubmit only and never reach a host-page form ancestor.
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    e.stopPropagation();
    options.onSubmit(collect());
  });
  form.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      e.stopPropagation();
      options.onSubmit(collect());
    } else if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      options.onCancel();
    } else if (e.key === 'Tab') {
      const focusables: HTMLElement[] = [...inputs.values(), submit, cancel];
      const first = focusables[0]!;
      const last = focusables[focusables.length - 1]!;
      if (e.shiftKey && e.target === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && e.target === last) {
        e.preventDefault();
        first.focus();
      }
    }
  });
  cancel.addEventListener('click', () => options.onCancel());

  return {
    element: form,
    focusFirst: () => {
      const first = inputs.values().next().value;
      (first ?? submit).focus();
    },
  };
}
