import { checkTemplateHealth, libraryHealth, type HealthIssue } from '../shared/health';
import { plural, t } from '../shared/i18n';
import { profileValues } from '../shared/resolve';
import { isActive } from '../shared/storage';
import { h, section, selectEl } from '../shared/ui/dom';
import { healthText } from '../shared/ui/editor';
import type { OptionsContext } from './context';

// Library health check: deterministic local rules (no AI). Errors are things that will insert
// wrongly; warnings are worth a look. Nothing is changed automatically; each item links to
// the prompt, block or workflow to fix by hand.

let show: 'all' | 'error' = 'all';

export const HEALTH_PART_ID = 'pv-health';

function issueList(issues: HealthIssue[]): HTMLElement {
  return h(
    'ul',
    { class: 'health-list' },
    ...issues.map((i) =>
      h(
        'li',
        { class: i.severity === 'error' ? 'health-item error' : 'health-item' },
        h('span', {
          class: 'sr-only',
          text: i.severity === 'error' ? t('healthError') : t('healthWarning'),
        }),
        h('span', { text: healthText(i.code) }),
        i.detail ? h('code', { text: i.detail }) : null,
      ),
    ),
  );
}

/** The Health part of the "Health and insights" page (main.ts adds the page title above it). */
export function buildHealth(ctx: OptionsContext): HTMLElement {
  const { state } = ctx;
  const variables = profileValues({ extras: state.extras, active: state.active });
  const map = libraryHealth({
    blocks: state.extras.blocks,
    variables,
    prompts: state.all,
    categories: state.categories,
    workspaces: state.extras.workspaces,
  });
  const keep = (issues: HealthIssue[]): HealthIssue[] =>
    show === 'error' ? issues.filter((i) => i.severity === 'error') : issues;
  const promptRows = state.all
    .filter((p) => isActive(p) && map.has(p.id))
    .map((p) => ({ p, issues: keep(map.get(p.id)!) }))
    .filter((r) => r.issues.length > 0)
    .sort(
      (a, b) =>
        Number(b.issues.some((i) => i.severity === 'error')) -
        Number(a.issues.some((i) => i.severity === 'error')),
    );
  const blockRows = state.extras.blocks
    .map((b) => ({
      b,
      issues: keep(checkTemplateHealth(b.body, { blocks: state.extras.blocks, variables })),
    }))
    .filter((r) => r.issues.length > 0);
  const live = new Set(state.all.filter(isActive).map((p) => p.id));
  const workflowRows = state.extras.workflows
    .map((w) => ({ w, missing: w.steps.filter((s) => s.promptId && !live.has(s.promptId)).length }))
    .filter((r) => r.missing > 0);
  const errors = [...map.values()].flat().filter((i) => i.severity === 'error').length;
  const warnings = [...map.values()].flat().length - errors;
  const filter = selectEl(
    [
      { value: 'all', label: t('healthShowAll') },
      { value: 'error', label: t('healthShowErrors') },
    ],
    show,
    (v) => {
      show = v as 'all' | 'error';
      ctx.render();
    },
  );
  filter.setAttribute('aria-label', t('healthShow'));
  const clean = promptRows.length === 0 && blockRows.length === 0 && workflowRows.length === 0;
  return h(
    'section',
    { class: 'health review-part', attrs: { id: HEALTH_PART_ID } },
    h(
      'header',
      { class: 'part-head' },
      h('h2', { text: t('navHealth') }),
      h('span', { class: 'grow' }),
      filter,
    ),
    h('p', {
      class: 'subtle',
      attrs: { role: 'status' },
      text: t('healthSummary', errors, warnings, state.all.filter(isActive).length),
    }),
    h('p', { class: 'subtle', text: t('healthMethod') }),
    // A one-line all-clear: the part's heading and summary already say what was checked.
    clean ? h('div', { class: 'banner ok health-clean', text: t('healthClean') }) : null,
    promptRows.length > 0
      ? section(
          t('navLibrary'),
          plural('healthPromptsWithIssues', promptRows.length),
          h(
            'ul',
            { class: 'block-list' },
            ...promptRows.map(({ p, issues }) =>
              h(
                'li',
                { class: 'block-row' },
                h('a', {
                  class: 'link',
                  text: p.title || t('untitled'),
                  attrs: { href: `#library?id=${encodeURIComponent(p.id)}` },
                }),
                issueList(issues),
              ),
            ),
          ),
        )
      : null,
    blockRows.length > 0
      ? section(
          t('navBlocks'),
          null,
          h(
            'ul',
            { class: 'block-list' },
            ...blockRows.map(({ b, issues }) =>
              h(
                'li',
                { class: 'block-row' },
                h('a', { class: 'link', text: b.title, attrs: { href: '#blocks' } }),
                issueList(issues),
              ),
            ),
          ),
        )
      : null,
    workflowRows.length > 0
      ? section(
          t('navWorkflows'),
          null,
          h(
            'ul',
            { class: 'block-list' },
            ...workflowRows.map(({ w, missing }) =>
              h(
                'li',
                { class: 'block-row' },
                h('a', { class: 'link', text: w.name, attrs: { href: '#workflows' } }),
                h('p', { class: 'subtle', text: plural('workflowMissing', missing) }),
              ),
            ),
          ),
        )
      : null,
  );
}
