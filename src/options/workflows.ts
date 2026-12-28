import { EXTRAS_LIMITS, mutateExtras, newId } from '../shared/extras';
import { formatNumber, plural, t } from '../shared/i18n';
import { humanizeLabel } from '../shared/humanize';
import { resolveBody } from '../shared/resolve';
import { isActive } from '../shared/storage';
import type { Workflow, WorkflowRun, WorkflowStep } from '../shared/types';
import {
  fillVariables,
  isFieldActive,
  isTruthy,
  missingRequired,
  parseVariables,
  type VariableField,
} from '../shared/variables';
import { advance, back, isFinished, readRuns, saveRun, startRun } from '../shared/workflowRuns';
import { actionButton } from '../shared/ui/actions';
import { confirmDialog } from '../shared/ui/dialog';
import { button, field, h, section, selectEl, toggle } from '../shared/ui/dom';
import { checkIcon, chevronDownIcon, chevronUpIcon } from '../shared/ui/icons';
import { renderEmpty } from '../shared/ui/promptRow';
import { toast } from '../shared/ui/toast';
import { fieldControl, type FieldControl } from '../shared/ui/variableFields';
import type { OptionsContext } from './context';
import { offerUndo } from './undo';

// Workflows: an ordered list of prompts the user works through by hand (research, outline,
// draft, review...). The runner shows one step at a time with its text ready to copy. Nothing is
// sent, submitted or read from a page; progress is kept on this device.

let editing: string | null = null; // workflow id or 'new'
let draft: Workflow | null = null;
let running: string | null = null;
let runs: Record<string, WorkflowRun> = {};
let runsLoaded = false;
// Values typed into a step's fill-in fields. Memory only (never chrome.storage), shared by every
// step of the open run so a later step with the same field starts with the same value, and
// forgotten on Close, Reset and Restart.
let fieldValues: Record<string, string> = Object.create(null) as Record<string, string>;
// A step's text after the user changed it by hand; the fields stop rewriting it until the user
// asks to rebuild it from them, or moves to another step.
let editedText: { workflowId: string; stepId: string; text: string } | null = null;

function forgetFill(): void {
  fieldValues = Object.create(null) as Record<string, string>;
  editedText = null;
}

/**
 * The run's value for a field, when it fits that field; otherwise the field's own default. Two
 * steps can use one name in different ways ({{tone:formal|casual}}, then {{tone:short|long}}):
 * the control must show what Copy copies, and a menu cannot show an option it does not have.
 */
function carriedValue(f: VariableField): string {
  if (!Object.hasOwn(fieldValues, f.name)) return f.default;
  const value = fieldValues[f.name]!;
  if (f.kind === 'choice') return f.options.includes(value) ? value : f.default;
  // A yes/no box can only be ticked or not: copy what the box shows.
  if (f.kind === 'bool') return isTruthy(value) ? 'yes' : '';
  if (value === '') return value;
  // Number() accepts what a number box can hold while it is typed (".5", "1e3").
  if (f.kind === 'number' && !Number.isFinite(Number(value))) return f.default;
  if (f.kind === 'date' && !/^\d{4}-\d{2}-\d{2}$/.test(value)) return f.default;
  return value;
}

function stepText(ctx: OptionsContext, step: WorkflowStep): string {
  const prompt = step.promptId
    ? ctx.state.all.find((p) => p.id === step.promptId && isActive(p))
    : undefined;
  return prompt?.body ?? step.text ?? '';
}

function editorFor(ctx: OptionsContext): HTMLElement {
  const { state } = ctx;
  const w = draft!;
  const existing = state.extras.workflows.find((x) => x.id === w.id);
  const prompts = state.all.filter(isActive).sort((a, b) => a.title.localeCompare(b.title));
  const name = h('input', {
    class: 'input',
    attrs: { type: 'text', maxlength: String(EXTRAS_LIMITS.WORKFLOW_NAME) },
  });
  name.value = w.name;
  name.addEventListener('input', () => (w.name = name.value));
  const desc = h('textarea', {
    class: 'input',
    attrs: { rows: '2', maxlength: String(EXTRAS_LIMITS.WORKFLOW_DESCRIPTION) },
  });
  desc.value = w.description ?? '';
  desc.addEventListener('input', () => (w.description = desc.value));
  const ws = selectEl(
    [
      { value: '', label: t('workspaceNone') },
      ...state.extras.workspaces.map((x) => ({ value: x.id, label: x.name })),
    ],
    w.workspace ?? '',
    (v) => {
      if (v) w.workspace = v;
      else delete w.workspace;
    },
    'input',
  );

  const steps = w.steps.map((s, i) => {
    const title = h('input', {
      class: 'input',
      attrs: {
        type: 'text',
        maxlength: String(EXTRAS_LIMITS.STEP_TITLE),
        'aria-label': t('stepTitleN', i + 1),
        placeholder: t('stepTitlePlaceholder'),
      },
    });
    title.value = s.title;
    title.addEventListener('input', () => (s.title = title.value));
    const source = selectEl(
      [
        { value: '', label: t('stepInlineText') },
        ...prompts.map((p) => ({ value: p.id, label: p.title || t('untitled') })),
      ],
      s.promptId ?? '',
      (v) => {
        if (v) {
          s.promptId = v;
          delete s.text;
        } else delete s.promptId;
        ctx.render();
      },
      'input',
    );
    source.setAttribute('aria-label', t('stepSourceN', i + 1));
    const text = h('textarea', {
      class: 'input',
      attrs: {
        rows: '3',
        maxlength: String(EXTRAS_LIMITS.STEP_TEXT),
        'aria-label': t('stepTextN', i + 1),
      },
    });
    text.value = s.text ?? '';
    text.addEventListener('input', () => (s.text = text.value));
    const notes = h('input', {
      class: 'input',
      attrs: {
        type: 'text',
        maxlength: String(EXTRAS_LIMITS.STEP_NOTES),
        placeholder: t('stepNotesPlaceholder'),
        'aria-label': t('stepNotesN', i + 1),
      },
    });
    notes.value = s.notes ?? '';
    notes.addEventListener('input', () => (s.notes = notes.value));
    const move = (d: -1 | 1): void => {
      const j = i + d;
      if (j < 0 || j >= w.steps.length) return;
      [w.steps[i], w.steps[j]] = [w.steps[j]!, w.steps[i]!];
      ctx.render();
    };
    const up = button(chevronUpIcon(document), {
      class: 'btn tiny',
      onClick: () => move(-1),
      disabled: i === 0,
    });
    up.setAttribute('aria-label', t('stepMoveUpN', i + 1));
    const down = button(chevronDownIcon(document), {
      class: 'btn tiny',
      onClick: () => move(1),
      disabled: i === w.steps.length - 1,
    });
    down.setAttribute('aria-label', t('stepMoveDownN', i + 1));
    return h(
      'li',
      { class: 'wf-step-edit' },
      h(
        'div',
        { class: 'row gap' },
        h('span', { class: 'wf-num', text: formatNumber(i + 1) }),
        title,
        up,
        down,
        button(t('actionRemove'), {
          class: 'btn tiny',
          onClick: () => {
            w.steps.splice(i, 1);
            ctx.render();
          },
        }),
      ),
      source,
      s.promptId ? h('div', { class: 'history-body', text: stepText(ctx, s).slice(0, 200) }) : text,
      notes,
      toggle(t('stepOptional'), s.optional === true, (v) => {
        if (v) s.optional = true;
        else delete s.optional;
      }),
    );
  });

  return h(
    'div',
    { class: 'stack wf-editor' },
    field(t('workflowName'), name),
    field(t('workflowDescription'), desc),
    state.extras.workspaces.length > 0 ? field(t('editorWorkspace'), ws) : null,
    h('ol', { class: 'wf-steps' }, ...steps),
    button(t('stepAdd'), {
      class: 'btn tiny',
      disabled: w.steps.length >= EXTRAS_LIMITS.STEPS,
      onClick: () => {
        w.steps.push({ id: newId(), title: '' });
        ctx.render();
      },
    }),
    h(
      'div',
      { class: 'row gap' },
      button(t('actionCancel'), {
        class: 'btn',
        onClick: () => {
          editing = null;
          draft = null;
          ctx.render();
        },
      }),
      actionButton(t('actionSave'), {
        class: 'btn primary',
        run: async () => {
          w.name = w.name.trim();
          if (!w.name) {
            toast(t('workflowNeedName'), { tone: 'error' });
            name.focus();
            return;
          }
          w.steps = w.steps.filter((s) => s.title.trim() || s.promptId || s.text?.trim());
          for (const s of w.steps) if (!s.title.trim()) s.title = t('stepDefaultTitle');
          w.updatedAt = Date.now();
          const saved = structuredClone(w);
          await mutateExtras((x) => {
            const i = x.workflows.findIndex((y) => y.id === saved.id);
            if (i >= 0) x.workflows[i] = saved;
            else x.workflows.push(saved);
            return { value: null };
          });
          editing = null;
          draft = null;
          await ctx.reload();
          ctx.render();
          toast(t('workflowSaved', saved.name), { tone: 'ok' });
        },
      }),
      existing ? deleteButton(ctx, existing) : null,
    ),
  );
}

/** Delete for a saved workflow, set apart at the end of its editor's buttons. Undo restores it. */
function deleteButton(ctx: OptionsContext, w: Workflow): HTMLButtonElement {
  return actionButton(t('actionDelete'), {
    class: 'btn danger-outline wf-aside',
    run: async () => {
      const ok = await confirmDialog({
        title: t('workflowDeleteTitle'),
        message: t('workflowDeleteMessage', w.name),
        confirmLabel: t('actionDelete'),
        danger: true,
      });
      if (!ok) return;
      const back2 = structuredClone(w);
      await mutateExtras((x) => {
        x.workflows = x.workflows.filter((y) => y.id !== w.id);
        return { value: null };
      });
      await saveRun(null, w.id);
      delete runs[w.id];
      if (running === w.id) running = null;
      editing = null;
      draft = null;
      await ctx.reload();
      ctx.render();
      void offerUndo(t('workflowDeleted', w.name), { kind: 'workflow', workflow: back2 });
    },
  });
}

function runner(ctx: OptionsContext, w: Workflow): HTMLElement {
  const run = runs[w.id] ?? startRun(w);
  const env = { extras: ctx.state.extras, active: ctx.state.active };
  const persist = async (next: WorkflowRun | null): Promise<void> => {
    if (next) runs[w.id] = next;
    else delete runs[w.id];
    await saveRun(next, w.id);
    ctx.render();
  };
  const progress = h('p', {
    class: 'subtle',
    attrs: { role: 'status' },
    text: t(
      'workflowProgress',
      Math.min(run.step + 1, w.steps.length),
      w.steps.length,
      run.done.length,
      run.skipped.length,
    ),
  });
  if (isFinished(run, w)) {
    return h(
      'div',
      { class: 'wf-runner stack' },
      h('h3', { text: t('workflowFinished') }),
      progress,
      h(
        'div',
        { class: 'row gap' },
        actionButton(t('workflowRestart'), {
          class: 'btn',
          run: () => {
            forgetFill();
            return persist(startRun(w));
          },
        }),
        button(t('workflowClose'), {
          class: 'btn',
          onClick: () => {
            running = null;
            forgetFill();
            ctx.render();
          },
        }),
      ),
    );
  }
  const step = w.steps[run.step]!;
  // The step's text with blocks and global variables expanded. Its fill-in fields are asked for
  // above the text, which shows exactly what Copy copies.
  const composed = resolveBody(stepText(ctx, step), env).text;
  const fields = parseVariables(composed).fields;
  const current = (): Record<string, string> => {
    const values = Object.create(null) as Record<string, string>;
    for (const f of fields) values[f.name] = carriedValue(f);
    return values;
  };
  // A required field still empty would leave only a gap, so the text shows its name in brackets
  // ("[Topic]") where the answer goes. Copy refuses until such a field is filled (readyToCopy),
  // so a bracketed name is never copied by accident. The backdrop behind the text tints each
  // bracketed name, the way the editor marks {{fields}}.
  let markers: string[] = [];
  const filled = (): string => {
    const values = current();
    const shown = Object.assign(Object.create(null) as Record<string, string>, values);
    markers = [];
    for (const f of fields) {
      if (f.required && values[f.name]!.trim() === '' && isFieldActive(f, values)) {
        const marker = `[${humanizeLabel(f.name)}]`;
        shown[f.name] = marker;
        markers.push(marker);
      }
    }
    return fillVariables(composed, { values: shown, context: { locale: navigator.language } }).text;
  };
  const edited =
    editedText?.workflowId === w.id && editedText.stepId === step.id ? editedText : null;
  if (!edited) editedText = null;
  const out = h('textarea', {
    class: 'input body-input',
    attrs: { rows: '8', 'aria-label': t('workflowStepText') },
  });
  const backdrop = h('div', { class: 'body-backdrop', attrs: { 'aria-hidden': 'true' } });
  const paint = (): void => {
    backdrop.textContent = '';
    const text = out.value;
    let at = 0;
    if (markers.length > 0) {
      const pattern = new RegExp(markers.map(escapeRegExp).join('|'), 'g');
      for (const m of text.matchAll(pattern)) {
        backdrop.append(text.slice(at, m.index), h('mark', { class: 'tok', text: m[0] }));
        at = m.index + m[0].length;
      }
    }
    // A trailing newline needs a character after it to take up a line in the backdrop.
    backdrop.append(text.slice(at), '\u200b');
    backdrop.scrollTop = out.scrollTop;
  };
  /** Put text in the box (a rebuild from the fields) and repaint the marks behind it. */
  const show = (text: string): void => {
    out.value = text;
    paint();
  };
  out.addEventListener('input', paint);
  out.addEventListener('scroll', () => {
    backdrop.scrollTop = out.scrollTop;
  });
  // filled() also works out which names to mark, so it runs for a hand-edited text too.
  const rebuilt = filled();
  show(edited ? edited.text : rebuilt);

  const controls = new Map<string, { field: VariableField; control: FieldControl }>();
  const rebuildRow = h(
    'div',
    { class: `row gap wrap wf-rebuild-row${edited ? '' : ' hidden'}` },
    h('p', { class: 'subtle', text: t('workflowEditedNote') }),
    button(t('workflowRebuild'), {
      class: 'btn tiny wf-rebuild',
      onClick: () => {
        editedText = null;
        show(filled());
        rebuildRow.classList.add('hidden');
        out.focus();
      },
    }),
  );
  if (fields.length > 0)
    out.addEventListener('input', () => {
      editedText = { workflowId: w.id, stepId: step.id, text: out.value };
      rebuildRow.classList.remove('hidden');
    });
  for (const f of fields) {
    const control = fieldControl(f, carriedValue(f), (next) => {
      fieldValues[f.name] = next;
      if (next.trim() !== '') control.setError(null);
      // A hand-edited text stays as typed; the marks still follow which names are missing.
      const rebuilt = filled();
      if (editedText) paint();
      else show(rebuilt);
      showPending();
    });
    controls.set(f.name, { field: f, control });
  }
  // An empty field leaves only a gap in the text below, so the fields still empty are named
  // under the form. A yes/no field is never "empty": off is an answer.
  const pending = h('p', { class: 'subtle wf-pending', attrs: { 'aria-live': 'polite' } });
  const showPending = (): void => {
    const values = current();
    const empty = fields
      .filter((f) => f.kind !== 'bool' && isFieldActive(f, values) && values[f.name] === '')
      .map((f) => humanizeLabel(f.name));
    pending.textContent = empty.length > 0 ? t('workflowStillEmpty', empty.join(', ')) : '';
    pending.hidden = empty.length === 0;
  };
  showPending();
  const fieldsBox =
    fields.length > 0
      ? h(
          'fieldset',
          { class: 'wf-fields' },
          h('legend', { class: 'wf-legend', text: t('workflowFields') }),
          ...[...controls.values()].map((c) => c.control.element),
          pending,
        )
      : null;

  /** Required fields that matter and are still empty get a reason; the first takes focus. */
  const readyToCopy = (): boolean => {
    const values = current();
    const missing = new Set(missingRequired(composed, values));
    let first: HTMLElement | null = null;
    for (const { field, control } of controls.values()) {
      const blocked = missing.has(field.name) && isFieldActive(field, values);
      control.setError(blocked ? t('formRequiredCopy') : null);
      if (blocked) first ??= control.input;
    }
    first?.focus();
    return first === null;
  };
  return h(
    'div',
    { class: 'wf-runner stack' },
    progress,
    h(
      'ol',
      { class: 'wf-progress' },
      // A stepper: a numbered dot per step (a tick once done), joined by a line.
      ...w.steps.map((s, i) => {
        const state =
          i === run.step
            ? 'current'
            : run.done.includes(s.id)
              ? 'done'
              : run.skipped.includes(s.id)
                ? 'skipped'
                : '';
        return h(
          'li',
          { class: state, attrs: i === run.step ? { 'aria-current': 'step' } : {} },
          h(
            'span',
            { class: 'wf-dot', attrs: { 'aria-hidden': 'true' } },
            state === 'done' ? checkIcon(document) : formatNumber(i + 1),
          ),
          h('span', { class: 'wf-step-name', text: s.title }),
        );
      }),
    ),
    h('h3', { text: step.title }),
    step.notes ? h('p', { class: 'subtle', text: step.notes }) : null,
    fieldsBox,
    h('div', { class: 'body-wrap' }, backdrop, out),
    fields.length > 0 ? rebuildRow : null,
    h('p', { class: 'subtle', text: t('workflowNoAutoSend') }),
    h(
      'div',
      { class: 'wf-actions' },
      button(t('actionCopy'), {
        class: 'btn primary',
        onClick: () => {
          if (!readyToCopy()) return;
          void navigator.clipboard.writeText(out.value).then(
            () => toast(t('toastCopied'), { tone: 'ok' }),
            () => toast(t('toastCopyFailed'), { tone: 'error' }),
          );
        },
      }),
      actionButton(t('workflowMarkDone'), {
        class: 'btn',
        run: () => persist(advance(run, w, 'done')),
      }),
      step.optional
        ? actionButton(t('workflowSkip'), {
            class: 'btn',
            run: () => persist(advance(run, w, 'skip')),
          })
        : null,
      actionButton(t('workflowBack'), {
        class: 'btn',
        disabled: run.step === 0,
        run: () => persist(back(run)),
      }),
      // Reset and Close end the run rather than move it on: set apart at the end of the row,
      // the same height as the step buttons.
      actionButton(t('workflowReset'), {
        class: 'btn ghost wf-aside',
        run: () => {
          forgetFill();
          return persist(null);
        },
      }),
      button(t('workflowClose'), {
        class: 'btn ghost',
        onClick: () => {
          running = null;
          forgetFill();
          ctx.render();
        },
      }),
    ),
  );
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function buildWorkflows(ctx: OptionsContext): HTMLElement {
  const { state } = ctx;
  if (!runsLoaded) {
    runsLoaded = true;
    void readRuns().then((r) => {
      runs = r;
      ctx.render();
    });
  }
  const list = state.extras.workflows;
  const rows = list.map((w) => {
    if (editing === w.id && draft) return h('li', { class: 'wf-row editing' }, editorFor(ctx));
    if (running === w.id)
      return h('li', { class: 'wf-row' }, h('strong', { text: w.name }), runner(ctx, w));
    const run = runs[w.id];
    const missing = w.steps.filter(
      (s) => s.promptId && !state.all.some((p) => p.id === s.promptId && isActive(p)),
    ).length;
    return h(
      'li',
      { class: 'wf-row' },
      h(
        'div',
        { class: 'block-head' },
        h('strong', { text: w.name }),
        h('span', { class: 'subtle', text: plural('workflowSteps', w.steps.length) }),
        run && !isFinished(run, w)
          ? h('span', { class: 'badge', text: t('workflowInProgress', run.step + 1) })
          : null,
        missing > 0
          ? h('span', { class: 'badge warn', text: plural('workflowMissing', missing) })
          : null,
      ),
      w.description ? h('p', { class: 'subtle', text: w.description }) : null,
      // A card shows at most two buttons (docs/DESIGN_SYSTEM.md): Delete is in the editor.
      h(
        'div',
        { class: 'row gap' },
        button(run && !isFinished(run, w) ? t('workflowContinue') : t('workflowStart'), {
          class: 'btn tiny primary',
          disabled: w.steps.length === 0,
          onClick: () => {
            if (running !== w.id) forgetFill();
            running = w.id;
            ctx.render();
          },
        }),
        button(t('actionEdit'), {
          class: 'btn tiny',
          onClick: () => {
            editing = w.id;
            draft = structuredClone(w);
            ctx.render();
          },
        }),
      ),
    );
  });
  const newButton = (primary: boolean): HTMLButtonElement =>
    button(t('workflowNew'), {
      class: primary ? 'btn primary' : 'btn',
      disabled: editing === 'new' || list.length >= EXTRAS_LIMITS.WORKFLOWS,
      onClick: () => {
        const now = Date.now();
        editing = 'new';
        draft = {
          id: newId(),
          name: '',
          steps: [{ id: newId(), title: '' }],
          createdAt: now,
          updatedAt: now,
        };
        if (state.active.workspaceId) draft.workspace = state.active.workspaceId;
        ctx.render();
        // The button is gone or disabled now: continue in the new workflow's name field.
        document.querySelector<HTMLInputElement>('.wf-editor input')?.focus();
      },
    });
  // With no workflows, the empty state itself offers "New workflow", under the one title.
  const empty = rows.length === 0 && editing !== 'new';
  return h(
    'div',
    { class: 'workflows' },
    h(
      'header',
      { class: 'page-head' },
      h('h1', { text: t('navWorkflows') }),
      empty ? null : h('span', { class: 'grow' }),
      empty ? null : newButton(false),
    ),
    empty
      ? renderEmpty(t('workflowsEmpty'), newButton(true), t('workflowsEmptyHint'))
      : section(
          t('workflowsYours'),
          t('workflowsHelp'),
          editing === 'new' && draft ? editorFor(ctx) : null,
          rows.length > 0 ? h('ul', { class: 'block-list' }, ...rows) : null,
        ),
  );
}
