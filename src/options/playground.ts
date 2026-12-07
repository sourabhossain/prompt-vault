import { checkTemplateHealth } from '../shared/health';
import { formatNumber, t } from '../shared/i18n';
import { profileValues, resolveBody } from '../shared/resolve';
import { isActive } from '../shared/storage';
import {
  fillVariables,
  missingRequired,
  parseVariables,
  type VariableField,
} from '../shared/variables';
import { button, field, h, section, selectEl } from '../shared/ui/dom';
import { healthText } from '../shared/ui/editor';
import { toast } from '../shared/ui/toast';
import type { OptionsContext } from './context';

// Playground: try a template with test values and see exactly what would be inserted. Runs
// entirely on this page: no AI, no network, and test values are never saved.

let source = '';
let text = '';
const testValues: Record<string, string> = Object.create(null) as Record<string, string>;
const context = { selection: '', url: 'https://example.com/page', title: '', clipboard: '' };

function control(f: VariableField, onInput: () => void): HTMLElement {
  const current = Object.hasOwn(testValues, f.name) ? testValues[f.name]! : f.default;
  let el: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement;
  if (f.kind === 'choice') {
    el = selectEl(
      f.options.map((o) => ({ value: o, label: o })),
      current,
      undefined,
      'input',
    );
  } else if (f.kind === 'long') {
    el = h('textarea', { class: 'input', attrs: { rows: '3' } });
    el.value = current;
  } else if (f.kind === 'bool') {
    const box = h('input', { attrs: { type: 'checkbox' } });
    box.checked = current !== '' && !/^(no|false|0|off)$/i.test(current);
    box.addEventListener('change', () => {
      testValues[f.name] = box.checked ? 'yes' : '';
      onInput();
    });
    return h('label', { class: 'toggle-inline' }, box, h('span', { text: f.name }));
  } else {
    el = h('input', {
      class: 'input',
      attrs: { type: f.kind === 'number' ? 'number' : f.kind === 'date' ? 'date' : 'text' },
    });
    el.value = current;
  }
  const target = el;
  target.addEventListener('input', () => {
    testValues[f.name] = target.value;
    onInput();
  });
  target.addEventListener('change', () => {
    testValues[f.name] = target.value;
    onInput();
  });
  return field(f.required ? `${f.name} (${t('formRequired')})` : f.name, target);
}

export function buildPlayground(ctx: OptionsContext): HTMLElement {
  const { state } = ctx;
  const env = { extras: state.extras, active: state.active };
  const prompts = state.all.filter(isActive).sort((a, b) => a.title.localeCompare(b.title));
  const pick = selectEl(
    [
      { value: '', label: t('playOwnText') },
      ...prompts.map((p) => ({ value: p.id, label: p.title || t('untitled') })),
    ],
    source,
    (v) => {
      source = v;
      const p = prompts.find((x) => x.id === v);
      if (p) text = p.body;
      for (const k of Object.keys(testValues)) delete testValues[k];
      ctx.render();
    },
    'input',
  );
  const editor = h('textarea', {
    class: 'input',
    attrs: { rows: '8', 'aria-label': t('playTemplate') },
  });
  editor.value = text;
  const fieldsHost = h('div', { class: 'stack' });
  const output = h('pre', { class: 'preview-box play-output', attrs: { 'aria-live': 'polite' } });
  const stats = h('p', { class: 'subtle' });
  const issues = h('ul', { class: 'health-list' });
  const missing = h('p', { class: 'inline-warn hidden' });

  const renderOutput = (): void => {
    const composed = resolveBody(text, env);
    const filled = fillVariables(composed.text, {
      values: testValues,
      clipboard: context.clipboard,
      context: { ...context, locale: navigator.language, language: navigator.language },
    });
    output.textContent = filled.text || t('previewNothing');
    stats.textContent = t(
      'editorStats',
      formatNumber([...filled.text].length),
      formatNumber(Math.ceil(filled.text.length / 4)),
    );
    const need = missingRequired(composed.text, testValues);
    missing.textContent = need.length > 0 ? t('playMissingRequired', need.join(', ')) : '';
    missing.classList.toggle('hidden', need.length === 0);
    const list =
      text.trim() === ''
        ? []
        : checkTemplateHealth(text, { blocks: state.extras.blocks, variables: profileValues(env) });
    issues.replaceChildren(
      ...list.map((i) =>
        h(
          'li',
          { class: i.severity === 'error' ? 'health-item error' : 'health-item' },
          h('span', { text: healthText(i.code) }),
          i.detail ? h('code', { text: i.detail }) : null,
        ),
      ),
    );
  };
  const renderFields = (): void => {
    const composed = resolveBody(text, env).text;
    const fields = parseVariables(composed).fields;
    fieldsHost.replaceChildren(
      ...(fields.length > 0
        ? fields.map((f) => control(f, renderOutput))
        : [h('p', { class: 'subtle', text: t('playNoFields') })]),
    );
    renderOutput();
  };
  let timer: number | undefined;
  editor.addEventListener('input', () => {
    text = editor.value;
    window.clearTimeout(timer);
    timer = window.setTimeout(renderFields, 200);
  });
  const ctxInput = (
    key: 'selection' | 'url' | 'title' | 'clipboard',
    label: string,
  ): HTMLElement => {
    const el = h('input', { class: 'input', attrs: { type: 'text' } });
    el.value = context[key];
    el.addEventListener('input', () => {
      context[key] = el.value;
      renderOutput();
    });
    return field(label, el);
  };
  renderFields();

  return h(
    'div',
    { class: 'playground' },
    h('header', { class: 'page-head' }, h('h1', { text: t('navPlayground') })),
    h('p', { class: 'subtle', text: t('playIntro') }),
    h(
      'div',
      { class: 'grid-2 play-grid' },
      h(
        'div',
        { class: 'stack' },
        section(t('playTemplate'), null, field(t('playSource'), pick), editor, issues),
        section(t('playTestValues'), t('playTestValuesHelp'), fieldsHost),
        section(
          t('playContext'),
          null,
          ctxInput('selection', t('varSelection')),
          ctxInput('url', t('varUrl')),
          ctxInput('title', t('varPageTitle')),
          ctxInput('clipboard', t('varClipboard')),
        ),
      ),
      section(
        t('playResult'),
        null,
        missing,
        output,
        stats,
        button(t('actionCopy'), {
          class: 'btn',
          onClick: () =>
            void navigator.clipboard.writeText(output.textContent ?? '').then(
              () => toast(t('toastCopied'), { tone: 'ok' }),
              () => toast(t('toastCopyFailed'), { tone: 'error' }),
            ),
        }),
      ),
    ),
  );
}
