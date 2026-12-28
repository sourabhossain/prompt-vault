import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { emptyExtras } from '../src/shared/extras';
import { DEFAULT_SETTINGS } from '../src/shared/constants';
import { humanizeLabel } from '../src/shared/humanize';
import type { Prompt, Workflow } from '../src/shared/types';
import { parseVariables } from '../src/shared/variables';
import type { OptionsContext } from '../src/options/context';
import { installFakeChrome, tick, type FakeChrome } from './helpers/fakeChrome';

// Fill-in fields in the workflow runner and the shared field controls that the Playground also
// uses. Every value here is made up; nothing is a real credential.

const en = (key: string): string =>
  (globalThis as unknown as { chrome: { i18n: { getMessage(k: string): string } } }).chrome.i18n
    .getMessage(key)
    .replace(/\{0\}/g, '');

function prompt(id: string, body: string): Prompt {
  return {
    id,
    title: id,
    body,
    category: 'general',
    tags: [],
    pinned: false,
    createdAt: 1,
    updatedAt: 1,
    lastUsedAt: 1,
    usageCount: 0,
  };
}

describe('shared field controls', () => {
  it('builds one control per field kind with defaults and the required mark', async () => {
    const { fieldControl } = await import('../src/shared/ui/variableFields');
    const body =
      '{{topic!}} {{notes:long=Some notes}} {{tone:formal|casual}} {{extra:bool}} ' +
      '{{count:number=3}} {{due:date}}';
    const fields = parseVariables(body).fields;
    const seen: Array<[string, string]> = [];
    const controls = fields.map((f) => fieldControl(f, f.default, (v) => seen.push([f.name, v])));
    const box = document.createElement('div');
    box.append(...controls.map((c) => c.element));
    document.body.append(box);
    const [topic, notes, tone, extra, count, due] = controls.map((c) => c!.input);
    expect(topic).toBeInstanceOf(HTMLInputElement);
    expect((topic as HTMLInputElement).type).toBe('text');
    // The label reads as words, not as the raw name typed between the braces.
    expect(controls[0]!.element.textContent).toBe(`Topic (${en('formRequired')})`);
    expect(notes).toBeInstanceOf(HTMLTextAreaElement);
    expect(notes!.value).toBe('Some notes');
    expect(tone).toBeInstanceOf(HTMLSelectElement);
    expect(tone!.value).toBe('formal');
    expect((extra as HTMLInputElement).type).toBe('checkbox');
    expect((count as HTMLInputElement).type).toBe('number');
    expect(count!.value).toBe('3');
    expect((due as HTMLInputElement).type).toBe('date');

    (extra as HTMLInputElement).click();
    topic!.value = 'Solar';
    topic!.dispatchEvent(new Event('input'));
    expect(seen).toEqual([
      ['extra', 'yes'],
      ['topic', 'Solar'],
    ]);
    box.remove();
  });

  it('shows a reason next to the field and ties it to the control', async () => {
    const { fieldControl } = await import('../src/shared/ui/variableFields');
    const [f] = parseVariables('{{topic!}}').fields;
    const c = fieldControl(f!, '', () => {});
    document.body.append(c.element);
    c.setError('Fill this in.');
    expect(c.input.getAttribute('aria-invalid')).toBe('true');
    const err = document.getElementById(c.input.getAttribute('aria-describedby')!);
    expect(err?.textContent).toBe('Fill this in.');
    expect(c.element.contains(err)).toBe(true);
    c.setError(null);
    expect(c.input.hasAttribute('aria-invalid')).toBe(false);
    expect(c.input.hasAttribute('aria-describedby')).toBe(false);
    c.element.remove();
  });
});

describe('workflow runner fill-in fields', () => {
  let fake: FakeChrome;
  let writeText: ReturnType<typeof vi.fn>;
  let host: HTMLElement;
  let ctx: OptionsContext;
  let build: (ctx: OptionsContext) => HTMLElement;

  const workflow: Workflow = {
    id: 'wf-1',
    name: 'Article',
    steps: [
      { id: 's1', title: 'Outline', promptId: 'p-outline' },
      { id: 's2', title: 'Draft', text: 'Draft about {{topic}} for {{audience}}.' },
      { id: 's3', title: 'Plain', text: 'Check every number.' },
    ],
    createdAt: 1,
    updatedAt: 1,
  };

  const q = <T extends Element>(sel: string): T | null => host.querySelector<T>(sel);
  const out = (): HTMLTextAreaElement =>
    q<HTMLTextAreaElement>(`.wf-runner textarea[aria-label="${en('workflowStepText')}"]`)!;
  // A runner field's label is its name in words ("Topic"), found the same way.
  const control = (name: string): HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement => {
    const shown = humanizeLabel(name);
    const label = [...host.querySelectorAll('.wf-fields label')].find(
      (l) => l.textContent === shown || l.textContent?.startsWith(`${shown} (`),
    );
    if (!label) throw new Error(`no field ${name}`);
    const forId = label.getAttribute('for');
    return (forId ? document.getElementById(forId) : label.querySelector('input')) as never;
  };
  const type = (el: HTMLInputElement | HTMLTextAreaElement, value: string): void => {
    el.value = value;
    el.dispatchEvent(new Event('input', { bubbles: true }));
  };
  const btn = (label: string): HTMLButtonElement => {
    const b = [...host.querySelectorAll('button')].find((x) => x.textContent?.trim() === label);
    if (!b) throw new Error(`no button ${label}`);
    return b;
  };
  const settle = async (): Promise<void> => {
    for (let i = 0; i < 5; i++) await tick();
  };

  beforeEach(async () => {
    vi.resetModules();
    fake = installFakeChrome();
    writeText = vi.fn(async () => {});
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText },
      configurable: true,
    });
    host = document.createElement('div');
    document.body.append(host);
    ({ buildWorkflows: build } = await import('../src/options/workflows'));
    const extras = emptyExtras();
    extras.workflows = [workflow];
    ctx = {
      state: {
        all: [
          prompt(
            'p-outline',
            'Outline {{topic!}} in a {{tone:formal|casual}} tone.' +
              '{{#if sources}} Cite {{source!}}.{{/if}}',
          ),
        ],
        categories: [],
        settings: { ...DEFAULT_SETTINGS },
        extras,
        active: { workspaceId: null, profileId: null },
      } as unknown as OptionsContext['state'],
      reload: async () => {},
      render: () => host.replaceChildren(build(ctx)),
      note: () => {},
      navigate: () => {},
    };
    ctx.render();
    await settle();
    btn(en('workflowStart')).click();
    await settle();
  });

  afterEach(() => {
    host.remove();
  });

  it('shows the step fields above the text with defaults and the required mark', () => {
    const fields = q('.wf-fields')!;
    expect(fields.compareDocumentPosition(out()) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(control('topic').value).toBe('');
    expect(fields.textContent).toContain(`Topic (${en('formRequired')})`);
    expect((control('tone') as HTMLSelectElement).value).toBe('formal');
    // The empty required field shows its name in brackets where the answer goes, never the raw
    // field name or an empty gap.
    expect(out().value).toBe('Outline [Topic] in a formal tone.');
    expect(out().value).not.toContain('[topic]');
    expect(q('.wf-fields > legend')?.className).toBe('wf-legend');
    expect(q('.wf-fields > legend')?.textContent).toBe(en('workflowFields'));
  });

  it('tints each bracketed name behind the text, and drops it once the field is filled', () => {
    const marks = (): string[] =>
      [...host.querySelectorAll('.wf-runner .body-backdrop mark.tok')].map((m) => m.textContent!);
    const backdrop = q<HTMLElement>('.wf-runner .body-backdrop')!;
    expect(backdrop.getAttribute('aria-hidden')).toBe('true');
    expect(backdrop.nextElementSibling).toBe(out());
    expect(marks()).toEqual(['[Topic]']);
    // The backdrop holds the same text as the box (plus a zero-width end mark), so marks line up.
    expect(backdrop.textContent).toBe(`${out().value}\u200b`);
    type(control('topic') as HTMLInputElement, 'Solar');
    expect(out().value).toBe('Outline Solar in a formal tone.');
    expect(marks()).toEqual([]);
    type(control('topic') as HTMLInputElement, '');
    expect(marks()).toEqual(['[Topic]']);
  });

  it('never copies a bracketed name: Copy waits for the field', async () => {
    btn(en('actionCopy')).click();
    await settle();
    expect(writeText).not.toHaveBeenCalled();
    type(control('topic') as HTMLInputElement, 'Solar');
    btn(en('actionCopy')).click();
    await settle();
    expect(writeText).toHaveBeenCalledWith('Outline Solar in a formal tone.');
  });

  it('shows the steps as a stepper: number dots, a tick once done, the current one marked', async () => {
    const items = (): HTMLElement[] => [...host.querySelectorAll<HTMLElement>('.wf-progress li')];
    expect(items().map((li) => li.querySelector('.wf-step-name')?.textContent)).toEqual([
      'Outline',
      'Draft',
      'Plain',
    ]);
    expect(items().map((li) => li.querySelector('.wf-dot')?.textContent)).toEqual(['1', '2', '3']);
    expect(items()[0]!.getAttribute('aria-current')).toBe('step');
    expect(items()[0]!.querySelector('.wf-dot')!.getAttribute('aria-hidden')).toBe('true');
    type(control('topic') as HTMLInputElement, 'Solar');
    btn(en('workflowMarkDone')).click();
    await settle();
    const [first, second] = items();
    expect(first!.className).toBe('done');
    expect(first!.querySelector('.wf-dot svg')).not.toBeNull();
    expect(first!.getAttribute('aria-current')).toBeNull();
    expect(second!.className).toBe('current');
    expect(second!.getAttribute('aria-current')).toBe('step');
  });

  it('names the fields still empty under the form, and drops each one once it is filled', () => {
    const note = q<HTMLElement>('.wf-pending')!;
    // The choice has a default and the field inside the switched-off {{#if}} does not count.
    expect(note.hidden).toBe(false);
    expect(note.textContent).toBe(`${en('workflowStillEmpty')}Topic`); // en() drops the {0}
    expect(note.getAttribute('aria-live')).toBe('polite');
    type(control('topic') as HTMLInputElement, 'Solar');
    expect(note.hidden).toBe(true);
    expect(note.textContent).toBe('');
  });

  it('updates the text as the fields change', () => {
    type(control('topic') as HTMLInputElement, 'Solar power');
    expect(out().value).toBe('Outline Solar power in a formal tone.');
    const tone = control('tone') as HTMLSelectElement;
    tone.value = 'casual';
    tone.dispatchEvent(new Event('change'));
    expect(out().value).toBe('Outline Solar power in a casual tone.');
  });

  it('blocks Copy while a required field is empty, says why and focuses the field', async () => {
    btn(en('actionCopy')).click();
    await settle();
    expect(writeText).not.toHaveBeenCalled();
    const topic = control('topic');
    expect(document.activeElement).toBe(topic);
    expect(topic.getAttribute('aria-invalid')).toBe('true');
    const reason = document.getElementById(topic.getAttribute('aria-describedby')!);
    expect(reason?.textContent).toBe(en('formRequiredCopy'));

    type(topic as HTMLInputElement, 'Solar power');
    btn(en('actionCopy')).click();
    await settle();
    expect(writeText).toHaveBeenCalledWith('Outline Solar power in a formal tone.');
  });

  it('does not block Copy for a required field inside a switched-off {{#if}} section', async () => {
    type(control('topic') as HTMLInputElement, 'Solar');
    btn(en('actionCopy')).click();
    await settle();
    expect(writeText).toHaveBeenCalledTimes(1);

    (control('sources') as HTMLInputElement).click();
    expect(out().value).toBe('Outline Solar in a formal tone. Cite [Source].');
    btn(en('actionCopy')).click();
    await settle();
    expect(writeText).toHaveBeenCalledTimes(1);
    expect(document.activeElement).toBe(control('source'));
  });

  it('keeps a hand edit and offers to rebuild the text from the fields', () => {
    expect(q('.wf-rebuild')?.closest('.hidden')).not.toBeNull();
    type(out(), 'My own wording');
    type(control('topic') as HTMLInputElement, 'Solar');
    expect(out().value).toBe('My own wording');
    const rebuild = btn(en('workflowRebuild'));
    expect(rebuild.closest('.hidden')).toBeNull();
    rebuild.click();
    expect(out().value).toBe('Outline Solar in a formal tone.');
    expect(q('.wf-rebuild')?.closest('.hidden')).not.toBeNull();
  });

  it('carries a value to a later step with the same field and never stores it', async () => {
    const typed = `Topic-${Math.random().toString(36).slice(2, 10)}`;
    type(control('topic') as HTMLInputElement, typed);
    btn(en('workflowMarkDone')).click();
    await settle();
    expect(control('topic').value).toBe(typed);
    expect(out().value).toBe(`Draft about ${typed} for .`);
    const stored = JSON.stringify([...fake.local.__store, ...fake.sync.__store]);
    expect(stored).toContain('wf-1'); // progress is stored...
    expect(stored).not.toContain(typed); // ...the typed value is not
  });

  it('does not carry a choice into a later field of the same name that lacks that option', async () => {
    const copy = structuredClone(workflow);
    copy.steps[1]!.text = 'Draft about {{topic}} in a {{tone:short|long}} style.';
    ctx.state.extras.workflows = [copy];
    ctx.render();
    await settle();
    const tone = control('tone') as HTMLSelectElement;
    tone.value = 'casual';
    tone.dispatchEvent(new Event('change', { bubbles: true }));
    btn(en('workflowMarkDone')).click();
    await settle();
    // The menu shows its own first option, and the text copies exactly what the menu shows.
    expect(control('tone').value).toBe('short');
    expect(out().value).toBe('Draft about  in a short style.');
  });

  it('carries text into a later yes/no or number field only as that field can show it', async () => {
    const copy = structuredClone(workflow);
    copy.steps[1]!.text = 'Topic {{topic:bool}}{{#if topic}} on{{/if}}, count {{audience:number}}.';
    ctx.state.extras.workflows = [copy];
    ctx.render();
    await settle();
    type(control('topic') as HTMLInputElement, 'Solar power');
    btn(en('workflowMarkDone')).click();
    await settle();
    // Step 2: "topic" is a yes/no box now, "audience" a number box.
    expect((control('topic') as HTMLInputElement).checked).toBe(true);
    expect(out().value).toBe('Topic yes on, count .');
    type(control('audience') as HTMLInputElement, '12');
    expect(out().value).toBe('Topic yes on, count 12.');
  });

  it('starts a later number field from its default when the carried value is not a number', async () => {
    const copy = structuredClone(workflow);
    copy.steps[1]!.text = 'Write {{topic:number=3}} items.';
    ctx.state.extras.workflows = [copy];
    ctx.render();
    await settle();
    type(control('topic') as HTMLInputElement, 'Solar');
    btn(en('workflowMarkDone')).click();
    await settle();
    expect(control('topic').value).toBe('3');
    expect(out().value).toBe('Write 3 items.');
  });

  it('forgets the values on Close and on Reset', async () => {
    type(control('topic') as HTMLInputElement, 'Solar');
    btn(en('workflowClose')).click();
    await settle();
    btn(en('workflowStart')).click();
    await settle();
    expect(control('topic').value).toBe('');

    type(control('topic') as HTMLInputElement, 'Solar');
    btn(en('workflowReset')).click(); // Reset keeps the runner open at the first step
    await settle();
    expect(control('topic').value).toBe('');
  });

  it('leaves a step without variables as it was', async () => {
    btn(en('workflowMarkDone')).click(); // Mark done never waits for the fields
    await settle();
    type(control('topic') as HTMLInputElement, 'x');
    type(control('audience') as HTMLInputElement, 'y');
    btn(en('workflowMarkDone')).click();
    await settle();
    expect(q('.wf-fields')).toBeNull();
    expect(q('.wf-rebuild')).toBeNull();
    expect(out().value).toBe('Check every number.');
    btn(en('actionCopy')).click();
    await settle();
    expect(writeText).toHaveBeenCalledWith('Check every number.');
  });
});

describe('playground keeps its behavior with the shared controls', () => {
  it('fills the result from the test values', async () => {
    vi.resetModules();
    installFakeChrome();
    vi.useFakeTimers();
    try {
      const { buildPlayground } = await import('../src/options/playground');
      const host = document.createElement('div');
      document.body.append(host);
      const ctx = {
        state: {
          all: [],
          extras: emptyExtras(),
          active: { workspaceId: null, profileId: null },
        },
        render: () => host.replaceChildren(buildPlayground(ctx as never)),
      };
      ctx.render();
      const editor = host.querySelector<HTMLTextAreaElement>('textarea')!;
      editor.value = 'Hi {{name!}}{{#if extra}} and more{{/if}}';
      editor.dispatchEvent(new Event('input'));
      vi.advanceTimersByTime(250);
      const name = [...host.querySelectorAll<HTMLInputElement>('input.input')].find(
        (i) => host.querySelector(`label[for="${i.id}"]`)?.textContent === `name (Required)`,
      )!;
      const output = (): string => host.querySelector('.play-output')!.textContent ?? '';
      expect(output()).toBe('Hi ');
      name.value = 'Rahim';
      name.dispatchEvent(new Event('input'));
      expect(output()).toBe('Hi Rahim');
      const box = host.querySelector<HTMLInputElement>('.toggle-inline input')!;
      expect(box.closest('label')?.textContent).toBe('extra');
      box.click();
      expect(output()).toBe('Hi Rahim and more');
      host.remove();
    } finally {
      vi.useRealTimers();
    }
  });
});
