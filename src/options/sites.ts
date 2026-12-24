import { categoryDisplayName } from '../shared/categoryName';
import { cleanSiteRule, EXTRAS_LIMITS, mutateExtras } from '../shared/extras';
import { plural, t } from '../shared/i18n';
import { shortcutKey } from '../shared/shortcut';
import { isActive } from '../shared/storage';
import { normalizeHostname, validateTriggerSequence } from '../shared/settingsRules';
import type { SiteRule } from '../shared/types';
import { actionButton, guarded } from '../shared/ui/actions';
import { confirmDialog } from '../shared/ui/dialog';
import { button, h, kbd, section, selectEl } from '../shared/ui/dom';
import { toast } from '../shared/ui/toast';
import type { OptionsContext } from './context';
import { commandLabel, triggerErrorText } from './settings';
import { offerUndo } from './undo';

// Per-site controls and the shortcut reference. A site rule stores only a hostname and the
// user's choices for it (pause, a different trigger, a workspace or category to rank first);
// no page content or browsing history is recorded.

async function writeRules(
  ctx: OptionsContext,
  apply: (rules: SiteRule[]) => SiteRule[],
): Promise<void> {
  await mutateExtras((x) => {
    x.siteRules = apply(x.siteRules.map((r) => ({ ...r })))
      .map((r) => cleanSiteRule(r))
      .filter((r): r is SiteRule => r !== null);
    return { value: null };
  });
  await ctx.reload();
  ctx.render();
}

function ruleRow(ctx: OptionsContext, r: SiteRule): HTMLElement {
  const { state } = ctx;
  const update = (patch: Partial<SiteRule>): void =>
    guarded(() =>
      writeRules(ctx, (rules) =>
        rules.map((x) => {
          if (x.host !== r.host) return x;
          const next: SiteRule = { ...x, ...patch };
          for (const k of Object.keys(patch) as Array<keyof SiteRule>)
            if (patch[k] === undefined || patch[k] === '' || patch[k] === false) delete next[k];
          return next;
        }),
      ),
    )();
  const paused = h('input', {
    attrs: { type: 'checkbox', 'aria-label': t('sitePausedFor', r.host) },
  });
  paused.checked = r.paused === true;
  paused.addEventListener('change', () => update({ paused: paused.checked || undefined }));
  const trigger = h('input', {
    class: 'input trigger-input',
    attrs: {
      type: 'text',
      maxlength: '12',
      placeholder: state.settings.triggerSequence,
      'aria-label': t('siteTriggerFor', r.host),
      spellcheck: 'false',
    },
  });
  trigger.value = r.trigger ?? '';
  trigger.addEventListener('change', () => {
    const v = trigger.value.trim();
    if (v === '') return update({ trigger: undefined });
    const res = validateTriggerSequence(v);
    if (!res.ok) {
      toast(triggerErrorText(res), { tone: 'error' });
      trigger.value = r.trigger ?? '';
      return;
    }
    update({ trigger: v });
  });
  const ws = selectEl(
    [
      { value: '', label: t('workspaceNone') },
      ...state.extras.workspaces.map((w) => ({ value: w.id, label: w.name })),
    ],
    r.workspace ?? '',
    (v) => update({ workspace: v || undefined }),
  );
  ws.setAttribute('aria-label', t('siteWorkspaceFor', r.host));
  const cat = selectEl(
    [
      { value: '', label: t('siteNoCategory') },
      ...state.categories.map((c) => ({ value: c.id, label: categoryDisplayName(c) })),
    ],
    r.categories?.[0] ?? '',
    (v) => update({ categories: v ? [v] : undefined }),
  );
  cat.setAttribute('aria-label', t('siteCategoryFor', r.host));
  return h(
    'tr',
    {},
    h('th', { attrs: { scope: 'row' }, text: r.host }),
    h('td', { class: 'center' }, paused),
    h('td', {}, trigger),
    state.extras.workspaces.length > 0 ? h('td', {}, ws) : null,
    h('td', {}, cat),
    h(
      'td',
      {},
      actionButton(t('actionRemove'), {
        class: 'btn tiny',
        run: async () => {
          await writeRules(ctx, (rules) => rules.filter((x) => x.host !== r.host));
          void offerUndo(t('siteRemoved', r.host), { kind: 'site-rules', rules: [r] });
        },
      }),
    ),
  );
}

function shortcutsReference(ctx: OptionsContext): HTMLElement {
  const { state } = ctx;
  const commands = h('div', { class: 'kbd-list' });
  void chrome.commands?.getAll?.().then((cmds) => {
    commands.replaceChildren(
      ...cmds
        .filter((c) => c.name && c.name !== '_execute_action')
        .map((c) =>
          h(
            'div',
            { class: 'kbd-row' },
            c.shortcut
              ? kbd(c.shortcut)
              : h('span', { class: 'key key-unset', text: t('shortcutUnset') }),
            h('span', { text: commandLabel(c.name ?? '') }),
          ),
        ),
    );
  });
  // Text-expander keywords, with clashes flagged.
  const active = state.all.filter((p) => isActive(p) && p.shortcut);
  const byKey = new Map<string, number>();
  for (const p of active)
    byKey.set(shortcutKey(p.shortcut!), (byKey.get(shortcutKey(p.shortcut!)) ?? 0) + 1);
  const rows = active
    .sort((a, b) => a.shortcut!.localeCompare(b.shortcut!))
    .map((p) =>
      h(
        'tr',
        {},
        h('td', {}, kbd(`${state.settings.triggerSequence}${p.shortcut}`)),
        h(
          'td',
          {},
          h('a', {
            class: 'link',
            text: p.title || t('untitled'),
            attrs: { href: `#library?id=${encodeURIComponent(p.id)}` },
          }),
        ),
        h('td', { text: (byKey.get(shortcutKey(p.shortcut!)) ?? 0) > 1 ? t('shortcutClash') : '' }),
      ),
    );
  return h(
    'div',
    {},
    section(
      t('shortcutsCommands'),
      t('shortcutsCommandsHelp'),
      commands,
      button(t('actionCustomizeShortcuts'), {
        class: 'btn',
        onClick: () => void chrome.tabs.create({ url: 'chrome://extensions/shortcuts' }),
      }),
    ),
    section(
      t('shortcutsExpander'),
      t('shortcutsExpanderHelp', state.settings.triggerSequence),
      rows.length > 0
        ? h(
            'table',
            { class: 'var-table' },
            h(
              'thead',
              {},
              h(
                'tr',
                {},
                h('th', { text: t('shortcutsTyped'), attrs: { scope: 'col' } }),
                h('th', { text: t('editorTitle'), attrs: { scope: 'col' } }),
                h('th', { text: t('shortcutsStatus'), attrs: { scope: 'col' } }),
              ),
            ),
            h('tbody', {}, ...rows),
          )
        : h('p', { class: 'subtle', text: t('shortcutsNone') }),
    ),
    section(
      t('shortcutsGuide'),
      null,
      h(
        'ul',
        { class: 'guide-list' },
        h('li', { text: t('guideTrigger', state.settings.triggerSequence) }),
        h('li', { text: t('guideAccept') }),
        h('li', { text: t('guideBrowse') }),
        h('li', { text: t('guideSyntax') }),
      ),
    ),
  );
}

export function buildSites(ctx: OptionsContext): HTMLElement {
  const { state } = ctx;
  const rules = [...state.extras.siteRules].sort((a, b) => a.host.localeCompare(b.host));
  const host = h('input', {
    class: 'input',
    attrs: {
      type: 'text',
      placeholder: t('siteHostPlaceholder'),
      'aria-label': t('siteHostPlaceholder'),
      spellcheck: 'false',
    },
  });
  const add = guarded(async () => {
    const normalized = normalizeHostname(host.value);
    if (!normalized) {
      toast(t('hostInvalid'), { tone: 'error' });
      return;
    }
    if (rules.some((r) => r.host === normalized)) {
      toast(t('siteExists', normalized), { tone: 'info' });
      return;
    }
    if (rules.length >= EXTRAS_LIMITS.SITE_RULES) {
      toast(t('limitReached', EXTRAS_LIMITS.SITE_RULES), { tone: 'error' });
      return;
    }
    await writeRules(ctx, (list) => [...list, { host: normalized, paused: true }]);
  });
  host.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') add();
  });
  return h(
    'div',
    { class: 'sites' },
    h('header', { class: 'page-head' }, h('h1', { text: t('navSites') })),
    section(
      t('sitesTitle'),
      t('sitesHelp'),
      h(
        'div',
        { class: 'host-list' },
        h('div', { class: 'row gap' }, host, button(t('siteAdd'), { class: 'btn', onClick: add })),
      ),
      rules.length > 0
        ? h(
            'div',
            { class: 'table-wrap' },
            h(
              'table',
              { class: 'var-table' },
              h(
                'thead',
                {},
                h(
                  'tr',
                  {},
                  h('th', { text: t('siteHost'), attrs: { scope: 'col' } }),
                  h('th', { text: t('sitePaused'), attrs: { scope: 'col' } }),
                  h('th', { text: t('siteTrigger'), attrs: { scope: 'col' } }),
                  state.extras.workspaces.length > 0
                    ? h('th', { text: t('editorWorkspace'), attrs: { scope: 'col' } })
                    : null,
                  h('th', { text: t('siteCategory'), attrs: { scope: 'col' } }),
                  h('th', { attrs: { scope: 'col', 'aria-label': t('variableActions') } }),
                ),
              ),
              h('tbody', {}, ...rules.map((r) => ruleRow(ctx, r))),
            ),
          )
        : h('p', { class: 'subtle', text: t('sitesEmpty') }),
      rules.length > 0
        ? actionButton(t('sitesReset'), {
            class: 'btn tiny danger-outline',
            run: async () => {
              const ok = await confirmDialog({
                title: t('sitesResetTitle'),
                message: plural('sitesResetMessage', rules.length),
                confirmLabel: t('sitesReset'),
                danger: true,
              });
              if (!ok) return;
              const before = rules.map((r) => ({ ...r }));
              await writeRules(ctx, () => []);
              void offerUndo(t('sitesResetDone'), { kind: 'site-rules', rules: before });
            },
          })
        : null,
    ),
    shortcutsReference(ctx),
  );
}
