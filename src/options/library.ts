import { TRASH_RETENTION_DAYS } from '../shared/constants';
import { plural, t } from '../shared/i18n';
import { encodeShareCode } from '../shared/importExport';
import { readHistory } from '../shared/localData';
import { formatRelativeTime } from '../shared/relativeTime';
import { pinnedFirst, searchWithMatches, sortPrompts, type SortMode } from '../shared/search';
import {
  clearDraft,
  createCategory,
  createPrompt,
  deletePrompt,
  duplicatePrompt,
  emptyTrash,
  isActive,
  isRestorable,
  purgePrompt,
  readDraft,
  restorePrompt,
  setPinned,
  updatePrompt,
} from '../shared/storage';
import type { Prompt, PromptVersion } from '../shared/types';
import { confirmDialog } from '../shared/ui/dialog';
import { button, h, selectEl } from '../shared/ui/dom';
import { actionButton, guarded } from '../shared/ui/actions';
import { renderEditor, type EditorSaveData } from '../shared/ui/editor';
import { plusIcon, searchIcon } from '../shared/ui/icons';
import {
  enableRovingFocus,
  renderEmpty,
  renderPromptRow,
  type RowHandlers,
} from '../shared/ui/promptRow';
import { toast } from '../shared/ui/toast';
import type { OptionsContext } from './context';
import { shortcutKey } from '../shared/shortcut';

// Library: a two-pane workspace (list on the left, editor on the right). The same module
// renders the Pinned / Unused filters and the Trash.

let history: { id: string; versions: PromptVersion[] } | null = null;

/** Pick up a captured selection (context menu, browse "save selection", "Create '<query>'"). */
export async function consumePendingDraft(ctx: OptionsContext): Promise<void> {
  const draft = await readDraft();
  if (!draft || (draft.title.trim() === '' && draft.body.trim() === '')) return;
  const { state } = ctx;
  if (state.editorDirty()) {
    // Never clobber unsaved work: offer the captured text instead.
    state.draftNotice = draft;
    return;
  }
  await clearDraft();
  state.view = 'library';
  if (location.hash !== '#library') history_replace('#library');
  state.selectedId = null;
  state.creating = true;
  state.initial = { title: draft.title, body: draft.body, truncated: draft.truncated };
}

function history_replace(hash: string): void {
  window.history.replaceState(null, '', hash);
}

function categoryName(ctx: OptionsContext, id: string): string {
  return ctx.state.categories.find((c) => c.id === id)?.name ?? t('categoryGeneral');
}

function filtered(ctx: OptionsContext): Array<{ prompt: Prompt; titleMatches?: number[] }> {
  const { state } = ctx;
  let list = state.all.filter((p) => (state.view === 'trash' ? isRestorable(p) : isActive(p)));
  if (state.view === 'pinned') list = list.filter((p) => p.pinned);
  if (state.view === 'unused') list = list.filter((p) => p.usageCount === 0);
  if (state.categoryFilter !== 'all')
    list = list.filter((p) => p.category === state.categoryFilter);
  if (state.tagFilter) list = list.filter((p) => p.tags.includes(state.tagFilter!));
  if (state.query.trim() !== '') {
    return pinnedFirst(
      searchWithMatches(list, state.query).map((hit) => ({
        prompt: hit.prompt,
        titleMatches: hit.titlePositions,
        pinned: hit.prompt.pinned,
      })),
    );
  }
  if (state.view === 'trash') {
    return [...list]
      .sort((a, b) => (b.deletedAt ?? 0) - (a.deletedAt ?? 0))
      .map((prompt) => ({ prompt }));
  }
  return pinnedFirst(sortPrompts(list, state.sort)).map((prompt) => ({ prompt }));
}

async function guardDirty(ctx: OptionsContext): Promise<boolean> {
  if (!ctx.state.editorDirty()) return true;
  return confirmDialog({
    title: t('discardTitle'),
    message: t('discardMessage'),
    confirmLabel: t('actionDiscard'),
    danger: true,
  });
}

let selectSeq = 0;

async function select(ctx: OptionsContext, p: Prompt | null): Promise<void> {
  if (!(await guardDirty(ctx))) return;
  // Two quick clicks: only the latest selection may land, never an older one's late history.
  const seq = ++selectSeq;
  const versions = p ? await readHistory(p.id) : null;
  if (seq !== selectSeq) return;
  const { state } = ctx;
  state.selectedId = p?.id ?? null;
  state.creating = p === null;
  state.initial = null;
  state.editorDirty = () => false;
  history = p && versions ? { id: p.id, versions } : null;
  ctx.render();
  document.querySelector<HTMLElement>('.editor input, .editor textarea')?.focus();
}

function rowHandlers(ctx: OptionsContext): RowHandlers {
  return {
    onOpen: (p) => void select(ctx, p),
    onEdit: (p) => void select(ctx, p),
    onDuplicate: async (p) => {
      const { prompt, warning } = await duplicatePrompt(p.id, (title) =>
        t('duplicateTitle', title),
      );
      ctx.note(warning);
      await ctx.reload();
      if (prompt && !ctx.state.editorDirty()) {
        ctx.state.selectedId = prompt.id;
        ctx.state.creating = false;
      }
      ctx.render();
      toast(t('toastDuplicated'), { tone: 'ok' });
    },
    onTogglePin: async (p) => {
      const { warning } = await setPinned(p.id, !p.pinned);
      ctx.note(warning);
      await ctx.reload();
      ctx.render();
    },
    onDelete: async (p) => {
      const { warning } = await deletePrompt(p.id);
      ctx.note(warning);
      if (ctx.state.selectedId === p.id) {
        ctx.state.selectedId = null;
        ctx.state.editorDirty = () => false;
      }
      await ctx.reload();
      ctx.render();
      toast(t('toastMovedToTrash', p.title || t('untitled')), {
        action: {
          label: t('actionUndo'),
          run: guarded(async () => {
            await restorePrompt(p.id);
            await ctx.reload();
            ctx.render();
          }),
        },
      });
    },
  };
}

function tagChips(ctx: OptionsContext): HTMLElement | null {
  const counts = new Map<string, number>();
  for (const p of ctx.state.all) {
    if (!isActive(p)) continue;
    for (const tag of p.tags) counts.set(tag, (counts.get(tag) ?? 0) + 1);
  }
  if (counts.size === 0) return null;
  const top = [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, 10);
  // The active tag always has a chip, even outside the top 10, so it can be switched off.
  const active = ctx.state.tagFilter;
  if (active && counts.has(active) && !top.some(([tag]) => tag === active))
    top.push([active, counts.get(active) ?? 0]);
  const wrap = h('div', {
    class: 'chips',
    attrs: { role: 'group', 'aria-label': t('tagsFilterLabel') },
  });
  for (const [tag] of top) {
    const on = ctx.state.tagFilter === tag;
    const chip = h('button', {
      class: 'chip',
      text: `#${tag}`,
      attrs: { type: 'button', 'aria-pressed': String(on) },
    });
    chip.addEventListener('click', () => {
      ctx.state.tagFilter = on ? null : tag;
      ctx.render();
    });
    wrap.append(chip);
  }
  return wrap;
}

function listPane(ctx: OptionsContext): HTMLElement {
  const { state } = ctx;
  const search = h('input', {
    class: 'input search',
    attrs: {
      type: 'search',
      placeholder: t('searchPlaceholder'),
      'aria-label': t('searchPlaceholder'),
      autocomplete: 'off',
    },
  });
  search.value = state.query;
  let timer: number | undefined;
  const results = h('div', { class: 'results-host' });
  const fill = (): void => {
    results.replaceChildren(listBody(ctx));
  };
  search.addEventListener('input', () => {
    window.clearTimeout(timer);
    timer = window.setTimeout(() => {
      state.query = search.value;
      fill();
    }, 90);
  });
  search.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown') {
      const first = results.querySelector<HTMLElement>('.card');
      if (first) {
        e.preventDefault();
        first.focus();
      }
    }
  });

  const controls = h('div', { class: 'controls' });
  if (state.view !== 'trash') {
    const sort = selectEl(
      [
        { value: 'recent', label: t('sortRecent') },
        { value: 'most-used', label: t('sortMostUsed') },
        { value: 'alphabetical', label: t('sortAlpha') },
        { value: 'created', label: t('sortCreated') },
      ],
      state.sort,
      (v) => {
        state.sort = v as SortMode;
        fill();
      },
    );
    sort.setAttribute('aria-label', t('sortLabel'));
    controls.append(sort);
  }
  const category = selectEl(
    [
      { value: 'all', label: t('categoryAll') },
      ...state.categories.map((c) => ({ value: c.id, label: c.name })),
    ],
    state.categoryFilter,
    (v) => {
      state.categoryFilter = v;
      fill();
    },
  );
  category.setAttribute('aria-label', t('categoryLabel'));
  controls.append(category);

  fill();
  return h(
    'section',
    { class: 'list-pane', attrs: { 'aria-label': t('listAriaLabel') } },
    h(
      'div',
      { class: 'list-head' },
      h(
        'div',
        { class: 'search-wrap' },
        h('span', { class: 'search-icon', attrs: { 'aria-hidden': 'true' } }, searchIcon(document)),
        search,
      ),
      controls,
      state.view === 'trash' ? null : tagChips(ctx),
    ),
    results,
  );
}

function listBody(ctx: OptionsContext): HTMLElement {
  const { state } = ctx;
  const rows = filtered(ctx);
  if (rows.length === 0) {
    if (state.view === 'trash')
      return renderEmpty(t('trashEmpty'), null, t('trashRetention', TRASH_RETENTION_DAYS));
    if (state.all.filter(isActive).length === 0) {
      return renderEmpty(
        t('emptyLibraryTitle'),
        button(t('emptyLibraryAction'), {
          class: 'btn primary',
          onClick: () => void select(ctx, null),
        }),
        t('emptyLibraryHint', state.settings.triggerSequence),
      );
    }
    return renderEmpty(state.query.trim() ? t('emptySearch') : t('emptyFilter'));
  }
  const list = h('div', { class: 'results', attrs: { role: 'list' } });
  const now = Date.now();
  if (state.view === 'trash') {
    for (const { prompt } of rows) list.append(trashRow(ctx, prompt, now));
    return list;
  }
  const handlers = rowHandlers(ctx);
  rows.forEach(({ prompt, titleMatches }, i) => {
    const row = renderPromptRow(prompt, handlers, {
      categoryName: categoryName(ctx, prompt.category),
      now,
      titleMatches,
      selected: state.selectedId === prompt.id,
      openLabel: t('rowOpenEdit'),
      hideEdit: true,
      trigger: ctx.state.settings.triggerSequence,
    });
    if (i === 0 || state.selectedId === prompt.id) row.tabIndex = 0;
    list.append(row);
  });
  enableRovingFocus(list);
  return list;
}

function trashRow(ctx: OptionsContext, p: Prompt, now: number): HTMLElement {
  return h(
    'div',
    { class: 'card trash-row', attrs: { role: 'listitem' } },
    h(
      'div',
      { class: 'row-head' },
      h(
        'div',
        { class: 'row-title-wrap' },
        h('div', { class: 'card-title', text: p.title || t('untitled') }),
      ),
      h('span', { class: 'row-spacer' }),
      actionButton(t('actionRestore'), {
        class: 'btn tiny',
        run: async () => {
          const res = await restorePrompt(p.id);
          ctx.note(res.warning);
          await ctx.reload();
          ctx.render();
          if (res.shortcutDropped) toast(t('toastRestoredShortcutDropped', res.shortcutDropped));
          else toast(t('toastRestored'), { tone: 'ok' });
        },
      }),
      actionButton(t('actionDeleteForever'), {
        class: 'btn tiny danger-outline',
        run: async () => {
          const ok = await confirmDialog({
            title: t('purgeTitle'),
            message: t('purgeMessage', p.title || t('untitled')),
            confirmLabel: t('actionDeleteForever'),
            danger: true,
          });
          if (!ok) return;
          ctx.note((await purgePrompt(p.id)).warning);
          await ctx.reload();
          ctx.render();
        },
      }),
    ),
    h('div', {
      class: 'row-meta',
      text: t('trashDeletedAgo', formatRelativeTime(p.deletedAt ?? now, now)),
    }),
  );
}

async function save(
  ctx: OptionsContext,
  prompt: Prompt | null,
  data: EditorSaveData,
): Promise<void> {
  let category = data.category;
  if (data.newCategory) {
    const res = await createCategory(data.newCategory);
    ctx.note(res.warning);
    category = res.category.id;
  }
  const fields = {
    title: data.title || t('untitled'),
    body: data.body,
    category,
    tags: data.tags,
    shortcut: data.shortcut ?? '',
    localOnly: data.localOnly,
  };
  if (prompt) {
    const res = await updatePrompt(prompt.id, fields);
    ctx.note(res.warning);
    history = { id: prompt.id, versions: await readHistory(prompt.id) };
  } else {
    const res = await createPrompt(fields);
    ctx.note(res.warning);
    ctx.state.selectedId = res.prompt.id;
    history = { id: res.prompt.id, versions: [] };
  }
  ctx.state.creating = false;
  ctx.state.initial = null;
  ctx.state.editorDirty = () => false;
  await ctx.reload();
  ctx.render();
  toast(prompt ? t('toastSaved') : t('toastCreated'), { tone: 'ok' });
}

/**
 * The open editor, kept across re-renders while it has unsaved changes. Any re-render (a pin,
 * an Undo, a change from another tab) rebuilds the page; reusing the same editor DOM keeps the
 * user's typing, caret and undo stack instead of resetting them.
 */
let liveEditor: { key: string; pane: HTMLElement; dirty: () => boolean } | null = null;

function editorPane(ctx: OptionsContext): HTMLElement {
  const { state } = ctx;
  const prompt = state.selectedId
    ? (state.all.find((p) => p.id === state.selectedId && isActive(p)) ?? null)
    : null;
  const key = prompt ? prompt.id : state.creating ? 'new' : '';
  if (key !== '' && liveEditor?.key === key && liveEditor.dirty()) return liveEditor.pane;
  liveEditor = null;
  const pane = buildEditorPane(ctx, prompt);
  // Save, cancel and switching prompts replace state.editorDirty; from then on this editor
  // no longer counts as holding unsaved work, so the next render builds a fresh one.
  const own = state.editorDirty;
  if (key !== '') liveEditor = { key, pane, dirty: () => state.editorDirty === own && own() };
  return pane;
}

function buildEditorPane(ctx: OptionsContext, prompt: Prompt | null): HTMLElement {
  const { state } = ctx;
  if (!prompt && !state.creating) {
    return h(
      'section',
      { class: 'editor-pane placeholder' },
      renderEmpty(
        t('selectPrompt'),
        button(t('actionNewPrompt'), {
          class: 'btn primary',
          onClick: () => void select(ctx, null),
        }),
        t('selectPromptHint'),
      ),
    );
  }
  const taken = new Set(
    state.all
      .filter((p) => isActive(p) && p.id !== prompt?.id && p.shortcut)
      .map((p) => shortcutKey(p.shortcut!)),
  );
  const handle = renderEditor({
    prompt,
    trigger: ctx.state.settings.triggerSequence,
    initial: prompt ? undefined : (state.initial ?? undefined),
    categories: state.categories,
    takenShortcuts: taken,
    history: prompt && history?.id === prompt.id ? history.versions : undefined,
    notice: !prompt && state.initial?.truncated ? t('draftTruncated') : null,
    onSave: (data) => save(ctx, prompt, data),
    onCancel: () =>
      void (async () => {
        if (!(await guardDirty(ctx))) return;
        state.selectedId = null;
        state.creating = false;
        state.initial = null;
        state.editorDirty = () => false;
        ctx.render();
      })(),
  });
  state.editorDirty = () => handle.isDirty() || (!prompt && !!state.initial);

  const tools = prompt
    ? h(
        'div',
        { class: 'pane-tools' },
        h('span', {
          class: 'subtle',
          text: t(
            'editorMeta',
            prompt.usageCount > 0 ? plural('metaUsed', prompt.usageCount) : t('metaNeverUsed'),
            formatRelativeTime(prompt.updatedAt, Date.now()),
          ),
        }),
        h('span', { class: 'grow' }),
        button(t('actionCopyShareCode'), {
          class: 'btn tiny',
          title: t('shareCodeHelp'),
          onClick: () =>
            void navigator.clipboard.writeText(encodeShareCode([prompt])).then(
              () => toast(t('toastShareCopied'), { tone: 'ok' }),
              () => toast(t('toastCopyFailed'), { tone: 'error' }),
            ),
        }),
        button(t('actionDelete'), {
          class: 'btn tiny danger-outline',
          onClick: () => void rowHandlers(ctx).onDelete(prompt),
        }),
      )
    : null;

  return h(
    'section',
    { class: 'editor-pane', attrs: { 'aria-label': t('editorRegion') } },
    tools,
    handle.element,
  );
}

export function buildLibrary(ctx: OptionsContext): HTMLElement {
  const { state } = ctx;
  const titles: Record<string, string> = {
    library: t('navLibrary'),
    pinned: t('navPinned'),
    unused: t('navUnused'),
    trash: t('navTrash'),
  };
  const headerActions = h('div', { class: 'row gap' });
  if (state.view === 'trash') {
    const trashed = state.all.filter((p) => isRestorable(p)).length;
    if (trashed > 0) {
      headerActions.append(
        actionButton(t('actionEmptyTrash'), {
          class: 'btn danger-outline',
          run: async () => {
            const ok = await confirmDialog({
              title: t('emptyTrashTitle'),
              message: plural('emptyTrashMessage', trashed),
              confirmLabel: t('actionEmptyTrash'),
              danger: true,
            });
            if (!ok) return;
            ctx.note((await emptyTrash()).warning);
            await ctx.reload();
            ctx.render();
          },
        }),
      );
    }
  } else {
    // Secondary here: the editor's Save (or the empty pane's New prompt) is the primary.
    const newBtn = button(plusIcon(document), {
      class: 'btn',
      onClick: () => void select(ctx, null),
    });
    newBtn.append(h('span', { text: t('actionNewPrompt') }));
    headerActions.append(newBtn);
  }

  const draftBanner = state.draftNotice
    ? h(
        'div',
        { class: 'banner info' },
        h('span', { class: 'banner-text', text: t('draftWaiting') }),
        actionButton(t('actionOpen'), {
          class: 'btn tiny',
          run: async () => {
            if (!(await guardDirty(ctx))) return;
            const draft = state.draftNotice;
            if (!draft) return;
            state.draftNotice = null;
            await clearDraft();
            state.selectedId = null;
            state.creating = true;
            state.initial = { title: draft.title, body: draft.body, truncated: draft.truncated };
            state.editorDirty = () => false;
            ctx.render();
          },
        }),
      )
    : null;

  return h(
    'div',
    { class: 'library' },
    h(
      'header',
      { class: 'page-head' },
      h('h1', { text: titles[state.view] ?? t('navLibrary') }),
      state.view === 'trash'
        ? h('span', { class: 'subtle', text: t('trashRetention', TRASH_RETENTION_DAYS) })
        : null,
      h('span', { class: 'grow' }),
      headerActions,
    ),
    draftBanner,
    h(
      'div',
      { class: state.view === 'trash' ? 'panes single' : 'panes' },
      listPane(ctx),
      state.view === 'trash' ? null : editorPane(ctx),
    ),
  );
}
