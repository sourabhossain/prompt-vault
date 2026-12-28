import { categoryDisplayName } from '../shared/categoryName';
import { TRASH_RETENTION_DAYS } from '../shared/constants';
import { formatNumber, isBangla, plural, t } from '../shared/i18n';
import { encodeShareCode } from '../shared/importExport';
import {
  pushRecentSearch,
  readHistory,
  readLastOpened,
  readRecentSearches,
  writeLastOpened,
} from '../shared/localData';
import {
  applySavedSearch,
  SMART_COLLECTIONS,
  smartCollection,
  type SmartCollection,
} from '../shared/collections';
import { mutateExtras, newId } from '../shared/extras';
import { libraryHealth } from '../shared/health';
import { profileValues } from '../shared/resolve';
import { editorSupport } from '../shared/ui/editorSupport';
import { resolvePrompt } from '../shared/resolve';
import { offerUndo } from './undo';
import { exportSelection } from './exportFormats';
import { formatRelativeTime } from '../shared/relativeTime';
import { pinnedFirst, searchWithMatches, sortPrompts, type SortMode } from '../shared/search';
import {
  bulkUpdate,
  clearDraft,
  createCategory,
  type BulkOp,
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
import { chevronDownIcon, closeIcon, plusIcon, searchIcon } from '../shared/ui/icons';
import {
  appendRows,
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
  const category = ctx.state.categories.find((c) => c.id === id);
  return category ? categoryDisplayName(category) : t('categoryGeneral');
}

function brokenIds(ctx: OptionsContext): Set<string> {
  const { state } = ctx;
  const map = libraryHealth({
    blocks: state.extras.blocks,
    variables: profileValues({ extras: state.extras, active: state.active }),
    prompts: state.all,
    categories: state.categories,
    workspaces: state.extras.workspaces,
  });
  return new Set(
    [...map.entries()]
      .filter(([, issues]) => issues.some((i) => i.severity === 'error'))
      .map(([id]) => id),
  );
}

function filtered(ctx: OptionsContext): Array<{ prompt: Prompt; titleMatches?: number[] }> {
  const { state } = ctx;
  let list = state.all.filter((p) => (state.view === 'trash' ? isRestorable(p) : isActive(p)));
  if (state.view === 'pinned') list = list.filter((p) => p.pinned);
  if (state.view === 'unused') list = list.filter((p) => p.usageCount === 0);
  if (state.categoryFilter !== 'all')
    list = list.filter((p) => p.category === state.categoryFilter);
  if (state.tagFilter) list = list.filter((p) => p.tags.includes(state.tagFilter!));
  if (state.workspaceFilter === 'none') list = list.filter((p) => !p.workspace);
  else if (state.workspaceFilter !== 'all')
    list = list.filter((p) => p.workspace === state.workspaceFilter);
  let ordered = false;
  if (state.view !== 'trash' && state.collection !== 'all') {
    if (state.collection.startsWith('saved:')) {
      const saved = state.extras.savedSearches.find((x) => `saved:${x.id}` === state.collection);
      if (saved) list = applySavedSearch(saved, list);
    } else if ((SMART_COLLECTIONS as string[]).includes(state.collection)) {
      const id = state.collection as SmartCollection;
      list = smartCollection(id, list, id === 'broken' ? { broken: brokenIds(ctx) } : {});
      // Recent, frequent, edited and captured have their own natural order.
      ordered = ['recent', 'frequent', 'edited', 'captured'].includes(id);
    }
  }
  if (state.query.trim() !== '') {
    const cats = new Map(state.categories.map((c) => [c.id, c.name]));
    const wss = new Map(state.extras.workspaces.map((w) => [w.id, w.name]));
    return pinnedFirst(
      searchWithMatches(list, state.query, {
        categoryName: (id) => cats.get(id),
        workspaceName: (id) => wss.get(id),
      }).map((hit) => ({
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
  if (ordered) return list.map((prompt) => ({ prompt }));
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

// The prompt open in the library editor is remembered for this browser session, so coming back
// to the library (from another view, or by reopening the page) shows it again instead of an
// empty pane. Only the Library view reads and writes it; Pinned, Never used and Trash do not.
let lastOpened: string | null = null;

export async function loadLastOpened(): Promise<void> {
  lastOpened = await readLastOpened();
}

function rememberOpen(id: string | null): void {
  if (id === lastOpened) return;
  lastOpened = id;
  void writeLastOpened(id);
}

/** With nothing open, reopen the remembered prompt if it is still in the library's list. */
export function reopenLastOpened(ctx: OptionsContext): void {
  const { state } = ctx;
  const id = lastOpened;
  if (state.view !== 'library' || state.selectedId || state.creating || !id) return;
  if (!filtered(ctx).some((r) => r.prompt.id === id)) return;
  state.selectedId = id;
  if (history?.id === id) return;
  // Its saved versions arrive a moment later; a click elsewhere or typing in the meantime wins.
  void readHistory(id).then((versions) => {
    if (state.selectedId !== id || state.editorDirty()) return;
    history = { id, versions };
    ctx.render();
  });
}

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
      void offerUndo(t('toastMovedToTrash', p.title || t('untitled')), {
        kind: 'restore-prompt',
        id: p.id,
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
    class: 'chips tag-filter',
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
  let recentTimer: number | undefined;
  const results = h('div', { class: 'results-host' });
  const bulkHost = h('div', { class: 'bulk-host' });
  const fill = (): void => {
    results.replaceChildren(listBody(ctx, fill));
    bulkHost.replaceChildren(bulkBar(ctx, fill) ?? '');
  };
  // Recent searches (device-local; follow the usage-history switch in Settings > Privacy).
  // The datalist goes in the returned tree below: it must be in the document for the search
  // box's `list` attribute to find it.
  let recentList: HTMLElement | null = null;
  if (state.settings.historyEnabled) {
    const listId = 'pv-recent-searches';
    const datalist = h('datalist', { attrs: { id: listId } });
    search.setAttribute('list', listId);
    void readRecentSearches().then((recent) =>
      datalist.replaceChildren(...recent.map((q) => h('option', { attrs: { value: q } }))),
    );
    recentList = datalist;
  }
  search.addEventListener('input', () => {
    window.clearTimeout(timer);
    window.clearTimeout(recentTimer);
    timer = window.setTimeout(() => {
      state.query = search.value;
      fill();
    }, 90);
    if (state.settings.historyEnabled)
      recentTimer = window.setTimeout(() => void pushRecentSearch(search.value), 1500);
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

  // Top row: sort, Filter and Select. Category, collection, workspace and tag live in the
  // Filter panel; each filter that is on shows as a chip above the list, one click to remove.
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

  const on = activeFilters(ctx);
  const panel = filterPanel(ctx);
  const toggle = button(t('filterButton'), {
    class: 'btn tiny filter-toggle',
    onClick: () => setOpen(!filterOpen),
  });
  toggle.id = FILTER_TOGGLE_ID;
  toggle.setAttribute('aria-controls', panel.id);
  if (on.length > 0) {
    toggle.append(
      h('span', {
        class: 'filter-count',
        text: formatNumber(on.length),
        attrs: { 'aria-hidden': 'true' },
      }),
    );
    toggle.setAttribute('aria-label', plural('filterButtonOn', on.length));
  }
  const setOpen = (open: boolean): void => {
    filterOpen = open;
    panel.hidden = !open;
    toggle.setAttribute('aria-expanded', String(open));
  };
  setOpen(filterOpen);
  // Escape closes the panel and hands focus back to the button, unless it only closes an open
  // menu inside the panel.
  const closeOnEscape = (e: KeyboardEvent): void => {
    if (e.key !== 'Escape' || !filterOpen || e.isComposing || fromOpenMenu(e.target)) return;
    e.preventDefault();
    e.stopPropagation();
    setOpen(false);
    toggle.focus();
  };
  panel.addEventListener('keydown', closeOnEscape);
  toggle.addEventListener('keydown', closeOnEscape);

  const selectToggle = button(state.selecting ? t('bulkDone') : t('bulkSelect'), {
    class: 'btn tiny',
    onClick: () => {
      state.selecting = !state.selecting;
      state.selection.clear();
      ctx.render();
    },
  });
  selectToggle.setAttribute('aria-pressed', String(state.selecting));
  controls.append(toggle, selectToggle);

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
        recentList,
      ),
      controls,
      panel,
      filterChips(ctx, on),
      bulkHost,
    ),
    results,
  );
}

const FILTER_TOGGLE_ID = 'pv-filter-toggle';
const BULK_MORE_ID = 'pv-bulk-more';
/** Whether the bulk bar shows its less common actions; kept while the bar is rebuilt. */
let bulkMoreOpen = false;
/** The Filter panel stays open across re-renders until the user closes it. */
let filterOpen = false;

/** The key came from inside an open dropdown list (customizable select). */
function fromOpenMenu(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;
  // Options only take focus while the list is open.
  if (target.closest('option')) return true;
  const select = target.closest('select');
  if (!select) return false;
  try {
    return select.matches(':open');
  } catch {
    return false; // Chrome without :open: the native list never sends keys to the page
  }
}

interface ActiveFilter {
  text: string;
  clear: () => void;
}

/** The filters that narrow the list in this view, as chips label them. */
function activeFilters(ctx: OptionsContext): ActiveFilter[] {
  const { state } = ctx;
  const out: ActiveFilter[] = [];
  const chip = (label: string, value: string, clear: () => void): void => {
    out.push({ text: t('filterChipText', label, value), clear });
  };
  if (state.categoryFilter !== 'all')
    chip(t('categoryLabel'), categoryName(ctx, state.categoryFilter), () => {
      state.categoryFilter = 'all';
    });
  if (state.view !== 'trash' && state.collection !== 'all') {
    const saved = state.collection.startsWith('saved:')
      ? state.extras.savedSearches.find((x) => `saved:${x.id}` === state.collection)
      : undefined;
    const value = saved
      ? t('collectionSaved', saved.name)
      : collectionLabel(state.collection as SmartCollection);
    chip(t('collectionLabel'), value, () => {
      state.collection = 'all';
    });
  }
  if (state.workspaceFilter !== 'all') {
    const ws = state.workspaceFilter;
    const value =
      ws === 'none'
        ? t('workspaceNone')
        : (state.extras.workspaces.find((w) => w.id === ws)?.name ?? ws);
    chip(t('workspaceFilterLabel'), value, () => {
      state.workspaceFilter = 'all';
    });
  }
  if (state.tagFilter)
    chip(t('editorTags'), `#${state.tagFilter}`, () => {
      state.tagFilter = null;
    });
  return out;
}

/** One labelled menu in the Filter panel. */
function filterField(label: string, id: string, control: HTMLElement): HTMLElement {
  control.id = id;
  return h(
    'div',
    { class: 'filter-field' },
    h('label', { class: 'filter-label', text: label, attrs: { for: id } }),
    control,
  );
}

function filterPanel(ctx: OptionsContext): HTMLElement {
  const { state } = ctx;
  const fields = h('div', { class: 'filter-fields' });
  const category = selectEl(
    [
      { value: 'all', label: t('categoryAll') },
      ...state.categories.map((c) => ({ value: c.id, label: categoryDisplayName(c) })),
    ],
    state.categoryFilter,
    (v) => {
      state.categoryFilter = v;
      ctx.render();
    },
  );
  fields.append(filterField(t('categoryLabel'), 'pv-filter-category', category));

  if (state.view !== 'trash') {
    const col = selectEl(
      [
        { value: 'all', label: t('collectionAll') },
        ...SMART_COLLECTIONS.map((id) => ({ value: id, label: collectionLabel(id) })),
        ...state.extras.savedSearches.map((x) => ({
          value: `saved:${x.id}`,
          label: t('collectionSaved', x.name),
        })),
      ],
      state.collection,
      (v) => {
        state.collection = v;
        ctx.render();
      },
    );
    fields.append(filterField(t('collectionLabel'), 'pv-filter-collection', col));
  }

  if (state.extras.workspaces.length > 0) {
    const ws = selectEl(
      [
        { value: 'all', label: t('workspaceAll') },
        { value: 'none', label: t('workspaceNone') },
        ...state.extras.workspaces.map((w) => ({ value: w.id, label: w.name })),
      ],
      state.workspaceFilter,
      (v) => {
        state.workspaceFilter = v;
        ctx.render();
      },
    );
    fields.append(filterField(t('workspaceFilterLabel'), 'pv-filter-workspace', ws));
  }

  const tags = state.view === 'trash' ? null : tagChips(ctx);
  if (tags) {
    fields.append(
      h(
        'div',
        { class: 'filter-field wide' },
        h('span', {
          class: 'filter-label',
          text: t('editorTags'),
          attrs: { 'aria-hidden': 'true' },
        }),
        tags,
      ),
    );
  }

  return h(
    'div',
    {
      class: 'filter-panel',
      attrs: { id: 'pv-filter-panel', role: 'group', 'aria-label': t('filterPanelLabel') },
    },
    fields,
    savedSearchAction(ctx),
  );
}

/** Save the current filters as a search, or delete the saved search being shown. */
function savedSearchAction(ctx: OptionsContext): HTMLElement | null {
  const { state } = ctx;
  if (state.view === 'trash') return null;
  if (state.collection.startsWith('saved:')) {
    return h(
      'div',
      { class: 'filter-actions' },
      actionButton(t('savedSearchDelete'), {
        class: 'btn tiny',
        run: async () => {
          const id = state.collection.slice(6);
          let removed: (typeof state.extras.savedSearches)[number] | undefined;
          await mutateExtras((x) => {
            removed = x.savedSearches.find((s) => s.id === id);
            x.savedSearches = x.savedSearches.filter((s) => s.id !== id);
            return { value: null };
          });
          state.collection = 'all';
          await ctx.reload();
          ctx.render();
          if (removed) {
            const back = removed;
            void offerUndo(t('savedSearchDeleted', back.name), {
              kind: 'saved-search',
              search: back,
            });
          }
        },
      }),
    );
  }
  if (
    state.query.trim() === '' &&
    state.categoryFilter === 'all' &&
    !state.tagFilter &&
    state.workspaceFilter === 'all'
  )
    return null;
  return h(
    'div',
    { class: 'filter-actions' },
    actionButton(t('savedSearchSave'), {
      class: 'btn tiny',
      run: async () => {
        const name = (state.query.trim() || state.tagFilter || t('savedSearchDefault')).slice(
          0,
          60,
        );
        const id = newId();
        await mutateExtras((x) => {
          x.savedSearches.push({
            id,
            name,
            query: state.query.trim(),
            ...(state.categoryFilter !== 'all' ? { category: state.categoryFilter } : {}),
            ...(state.tagFilter ? { tag: state.tagFilter } : {}),
            ...(state.workspaceFilter !== 'all' && state.workspaceFilter !== 'none'
              ? { workspace: state.workspaceFilter }
              : {}),
            createdAt: Date.now(),
          });
          return { value: null };
        });
        state.collection = `saved:${id}`;
        state.query = '';
        state.categoryFilter = 'all';
        state.tagFilter = null;
        state.workspaceFilter = 'all';
        await ctx.reload();
        ctx.render();
        toast(t('savedSearchSaved', name), { tone: 'ok' });
      },
    }),
  );
}

/** A chip per filter that is on, each removable in one click, then "Clear all". */
function filterChips(ctx: OptionsContext, on: ActiveFilter[]): HTMLElement | null {
  if (on.length === 0) return null;
  const toggle = (): HTMLElement | null => document.getElementById(FILTER_TOGGLE_ID);
  const chips = on.map((f, i) => {
    const chip = h(
      'button',
      {
        class: 'chip filter-chip',
        attrs: { type: 'button', 'aria-label': t('filterRemove', f.text) },
      },
      h('span', { text: f.text }),
      closeIcon(document),
    );
    chip.addEventListener('click', () => {
      f.clear();
      ctx.render();
      // The chip is gone: focus the one that took its place, or the Filter button.
      const left = [...document.querySelectorAll<HTMLElement>('.filter-chip')];
      (left[Math.min(i, left.length - 1)] ?? toggle())?.focus();
    });
    return chip;
  });
  const clearAll = button(t('filterClearAll'), {
    class: 'btn tiny ghost',
    onClick: () => {
      for (const f of on) f.clear();
      ctx.render();
      toggle()?.focus();
    },
  });
  return h(
    'div',
    { class: 'filter-chips', attrs: { role: 'group', 'aria-label': t('filterActiveLabel') } },
    ...chips,
    clearAll,
  );
}

function collectionLabel(id: SmartCollection): string {
  const keys = {
    recent: 'colRecent',
    frequent: 'colFrequent',
    edited: 'colEdited',
    untagged: 'colUntagged',
    'no-shortcut': 'colNoShortcut',
    'device-only': 'colDeviceOnly',
    dynamic: 'colDynamic',
    broken: 'colBroken',
    captured: 'colCaptured',
  } as const;
  return t(keys[id]);
}

/** The bulk-action bar: counts, the actions, and Undo for every change it makes. */
function bulkBar(ctx: OptionsContext, refill: () => void): HTMLElement | null {
  const { state } = ctx;
  if (!state.selecting) return null;
  const visible = filtered(ctx).map((r) => r.prompt.id);
  // Act only on selected prompts the list still shows: once a filter or search hides one,
  // Delete, Move or Add tag must not change it unseen. The selection itself is kept, so the
  // prompt is selected again when the filter is cleared.
  const ids = visible.filter((id) => state.selection.has(id));
  const chosen = new Set(ids);
  const n = ids.length;
  const all = visible.length > 0 && visible.every((id) => state.selection.has(id));
  const toggleAll = button(all ? t('bulkSelectNone') : t('bulkSelectAll', visible.length), {
    class: 'btn tiny',
    onClick: () => {
      if (all) state.selection.clear();
      else for (const id of visible) state.selection.add(id);
      refill();
    },
  });

  async function run(
    op: BulkOp,
    label: string,
    confirm?: { title: string; message: string; danger?: boolean },
  ): Promise<void> {
    if (n === 0) return;
    if (confirm) {
      const ok = await confirmDialog({ ...confirm, confirmLabel: label, danger: confirm.danger });
      if (!ok) return;
    }
    const res = await bulkUpdate(ids, op);
    ctx.note(res.warning);
    // Selected prompts a filter hides were not part of this and stay selected.
    for (const id of ids) state.selection.delete(id);
    await ctx.reload();
    ctx.render();
    const message =
      res.skipped > 0
        ? t('bulkResultPartial', res.changed, res.skipped)
        : plural('bulkResult', res.changed);
    if (res.changed === 0) {
      toast(message, { tone: 'info' });
      return;
    }
    // One toast at a time: a separate "shortcuts dropped" toast would be replaced by the Undo
    // toast at once, so the notice rides in the Undo toast's message.
    const dropped = res.shortcutsDropped?.length
      ? `${isBangla() ? '।' : '.'} ${t('bulkShortcutsDropped', res.shortcutsDropped.join(', '))}`
      : '';
    void offerUndo(message + dropped, { kind: 'prompts', before: res.before, after: res.after });
  }

  const count = h('span', {
    class: 'bulk-count',
    attrs: { role: 'status' },
    text: plural('bulkCount', n),
  });
  if (state.view === 'trash') {
    return h(
      'div',
      { class: 'bulk-bar', attrs: { role: 'toolbar', 'aria-label': t('bulkToolbar') } },
      h(
        'div',
        { class: 'bulk-row' },
        count,
        toggleAll,
        button(t('actionRestore'), {
          class: 'btn tiny',
          disabled: n === 0,
          onClick: guarded(() => run({ kind: 'restore' }, t('actionRestore'))),
        }),
      ),
    );
  }
  const moveCat = selectEl(
    [
      { value: '', label: t('bulkMoveCategory') },
      ...state.categories.map((c) => ({ value: c.id, label: categoryDisplayName(c) })),
    ],
    '',
    (v) => {
      if (v) void run({ kind: 'category', category: v }, t('bulkMoveCategory'));
    },
  );
  moveCat.setAttribute('aria-label', t('bulkMoveCategory'));
  moveCat.disabled = n === 0;
  let moveWs: HTMLSelectElement | null = null;
  if (state.extras.workspaces.length > 0) {
    moveWs = selectEl(
      [
        { value: '', label: t('bulkMoveWorkspace') },
        { value: '__none__', label: t('workspaceNone') },
        ...state.extras.workspaces.map((w) => ({ value: w.id, label: w.name })),
      ],
      '',
      (v) => {
        if (v)
          void run(
            { kind: 'workspace', workspace: v === '__none__' ? null : v },
            t('bulkMoveWorkspace'),
          );
      },
    );
    moveWs.setAttribute('aria-label', t('bulkMoveWorkspace'));
    moveWs.disabled = n === 0;
  }
  const tagInput = h('input', {
    class: 'input tiny-input',
    attrs: {
      type: 'text',
      maxlength: '50',
      placeholder: t('bulkTagPlaceholder'),
      'aria-label': t('bulkTagPlaceholder'),
    },
  });
  // Tags are shown as "#tag", so people type the "#" too: Add and Remove read the box the same
  // way, without it.
  const typedTag = (): string => tagInput.value.trim().replace(/^#+/, '').trim();
  const tiny = (label: string, onClick: () => void, disabled = n === 0): HTMLButtonElement =>
    button(label, { class: 'btn tiny', disabled, onClick });
  const syncOff = n === 0 || state.policy.disableSync === true;

  // The less common actions wait behind "More actions", so the bar stays two rows high and the
  // list keeps its room. The choice is kept while the bar is rebuilt (each selection change).
  const more = h(
    'div',
    { class: 'bulk-row bulk-more', attrs: { id: BULK_MORE_ID } },
    h(
      'div',
      { class: 'bulk-group' },
      tagInput,
      tiny(
        t('bulkAddTag'),
        guarded(async () => {
          const tag = typedTag();
          if (tag) await run({ kind: 'add-tag', tag }, t('bulkAddTag'));
        }),
      ),
      tiny(
        t('bulkRemoveTag'),
        guarded(async () => {
          const tag = typedTag();
          if (tag) await run({ kind: 'remove-tag', tag }, t('bulkRemoveTag'));
        }),
      ),
    ),
    h(
      'div',
      { class: 'bulk-group' },
      tiny(
        t('actionUnpin'),
        guarded(() => run({ kind: 'pin', pinned: false }, t('actionUnpin'))),
      ),
      moveWs,
      tiny(
        t('bulkDeviceOnly'),
        guarded(() => run({ kind: 'device-only', localOnly: true }, t('bulkDeviceOnly'))),
        syncOff,
      ),
      tiny(
        t('bulkSyncAgain'),
        guarded(() =>
          run({ kind: 'device-only', localOnly: false }, t('bulkSyncAgain'), {
            title: t('bulkSyncAgainTitle'),
            message: plural('bulkSyncAgainMessage', n),
          }),
        ),
        syncOff,
      ),
    ),
  );
  more.hidden = !bulkMoreOpen;
  // A chevron marks it as something that opens; it turns when the extra actions are showing.
  const moreToggle = button(h('span', { text: t('bulkMore') }), {
    class: 'btn tiny ghost bulk-more-toggle',
    onClick: () => {
      bulkMoreOpen = !bulkMoreOpen;
      more.hidden = !bulkMoreOpen;
      moreToggle.setAttribute('aria-expanded', String(bulkMoreOpen));
    },
  });
  moreToggle.append(chevronDownIcon(document));
  moreToggle.setAttribute('aria-controls', BULK_MORE_ID);
  moreToggle.setAttribute('aria-expanded', String(bulkMoreOpen));

  return h(
    'div',
    { class: 'bulk-bar', attrs: { role: 'toolbar', 'aria-label': t('bulkToolbar') } },
    h(
      'div',
      { class: 'bulk-row' },
      count,
      toggleAll,
      // Delete sits apart, at the end of the first row, away from the everyday actions.
      button(t('actionDelete'), {
        class: 'btn tiny danger-outline bulk-delete',
        disabled: n === 0,
        onClick: guarded(() =>
          run({ kind: 'trash' }, t('actionDelete'), {
            title: t('bulkTrashTitle'),
            message: plural('bulkTrashMessage', n),
            danger: true,
          }),
        ),
      }),
    ),
    h(
      'div',
      { class: 'bulk-row' },
      tiny(
        t('actionPin'),
        guarded(() => run({ kind: 'pin', pinned: true }, t('actionPin'))),
      ),
      moveCat,
      tiny(t('bulkExport'), () =>
        exportSelection(
          ctx,
          state.all.filter((p) => chosen.has(p.id)),
        ),
      ),
      moreToggle,
    ),
    more,
  );
}

function listBody(ctx: OptionsContext, refill: () => void = () => ctx.render()): HTMLElement {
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
  const withCheckbox = (row: HTMLElement, p: Prompt): void => {
    if (!state.selecting) return;
    const box = h('input', {
      class: 'bulk-check',
      attrs: { type: 'checkbox', 'aria-label': t('bulkSelectOne', p.title || t('untitled')) },
    });
    box.checked = state.selection.has(p.id);
    box.addEventListener('click', (e) => e.stopPropagation());
    box.addEventListener('keydown', (e) => e.stopPropagation());
    box.addEventListener('change', () => {
      if (box.checked) state.selection.add(p.id);
      else state.selection.delete(p.id);
      refill();
    });
    row.classList.add('selectable');
    row.prepend(box);
  };
  if (state.view === 'trash') {
    appendRows(list, rows, ({ prompt }) => {
      const row = trashRow(ctx, prompt, now);
      withCheckbox(row, prompt);
      return row;
    });
    return list;
  }
  const handlers = rowHandlers(ctx);
  const env = { extras: state.extras, active: state.active };
  // The open prompt's row is built right away, so it is marked and focusable from the start.
  const selectedAt = rows.findIndex((r) => r.prompt.id === state.selectedId);
  appendRows(
    list,
    rows,
    ({ prompt, titleMatches }, i) => {
      const row = renderPromptRow(prompt, handlers, {
        categoryName: categoryName(ctx, prompt.category),
        now,
        titleMatches,
        selected: state.selectedId === prompt.id,
        openLabel: t('rowOpenEdit'),
        hideEdit: true,
        trigger: ctx.state.settings.triggerSequence,
        resolve: (p) => resolvePrompt(p, env),
      });
      if (i === 0 || state.selectedId === prompt.id) row.tabIndex = 0;
      withCheckbox(row, prompt);
      return row;
    },
    selectedAt + 1,
  );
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
    workspace: data.workspace ?? '',
  };
  const updated = prompt ? await updatePrompt(prompt.id, fields) : null;
  const savedAsNew = prompt !== null && updated?.prompt === null;
  if (prompt && updated?.prompt) {
    ctx.note(updated.warning);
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
  toast(savedAsNew ? t('toastSavedAsNew') : prompt ? t('toastSaved') : t('toastCreated'), {
    tone: 'ok',
  });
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
  if (state.view === 'library') rememberOpen(prompt?.id ?? null);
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
  const support = editorSupport({
    prompts: state.all,
    categories: state.categories,
    env: { extras: state.extras, active: state.active },
    selfId: prompt?.id ?? null,
  });
  const handle = renderEditor({
    prompt,
    trigger: ctx.state.settings.triggerSequence,
    workspaces: support.workspaces,
    health: support.health,
    compose: support.compose,
    insertables: support.insertables,
    duplicates: {
      find: support.findDuplicates,
      open: (id) => {
        const target = state.all.find((x) => x.id === id) ?? null;
        void select(ctx, target);
      },
      replace: prompt
        ? undefined
        : async (id, d) => {
            const existing = state.all.find((x) => x.id === id);
            const ok = await confirmDialog({
              title: t('dupReplaceTitle'),
              message: t('dupReplaceMessage', existing?.title || t('untitled')),
              confirmLabel: t('dupReplace'),
            });
            if (!ok) return;
            const res = await updatePrompt(id, { body: d.body });
            ctx.note(res.warning);
            if (!res.prompt) {
              toast(t('toastReplaceGone'), { tone: 'error' });
              return;
            }
            state.creating = false;
            state.initial = null;
            state.editorDirty = () => false;
            state.selectedId = id;
            history = { id, versions: await readHistory(id) };
            await ctx.reload();
            ctx.render();
            toast(t('toastSaved'), { tone: 'ok' });
          },
    },
    initial: prompt
      ? undefined
      : {
          ...(state.initial ?? {}),
          workspace: state.initial?.workspace ?? state.active.workspaceId ?? undefined,
        },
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
