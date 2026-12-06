import '../shared/ui/app.css';
import '../shared/ui/controls.css';
import '../shared/ui/rows.css';
import './popup.css';
import { DEFAULT_SETTINGS, RATE_PROMPT_AFTER_INSERTS } from '../shared/constants';
import { applyDocumentLocale, formatNumber, plural, t } from '../shared/i18n';
import {
  clearEditorDraft,
  clearWhatsNew,
  readEditorDraft,
  readInsights,
  readWhatsNew,
  saveEditorDraft,
  type EditorDraft,
} from '../shared/localData';
import type { TabResponse } from '../shared/messages';
import { pinnedFirst, searchWithMatches, sortPrompts, type SortMode } from '../shared/search';
import {
  createCategory,
  createPrompt,
  deletePrompt,
  duplicatePrompt,
  getSyncStatus,
  isActive,
  readVault,
  restorePrompt,
  setPinned,
  updatePrompt,
  updateSettings,
  type StorageWarning,
} from '../shared/storage';
import type { Category, Prompt, Settings, SyncStatus } from '../shared/types';
import { copyPromptBody } from '../shared/clipboard';
import { button, clear, h, kbd, selectEl, slot, withSlots } from '../shared/ui/dom';
import { renderEditor, type EditorHandle, type EditorSaveData } from '../shared/ui/editor';
import { panelIcon, plusIcon, searchIcon, settingsIcon, slashMark } from '../shared/ui/icons';
import {
  enableRovingFocus,
  renderEmpty,
  renderPromptRow,
  type RowHandlers,
} from '../shared/ui/promptRow';
import { syncPill, warningText, warningTone } from '../shared/ui/status';
import { toast } from '../shared/ui/toast';
import { guarded } from '../shared/ui/actions';
import { applyAppearance, injectTokens } from '../shared/ui/tokens';
import { shortcutKey } from '../shared/shortcut';

// The toolbar popup AND the side panel (same app; the side panel sets data-surface on <body>).
// One read of the vault per render cycle; every write goes through the shared storage layer.

const root = document.getElementById('app');
if (!root) throw new Error('Prompt Vault: root #app not found');
const surface: 'popup' | 'sidepanel' =
  document.body.dataset.surface === 'sidepanel' ? 'sidepanel' : 'popup';

interface State {
  prompts: Prompt[];
  categories: Category[];
  settings: Settings;
  query: string;
  sort: SortMode;
  categoryFilter: string;
  view: { mode: 'list' } | { mode: 'edit'; prompt: Prompt | null; draft?: EditorDraft | null };
  warning: StorageWarning | null;
  sync: SyncStatus | null;
  whatsNew: string | null;
  pendingDraft: EditorDraft | null;
  insights: {
    thisWeek: { inserts: number; chars: number };
    total: { inserts: number; chars: number };
  } | null;
}

const state: State = {
  prompts: [],
  categories: [],
  settings: { ...DEFAULT_SETTINGS },
  query: '',
  sort: 'recent',
  categoryFilter: 'all',
  view: { mode: 'list' },
  warning: null,
  sync: null,
  whatsNew: null,
  pendingDraft: null,
  insights: null,
};

let resultsHost: HTMLElement | null = null;
let searchInput: HTMLInputElement | null = null;
let editor: EditorHandle | null = null;
let searchDebounce: number | undefined;

async function reload(): Promise<void> {
  const read = await readVault();
  state.prompts = read.data.prompts.filter(isActive);
  state.categories = read.data.categories;
  state.settings = read.data.settings;
  if (read.warning) state.warning = read.warning;
  applyAppearance(document.documentElement, state.settings.theme, state.settings.density);
  // A deleted category must not leave the list filtered to nothing.
  if (
    state.categoryFilter !== 'all' &&
    !state.categories.some((c) => c.id === state.categoryFilter)
  )
    state.categoryFilter = 'all';
}

function noteWarning(warning?: StorageWarning): void {
  if (!warning) return;
  state.warning = warning;
}

function categoryName(id: string): string {
  return state.categories.find((c) => c.id === id)?.name ?? t('categoryGeneral');
}

function visible(): Array<{ prompt: Prompt; titleMatches?: number[] }> {
  let list = state.prompts;
  if (state.categoryFilter !== 'all')
    list = list.filter((p) => p.category === state.categoryFilter);
  if (state.query.trim() !== '') {
    return pinnedFirst(
      searchWithMatches(list, state.query).map((hit) => ({
        prompt: hit.prompt,
        titleMatches: hit.titlePositions,
        pinned: hit.prompt.pinned,
      })),
    );
  }
  return pinnedFirst(sortPrompts(list, state.sort)).map((prompt) => ({ prompt }));
}

// --- Insert into the page ------------------------------------------------------------------

async function insertIntoPage(p: Prompt): Promise<void> {
  let response: TabResponse | undefined;
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (tab?.id !== undefined) {
      response = (await chrome.tabs.sendMessage(tab.id, { type: 'INSERT_PROMPT', id: p.id })) as
        TabResponse | undefined;
    }
  } catch {
    response = undefined; // restricted page (chrome://, Web Store, PDF viewer) or no script
  }
  if (response?.ok) {
    if (surface === 'popup') window.close();
    else toast(t('toastSentToPage'), { tone: 'ok' });
    return;
  }
  // Never a dead end: fall back to the clipboard.
  const { ok } = await copyPromptBody(p);
  const reason = response && !response.ok ? response.reason : 'no-field';
  const message =
    reason === 'blocked'
      ? t('toastBlockedCopied')
      : reason === 'failed'
        ? t('toastInsertFailedCopied')
        : t('toastNoFieldCopied');
  toast(ok ? message : t('toastCopyFailed'), { tone: ok ? 'info' : 'error' });
}

// --- Row actions ---------------------------------------------------------------------------

/**
 * Row actions finish asynchronously (and Undo runs seconds later). If the user has opened the
 * editor in the meantime, re-rendering would replace it and lose what they typed; the list is
 * rebuilt anyway when they return to it.
 */
function renderIfListing(): void {
  if (state.view.mode === 'list') render();
}

const rowHandlers: RowHandlers = {
  onOpen: (p) => void insertIntoPage(p),
  onEdit: (p) => openEditor(p),
  onDuplicate: async (p) => {
    const { warning } = await duplicatePrompt(p.id, (title) => t('duplicateTitle', title));
    noteWarning(warning);
    await reload();
    renderIfListing();
    toast(t('toastDuplicated'), { tone: 'ok' });
  },
  onTogglePin: async (p) => {
    const { warning } = await setPinned(p.id, !p.pinned);
    noteWarning(warning);
    await reload();
    updateResults();
  },
  onDelete: async (p) => {
    const { warning } = await deletePrompt(p.id);
    noteWarning(warning);
    await reload();
    renderIfListing();
    toast(t('toastMovedToTrash', p.title || t('untitled')), {
      action: {
        label: t('actionUndo'),
        run: guarded(async () => {
          await restorePrompt(p.id);
          await reload();
          renderIfListing();
        }),
      },
    });
  },
};

function updateResults(): void {
  if (!resultsHost) return;
  clear(resultsHost);
  const rows = visible();
  if (rows.length === 0) {
    if (state.prompts.length === 0) {
      resultsHost.append(
        renderEmpty(
          t('emptyLibraryTitle'),
          button(t('emptyLibraryAction'), {
            class: 'btn primary',
            onClick: () => openEditor(null),
          }),
          t('emptyLibraryHint', state.settings.triggerSequence),
        ),
      );
    } else {
      resultsHost.append(renderEmpty(state.query.trim() ? t('emptySearch') : t('emptyCategory')));
    }
    return;
  }
  const now = Date.now();
  const list = h('div', {
    class: 'results',
    attrs: { role: 'list', 'aria-label': t('listAriaLabel') },
  });
  rows.forEach(({ prompt, titleMatches }, i) => {
    const row = renderPromptRow(prompt, rowHandlers, {
      categoryName: categoryName(prompt.category),
      now,
      titleMatches,
      openLabel: t('rowOpenInsert'),
      trigger: state.settings.triggerSequence,
    });
    if (i === 0) row.tabIndex = 0;
    list.append(row);
  });
  enableRovingFocus(list, () => searchInput?.focus());
  resultsHost.append(list);
}

// --- Editor ---------------------------------------------------------------------------------

function openEditor(prompt: Prompt | null, draft: EditorDraft | null = null): void {
  state.view = { mode: 'edit', prompt, draft };
  render();
}

async function saveFromEditor(prompt: Prompt | null, data: EditorSaveData): Promise<void> {
  let category = data.category;
  if (data.newCategory) {
    const res = await createCategory(data.newCategory);
    noteWarning(res.warning);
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
  const res = prompt ? await updatePrompt(prompt.id, fields) : await createPrompt(fields);
  noteWarning(res.warning);
  await clearEditorDraft();
  state.pendingDraft = null;
  state.view = { mode: 'list' };
  await reload();
  render();
  toast(prompt ? t('toastSaved') : t('toastCreated'), { tone: 'ok' });
}

function buildEditorView(
  prompt: Prompt | null,
  draft: EditorDraft | null | undefined,
): HTMLElement {
  const taken = new Set(
    state.prompts
      .filter((p) => p.id !== prompt?.id && p.shortcut)
      .map((p) => shortcutKey(p.shortcut!)),
  );
  editor = renderEditor({
    prompt,
    trigger: state.settings.triggerSequence,
    initial: draft
      ? {
          title: draft.title,
          body: draft.body,
          category: draft.category,
          tags: draft.tags,
          shortcut: draft.shortcut,
          localOnly: draft.localOnly,
        }
      : undefined,
    categories: state.categories,
    takenShortcuts: taken,
    compact: true,
    onCancel: () => {
      void clearEditorDraft();
      state.pendingDraft = null;
      state.view = { mode: 'list' };
      render();
    },
    onSave: (data) => saveFromEditor(prompt, data),
    // Popups close on any outside click; autosave so nothing typed is ever lost.
    onDraft: (data) =>
      void saveEditorDraft({
        promptId: prompt?.id ?? null,
        title: data.title,
        body: data.body,
        tags: data.tags,
        category: data.category,
        shortcut: data.shortcut ?? '',
        localOnly: data.localOnly,
        savedAt: Date.now(),
      }),
  });
  return h('div', { class: 'editor-view' }, editor.element);
}

// --- Header, cards, list -------------------------------------------------------------------------

function header(): HTMLElement {
  const actions = h('div', { class: 'header-actions' });
  if (state.sync) {
    actions.append(
      syncPill(state.sync, () => {
        void chrome.runtime.openOptionsPage();
        if (surface === 'popup') window.close();
      }),
    );
  }
  if (surface === 'popup' && chrome.sidePanel?.open) {
    // sidePanel.open must run inside the click's user gesture; awaiting another call first can
    // lose it. Look the window up ahead of time so the click opens the panel synchronously.
    let windowId: number | undefined;
    void chrome.windows.getCurrent().then(
      (w) => (windowId = w.id),
      () => undefined,
    );
    const panelBtn = button(panelIcon(document), {
      class: 'btn ghost icon',
      title: t('actionOpenSidePanelTitle'),
      onClick: guarded(async () => {
        const id = windowId ?? (await chrome.windows.getCurrent()).id;
        if (id !== undefined) await chrome.sidePanel.open({ windowId: id });
        window.close();
      }),
    });
    panelBtn.setAttribute('aria-label', t('actionOpenSidePanel'));
    actions.append(panelBtn);
  }
  const newBtn = button(plusIcon(document), {
    class: 'btn primary new-btn',
    title: t('actionNewPrompt'),
    onClick: () => openEditor(null),
  });
  newBtn.append(h('span', { class: 'new-label', text: t('actionNewPrompt') }));
  actions.append(newBtn);
  return h(
    'div',
    { class: 'header-row' },
    h(
      'div',
      { class: 'brand' },
      h('span', { class: 'brand-mark', attrs: { 'aria-hidden': 'true' } }, slashMark(document)),
      h('h1', { class: 'app-title', text: t('extName') }),
    ),
    actions,
  );
}

function cards(): HTMLElement[] {
  const out: HTMLElement[] = [];
  if (state.pendingDraft) {
    const draft = state.pendingDraft;
    out.push(
      h(
        'div',
        { class: 'card-note' },
        h('span', { class: 'banner-text', text: t('draftResume', draft.title || t('untitled')) }),
        button(t('actionResume'), {
          class: 'btn tiny primary',
          onClick: () =>
            openEditor(state.prompts.find((p) => p.id === draft.promptId) ?? null, draft),
        }),
        button(t('actionDiscard'), {
          class: 'btn tiny',
          onClick: () =>
            void clearEditorDraft().then(() => {
              state.pendingDraft = null;
              render();
            }),
        }),
      ),
    );
  }
  if (state.whatsNew) {
    out.push(
      h(
        'div',
        { class: 'card-note' },
        h('span', { class: 'banner-text', text: t('whatsNewCard', state.whatsNew) }),
        button(t('actionSeeWhatsNew'), {
          class: 'btn tiny',
          onClick: () => {
            void chrome.tabs.create({ url: chrome.runtime.getURL('src/options/index.html#about') });
            void dismissWhatsNew();
          },
        }),
        button(t('actionDismiss'), {
          class: 'btn tiny ghost',
          onClick: () => void dismissWhatsNew(),
        }),
      ),
    );
  }
  if (
    state.insights &&
    state.insights.total.inserts >= RATE_PROMPT_AFTER_INSERTS &&
    !state.settings.ratePromptDismissed
  ) {
    out.push(
      h(
        'div',
        { class: 'card-note' },
        h('span', { class: 'banner-text', text: t('rateCard') }),
        button(t('actionRate'), {
          class: 'btn tiny primary',
          onClick: () => {
            void chrome.tabs.create({
              url: `https://chromewebstore.google.com/detail/${chrome.runtime.id}/reviews`,
            });
            void updateSettings({ ratePromptDismissed: true }).catch(() => undefined);
          },
        }),
        button(t('actionNotNow'), {
          class: 'btn tiny ghost',
          onClick: guarded(async () => {
            await updateSettings({ ratePromptDismissed: true });
            await reload();
            render();
          }),
        }),
      ),
    );
  } else if (state.prompts.length >= 5 && !state.settings.backupHintDismissed) {
    out.push(
      h(
        'div',
        { class: 'card-note quiet' },
        h('span', { class: 'banner-text', text: t('backupHint') }),
        button(t('actionBackUp'), {
          class: 'btn tiny',
          onClick: () => {
            void chrome.tabs.create({ url: chrome.runtime.getURL('src/options/index.html#data') });
          },
        }),
        button(t('actionDismiss'), {
          class: 'btn tiny ghost',
          onClick: guarded(async () => {
            await updateSettings({ backupHintDismissed: true });
            await reload();
            render();
          }),
        }),
      ),
    );
  }
  return out;
}

async function dismissWhatsNew(): Promise<void> {
  state.whatsNew = null;
  await clearWhatsNew();
  await chrome.action.setBadgeText({ text: '' });
  render();
}

function buildListView(): HTMLElement {
  const search = h('input', {
    class: 'input search',
    attrs: {
      type: 'search',
      placeholder: t('searchPlaceholder'),
      'aria-label': t('searchPlaceholder'),
      autocomplete: 'off',
      spellcheck: 'false',
    },
  });
  search.value = state.query;
  searchInput = search;
  search.addEventListener('input', () => {
    window.clearTimeout(searchDebounce);
    searchDebounce = window.setTimeout(() => {
      state.query = search.value;
      updateResults();
    }, 90);
  });
  search.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown') {
      const first = resultsHost?.querySelector<HTMLElement>('.card');
      if (first) {
        e.preventDefault();
        first.focus();
      }
    } else if (e.key === 'Enter') {
      const first = visible()[0];
      if (first) {
        e.preventDefault();
        void insertIntoPage(first.prompt);
      }
    } else if (e.key === 'Escape' && search.value !== '') {
      // Clear first; an empty Escape bubbles so the browser can close the popup.
      e.preventDefault();
      e.stopPropagation();
      search.value = '';
      state.query = '';
      updateResults();
    }
  });
  const searchWrap = h(
    'div',
    { class: 'search-wrap' },
    h('span', { class: 'search-icon', attrs: { 'aria-hidden': 'true' } }, searchIcon(document)),
    search,
  );

  const sortSelect = selectEl(
    [
      { value: 'recent', label: t('sortRecent') },
      { value: 'most-used', label: t('sortMostUsed') },
      { value: 'alphabetical', label: t('sortAlpha') },
      { value: 'created', label: t('sortCreated') },
    ],
    state.sort,
    (v) => {
      state.sort = v as SortMode;
      updateResults();
    },
  );
  sortSelect.setAttribute('aria-label', t('sortLabel'));
  const categorySelect = selectEl(
    [
      { value: 'all', label: t('categoryAll') },
      ...state.categories.map((c) => ({ value: c.id, label: c.name })),
    ],
    state.categoryFilter,
    (v) => {
      state.categoryFilter = v;
      updateResults();
    },
  );
  categorySelect.setAttribute('aria-label', t('categoryLabel'));

  resultsHost = h('div', { class: 'results-host' });
  updateResults();

  const insights =
    state.insights && state.insights.thisWeek.inserts > 0
      ? h('div', {
          class: 'insights',
          text: t(
            'insightsLine',
            plural('insightsInserts', state.insights.thisWeek.inserts),
            formatNumber(state.insights.thisWeek.chars),
          ),
        })
      : null;

  const hint = h('span', { class: 'footer-hint', attrs: { id: 'pv-shortcut-hint' } });
  const optionsBtn = button(settingsIcon(document), {
    class: 'btn ghost tiny',
    onClick: () => {
      void chrome.runtime.openOptionsPage();
      if (surface === 'popup') window.close();
    },
  });
  optionsBtn.append(h('span', { text: t('actionOptions') }));
  const footer = h('div', { class: 'popup-footer' }, hint, optionsBtn);
  const trigger = state.settings.triggerSequence;
  hint.append(withSlots(t('triggerHint', slot(0)), [kbd(trigger)]));
  void chrome.commands?.getAll?.().then((commands) => {
    const key = commands.find((c) => c.name === 'open-browse')?.shortcut;
    if (!key) return;
    hint.replaceChildren(withSlots(t('shortcutHint', slot(0), slot(1)), [kbd(key), kbd(trigger)]));
  });

  return h(
    'div',
    { class: 'list-view' },
    h(
      'div',
      { class: 'header' },
      header(),
      ...cards(),
      searchWrap,
      h('div', { class: 'controls' }, sortSelect, categorySelect),
      insights,
    ),
    resultsHost,
    footer,
  );
}

function renderBanner(warning: StorageWarning): HTMLElement {
  return h(
    'div',
    { class: `banner ${warningTone(warning)}`, attrs: { role: 'status' } },
    h('span', { class: 'banner-text', text: warningText(warning) }),
    button(t('actionDismiss'), {
      class: 'btn tiny',
      onClick: () => {
        state.warning = null;
        render();
      },
    }),
  );
}

function render(): void {
  const focusedSearch = document.activeElement === searchInput;
  clear(root!);
  resultsHost = null;
  searchInput = null;
  editor = null;
  if (state.warning) root!.append(renderBanner(state.warning));
  if (state.view.mode === 'list') {
    root!.append(buildListView());
    if (focusedSearch || document.activeElement === document.body) {
      (searchInput as HTMLInputElement | null)?.focus();
    }
  } else {
    root!.append(buildEditorView(state.view.prompt, state.view.draft));
    (editor as EditorHandle | null)?.focus();
  }
}

// Keep the side panel (and a lingering popup) live when the library changes elsewhere.
let refreshTimer: number | undefined;
chrome.storage.onChanged.addListener((changes) => {
  if (
    !Object.keys(changes).some(
      (k) => k === 'pv:meta' || k.startsWith('pv:chunk') || k === 'pv:local' || k === 'pv:stats',
    )
  )
    return;
  window.clearTimeout(refreshTimer);
  refreshTimer = window.setTimeout(() => {
    void reload().then(() => {
      if (state.view.mode === 'list') updateResults();
    });
  }, 150);
});

document.addEventListener('keydown', (e) => {
  if (state.view.mode !== 'list') return;
  const target = e.target as HTMLElement;
  const typing =
    target instanceof HTMLInputElement ||
    target instanceof HTMLTextAreaElement ||
    target instanceof HTMLSelectElement;
  if (typing || e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.key === '/') {
    e.preventDefault();
    searchInput?.focus();
  } else if (e.key === 'n') {
    e.preventDefault();
    openEditor(null);
  }
});

async function init(): Promise<void> {
  injectTokens();
  applyDocumentLocale();
  document.title = t('extName');
  await reload();
  const [sync, whatsNew, draft, insights] = await Promise.all([
    getSyncStatus().catch(() => null),
    readWhatsNew().catch(() => null),
    readEditorDraft().catch(() => null),
    readInsights().catch(() => null),
  ]);
  state.sync = sync;
  state.whatsNew = whatsNew;
  state.pendingDraft = draft && (draft.title.trim() || draft.body.trim()) ? draft : null;
  state.insights = insights;
  render();
}

void init();
