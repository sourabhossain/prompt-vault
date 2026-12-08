import {
  buildPrompt,
  moveSection,
  newSection,
  parsePrompt,
  SECTION_KINDS,
  type BuilderSection,
  type SectionKind,
} from '../builder';
import { t, type MessageKey } from '../i18n';
import { button, h, selectEl } from './dom';
import { chevronDownIcon, chevronUpIcon, gripIcon } from './icons';
import { announce } from './live';

// Visual prompt builder: the prompt as ordered sections (Role, Task, Context, ...). It edits the
// same text as the raw editor: every change is written back through buildPrompt(), and text
// that cannot be split into sections without changing it opens as one untouched section.
// Reordering works with the Move up / Move down buttons (keyboard) and with drag and drop.

const LABEL_KEYS: Record<SectionKind, MessageKey> = {
  role: 'secRole',
  objective: 'secObjective',
  task: 'secTask',
  context: 'secContext',
  background: 'secBackground',
  instructions: 'secInstructions',
  requirements: 'secRequirements',
  constraints: 'secConstraints',
  examples: 'secExamples',
  reference: 'secReference',
  output: 'secOutput',
  tone: 'secTone',
  language: 'secLanguage',
  quality: 'secQuality',
  custom: 'secCustom',
};

export function sectionLabels(): Record<SectionKind, string> {
  const out = {} as Record<SectionKind, string>;
  for (const k of SECTION_KINDS) out[k] = t(LABEL_KEYS[k]);
  return out;
}

export interface BuilderView {
  element: HTMLElement;
  /** Re-read the raw text (when the user switches from raw to visual). */
  load(text: string): void;
}

export function renderBuilder(onChange: (text: string) => void): BuilderView {
  const labels = sectionLabels();
  let sections: BuilderSection[] = [];
  const list = h('ol', { class: 'builder-list', attrs: { 'aria-label': t('builderSections') } });
  const note = h('div', { class: 'field-help hidden', attrs: { role: 'status' } });
  const addKind = selectEl(
    SECTION_KINDS.map((k) => ({ value: k, label: labels[k] })),
    'task',
    undefined,
    'control',
  );
  addKind.setAttribute('aria-label', t('builderAddKind'));
  let dragId: string | null = null;

  function emit(): void {
    onChange(buildPrompt(sections));
  }

  function move(id: string, delta: -1 | 1): void {
    const before = sections.findIndex((s) => s.id === id);
    sections = moveSection(sections, id, delta);
    const after = sections.findIndex((s) => s.id === id);
    if (before === after) return;
    draw();
    emit();
    announce(t('builderMoved', after + 1, sections.length));
    list
      .querySelector<HTMLButtonElement>(
        `[data-id="${id}"] .${delta < 0 ? 'builder-up' : 'builder-down'}`,
      )
      ?.focus();
  }

  function draw(): void {
    list.replaceChildren(
      ...sections.map((s, i) => {
        const heading = h('input', {
          class: 'input builder-heading',
          attrs: {
            type: 'text',
            maxlength: '80',
            'aria-label': t('builderHeading', i + 1),
            placeholder: t('builderNoHeading'),
          },
        });
        heading.value = s.heading;
        heading.addEventListener('input', () => {
          s.heading = heading.value.replace(/\n/g, ' ');
          emit();
        });
        const body = h('textarea', {
          class: 'input builder-body',
          attrs: { rows: '3', 'aria-label': t('builderBody', s.heading || labels[s.kind]) },
        });
        body.value = s.body;
        body.addEventListener('input', () => {
          s.body = body.value;
          emit();
        });
        const enabled = h('input', {
          attrs: {
            type: 'checkbox',
            'aria-label': t('builderInclude', s.heading || labels[s.kind]),
          },
        });
        enabled.checked = s.enabled;
        enabled.addEventListener('change', () => {
          s.enabled = enabled.checked;
          item.classList.toggle('off', !s.enabled);
          emit();
        });
        const up = button(chevronUpIcon(document), {
          class: 'btn tiny builder-up',
          onClick: () => move(s.id, -1),
        });
        up.setAttribute('aria-label', t('builderMoveUp'));
        up.disabled = i === 0;
        const down = button(chevronDownIcon(document), {
          class: 'btn tiny builder-down',
          onClick: () => move(s.id, 1),
        });
        down.setAttribute('aria-label', t('builderMoveDown'));
        down.disabled = i === sections.length - 1;
        const remove = button(t('actionRemove'), {
          class: 'btn tiny',
          onClick: () => {
            sections = sections.filter((x) => x.id !== s.id);
            draw();
            emit();
            announce(t('builderRemoved'));
          },
        });
        const grip = h(
          'span',
          {
            class: 'builder-grip',
            attrs: { 'aria-hidden': 'true', draggable: 'true', title: t('builderDrag') },
          },
          gripIcon(document),
        );
        const item = h(
          'li',
          {
            class: s.enabled ? 'builder-item' : 'builder-item off',
            dataset: { id: s.id },
          },
          h(
            'div',
            { class: 'builder-item-head' },
            grip,
            enabled,
            heading,
            h('div', { class: 'row gap' }, up, down, remove),
          ),
          body,
        );
        // Only the grip drags, so selecting text inside the fields keeps working.
        grip.addEventListener('dragstart', (e) => {
          dragId = s.id;
          e.dataTransfer?.setData('text/plain', s.id);
          e.dataTransfer?.setDragImage(item, 12, 12);
          item.classList.add('dragging');
        });
        grip.addEventListener('dragend', () => {
          dragId = null;
          item.classList.remove('dragging');
        });
        item.addEventListener('dragover', (e) => {
          if (dragId && dragId !== s.id) e.preventDefault();
        });
        item.addEventListener('drop', (e) => {
          e.preventDefault();
          if (!dragId || dragId === s.id) return;
          const from = sections.findIndex((x) => x.id === dragId);
          const to = sections.findIndex((x) => x.id === s.id);
          const [moved] = sections.splice(from, 1);
          if (moved) sections.splice(to, 0, moved);
          dragId = null;
          draw();
          emit();
        });
        return item;
      }),
    );
  }

  const add = button(t('builderAdd'), {
    class: 'btn tiny',
    onClick: () => {
      const kind = addKind.value as SectionKind;
      sections.push(newSection(kind, kind === 'custom' ? '' : labels[kind]));
      draw();
      emit();
      list.querySelector<HTMLTextAreaElement>('li:last-child .builder-body')?.focus();
    },
  });

  const element = h(
    'div',
    { class: 'builder' },
    note,
    list,
    h('div', { class: 'row gap builder-add' }, addKind, add),
  );

  return {
    element,
    load(text: string) {
      const parsed = parsePrompt(text, labels);
      sections = parsed.sections;
      note.textContent = parsed.lossless ? '' : t('builderRawNote');
      note.classList.toggle('hidden', parsed.lossless);
      draw();
    },
  };
}
