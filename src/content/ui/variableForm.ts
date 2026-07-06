// The fill-in form shown (inside the suggestion popup's closed Shadow DOM) when a chosen
// prompt contains {{variables}}. Built as a real <form> in a light-DOM-testable factory so
// the Enter/submit behavior can be asserted directly.

export interface VariableFormOptions {
  onSubmit: (values: Record<string, string>) => void;
  onCancel: () => void;
  /** Shown inline when set — required when clipboard access was denied (amendment 4). */
  note?: string | null;
}

export interface VariableForm {
  element: HTMLFormElement;
  /** Focus the first field (or the submit button when there are no fields). */
  focusFirst: () => void;
}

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

  const inputs = new Map<string, HTMLInputElement>();
  for (const field of fields) {
    const row = doc.createElement('label');
    row.className = 'pv-field';
    const caption = doc.createElement('span');
    caption.className = 'pv-field-label';
    caption.textContent = field;
    const input = doc.createElement('input');
    input.type = 'text';
    input.className = 'pv-field-input';
    input.name = field;
    input.autocomplete = 'off';
    inputs.set(field, input);
    row.append(caption, input);
    form.appendChild(row);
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

  // Enter/submit must trigger OUR onSubmit only and never reach a host-page form ancestor
  // (amendment 3). We handle Enter explicitly (jsdom does not do implicit submission) and
  // stop propagation; the submit event covers the Insert button click.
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
      // Focus trap: keep Tab within the form while it is open.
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
