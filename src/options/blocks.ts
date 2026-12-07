import { blockDependents, inlineBlock, renameBlockRefs } from '../shared/compose';
import { BLOCK_KEY_RE, blockKeyFrom, EXTRAS_LIMITS, mutateExtras, newId } from '../shared/extras';
import { checkTemplateHealth } from '../shared/health';
import { plural, t } from '../shared/i18n';
import { profileValues } from '../shared/resolve';
import { isActive, updateBodies } from '../shared/storage';
import type { Block } from '../shared/types';
import { actionButton } from '../shared/ui/actions';
import { confirmDialog } from '../shared/ui/dialog';
import { button, field, h, section, selectEl, toggle } from '../shared/ui/dom';
import { healthText } from '../shared/ui/editor';
import { renderEmpty } from '../shared/ui/promptRow';
import { toast } from '../shared/ui/toast';
import type { OptionsContext } from './context';
import { offerUndo } from './undo';

// Reusable blocks: text inserted into prompts with {{block:key}}. Before an edit, the page shows
// what depends on the block; renaming offers to update references; deleting offers to turn the
// references into plain text. Nothing in a prompt changes without the user choosing it.

let editing: string | null = null; // block id, 'new', or null

/** Every block the action added, changed or removed, as it was and as it became (for Undo). */
function blockChanges(
  before: readonly Block[],
  after: readonly Block[],
): Array<{ id: string; before: Block | null; after: Block | null }> {
  const ids = new Set([...before.map((b) => b.id), ...after.map((b) => b.id)]);
  const out: Array<{ id: string; before: Block | null; after: Block | null }> = [];
  for (const id of ids) {
    const a = before.find((b) => b.id === id) ?? null;
    const b = after.find((x) => x.id === id) ?? null;
    if (JSON.stringify(a) !== JSON.stringify(b))
      out.push({ id, before: a && structuredClone(a), after: b && structuredClone(b) });
  }
  return out;
}

function bodies(ctx: OptionsContext): Array<{ id: string; body: string; title: string }> {
  return ctx.state.all.filter(isActive).map((p) => ({ id: p.id, body: p.body, title: p.title }));
}

function blockForm(ctx: OptionsContext, block: Block | null): HTMLElement {
  const { state } = ctx;
  const taken = new Set(state.extras.blocks.filter((b) => b.id !== block?.id).map((b) => b.key));
  const title = h('input', {
    class: 'input',
    attrs: { type: 'text', maxlength: String(EXTRAS_LIMITS.BLOCK_TITLE) },
  });
  title.value = block?.title ?? '';
  const key = h('input', {
    class: 'input',
    attrs: { type: 'text', maxlength: '48', spellcheck: 'false', autocomplete: 'off' },
  });
  key.value = block?.key ?? '';
  let keyTouched = !!block;
  key.addEventListener('input', () => {
    keyTouched = true;
    checkKey();
  });
  title.addEventListener('input', () => {
    if (!keyTouched) key.value = blockKeyFrom(title.value, taken);
    checkKey();
  });
  const keyMsg = h('div', { class: 'field-help', attrs: { 'aria-live': 'polite' } });
  const checkKey = (): boolean => {
    const v = key.value.trim();
    const bad = !BLOCK_KEY_RE.test(v)
      ? t('blockKeyInvalid')
      : taken.has(v)
        ? t('blockKeyTaken')
        : '';
    keyMsg.textContent = bad || t('blockKeyUse', `{{block:${v || 'key'}}}`);
    keyMsg.classList.toggle('inline-error', bad !== '');
    key.setAttribute('aria-invalid', String(bad !== ''));
    return bad === '';
  };
  checkKey();
  const body = h('textarea', {
    class: 'input',
    attrs: { rows: '8', maxlength: String(EXTRAS_LIMITS.BLOCK_BODY) },
  });
  body.value = block?.body ?? '';
  const ws = selectEl(
    [
      { value: '', label: t('workspaceNone') },
      ...state.extras.workspaces.map((w) => ({ value: w.id, label: w.name })),
    ],
    block?.workspace ?? '',
    undefined,
    'input',
  );
  let localOnly = block?.localOnly === true;
  const issues = h('ul', { class: 'health-list', attrs: { 'aria-live': 'polite' } });
  const variables = profileValues({ extras: state.extras, active: state.active });
  const renderIssues = (): void => {
    const others = state.extras.blocks.filter((b) => b.id !== block?.id);
    const self: Block = {
      id: block?.id ?? 'new',
      key: key.value.trim() || 'new',
      title: title.value,
      body: body.value,
      createdAt: 0,
      updatedAt: 0,
    };
    const list =
      body.value.trim() === ''
        ? []
        : checkTemplateHealth(body.value, { blocks: [...others, self], variables });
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
  body.addEventListener('input', renderIssues);
  renderIssues();

  const deps = block ? blockDependents(block.key, state.extras.blocks, bodies(ctx)) : null;
  const depNote =
    deps && (deps.prompts.length > 0 || deps.blocks.length > 0)
      ? h('div', {
          class: 'banner info',
          text: t('blockUsedBy', deps.prompts.length, deps.blocks.length),
        })
      : null;

  const save = actionButton(block ? t('actionSave') : t('blockCreate'), {
    class: 'btn primary',
    run: async () => {
      if (!checkKey()) {
        key.focus();
        return;
      }
      if (body.value.trim() === '') {
        toast(t('blockNeedBody'), { tone: 'error' });
        body.focus();
        return;
      }
      const nextKey = key.value.trim();
      const now = Date.now();
      const before = block ? { ...block } : null;
      // A renamed key: offer to update the prompts that use the old one.
      let rename = false;
      if (block && nextKey !== block.key && deps && deps.prompts.length + deps.blocks.length > 0) {
        rename = await confirmDialog({
          title: t('blockRenameTitle'),
          message: t(
            'blockRenameMessage',
            block.key,
            nextKey,
            deps.prompts.length + deps.blocks.length,
          ),
          confirmLabel: t('blockRenameConfirm'),
        });
      }
      const id = block?.id ?? newId();
      // Undo snapshots come from the write itself (not the page's copy, which may be older than
      // a change made in another tab), so Undo reverts exactly this save.
      let blocksBefore: Block[] = [];
      let blocksAfter: Block[] = [];
      const bodyChanges: Array<{ id: string; before: string; after: string }> = [];
      await mutateExtras((x) => {
        blocksBefore = structuredClone(x.blocks);
        const existing = x.blocks.find((b) => b.id === id);
        const next: Block = {
          id,
          key: nextKey,
          title: title.value.trim() || nextKey,
          body: body.value,
          createdAt: existing?.createdAt ?? now,
          updatedAt: now,
        };
        if (ws.value) next.workspace = ws.value;
        if (localOnly) next.localOnly = true;
        if (existing)
          Object.assign(existing, next, { workspace: next.workspace, localOnly: next.localOnly });
        else x.blocks.push(next);
        if (existing && !next.workspace) delete existing.workspace;
        if (existing && !next.localOnly) delete existing.localOnly;
        if (rename && block)
          for (const b of x.blocks)
            if (b.id !== id) b.body = renameBlockRefs(b.body, block.key, nextKey);
        blocksAfter = structuredClone(x.blocks);
        return { value: null };
      });
      if (rename && block) {
        const current = bodies(ctx);
        const updates = current
          .map((p) => ({ id: p.id, body: renameBlockRefs(p.body, block.key, nextKey) }))
          .filter((u, i) => u.body !== current[i]!.body);
        ctx.note((await updateBodies(updates)).warning);
        for (const u of updates)
          bodyChanges.push({
            id: u.id,
            before: current.find((p) => p.id === u.id)!.body,
            after: u.body,
          });
      }
      editing = null;
      await ctx.reload();
      ctx.render();
      if (before) {
        void offerUndo(t('blockSaved', next(title.value, nextKey)), {
          kind: 'blocks',
          blocks: blockChanges(blocksBefore, blocksAfter),
          bodies: bodyChanges,
        });
      } else toast(t('blockSaved', next(title.value, nextKey)), { tone: 'ok' });
    },
  });
  const cancel = button(t('actionCancel'), {
    class: 'btn',
    onClick: () => {
      editing = null;
      ctx.render();
    },
  });
  return h(
    'div',
    { class: 'block-form stack' },
    depNote,
    field(t('blockTitle'), title),
    field(t('blockKey'), key, keyMsg),
    field(t('blockBody'), body),
    issues,
    state.extras.workspaces.length > 0 ? field(t('editorWorkspace'), ws) : null,
    toggle(t('editorLocalOnly'), localOnly, (v) => (localOnly = v), { help: t('blockLocalHelp') }),
    h('div', { class: 'row gap' }, cancel, save),
  );
}

function next(title: string, key: string): string {
  return title.trim() || key;
}

async function removeBlock(ctx: OptionsContext, block: Block): Promise<void> {
  const deps = blockDependents(block.key, ctx.state.extras.blocks, bodies(ctx));
  const used = deps.prompts.length + deps.blocks.length;
  let inline = false;
  if (used > 0) {
    inline = await confirmDialog({
      title: t('blockDeleteUsedTitle'),
      message: t('blockDeleteUsedMessage', block.key, deps.prompts.length, deps.blocks.length),
      confirmLabel: t('blockConvertAndDelete'),
    });
    if (!inline) {
      const anyway = await confirmDialog({
        title: t('blockDeleteTitle'),
        message: t('blockDeleteLeaveRefs', block.key),
        confirmLabel: t('actionDelete'),
        danger: true,
      });
      if (!anyway) return;
    }
  } else {
    const ok = await confirmDialog({
      title: t('blockDeleteTitle'),
      message: t('blockDeleteMessage', block.title),
      confirmLabel: t('actionDelete'),
      danger: true,
    });
    if (!ok) return;
  }
  let beforeBlocks: Block[] = [];
  let afterBlocks: Block[] = [];
  const promptBefore = bodies(ctx);
  const bodyChanges: Array<{ id: string; before: string; after: string }> = [];
  if (inline) {
    const updates = promptBefore
      .map((p) => ({ id: p.id, body: inlineBlock(p.body, block.key, block.body) }))
      .filter((u, i) => u.body !== promptBefore[i]!.body);
    ctx.note((await updateBodies(updates)).warning);
    for (const u of updates)
      bodyChanges.push({
        id: u.id,
        before: promptBefore.find((p) => p.id === u.id)!.body,
        after: u.body,
      });
  }
  await mutateExtras((x) => {
    beforeBlocks = structuredClone(x.blocks);
    x.blocks = x.blocks.filter((b) => b.id !== block.id);
    if (inline) for (const b of x.blocks) b.body = inlineBlock(b.body, block.key, block.body);
    afterBlocks = structuredClone(x.blocks);
    return { value: null };
  });
  await ctx.reload();
  ctx.render();
  void offerUndo(t('blockDeleted', block.title), {
    kind: 'blocks',
    blocks: blockChanges(beforeBlocks, afterBlocks),
    bodies: bodyChanges,
  });
}

export function buildBlocks(ctx: OptionsContext): HTMLElement {
  const { state } = ctx;
  const list = state.extras.blocks;
  const all = bodies(ctx);
  const rows = list.map((b) => {
    if (editing === b.id) return h('li', { class: 'block-row editing' }, blockForm(ctx, b));
    const deps = blockDependents(b.key, list, all);
    const ws = b.workspace ? state.extras.workspaces.find((w) => w.id === b.workspace) : null;
    return h(
      'li',
      { class: 'block-row' },
      h(
        'div',
        { class: 'block-head' },
        h('strong', { text: b.title }),
        h('code', { class: 'token-code', text: `{{block:${b.key}}}` }),
        b.localOnly ? h('span', { class: 'badge', text: t('badgeDeviceOnly') }) : null,
        ws ? h('span', { class: 'badge', text: ws.name }) : null,
        h('span', { class: 'grow' }),
        h('span', { class: 'subtle nowrap', text: t('blockUsage', deps.prompts.length) }),
      ),
      h('div', { class: 'history-body', text: b.body.slice(0, 240) }),
      h(
        'div',
        { class: 'row gap' },
        button(t('actionCopy'), {
          class: 'btn tiny',
          onClick: () =>
            void navigator.clipboard.writeText(`{{block:${b.key}}}`).then(
              () => toast(t('blockRefCopied'), { tone: 'ok' }),
              () => toast(t('toastCopyFailed'), { tone: 'error' }),
            ),
        }),
        button(t('actionEdit'), {
          class: 'btn tiny',
          onClick: () => {
            editing = b.id;
            ctx.render();
          },
        }),
        actionButton(t('actionDelete'), {
          class: 'btn tiny danger-outline',
          run: () => removeBlock(ctx, b),
        }),
      ),
    );
  });
  const full = list.length >= EXTRAS_LIMITS.BLOCKS;
  return h(
    'div',
    { class: 'blocks' },
    h(
      'header',
      { class: 'page-head' },
      h('h1', { text: t('navBlocks') }),
      h('span', { class: 'grow' }),
      button(t('blockNew'), {
        class: 'btn',
        disabled: full || editing === 'new',
        onClick: () => {
          editing = 'new';
          ctx.render();
          document.querySelector<HTMLInputElement>('.block-form input')?.focus();
        },
      }),
    ),
    section(
      t('navBlocks'),
      t('blocksHelp'),
      editing === 'new' ? blockForm(ctx, null) : null,
      rows.length > 0
        ? h('ul', { class: 'block-list' }, ...rows)
        : editing === 'new'
          ? null
          : renderEmpty(t('blocksEmpty'), null, t('blocksEmptyHint')),
      full ? h('p', { class: 'subtle', text: t('limitReached', EXTRAS_LIMITS.BLOCKS) }) : null,
      h('p', { class: 'subtle', text: plural('blocksCount', list.length) }),
    ),
  );
}
