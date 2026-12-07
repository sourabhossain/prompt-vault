import {
  activeProfile,
  EXTRAS_LIMITS,
  mutateExtras,
  newId,
  setActiveContext,
  VARIABLE_KEY_RE,
} from '../shared/extras';
import { t } from '../shared/i18n';
import { detectSecrets } from '../shared/secrets';
import type { VariableProfile } from '../shared/types';
import { actionButton, guarded } from '../shared/ui/actions';
import { confirmDialog } from '../shared/ui/dialog';
import { button, h, section, selectEl } from '../shared/ui/dom';
import { toast } from '../shared/ui/toast';
import type { OptionsContext } from './context';
import { offerUndo } from './undo';

// Global variables ({{profile.key}}) grouped in profiles (for example "Work" and "Personal").
// A key can be marked device-only: its values then stay in this browser's local storage and
// never sync. This is a convenience for repeated text, not a place for passwords or secrets.

let shownProfile: string | null = null;

async function write(
  ctx: OptionsContext,
  apply: Parameters<typeof mutateExtras>[0],
): Promise<void> {
  await mutateExtras(apply);
  await ctx.reload();
  ctx.render();
}

function profileBar(ctx: OptionsContext, current: VariableProfile | null): HTMLElement {
  const { state } = ctx;
  const profiles = state.extras.profiles;
  const select = selectEl(
    profiles.map((p) => ({ value: p.id, label: p.name })),
    current?.id ?? '',
    (v) => {
      shownProfile = v;
      ctx.render();
    },
    'control',
  );
  select.setAttribute('aria-label', t('profileShown'));
  const device = activeProfile(state.extras, {
    workspaceId: null,
    profileId: state.active.profileId,
  });
  const name = h('input', {
    class: 'input',
    attrs: {
      type: 'text',
      maxlength: String(EXTRAS_LIMITS.PROFILE_NAME),
      placeholder: t('profileNewPlaceholder'),
      'aria-label': t('profileNewPlaceholder'),
    },
  });
  const add = guarded(async () => {
    const n = name.value.trim();
    if (!n) return;
    if (profiles.length >= EXTRAS_LIMITS.PROFILES) {
      toast(t('limitReached', EXTRAS_LIMITS.PROFILES), { tone: 'error' });
      return;
    }
    const id = newId();
    shownProfile = id;
    await write(ctx, (x) => {
      x.profiles.push({ id, name: n, values: {} });
      return { value: null };
    });
  });
  name.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') add();
  });
  return h(
    'div',
    { class: 'stack' },
    profiles.length > 0
      ? h(
          'div',
          { class: 'row gap wrap' },
          select,
          current && device?.id !== current.id
            ? actionButton(t('profileUseHere'), {
                class: 'btn tiny',
                run: async () => {
                  await setActiveContext({ profileId: current.id });
                  await ctx.reload();
                  ctx.render();
                  toast(t('profileActiveNow', current.name), { tone: 'ok' });
                },
              })
            : current
              ? h('span', { class: 'badge', text: t('profileActiveBadge') })
              : null,
          current
            ? actionButton(t('profileDelete'), {
                class: 'btn tiny danger-outline',
                run: async () => {
                  const ok = await confirmDialog({
                    title: t('profileDeleteTitle'),
                    message: t('profileDeleteMessage', current.name),
                    confirmLabel: t('actionDelete'),
                    danger: true,
                  });
                  if (!ok) return;
                  const back = { ...current, values: { ...current.values } };
                  shownProfile = null;
                  await write(ctx, (x) => {
                    x.profiles = x.profiles.filter((p) => p.id !== current.id);
                    for (const w of x.workspaces)
                      if (w.profileId === current.id) delete w.profileId;
                    return { value: null };
                  });
                  offerUndo(t('profileDeleted', current.name), () =>
                    write(ctx, (x) => {
                      x.profiles.push(back);
                      return { value: null };
                    }),
                  );
                },
              })
            : null,
        )
      : null,
    h('div', { class: 'row gap' }, name, button(t('profileAdd'), { class: 'btn', onClick: add })),
  );
}

function variableTable(ctx: OptionsContext, profile: VariableProfile): HTMLElement {
  const { state } = ctx;
  const localKeys = new Set(state.extras.localKeys);
  const keys = [
    ...new Set([
      ...state.extras.profiles.flatMap((p) => Object.keys(p.values)),
      ...state.extras.localKeys,
    ]),
  ].sort();
  const rows = keys.map((key) => {
    const value = h('input', {
      class: 'input',
      attrs: {
        type: 'text',
        maxlength: String(EXTRAS_LIMITS.VARIABLE_VALUE),
        'aria-label': t('variableValueFor', key, profile.name),
        autocomplete: 'off',
      },
    });
    value.value = Object.hasOwn(profile.values, key) ? profile.values[key]! : '';
    value.addEventListener('change', () =>
      guarded(async () => {
        if (detectSecrets(value.value).length > 0 && !localKeys.has(key))
          toast(t('variableSecretWarn'), { tone: 'error', duration: 7000 });
        await write(ctx, (x) => {
          const p = x.profiles.find((y) => y.id === profile.id);
          if (!p) return { value: null, write: false };
          if (value.value === '') delete p.values[key];
          else p.values[key] = value.value;
          return { value: null };
        });
      })(),
    );
    const device = h('input', {
      attrs: { type: 'checkbox', 'aria-label': t('variableDeviceOnlyFor', key) },
    });
    device.checked = localKeys.has(key);
    device.addEventListener('change', () =>
      guarded(() =>
        write(ctx, (x) => {
          x.localKeys = device.checked
            ? [...new Set([...x.localKeys, key])]
            : x.localKeys.filter((k) => k !== key);
          return { value: null };
        }),
      )(),
    );
    return h(
      'tr',
      {},
      h('th', { attrs: { scope: 'row' } }, h('code', { text: `{{profile.${key}}}` })),
      h('td', {}, value),
      h('td', { class: 'center' }, device),
      h(
        'td',
        {},
        actionButton(t('actionRemove'), {
          class: 'btn tiny',
          run: async () => {
            const ok = await confirmDialog({
              title: t('variableDeleteTitle'),
              message: t('variableDeleteMessage', key),
              confirmLabel: t('actionRemove'),
              danger: true,
            });
            if (!ok) return;
            const before = state.extras.profiles.map((p) => ({
              id: p.id,
              values: { ...p.values },
            }));
            const wasLocal = localKeys.has(key);
            await write(ctx, (x) => {
              for (const p of x.profiles) delete p.values[key];
              x.localKeys = x.localKeys.filter((k) => k !== key);
              return { value: null };
            });
            offerUndo(t('variableDeleted', key), () =>
              write(ctx, (x) => {
                for (const p of x.profiles) {
                  const old = before.find((b) => b.id === p.id);
                  if (old && Object.hasOwn(old.values, key)) p.values[key] = old.values[key]!;
                }
                if (wasLocal) x.localKeys.push(key);
                return { value: null };
              }),
            );
          },
        }),
      ),
    );
  });

  const newKey = h('input', {
    class: 'input',
    attrs: {
      type: 'text',
      maxlength: '40',
      placeholder: t('variableKeyPlaceholder'),
      'aria-label': t('variableKeyPlaceholder'),
      spellcheck: 'false',
    },
  });
  const newValue = h('input', {
    class: 'input',
    attrs: {
      type: 'text',
      placeholder: t('variableValuePlaceholder'),
      'aria-label': t('variableValuePlaceholder'),
    },
  });
  const addVar = guarded(async () => {
    const key = newKey.value.trim().toLowerCase();
    if (!VARIABLE_KEY_RE.test(key)) {
      toast(t('variableKeyInvalid'), { tone: 'error' });
      newKey.focus();
      return;
    }
    if (keys.length >= EXTRAS_LIMITS.VARIABLES) {
      toast(t('limitReached', EXTRAS_LIMITS.VARIABLES), { tone: 'error' });
      return;
    }
    await write(ctx, (x) => {
      const p = x.profiles.find((y) => y.id === profile.id);
      if (!p) return { value: null, write: false };
      p.values[key] = newValue.value;
      return { value: null };
    });
  });
  newValue.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') addVar();
  });

  return h(
    'div',
    { class: 'stack' },
    keys.length > 0
      ? h(
          'table',
          { class: 'var-table' },
          h(
            'thead',
            {},
            h(
              'tr',
              {},
              h('th', { text: t('variableKey'), attrs: { scope: 'col' } }),
              h('th', { text: t('variableValueIn', profile.name), attrs: { scope: 'col' } }),
              h('th', { text: t('editorLocalOnly'), attrs: { scope: 'col' } }),
              h('th', { attrs: { scope: 'col', 'aria-label': t('variableActions') } }),
            ),
          ),
          h('tbody', {}, ...rows),
        )
      : h('p', { class: 'subtle', text: t('variablesEmpty') }),
    h(
      'div',
      { class: 'row gap wrap' },
      newKey,
      newValue,
      button(t('variableAdd'), { class: 'btn', onClick: addVar }),
    ),
  );
}

export function buildVariables(ctx: OptionsContext): HTMLElement {
  const { state } = ctx;
  const profiles = state.extras.profiles;
  const current =
    profiles.find((p) => p.id === shownProfile) ??
    activeProfile(state.extras, { workspaceId: null, profileId: state.active.profileId });
  return h(
    'div',
    { class: 'variables' },
    h('header', { class: 'page-head' }, h('h1', { text: t('navVariables') })),
    h('div', { class: 'banner info', text: t('variablesNotVault') }),
    section(t('profilesTitle'), t('profilesHelp'), profileBar(ctx, current)),
    current
      ? section(t('variablesTitle'), t('variablesHelp'), variableTable(ctx, current))
      : section(t('variablesTitle'), t('variablesNeedProfile')),
  );
}
