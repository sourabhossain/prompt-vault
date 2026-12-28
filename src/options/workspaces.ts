import { EXTRAS_LIMITS, mutateExtras, newId, setActiveContext } from '../shared/extras';
import { plural, t } from '../shared/i18n';
import { bulkUpdate, isActive } from '../shared/storage';
import type { Workspace } from '../shared/types';
import { actionButton, guarded } from '../shared/ui/actions';
import { confirmDialog } from '../shared/ui/dialog';
import { button, h, section, selectEl } from '../shared/ui/dom';
import { toast } from '../shared/ui/toast';
import type { OptionsContext } from './context';
import { offerUndo } from './undo';

// Workspaces: project contexts. A prompt, block or workflow may belong to one; the active
// workspace (chosen per device in the sidebar) ranks its prompts first and can pick its own
// global-variable profile.

export function workspacesSection(ctx: OptionsContext): HTMLElement {
  const { state } = ctx;
  const counts = new Map<string, number>();
  for (const p of state.all)
    if (isActive(p) && p.workspace) counts.set(p.workspace, (counts.get(p.workspace) ?? 0) + 1);

  const input = h('input', {
    class: 'input',
    attrs: {
      type: 'text',
      maxlength: String(EXTRAS_LIMITS.WORKSPACE_NAME),
      placeholder: t('workspaceNewPlaceholder'),
      'aria-label': t('workspaceNewPlaceholder'),
    },
  });
  const add = guarded(async () => {
    const name = input.value.trim();
    if (!name) return;
    if (state.extras.workspaces.some((w) => w.name.toLowerCase() === name.toLowerCase())) {
      toast(t('workspaceNameTaken', name), { tone: 'error' });
      return;
    }
    if (state.extras.workspaces.length >= EXTRAS_LIMITS.WORKSPACES) {
      toast(t('limitReached', EXTRAS_LIMITS.WORKSPACES), { tone: 'error' });
      return;
    }
    await mutateExtras((x) => {
      x.workspaces.push({ id: newId(), name, createdAt: Date.now() });
      return { value: null };
    });
    await ctx.reload();
    ctx.render();
    toast(t('workspaceAdded', name), { tone: 'ok' });
  });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') add();
  });

  const rows = state.extras.workspaces.map((w) => {
    const name = h('input', {
      class: 'input',
      attrs: {
        type: 'text',
        maxlength: String(EXTRAS_LIMITS.WORKSPACE_NAME),
        'aria-label': t('workspaceRenameNamed', w.name),
      },
    });
    name.value = w.name;
    name.addEventListener('change', () => {
      const next = name.value.trim();
      if (!next || next === w.name) {
        name.value = w.name;
        return;
      }
      guarded(async () => {
        await mutateExtras((x) => {
          const ws = x.workspaces.find((y) => y.id === w.id);
          if (ws) ws.name = next;
          return { value: null, write: !!ws };
        });
        await ctx.reload();
        ctx.render();
      })();
    });
    const profile = selectEl(
      [
        { value: '', label: t('workspaceProfileDefault') },
        ...state.extras.profiles.map((p) => ({ value: p.id, label: p.name })),
      ],
      w.profileId ?? '',
      (v) =>
        guarded(async () => {
          await mutateExtras((x) => {
            const ws = x.workspaces.find((y) => y.id === w.id);
            if (!ws) return { value: null, write: false };
            if (v) ws.profileId = v;
            else delete ws.profileId;
            return { value: null };
          });
          await ctx.reload();
          ctx.render();
        })(),
    );
    profile.setAttribute('aria-label', t('workspaceProfileFor', w.name));
    return h(
      'li',
      { class: 'cat-row' },
      name,
      h('span', { class: 'subtle nowrap', text: plural('categoryCount', counts.get(w.id) ?? 0) }),
      state.extras.profiles.length > 0 ? profile : null,
      actionButton(t('actionDelete'), {
        class: 'btn tiny danger-outline',
        run: () => deleteWorkspace(ctx, w, counts.get(w.id) ?? 0),
      }),
    );
  });

  return section(
    t('workspacesTitle'),
    t('workspacesHelp'),
    h(
      'div',
      { class: 'row gap add-row' },
      input,
      button(t('actionAdd'), { class: 'btn', onClick: add }),
    ),
    rows.length > 0
      ? h('ul', { class: 'cat-list' }, ...rows)
      : h('p', { class: 'subtle', text: t('workspacesEmpty') }),
  );
}

async function deleteWorkspace(ctx: OptionsContext, w: Workspace, used: number): Promise<void> {
  const ok = await confirmDialog({
    title: t('workspaceDeleteTitle'),
    message: plural('workspaceDeleteMessage', used, w.name),
    confirmLabel: t('actionDelete'),
    danger: true,
  });
  if (!ok) return;
  const ids = ctx.state.all.filter((p) => p.workspace === w.id).map((p) => p.id);
  // Prompts keep existing; they just stop belonging to the workspace.
  const res = ids.length > 0 ? await bulkUpdate(ids, { kind: 'workspace', workspace: null }) : null;
  let removed: Workspace | undefined;
  const links = { blocks: [] as string[], workflows: [] as string[], siteRules: [] as string[] };
  await mutateExtras((x) => {
    removed = x.workspaces.find((y) => y.id === w.id);
    links.blocks = x.blocks.filter((b) => b.workspace === w.id).map((b) => b.id);
    links.workflows = x.workflows.filter((f) => f.workspace === w.id).map((f) => f.id);
    links.siteRules = x.siteRules.filter((r) => r.workspace === w.id).map((r) => r.host);
    x.workspaces = x.workspaces.filter((y) => y.id !== w.id);
    for (const b of x.blocks) if (b.workspace === w.id) delete b.workspace;
    for (const f of x.workflows) if (f.workspace === w.id) delete f.workspace;
    for (const r of x.siteRules) if (r.workspace === w.id) delete r.workspace;
    return { value: null };
  });
  const wasActive = ctx.state.active.workspaceId === w.id;
  if (wasActive) await setActiveContext({ workspaceId: null });
  await ctx.reload();
  ctx.render();
  void offerUndo(t('workspaceDeleted', w.name), {
    kind: 'workspace',
    workspace: removed ?? w,
    prompts: res ? { before: res.before, after: res.after } : null,
    links,
    wasActive,
  });
}
