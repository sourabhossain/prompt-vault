import { afterEach, describe, expect, it, vi } from 'vitest';
import { buildVariableForm } from '../src/content/ui/variableForm';

afterEach(() => {
  document.body.innerHTML = '';
});

function buttons(form: HTMLFormElement): HTMLButtonElement[] {
  return [...form.querySelectorAll('button')];
}

describe('buildVariableForm', () => {
  it('renders one input per field', () => {
    const { element } = buildVariableForm(document, ['name', 'topic'], {
      onSubmit: () => undefined,
      onCancel: () => undefined,
    });
    expect(element.querySelectorAll('input')).toHaveLength(2);
    expect([...element.querySelectorAll('input')].map((i) => i.name)).toEqual(['name', 'topic']);
  });

  it('submits collected values on the submit event', () => {
    const onSubmit = vi.fn();
    const { element } = buildVariableForm(document, ['name'], {
      onSubmit,
      onCancel: () => undefined,
    });
    document.body.appendChild(element);
    element.querySelector('input')!.value = 'Alice';
    element.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    expect(onSubmit).toHaveBeenCalledWith({ name: 'Alice' });
  });

  it('cancels on the Cancel button and on Escape', () => {
    const onCancel = vi.fn();
    const { element } = buildVariableForm(document, ['x'], { onSubmit: () => undefined, onCancel });
    buttons(element)
      .find((b) => b.textContent === 'Cancel')!
      .click();
    element.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(onCancel).toHaveBeenCalledTimes(2);
  });

  it('shows the (required) denial note when provided', () => {
    const { element } = buildVariableForm(document, ['x'], {
      onSubmit: () => undefined,
      onCancel: () => undefined,
      note: 'Clipboard access was denied',
    });
    expect(element.querySelector('.pv-form-note')?.textContent).toContain('denied');
  });

  it('focuses the first field', () => {
    const { element, focusFirst } = buildVariableForm(document, ['first', 'second'], {
      onSubmit: () => undefined,
      onCancel: () => undefined,
    });
    document.body.appendChild(element);
    focusFirst();
    expect(document.activeElement).toBe(element.querySelector('input'));
  });

  it('exposes dialog semantics', () => {
    const { element } = buildVariableForm(document, ['x'], {
      onSubmit: () => undefined,
      onCancel: () => undefined,
    });
    expect(element.getAttribute('role')).toBe('dialog');
    expect(element.getAttribute('aria-modal')).toBe('true');
    expect(element.getAttribute('aria-label')).toBeTruthy();
  });

  it('traps Tab focus within the form', () => {
    const { element } = buildVariableForm(document, ['only'], {
      onSubmit: () => undefined,
      onCancel: () => undefined,
    });
    document.body.appendChild(element);
    const input = element.querySelector('input')!;
    const btns = buttons(element);
    const last = btns[btns.length - 1]!;

    last.focus();
    last.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true }),
    );
    expect(document.activeElement).toBe(input); // wrapped to first

    input.focus();
    input.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Tab', shiftKey: true, bubbles: true, cancelable: true }),
    );
    expect(document.activeElement).toBe(last); // wrapped to last
  });

  // Amendment 3: Enter triggers our onSubmit only and never reaches a host-page form.
  it('does not let Enter propagate to a host form ancestor', () => {
    const onSubmit = vi.fn();
    const hostForm = document.createElement('form');
    const hostSubmit = vi.fn((e: Event) => e.preventDefault());
    hostForm.addEventListener('submit', hostSubmit);
    document.body.appendChild(hostForm);

    const docKeydown = vi.fn();
    document.addEventListener('keydown', docKeydown);

    const { element } = buildVariableForm(document, ['name'], {
      onSubmit,
      onCancel: () => undefined,
    });
    hostForm.appendChild(element);
    const input = element.querySelector('input')!;
    input.value = 'Bob';
    input.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }),
    );

    expect(onSubmit).toHaveBeenCalledWith({ name: 'Bob' });
    expect(hostSubmit).not.toHaveBeenCalled(); // host form never submitted
    expect(docKeydown).not.toHaveBeenCalled(); // stopPropagation prevented bubbling

    document.removeEventListener('keydown', docKeydown);
  });
});

describe('buildVariableForm: v1.2 field kinds', () => {
  it('renders checkbox, number and date controls and submits their values', () => {
    const onSubmit = vi.fn();
    const { element } = buildVariableForm(
      document,
      [
        { name: 'urgent', kind: 'bool', default: '', options: [] },
        { name: 'count', kind: 'number', default: '3', options: [] },
        { name: 'due', kind: 'date', default: '', options: [] },
      ],
      { onSubmit, onCancel: () => undefined },
    );
    document.body.appendChild(element);
    const box = element.querySelector<HTMLInputElement>('input[type="checkbox"]')!;
    const num = element.querySelector<HTMLInputElement>('input[type="number"]')!;
    const date = element.querySelector<HTMLInputElement>('input[type="date"]')!;
    expect(num.value).toBe('3');
    box.checked = true;
    date.value = '2026-12-31';
    element.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    expect(onSubmit).toHaveBeenCalledWith({ urgent: 'yes', count: '3', due: '2026-12-31' });
  });

  it('blocks submit while a required field is empty and explains why', () => {
    const onSubmit = vi.fn();
    const { element } = buildVariableForm(
      document,
      [{ name: 'topic', kind: 'text', default: '', options: [], required: true }],
      { onSubmit, onCancel: () => undefined },
    );
    document.body.appendChild(element);
    const input = element.querySelector('input')!;
    expect(input.getAttribute('aria-required')).toBe('true');
    element.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    expect(onSubmit).not.toHaveBeenCalled();
    expect(element.querySelector('.pv-field-error')?.textContent ?? '').not.toBe('');
    input.value = 'Pricing';
    element.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    expect(onSubmit).toHaveBeenCalledWith({ topic: 'Pricing' });
  });
});

describe('required fields inside a switched-off section (PV-107)', () => {
  it('submits while the section is off and asks for the field once it is on', async () => {
    const { parseVariables } = await import('../src/shared/variables');
    const onSubmit = vi.fn();
    const fields = parseVariables('{{#if extra}}Details: {{details!}}{{/if}}').fields;
    const { element } = buildVariableForm(document, fields, {
      onSubmit,
      onCancel: () => undefined,
    });
    document.body.appendChild(element);
    element.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    expect(onSubmit).toHaveBeenCalledTimes(1);
    element.querySelector<HTMLInputElement>('input[type="checkbox"]')!.checked = true;
    element.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    expect(onSubmit).toHaveBeenCalledTimes(1);
    element.remove();
  });
});

describe('buildVariableForm and an open dropdown', () => {
  const choiceForm = (onSubmit = vi.fn(), onCancel = vi.fn()) => {
    const form = buildVariableForm(
      document,
      [{ name: 'tone', kind: 'choice', options: ['formal', 'friendly'], default: 'formal' }],
      { onSubmit, onCancel },
    );
    document.body.appendChild(form.element);
    return { form, onSubmit, onCancel };
  };

  it('Escape and Enter from an option of the open list neither cancel nor submit', () => {
    const { form, onSubmit, onCancel } = choiceForm();
    const option = form.element.querySelector('option')!;
    for (const key of ['Escape', 'Enter']) {
      const e = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
      form.handleKeydown(e, option);
      expect(e.defaultPrevented).toBe(false);
    }
    expect(onCancel).not.toHaveBeenCalled();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('keys from the select itself while its list is open are left to the list', () => {
    const { form, onSubmit, onCancel } = choiceForm();
    const select = form.element.querySelector('select')!;
    const matches = select.matches.bind(select);
    vi.spyOn(select, 'matches').mockImplementation((q: string) => q === ':open' || matches(q));
    form.handleKeydown(new KeyboardEvent('keydown', { key: 'Escape', cancelable: true }), select);
    form.handleKeydown(new KeyboardEvent('keydown', { key: 'Enter', cancelable: true }), select);
    expect(onCancel).not.toHaveBeenCalled();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('a closed select still submits on Enter and cancels on Escape', () => {
    const { form, onSubmit, onCancel } = choiceForm();
    const select = form.element.querySelector('select')!;
    form.handleKeydown(new KeyboardEvent('keydown', { key: 'Enter', cancelable: true }), select);
    expect(onSubmit).toHaveBeenCalledWith({ tone: 'formal' });
    form.handleKeydown(new KeyboardEvent('keydown', { key: 'Escape', cancelable: true }), select);
    expect(onCancel).toHaveBeenCalledTimes(1);
  });
});
