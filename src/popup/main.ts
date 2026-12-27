import '../shared/ui/app.css';
import '../shared/ui/controls.css';
import '../shared/ui/rows.css';
import './popup.css';
import { openCaptureWindow } from '../background/captureWindow';
import { categoryDisplayName } from '../shared/categoryName';
import { DEFAULT_SETTINGS, RATE_PROMPT_AFTER_INSERTS, STORAGE_KEYS } from '../shared/constants';
import { cleanSiteRule, mutateExtras } from '../shared/extras';
import { loadResolveEnv, resolvePrompt, siteRuleFor, type ResolveEnv } from '../shared/resolve';
import { normalizeHostname } from '../shared/settingsRules';
import { readRuns } from '../shared/workflowRuns';
import { confirmDialog } from '../shared/ui/dialog';
import { editorSupport } from '../shared/ui/editorSupport';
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
  readManagedPolicy,
  readVault,
  restorePrompt,
  setPinned,
  updatePrompt,
  updateSettings,
  type StorageWarning,
} from '../shared/storage';
import type { Category, Prompt, Settings, SyncStatus, WorkflowRun } from '../shared/types';
import { copyPromptBody, hasFillIns, type CopyResult } from '../shared/clipboard';
import { button, clear, h, kbd, selectEl, slot, withSlots } from '../shared/ui/dom';
import { renderEditor, type EditorHandle, type EditorSaveData } from '../shared/ui/editor';
import {
  captureIcon,
  panelIcon,
  plusIcon,
  replayIcon,
  searchIcon,
  settingsIcon,
  slashMark,
} from '../shared/ui/icons';
import {
  appendRows,
  enableRovingFocus,
  renderEmpty,
  renderPromptRow,
  type RowHandlers,
} from '../shared/ui/promptRow';
import { syncPill, warningText, warningTone } from '../shared/ui/status';
import { toast } from '../shared/ui/toast';
import { guarded } from '../shared/ui/actions';
import { starterPackButton } from '../shared/ui/starterPack';
import { applyAppearance, injectTokens } from '../shared/ui/tokens';
import { shortcutKey } from '../shared/shortcut';
import { fillCopyDialog } from './fillCopy';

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
  /** Blocks, profiles and workspaces: what copy and insert expand. */
  env: ResolveEnv | null;
  /** Hostname of the active tab (http/https only), for the per-site switch. */
  host: string | null;
  runs: Record<string, WorkflowRun>;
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
  env: null,
  host: null,
  runs: {},
};

let resultsHost: HTMLElement | null = null;
let searchInput: HTMLInputElement | null = null;
let editor: EditorHandle | null = null;
let searchDebounce: number | undefined;

async function reload(): Promise<void> {
  const [read, env] = await Promise.all([readVault(), loadResolveEnv().catch(() => null)]);
  state.env = env;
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
  const category = state.categories.find((c) => c.id === id);
  return category ? categoryDisplayName(category) : t('categoryGeneral');
}

function visible(): Array<{ prompt: Prompt; titleMatches?: number[] }> {
  let list = state.prompts;
  if (state.categoryFilter !== 'all')
    list = list.filter((p) => p.category === state.categoryFilter);
  if (state.query.trim() !== '') {
    const workspaces = state.env?.extras.workspaces ?? [];
    const workspaceName = (id: string): string | undefined =>
      workspaces.find((w) => w.id === id)?.name;
    return pinnedFirst(
      searchWithMatches(list, state.query, { categoryName, workspaceName }).map((hit) => ({
        prompt: hit.prompt,
        titleMatches: hit.titlePositions,
        pinned: hit.prompt.pinned,
      })),
    );
  }
  return pinnedFirst(sortPrompts(list, state.sort)).map((prompt) => ({ prompt }));
}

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
  const { ok } = await copyPromptBody(resolved(p));
  const reason = response && !response.ok ? response.reason : 'no-field';
  const message =
    reason === 'blocked'
      ? t('toastBlockedCopied')
      : reason === 'failed'
        ? t('toastInsertFailedCopied')
        : t('toastNoFieldCopied');
  toast(ok ? message : t('toastCopyFailed'), { tone: ok ? 'info' : 'error' });
}

/** The prompt as an insert would use it: reusable blocks and profile variables expanded. */
function resolved(p: Prompt): Prompt {
  return state.env ? resolvePrompt(p, state.env) : p;
}

/** A row's Copy: a prompt with fill-ins opens the "Fill in and copy" form (null: copy at once). */
function fillCopy(p: Prompt): Promise<CopyResult | null> | null {
  const prompt = resolved(p);
  if (!hasFillIns(prompt.body)) return null;
  return (async () => {
    // readManagedPolicy never throws: a failed read keeps the last policy it read.
    const [tab, policy] = await Promise.all([activeTab(), readManagedPolicy()]);
    return fillCopyDialog(prompt, {
      url: tab?.url ?? '',
      title: tab?.title ?? '',
      clipboardDisabled: policy.disableClipboardVariable === true,
    });
  })();
}

async function activeTab(): Promise<chrome.tabs.Tab | undefined> {
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    return tab;
  } catch {
    return undefined;
  }
}

/** Insert the most recently used prompt into the focused field on the page. */
async function reuseLast(): Promise<void> {
  const tab = await activeTab();
  let response: TabResponse | undefined;
  try {
    if (tab?.id !== undefined)
      response = (await chrome.tabs.sendMessage(tab.id, { type: 'REUSE_LAST' })) as
        TabResponse | undefined;
  } catch {
    response = undefined;
  }
  if (response?.ok) {
    if (surface === 'popup') window.close();
    else toast(t('toastSentToPage'), { tone: 'ok' });
    return;
  }
  const reason = response && !response.ok ? response.reason : 'no-field';
  toast(reason === 'empty' ? t('toastNothingToReuse') : t('toastReuseNoField'), { tone: 'info' });
}

/**
 * The selection on the active tab. While the popup is open no frame of the page has focus, so
 * every frame holding a selection would answer and the first reply would win: the top frame is
 * asked first, so a leftover selection in an embedded frame (an ad, a widget) never beats the
 * page's own. Only when the top frame has none are all frames asked (an editor in an iframe).
 */
async function pageSelection(tabId: number): Promise<string> {
  for (const options of [{ frameId: 0 }, undefined]) {
    try {
      const res = (await chrome.tabs.sendMessage(tabId, { type: 'GET_SELECTION' }, options)) as
        TabResponse | undefined;
      if (res?.ok && res.selection) return res.selection;
    } catch {
      // No answer from that frame (no selection there), or no content script on this page
      // (chrome://, the Web Store): try the next, or start empty.
    }
  }
  return '';
}

/** Quick Capture from the toolbar: the page's selection (if any) opens in the capture window. */
async function captureSelection(): Promise<void> {
  const tab = await activeTab();
  const text = tab?.id !== undefined ? await pageSelection(tab.id) : '';
  await openCaptureWindow({ text, url: tab?.url, pageTitle: tab?.title, at: Date.now() });
  if (surface === 'popup') window.close();
}

/** Pause or resume inline suggestions on the active tab's site. Only the hostname is stored. */
async function setSitePaused(host: string, paused: boolean): Promise<void> {
  await mutateExtras((x) => {
    const i = x.siteRules.findIndex((r) => r.host === host);
    if (i >= 0) {
      const next = cleanSiteRule({ ...x.siteRules[i], paused });
      if (next && (next.paused || next.trigger || next.workspace || next.categories?.length))
        x.siteRules[i] = next;
      else x.siteRules.splice(i, 1);
    } else if (paused) {
      const rule = cleanSiteRule({ host, paused: true });
      if (rule) x.siteRules.push(rule);
    } else return { value: null, write: false };
    return { value: null };
  });
  await reload();
  render();
  toast(paused ? t('toastSitePaused', host) : t('toastSiteResumed', host), { tone: 'ok' });
}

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
      // A new library starts fastest from the ready-made prompts; writing one's own comes second.
      const addPack = starterPackButton(
        t('emptyLibraryAddStarter'),
        'btn primary',
        (res) =>
          void (async () => {
            noteWarning(res.warning);
            await reload();
            renderIfListing();
          })(),
      );
      resultsHost.append(
        renderEmpty(
          t('emptyLibraryTitle'),
          h(
            'div',
            { class: 'empty-actions' },
            addPack,
            button(t('emptyLibraryAction'), { class: 'btn', onClick: () => openEditor(null) }),
          ),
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
  appendRows(list, rows, ({ prompt, titleMatches }, i) => {
    const row = renderPromptRow(prompt, rowHandlers, {
      categoryName: categoryName(prompt.category),
      now,
      titleMatches,
      openLabel: t('rowOpenInsert'),
      trigger: state.settings.triggerSequence,
      resolve: resolved,
      fillCopy,
    });
    if (i === 0) row.tabIndex = 0;
    return row;
  });
  enableRovingFocus(list, () => searchInput?.focus());
  resultsHost.append(list);
}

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
    workspace: data.workspace,
  };
  const updated = prompt ? await updatePrompt(prompt.id, fields) : null;
  const savedAsNew = prompt !== null && updated?.prompt === null;
  const res = updated && !savedAsNew ? updated : await createPrompt(fields);
  noteWarning(res.warning);
  await clearEditorDraft();
  state.pendingDraft = null;
  state.view = { mode: 'list' };
  await reload();
  render();
  toast(savedAsNew ? t('toastSavedAsNew') : prompt ? t('toastSaved') : t('toastCreated'), {
    tone: 'ok',
  });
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
  const env = state.env;
  const support = env
    ? editorSupport({
        prompts: state.prompts,
        categories: state.categories,
        env,
        selfId: prompt?.id ?? null,
      })
    : null;
  const newWorkspace = env?.active.workspaceId ?? undefined;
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
          workspace: draft.workspace ?? (prompt ? undefined : newWorkspace),
        }
      : prompt
        ? undefined
        : { workspace: newWorkspace },
    categories: state.categories,
    takenShortcuts: taken,
    compact: true,
    ...(support
      ? {
          workspaces: support.workspaces,
          health: support.health,
          compose: support.compose,
          insertables: support.insertables,
          duplicates: {
            find: support.findDuplicates,
            open: (id: string) => {
              void chrome.tabs.create({
                url: `${chrome.runtime.getURL('src/options/index.html')}#library?id=${encodeURIComponent(id)}`,
              });
              if (surface === 'popup') window.close();
            },
            // Replacing another prompt's text is only offered while creating, and always asks.
            ...(prompt
              ? {}
              : {
                  replace: async (id: string, d: EditorSaveData) => {
                    const existing = state.prompts.find((p) => p.id === id);
                    const ok = await confirmDialog({
                      title: t('dupReplaceTitle'),
                      message: t('dupReplaceMessage', existing?.title || t('untitled')),
                      confirmLabel: t('dupReplace'),
                    });
                    if (!ok) return;
                    const res = await updatePrompt(id, { body: d.body });
                    noteWarning(res.warning);
                    if (!res.prompt) {
                      toast(t('toastReplaceGone'), { tone: 'error' });
                      return;
                    }
                    await clearEditorDraft();
                    state.pendingDraft = null;
                    state.view = { mode: 'list' };
                    await reload();
                    render();
                    toast(t('toastSaved'), { tone: 'ok' });
                  },
                }),
          },
        }
      : {}),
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
        workspace: data.workspace,
        savedAt: Date.now(),
      }),
  });
  return h('div', { class: 'editor-view' }, editor.element);
}

function header(): HTMLElement {
  const actions = h('div', { class: 'header-actions' });
  // Only a sync problem (waiting to sync, this device only, managed) earns a place in the
  // compact header; when everything is synced there is nothing to act on, so nothing is shown.
  // Settings and the library's sidebar still say "Synced".
  if (state.sync && (state.sync.mode !== 'sync' || state.sync.pending)) {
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
      h('h1', { class: 'app-title', text: t('extShortName') }),
    ),
    actions,
  );
}

/** A workflow the user is part-way through, so the next step is one click away. */
function workflowCard(): HTMLElement | null {
  const workflows = state.env?.extras.workflows ?? [];
  const current = Object.values(state.runs)
    .map((run) => ({ run, w: workflows.find((w) => w.id === run.workflowId) }))
    .filter(
      (x): x is { run: WorkflowRun; w: NonNullable<typeof x.w> } =>
        !!x.w && x.run.step < x.w.steps.length,
    )
    .sort((a, b) => b.run.updatedAt - a.run.updatedAt)[0];
  if (!current) return null;
  return h(
    'div',
    { class: 'card-note quiet' },
    h('span', {
      class: 'banner-text',
      text: t('workflowCard', current.w.name, current.run.step + 1, current.w.steps.length),
    }),
    button(t('workflowContinue'), {
      class: 'btn tiny',
      onClick: () => {
        void chrome.tabs.create({ url: chrome.runtime.getURL('src/options/index.html#workflows') });
        if (surface === 'popup') window.close();
      },
    }),
  );
}

/** The current site: pause or resume inline suggestions there, without opening settings. */
function siteStrip(): HTMLElement | null {
  const host = state.host;
  if (!host || !state.env) return null;
  const rule = siteRuleFor(state.env.extras.siteRules, host);
  const paused = rule?.paused === true;
  // A parent-domain rule (example.com) covers this subdomain; change it in Sites instead.
  const own = rule?.host === host || !rule;
  return h(
    'div',
    { class: `site-strip${paused ? ' paused' : ''}` },
    h('span', {
      class: 'site-text',
      text: paused ? t('popupSitePaused', rule!.host) : t('popupSiteOn', host),
    }),
    own
      ? button(paused ? t('actionResumeHere') : t('actionPauseHere'), {
          class: 'btn tiny ghost',
          onClick: guarded(() => setSitePaused(host, !paused)),
        })
      : null,
  );
}

function cards(): HTMLElement[] {
  const out: HTMLElement[] = [];
  const wf = workflowCard();
  if (wf) out.push(wf);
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
      ...state.categories.map((c) => ({ value: c.id, label: categoryDisplayName(c) })),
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
  optionsBtn.append(h('span', { class: 'footer-label', text: t('actionOptions') }));
  const captureBtn = button(captureIcon(document), {
    class: 'btn ghost tiny icon',
    title: t('actionCaptureSelection'),
    onClick: guarded(captureSelection),
  });
  captureBtn.setAttribute('aria-label', t('actionCaptureSelection'));
  const reuseBtn = button(replayIcon(document), {
    class: 'btn ghost tiny icon',
    title: t('actionReuseLast'),
    onClick: guarded(reuseLast),
  });
  reuseBtn.setAttribute('aria-label', t('actionReuseLast'));
  const footer = h(
    'div',
    { class: 'popup-footer' },
    hint,
    h('div', { class: 'footer-actions' }, reuseBtn, captureBtn, optionsBtn),
  );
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
      siteStrip(),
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
      (k) =>
        k === 'pv:meta' ||
        k.startsWith('pv:chunk') ||
        k === 'pv:local' ||
        k === 'pv:stats' ||
        k === STORAGE_KEYS.extrasMeta ||
        k === STORAGE_KEYS.extrasLocal ||
        k === STORAGE_KEYS.activeContext,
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
  if (target.closest?.('dialog')) return; // keys typed in a dialog belong to it
  // An open customizable select sends its keys (type-to-select letters too) from the <option>
  // under the keyboard, so anything inside a <select> counts as typing.
  const typing =
    target instanceof HTMLInputElement ||
    target instanceof HTMLTextAreaElement ||
    !!target.closest?.('select');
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
  document.title = t('extShortName');
  await reload();
  const [sync, whatsNew, draft, insights, runs, tab] = await Promise.all([
    getSyncStatus().catch(() => null),
    readWhatsNew().catch(() => null),
    readEditorDraft().catch(() => null),
    readInsights().catch(() => null),
    readRuns().catch(() => ({})),
    activeTab(),
  ]);
  state.runs = runs;
  state.host = pageHost(tab?.url);
  state.sync = sync;
  state.whatsNew = whatsNew;
  state.pendingDraft = draft && (draft.title.trim() || draft.body.trim()) ? draft : null;
  state.insights = insights;
  render();
}

// The side panel stays open while the user switches tabs: keep the site line current.
if (surface === 'sidepanel') {
  const refreshHost = (): void => {
    void activeTab().then((tab) => {
      const host = pageHost(tab?.url);
      if (host === state.host) return;
      state.host = host;
      if (state.view.mode === 'list') render();
    });
  };
  chrome.tabs?.onActivated?.addListener(refreshHost);
  chrome.tabs?.onUpdated?.addListener((_id, info, tab) => {
    if (info.url && tab.active) refreshHost();
  });
}

function pageHost(url: string | undefined): string | null {
  if (!url) return null;
  try {
    const u = new URL(url);
    return u.protocol === 'http:' || u.protocol === 'https:' ? normalizeHostname(u.hostname) : null;
  } catch {
    return null;
  }
}

void init();
