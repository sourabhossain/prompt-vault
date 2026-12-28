import { categoryDisplayName } from '../shared/categoryName';
import { DEFAULT_FOCUS_ICON_ALLOWLIST, DEFAULT_CATEGORY } from '../shared/constants';
import { plural, t } from '../shared/i18n';
import { clearLastValues } from '../shared/localData';
import {
  normalizeHostList,
  normalizeHostname,
  validateTriggerSequence,
  type TriggerValidation,
} from '../shared/settingsRules';
import {
  createCategory,
  deleteCategory,
  isActive,
  renameCategory,
  updateSettings,
} from '../shared/storage';
import type { FocusIconMode, Settings } from '../shared/types';
import { confirmDialog } from '../shared/ui/dialog';
import { button, field, h, kbd, section, selectEl, toggle } from '../shared/ui/dom';
import { toast } from '../shared/ui/toast';
import { actionButton, guarded } from '../shared/ui/actions';
import type { OptionsContext } from './context';
import { workspacesSection } from './workspaces';

// Settings and Categories views.

const TRIGGER_ERRORS = {
  empty: 'triggerErrorEmpty',
  whitespace: 'triggerErrorWhitespace',
  length: 'triggerErrorLength',
} as const;

export function triggerErrorText(result: TriggerValidation): string {
  return result.error ? t(TRIGGER_ERRORS[result.error]) : '';
}

export async function apply(
  ctx: OptionsContext,
  patch: Partial<Settings>,
  message = t('toastSettingsSaved'),
): Promise<void> {
  try {
    const { warning } = await updateSettings(patch);
    ctx.note(warning);
    await ctx.reload();
    ctx.render();
    toast(message, { tone: 'ok', duration: 1800 });
  } catch {
    // Not saved (for example Chrome Sync rate-limited the write). Say so, and re-render from
    // storage so no control keeps showing a value that was never stored.
    toast(t('toastActionFailed'), { tone: 'error' });
    await ctx.reload().catch(() => undefined);
    ctx.render();
  }
}

function hostList(
  ctx: OptionsContext,
  hosts: string[],
  onChange: (next: string[]) => Promise<void>,
  emptyText: string,
  locked: string[] = [],
): HTMLElement {
  const input = h('input', {
    class: 'input',
    attrs: {
      type: 'text',
      placeholder: 'example.com',
      'aria-label': t('hostInputLabel'),
      autocomplete: 'off',
      spellcheck: 'false',
    },
  });
  const error = h('div', { class: 'inline-error', attrs: { role: 'alert' } });
  const add = (): void => {
    const host = normalizeHostname(input.value);
    if (!host) {
      error.textContent = t('hostInvalid');
      input.focus();
      return;
    }
    if (hosts.includes(host)) {
      input.value = '';
      return;
    }
    void onChange([...hosts, host]);
  };
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      add();
    }
  });
  const rows = [
    ...locked.map((host) =>
      h(
        'li',
        { class: 'host-row' },
        h('span', { class: 'host-name grow', text: host }),
        h('span', { class: 'badge', text: t('managedBadge') }),
      ),
    ),
    ...hosts
      .filter((host) => !locked.includes(host))
      .map((host) =>
        h(
          'li',
          { class: 'host-row' },
          h('span', { class: 'host-name grow', text: host }),
          button(t('actionRemove'), {
            class: 'btn tiny',
            onClick: () => void onChange(hosts.filter((x) => x !== host)),
          }),
        ),
      ),
  ];
  void ctx;
  return h(
    'div',
    { class: 'host-list' },
    h(
      'div',
      { class: 'row gap add-row' },
      input,
      button(t('actionAdd'), { class: 'btn', onClick: add }),
    ),
    error,
    rows.length > 0
      ? h('ul', { class: 'hosts' }, ...rows)
      : h('div', { class: 'subtle', text: emptyText }),
  );
}

/**
 * The browser's keyboard shortcuts for Prompt Vault and a link to change them. Settings and
 * "Sites and shortcuts" show this same section, under the same name.
 */
export function shortcutsSection(): HTMLElement {
  const list = h('div', { class: 'kbd-list' });
  void chrome.commands?.getAll?.().then((cmds) => {
    list.replaceChildren(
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
  return section(
    t('settingsShortcuts'),
    t('settingsShortcutsHelp'),
    list,
    button(t('actionCustomizeShortcuts'), {
      class: 'btn',
      onClick: () => void chrome.tabs.create({ url: 'chrome://extensions/shortcuts' }),
    }),
  );
}

export function commandLabel(name: string): string {
  switch (name) {
    case 'open-browse':
      return t('cmdOpenBrowse');
    case 'save-selection':
      return t('commandSaveSelection');
    case 'reuse-last':
      return t('commandReuseLast');
    case 'open-side-panel':
      return t('commandOpenSidePanel');
    default:
      return name;
  }
}

export function buildSettings(ctx: OptionsContext): HTMLElement {
  const s = ctx.state.settings;
  const policy = ctx.state.policy;

  // Trigger sequence.
  const trigger = h('input', {
    class: 'input trigger-input',
    attrs: {
      type: 'text',
      // maxlength counts UTF-16 units, so 3 would block a 2-character emoji trigger; the
      // 1 to 3 character rule (in code points) is enforced by validateTriggerSequence.
      maxlength: '12',
      autocomplete: 'off',
      spellcheck: 'false',
      'aria-label': t('settingsTrigger'),
    },
  });
  trigger.value = s.triggerSequence;
  const triggerMsg = h('div', { class: 'field-help', attrs: { 'aria-live': 'polite' } });
  const saveTrigger = button(t('actionSave'), {
    class: 'btn',
    onClick: () => {
      const result = validateTriggerSequence(trigger.value);
      if (!result.ok) {
        triggerMsg.textContent = triggerErrorText(result);
        triggerMsg.classList.add('inline-error');
        trigger.setAttribute('aria-invalid', 'true');
        trigger.focus();
        return;
      }
      void apply(ctx, { triggerSequence: trigger.value.trim() });
    },
  });
  const refresh = (): void => {
    const result = validateTriggerSequence(trigger.value);
    trigger.setAttribute('aria-invalid', String(!result.ok));
    triggerMsg.classList.toggle('inline-error', !result.ok);
    triggerMsg.textContent = result.ok
      ? result.warning
        ? t('triggerWarnCommon', trigger.value.trim())
        : t('triggerExample', trigger.value.trim() || '//')
      : triggerErrorText(result);
  };
  trigger.addEventListener('input', refresh);
  trigger.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') saveTrigger.click();
  });
  refresh();

  const acceptKeys = selectEl(
    [
      { value: 'enter-tab', label: t('acceptEnterTab') },
      { value: 'tab', label: t('acceptTab') },
    ],
    s.acceptKeys,
    (v) => void apply(ctx, { acceptKeys: v as Settings['acceptKeys'] }),
    'input',
  );

  // Focus icon.
  const modes: Array<{ value: FocusIconMode; label: string }> = [
    { value: 'allowlist', label: t('iconModeAllowlist') },
    { value: 'all', label: t('iconModeAll') },
    { value: 'off', label: t('iconModeOff') },
  ];
  const modeGroup = h('div', {
    class: 'radio-group',
    attrs: { role: 'radiogroup', 'aria-label': t('iconModeLabel') },
  });
  for (const m of modes) {
    const input = h('input', { attrs: { type: 'radio', name: 'icon-mode', value: m.value } });
    input.checked = s.focusIconMode === m.value;
    input.addEventListener(
      'change',
      () => void apply(ctx, { focusIconMode: m.value, showFocusIcon: m.value !== 'off' }),
    );
    modeGroup.append(h('label', { class: 'radio' }, input, h('span', { text: m.label })));
  }

  const forced = normalizeHostList(policy.forcedBlocklist ?? []);
  const userBlocklist = s.blocklist.filter((x) => !forced.includes(x));

  return h(
    'div',
    { class: 'settings' },
    h('header', { class: 'page-head' }, h('h1', { text: t('navSettings') })),
    section(
      t('settingsTyping'),
      null,
      field(t('settingsTrigger'), h('div', { class: 'row gap' }, trigger, saveTrigger), triggerMsg),
      field(t('settingsAcceptKeys'), acceptKeys, t('settingsAcceptKeysHelp')),
      toggle(
        t('settingsExpander'),
        s.expanderEnabled,
        (v) => void apply(ctx, { expanderEnabled: v }),
        {
          help: t('settingsExpanderHelp', s.triggerSequence),
        },
      ),
      toggle(
        t('settingsContextRanking'),
        s.contextRanking,
        (v) => void apply(ctx, { contextRanking: v }),
        { help: t('settingsContextRankingHelp') },
      ),
      toggle(
        t('settingsRichEditors'),
        s.contentEditableEnabled,
        (v) => void apply(ctx, { contentEditableEnabled: v }),
        {
          help: t('settingsRichEditorsHelp'),
        },
      ),
      toggle(
        t('settingsRemember'),
        s.rememberValues && policy.disableRememberValues !== true,
        (v) => void apply(ctx, { rememberValues: v }),
        {
          help: policy.disableRememberValues ? t('managedLocked') : t('settingsRememberHelp'),
          disabled: policy.disableRememberValues === true,
        },
      ),
      h(
        'div',
        {},
        button(t('actionClearRemembered'), {
          class: 'btn tiny',
          onClick: () =>
            void clearLastValues().then(() => toast(t('toastRememberedCleared'), { tone: 'ok' })),
        }),
      ),
    ),
    shortcutsSection(),
    section(
      t('settingsIcon'),
      t('settingsIconHelp'),
      modeGroup,
      s.focusIconMode === 'allowlist'
        ? h(
            'div',
            { class: 'stack' },
            hostList(
              ctx,
              s.focusIconAllowlist,
              (next) => apply(ctx, { focusIconAllowlist: next }),
              t('hostsEmpty'),
            ),
            button(t('actionRestoreDefaults'), {
              class: 'btn tiny',
              onClick: () =>
                void apply(ctx, {
                  focusIconAllowlist: normalizeHostList(DEFAULT_FOCUS_ICON_ALLOWLIST),
                }),
            }),
          )
        : null,
    ),
    section(
      t('settingsBlocklist'),
      t('settingsBlocklistHelp'),
      hostList(
        ctx,
        [...forced, ...userBlocklist],
        (next) => apply(ctx, { blocklist: next.filter((x) => !forced.includes(x)) }),
        t('blocklistEmpty'),
        forced,
      ),
    ),
    section(
      t('settingsAppearance'),
      null,
      h(
        'div',
        { class: 'grid-2' },
        field(
          t('settingsTheme'),
          selectEl(
            [
              { value: 'auto', label: t('themeAuto') },
              { value: 'light', label: t('themeLight') },
              { value: 'dark', label: t('themeDark') },
            ],
            s.theme,
            (v) => void apply(ctx, { theme: v as Settings['theme'] }),
            'input',
          ),
          t('settingsThemeHelp'),
        ),
        field(
          t('settingsDensity'),
          selectEl(
            [
              { value: 'compact', label: t('densityCompact') },
              { value: 'comfortable', label: t('densityComfortable') },
            ],
            s.density,
            (v) => void apply(ctx, { density: v as Settings['density'] }),
            'input',
          ),
        ),
        field(
          t('settingsDefaultSort'),
          selectEl(
            [
              { value: 'recent', label: t('sortRecent') },
              { value: 'most-used', label: t('sortMostUsed') },
              { value: 'alphabetical', label: t('sortAlpha') },
              { value: 'created', label: t('sortCreated') },
            ],
            s.defaultSort,
            (v) => void apply(ctx, { defaultSort: v as Settings['defaultSort'] }),
            'input',
          ),
        ),
      ),
    ),
    Object.keys(policy).length > 0
      ? h('div', { class: 'banner info', text: t('managedNotice') })
      : null,
  );
}

export function buildCategories(ctx: OptionsContext): HTMLElement {
  const { state } = ctx;
  const counts = new Map<string, number>();
  for (const p of state.all)
    if (isActive(p)) counts.set(p.category, (counts.get(p.category) ?? 0) + 1);

  const input = h('input', {
    class: 'input',
    attrs: {
      type: 'text',
      maxlength: '60',
      placeholder: t('categoryNewPlaceholder'),
      'aria-label': t('categoryNewPlaceholder'),
    },
  });
  let adding = false;
  const add = (): void => {
    const name = input.value.trim();
    if (!name || adding) return;
    adding = true;
    guarded(async () => {
      try {
        ctx.note((await createCategory(name)).warning);
        await ctx.reload();
        ctx.render();
        toast(t('toastCategoryAdded'), { tone: 'ok' });
      } finally {
        adding = false;
      }
    })();
  };
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') add();
  });

  const rows = state.categories.map((c) => {
    // The field starts from the name people see; leaving it unchanged renames nothing.
    const shown = categoryDisplayName(c);
    const name = h('input', {
      class: 'input',
      // Each field names its own category, so a screen reader can tell the rows apart.
      attrs: { type: 'text', maxlength: '60', 'aria-label': t('categoryRenameNamed', shown) },
    });
    name.value = shown;
    const commit = (): void => {
      const next = name.value.trim();
      if (!next || next === shown) {
        name.value = shown;
        return;
      }
      guarded(async () => {
        const res = await renameCategory(c.id, next);
        if (res.duplicate) {
          name.value = shown;
          toast(t('categoryNameTaken', next), { tone: 'error' });
          return;
        }
        ctx.note(res.warning);
        await ctx.reload();
        ctx.render();
      })();
    };
    name.addEventListener('blur', commit);
    name.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') name.blur();
      if (e.key === 'Escape') {
        name.value = shown;
        name.blur();
      }
    });
    const isDefault = c.id === DEFAULT_CATEGORY.id;
    return h(
      'li',
      { class: 'cat-row' },
      name,
      h('span', { class: 'subtle nowrap', text: plural('categoryCount', counts.get(c.id) ?? 0) }),
      isDefault
        ? h('span', { class: 'badge', text: t('categoryDefault') })
        : actionButton(t('actionDelete'), {
            class: 'btn tiny danger-outline',
            run: async () => {
              const ok = await confirmDialog({
                title: t('categoryDeleteTitle'),
                message: t('categoryDeleteMessage', shown),
                confirmLabel: t('actionDelete'),
                danger: true,
              });
              if (!ok) return;
              ctx.note((await deleteCategory(c.id)).warning);
              await ctx.reload();
              ctx.render();
            },
          }),
    );
  });

  return h(
    'div',
    { class: 'categories' },
    h('header', { class: 'page-head' }, h('h1', { text: t('navOrganize') })),
    section(
      t('navCategories'),
      t('categoriesHelp'),
      h(
        'div',
        { class: 'row gap add-row' },
        input,
        button(t('actionAdd'), { class: 'btn', onClick: add }),
      ),
      h('ul', { class: 'cat-list' }, ...rows),
    ),
    workspacesSection(ctx),
  );
}
