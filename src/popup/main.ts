import './popup.css';
import '../shared/ui/controls.css';
import '../shared/ui/rows.css';
import { injectTokens } from '../shared/ui/tokens';
import { plusIcon, searchIcon } from '../shared/ui/icons';
import { button, clear, h } from './dom';
import { renderResults, type CardHandlers } from './PromptList';
import { armConfirmDismiss } from './promptRow';
import { renderEditor } from './PromptEditor';
import {
  createCategory,
  createPrompt,
  deletePrompt,
  duplicatePrompt,
  importData,
  readVault,
  setPinned,
  updatePrompt,
  updateSettings,
  type StorageWarning,
} from '../shared/storage';
import { downloadExport, readImportFile } from '../shared/dataTransfer';
import { pinnedFirst, searchPrompts, sortPrompts, type SortMode } from '../shared/search';
import { DEFAULT_SETTINGS } from '../shared/constants';
import type { Category, Prompt, Settings } from '../shared/types';

const root = document.getElementById('app');
if (!root) throw new Error('Prompt Vault: popup root #app not found');

/** A transient popup message for import outcomes / errors (distinct from storage warnings). */
interface Notice {
  kind: 'ok' | 'error';
  text: string;
}

interface State {
  prompts: Prompt[];
  categories: Category[];
  settings: Settings;
  query: string;
  sort: SortMode;
  categoryFilter: string; // 'all' | category id
  deletingId: string | null;
  view: { mode: 'list' } | { mode: 'edit'; prompt: Prompt | null };
  warning: StorageWarning | null;
  notice: Notice | null;
}

const state: State = {
  prompts: [],
  categories: [],
  settings: { ...DEFAULT_SETTINGS },
  query: '',
  sort: 'recent',
  categoryFilter: 'all',
  deletingId: null,
  view: { mode: 'list' },
  warning: null,
  notice: null,
};

let resultsHost: HTMLElement | null = null;
let searchDebounce: number | undefined;
// Cleanup for the Esc/outside-click dismiss listeners while a delete confirm is showing.
let disarmConfirm: (() => void) | null = null;

function clearConfirmArm(): void {
  disarmConfirm?.();
  disarmConfirm = null;
}

async function reload(): Promise<void> {
  const { data } = await readVault();
  state.prompts = data.prompts;
  state.categories = data.categories;
  state.settings = data.settings;
}

function setWarning(warning?: StorageWarning): void {
  if (warning) state.warning = warning;
}

function visiblePrompts(): Prompt[] {
  let list = state.prompts;
  if (state.categoryFilter !== 'all') {
    list = list.filter((p) => p.category === state.categoryFilter);
  }
  const ordered =
    state.query.trim() !== '' ? searchPrompts(list, state.query) : sortPrompts(list, state.sort);
  return pinnedFirst(ordered);
}

function emptyMessage(): string {
  if (state.query.trim() !== '') return 'Nothing matches that search yet.';
  if (state.prompts.length === 0) return 'No prompts yet. Create your first one.';
  return 'No prompts in this category.';
}

const cardHandlers: CardHandlers = {
  onEdit: (p) => {
    state.deletingId = null;
    state.view = { mode: 'edit', prompt: p };
    render();
  },
  onDuplicate: async (p) => {
    const { warning } = await duplicatePrompt(p.id);
    setWarning(warning);
    await reload();
    render();
  },
  onTogglePin: async (p) => {
    const { warning } = await setPinned(p.id, !p.pinned);
    setWarning(warning);
    await reload();
    render();
  },
  onDeleteRequest: (p) => {
    clearConfirmArm();
    state.deletingId = p.id;
    updateResults();
    disarmConfirm = armConfirmDismiss(() => cardHandlers.onDeleteCancel());
  },
  onDeleteCancel: () => {
    clearConfirmArm();
    state.deletingId = null;
    updateResults();
  },
  onDeleteConfirm: async (p) => {
    clearConfirmArm();
    const { warning } = await deletePrompt(p.id);
    setWarning(warning);
    state.deletingId = null;
    await reload();
    render();
  },
};

/** Re-renders only the results list (keeps the search box focused while typing). */
function updateResults(): void {
  if (!resultsHost) return;
  clear(resultsHost);
  resultsHost.append(
    renderResults(
      visiblePrompts(),
      state.categories,
      state.deletingId,
      cardHandlers,
      emptyMessage(),
    ),
  );
}

function optionEl(value: string, label: string, selected: string): HTMLOptionElement {
  const opt = h('option', { text: label, attrs: { value } });
  if (value === selected) opt.selected = true;
  return opt;
}

// --- Data actions (export / import), reusing the shared dataTransfer glue -------------

function doExport(): void {
  downloadExport({
    prompts: state.prompts,
    categories: state.categories,
    settings: state.settings,
  });
}

function doImport(file: File): void {
  void (async () => {
    const result = await readImportFile(file);
    if (!result.ok) {
      state.notice = {
        kind: 'error',
        text:
          result.kind === 'invalid-json'
            ? 'Import failed: that file is not valid JSON.'
            : `Import rejected: ${result.error}.`,
      };
      render();
      return;
    }
    const { imported, skipped, warning } = await importData({
      prompts: result.data.prompts,
      categories: result.data.categories,
    });
    setWarning(warning);
    await reload();
    if (!warning) {
      state.notice = {
        kind: 'ok',
        text: `Imported ${imported}; skipped ${skipped} duplicate(s).`,
      };
    }
    render();
  })();
}

async function dismissBackupHint(): Promise<void> {
  const { warning } = await updateSettings({ backupHintDismissed: true });
  setWarning(warning);
  await reload();
  render();
}

/** Quiet toolbar row: export / import + a link out to the full options page. */
function buildActions(): HTMLElement {
  const fileInput = h('input', {
    class: 'hidden',
    attrs: { type: 'file', accept: 'application/json,.json' },
  });
  fileInput.addEventListener('change', () => {
    const file = fileInput.files?.[0];
    if (file) doImport(file);
    fileInput.value = '';
  });

  // One-line, non-nagging backup hint: only when there is something to lose and it has not
  // been dismissed. Dismissal persists in normalized settings, so it never shows twice.
  const showHint = state.prompts.length > 0 && !state.settings.backupHintDismissed;
  const hint = showHint
    ? h(
        'div',
        { class: 'backup-hint' },
        h('span', {
          class: 'backup-hint-text',
          text: "Export a backup so you don't lose your prompts.",
        }),
        button('Dismiss', { class: 'btn tiny', onClick: () => void dismissBackupHint() }),
      )
    : null;

  const row = h(
    'div',
    { class: 'actions-row' },
    button('Export', { class: 'btn', onClick: doExport }),
    button('Import', { class: 'btn', onClick: () => fileInput.click() }),
    h('span', { class: 'actions-spacer' }),
    button('Options', {
      class: 'btn',
      onClick: () => {
        chrome.runtime.openOptionsPage?.();
        window.close();
      },
    }),
    fileInput,
  );

  return h('div', { class: 'popup-actions' }, ...(hint ? [hint] : []), row);
}

function buildListView(): HTMLElement {
  const search = h('input', {
    class: 'search',
    attrs: { type: 'search', placeholder: 'Search prompts…', value: state.query },
  });
  const searchWrap = h(
    'div',
    { class: 'search-wrap' },
    h('span', { class: 'search-icon', attrs: { 'aria-hidden': 'true' } }, searchIcon(document)),
    search,
  );
  search.addEventListener('input', () => {
    window.clearTimeout(searchDebounce);
    searchDebounce = window.setTimeout(() => {
      state.query = search.value;
      state.deletingId = null;
      updateResults();
    }, 120);
  });
  search.addEventListener('keydown', (e) => {
    // Esc clears the search when it has text; if already empty, let the event bubble so
    // the browser can close the popup.
    if (e.key === 'Escape' && search.value !== '') {
      e.preventDefault();
      e.stopPropagation();
      window.clearTimeout(searchDebounce);
      search.value = '';
      state.query = '';
      state.deletingId = null;
      updateResults();
    }
  });

  const sortSelect = h(
    'select',
    { class: 'control' },
    optionEl('recent', 'Recently used', state.sort),
    optionEl('most-used', 'Most used', state.sort),
    optionEl('alphabetical', 'A–Z', state.sort),
  );
  sortSelect.addEventListener('change', () => {
    state.sort = sortSelect.value as SortMode;
    updateResults();
  });

  const categorySelect = h(
    'select',
    { class: 'control' },
    optionEl('all', 'All categories', state.categoryFilter),
    ...state.categories.map((c) => optionEl(c.id, c.name, state.categoryFilter)),
  );
  categorySelect.addEventListener('change', () => {
    state.categoryFilter = categorySelect.value;
    state.deletingId = null;
    updateResults();
  });

  const header = h(
    'div',
    { class: 'header' },
    h(
      'div',
      { class: 'header-row' },
      h('h1', { class: 'app-title', text: 'Prompt Vault' }),
      h(
        'button',
        {
          class: 'btn primary',
          attrs: { type: 'button' },
          on: {
            click: () => {
              state.deletingId = null;
              state.view = { mode: 'edit', prompt: null };
              render();
            },
          },
        },
        plusIcon(document),
        h('span', { text: 'New prompt' }),
      ),
    ),
    searchWrap,
    h('div', { class: 'controls' }, sortSelect, categorySelect),
  );

  resultsHost = h('div', { class: 'results-host' });
  const view = h('div', { class: 'list-view' }, header, resultsHost, buildActions());
  updateResults();
  return view;
}

function buildEditorView(prompt: Prompt | null): HTMLElement {
  return renderEditor({
    prompt,
    categories: state.categories,
    onCancel: () => {
      state.view = { mode: 'list' };
      render();
    },
    onSave: async (data) => {
      let categoryId = data.category;
      if (data.newCategory) {
        const { category, warning } = await createCategory(data.newCategory);
        setWarning(warning);
        categoryId = category.id;
      }
      if (prompt) {
        const { warning } = await updatePrompt(prompt.id, {
          title: data.title,
          body: data.body,
          category: categoryId,
          tags: data.tags,
        });
        setWarning(warning);
      } else {
        const { warning } = await createPrompt({
          title: data.title,
          body: data.body,
          category: categoryId,
          tags: data.tags,
        });
        setWarning(warning);
      }
      state.view = { mode: 'list' };
      await reload();
      render();
    },
  });
}

function bannerClass(kind: StorageWarning['kind']): string {
  if (kind === 'quota-fallback') return 'banner warn';
  if (kind === 'data-lost') return 'banner danger';
  return 'banner info';
}

function renderBanner(warning: StorageWarning): HTMLElement {
  return h(
    'div',
    { class: bannerClass(warning.kind) },
    h('span', { class: 'banner-text', text: warning.message }),
    button('Dismiss', {
      class: 'btn tiny',
      onClick: () => {
        state.warning = null;
        render();
      },
    }),
  );
}

function renderNotice(notice: Notice): HTMLElement {
  return h(
    'div',
    { class: `banner ${notice.kind}` },
    h('span', { class: 'banner-text', text: notice.text }),
    button('Dismiss', {
      class: 'btn tiny',
      onClick: () => {
        state.notice = null;
        render();
      },
    }),
  );
}

function render(): void {
  clear(root!);
  resultsHost = null;
  if (state.warning) root!.append(renderBanner(state.warning));
  if (state.notice) root!.append(renderNotice(state.notice));
  root!.append(state.view.mode === 'list' ? buildListView() : buildEditorView(state.view.prompt));
}

async function init(): Promise<void> {
  injectTokens();
  const { warning } = await readVault();
  await reload();
  setWarning(warning);
  render();
}

void init();
