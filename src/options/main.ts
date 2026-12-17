import '../shared/ui/app.css';
import '../shared/ui/controls.css';
import '../shared/ui/rows.css';
import './options.css';
import { DEFAULT_SETTINGS, STORAGE_KEYS } from '../shared/constants';
import { emptyExtras, readActiveContext, readExtras, setActiveContext } from '../shared/extras';
import { applyDocumentLocale, t } from '../shared/i18n';
import { clearSyncNotice, readSyncRecovery } from '../shared/localData';
import { toast } from '../shared/ui/toast';
import {
  applySyncRecovery,
  getSyncStatus,
  isActive,
  isRestorable,
  readManagedPolicy,
  readVault,
  type StorageWarning,
} from '../shared/storage';
import { confirmDialog } from '../shared/ui/dialog';
import { button, clear, h, selectEl } from '../shared/ui/dom';
import {
  blockIcon,
  bracesIcon,
  chartIcon,
  dashedCircleIcon,
  globeIcon,
  healthIcon,
  infoIcon,
  layersIcon,
  pinIcon,
  playIcon,
  settingsIcon,
  shieldIcon,
  slashMark,
  syncIcon,
  tagIcon,
  templateIcon,
  trashIcon,
  workflowIcon,
} from '../shared/ui/icons';
import { syncPill, warningText, warningTone } from '../shared/ui/status';
import { applyAppearance, injectTokens } from '../shared/ui/tokens';
import { buildAbout } from './about';
import type { OptionsContext, OptionsState, View } from './context';
import { buildData } from './data';
import { buildLibrary, consumePendingDraft } from './library';
import { buildCategories, buildSettings } from './settings';
import { buildBlocks } from './blocks';
import { buildVariables } from './variablesView';
import { buildWorkflows } from './workflows';
import { buildTemplates } from './templates';
import { buildPlayground } from './playground';
import { buildHealth } from './healthView';
import { buildInsights } from './insights';
import { buildSites } from './sites';
import { buildPrivacy } from './privacy';
import { setUndoHooks, undoLast } from './undo';

// Options page shell: sidebar navigation (hash-routed, so links like #data deep-link), a
// localized two-pane library, settings, data & sync, and about. Re-reads the vault whenever
// storage changes in another context (popup, side panel, another device).

const root = document.getElementById('app');
if (!root) throw new Error('Prompt Vault: options root #app not found');

const VIEWS: View[] = [
  'library',
  'pinned',
  'unused',
  'trash',
  'templates',
  'blocks',
  'variables',
  'workflows',
  'playground',
  'health',
  'insights',
  'categories',
  'sites',
  'settings',
  'data',
  'privacy',
  'about',
];

const state: OptionsState = {
  all: [],
  categories: [],
  settings: { ...DEFAULT_SETTINGS },
  policy: {},
  sync: null,
  view: 'library',
  query: '',
  sort: 'recent',
  categoryFilter: 'all',
  tagFilter: null,
  workspaceFilter: 'all',
  collection: 'all',
  selecting: false,
  selection: new Set<string>(),
  extras: emptyExtras(),
  active: { workspaceId: null, profileId: null },
  selectedId: null,
  creating: false,
  editorDirty: () => false,
  warning: null,
  draftNotice: null,
  initial: null,
};

function viewFromHash(): View {
  const v = location.hash.replace('#', '').split('?')[0] as View;
  return VIEWS.includes(v) ? v : 'library';
}

/** `#library?id=<prompt>` (Quick Capture's "Open", health check links) opens that prompt. */
function idFromHash(): string | null {
  const q = location.hash.split('?')[1];
  return q ? new URLSearchParams(q).get('id') : null;
}

let sortInitialized = false;

async function reload(): Promise<void> {
  const [read, policy, sync, extras, active] = await Promise.all([
    readVault(),
    readManagedPolicy(),
    getSyncStatus().catch(() => null),
    readExtras().catch(() => emptyExtras()),
    readActiveContext(),
  ]);
  state.extras = extras;
  state.active = active;
  if (!sortInitialized) {
    state.sort = read.data.settings.defaultSort;
    sortInitialized = true;
  }
  state.all = read.data.prompts;
  state.categories = read.data.categories;
  state.settings = read.data.settings;
  state.policy = policy;
  state.sync = sync;
  if (read.warning) state.warning = read.warning;
  applyAppearance(document.documentElement, state.settings.theme, state.settings.density);
  dropStaleFilters();
}

/** A filter on a deleted category or a tag no prompt has any more would show an empty list
 * with no visible way out (the select or chip for it no longer exists). */
function dropStaleFilters(): void {
  if (
    state.categoryFilter !== 'all' &&
    !state.categories.some((c) => c.id === state.categoryFilter)
  )
    state.categoryFilter = 'all';
  const tag = state.tagFilter;
  if (tag && !state.all.some((p) => isActive(p) && p.tags.includes(tag))) state.tagFilter = null;
  const ws = state.workspaceFilter;
  if (ws !== 'all' && ws !== 'none' && !state.extras.workspaces.some((w) => w.id === ws))
    state.workspaceFilter = 'all';
  const col = state.collection;
  if (col.startsWith('saved:') && !state.extras.savedSearches.some((s) => `saved:${s.id}` === col))
    state.collection = 'all';
  // A selected prompt that was deleted elsewhere must not stay in a bulk action.
  const live = new Set(state.all.map((p) => p.id));
  for (const id of state.selection) if (!live.has(id)) state.selection.delete(id);
}

const ctx: OptionsContext = {
  state,
  reload,
  render: () => render(),
  note: (warning?: StorageWarning) => {
    if (warning) state.warning = warning;
  },
  navigate: (view: View) => {
    if (location.hash !== `#${view}`) location.hash = view;
    else {
      state.view = view;
      render();
    }
  },
};

function navItem(view: View, icon: SVGSVGElement, label: string, count?: number): HTMLElement {
  const a = h(
    'a',
    {
      class: state.view === view ? 'nav-item active' : 'nav-item',
      attrs: { href: `#${view}` },
    },
    h('span', { class: 'nav-icon', attrs: { 'aria-hidden': 'true' } }, icon),
    h('span', { class: 'nav-label', text: label }),
    count !== undefined ? h('span', { class: 'nav-count num', text: String(count) }) : null,
  );
  if (state.view === view) a.setAttribute('aria-current', 'page');
  return a;
}

/** The active workspace (per device): ranks its prompts first and picks its variable profile. */
function workspaceSwitcher(): HTMLElement | null {
  const list = state.extras.workspaces;
  if (list.length === 0) return null;
  const select = selectEl(
    [{ value: '', label: t('workspaceAll') }, ...list.map((w) => ({ value: w.id, label: w.name }))],
    state.active.workspaceId ?? '',
    (v) =>
      void setActiveContext({ workspaceId: v || null }).then(async () => {
        state.workspaceFilter = v || 'all';
        await reload();
        render();
      }),
  );
  select.setAttribute('aria-label', t('workspaceActive'));
  return h(
    'div',
    { class: 'workspace-switch' },
    h('span', { class: 'nav-heading', text: t('workspaceActive') }),
    select,
  );
}

function navGroup(label: string, ...items: HTMLElement[]): HTMLElement {
  return h(
    'div',
    { class: 'nav-group', attrs: { role: 'group', 'aria-label': label } },
    h('span', { class: 'nav-heading', text: label, attrs: { 'aria-hidden': 'true' } }),
    ...items,
  );
}

function sidebar(): HTMLElement {
  const active = state.all.filter((p) => isActive(p));
  const trashed = state.all.filter((p) => isRestorable(p)).length;
  return h(
    'nav',
    { class: 'sidebar', attrs: { 'aria-label': t('navLabel') } },
    h(
      'div',
      { class: 'brand' },
      h('span', { class: 'brand-mark', attrs: { 'aria-hidden': 'true' } }, slashMark(document)),
      h('span', { class: 'brand-name', text: t('extShortName') }),
    ),
    workspaceSwitcher(),
    navGroup(
      t('navGroupPrompts'),
      navItem('library', layersIcon(document), t('navLibrary'), active.length),
      navItem('pinned', pinIcon(document), t('navPinned'), active.filter((p) => p.pinned).length),
      navItem(
        'unused',
        dashedCircleIcon(document),
        t('navUnused'),
        active.filter((p) => p.usageCount === 0).length,
      ),
      navItem('trash', trashIcon(document), t('navTrash'), trashed),
    ),
    navGroup(
      t('navGroupBuild'),
      navItem('templates', templateIcon(document), t('navTemplates')),
      navItem('blocks', blockIcon(document), t('navBlocks'), state.extras.blocks.length),
      navItem('variables', bracesIcon(document), t('navVariables')),
      navItem(
        'workflows',
        workflowIcon(document),
        t('navWorkflows'),
        state.extras.workflows.length,
      ),
      navItem('playground', playIcon(document), t('navPlayground')),
    ),
    navGroup(
      t('navGroupReview'),
      navItem('health', healthIcon(document), t('navHealth')),
      navItem('insights', chartIcon(document), t('navInsights')),
    ),
    navGroup(
      t('navGroupSetup'),
      navItem('categories', tagIcon(document), t('navOrganize')),
      navItem('sites', globeIcon(document), t('navSites')),
      navItem('settings', settingsIcon(document), t('navSettings')),
      navItem('data', syncIcon(document), t('navData')),
      navItem('privacy', shieldIcon(document), t('navPrivacy')),
      navItem('about', infoIcon(document), t('navAbout')),
    ),
    state.sync
      ? h(
          'div',
          { class: 'sidebar-foot' },
          syncPill(state.sync, () => ctx.navigate('data')),
        )
      : null,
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

function content(): HTMLElement {
  switch (state.view) {
    case 'library':
    case 'pinned':
    case 'unused':
    case 'trash':
      return buildLibrary(ctx);
    case 'templates':
      return buildTemplates(ctx);
    case 'blocks':
      return buildBlocks(ctx);
    case 'variables':
      return buildVariables(ctx);
    case 'workflows':
      return buildWorkflows(ctx);
    case 'playground':
      return buildPlayground(ctx);
    case 'health':
      return buildHealth(ctx);
    case 'insights':
      return buildInsights(ctx);
    case 'sites':
      return buildSites(ctx);
    case 'privacy':
      return buildPrivacy(ctx);
    case 'categories':
      return buildCategories(ctx);
    case 'settings':
      return buildSettings(ctx);
    case 'data':
      return buildData(ctx);
    case 'about':
      return buildAbout(ctx);
  }
}

// --- Re-rendering without losing the user's place ----------------------------------------------
// Every change re-renders the page. Two things must survive that: keyboard focus (a toggle,
// button or field the user just used) and anything the user is in the middle of typing.

const FOCUSABLE = 'a[href], button, input, select, textarea, [tabindex]:not([tabindex="-1"])';

interface FocusKey {
  index: number;
  tag: string;
  label: string;
}

/** Identify the focused control by position, tag and label, so its twin can be re-focused. */
function focusKey(): FocusKey | null {
  const active = document.activeElement;
  if (!(active instanceof HTMLElement) || !root?.contains(active)) return null;
  const all = [...root.querySelectorAll<HTMLElement>(FOCUSABLE)];
  const index = all.indexOf(active);
  if (index < 0) return null;
  return { index, tag: active.tagName, label: controlLabel(active) };
}

function controlLabel(el: HTMLElement): string {
  // `id` is "" (not null) when absent, so `||` rather than `??`.
  return el.getAttribute('aria-label') || el.id || (el.textContent ?? '').trim().slice(0, 60);
}

function restoreFocus(key: FocusKey | null): void {
  if (!key || !root) return;
  const all = [...root.querySelectorAll<HTMLElement>(FOCUSABLE)];
  // Same control first; if the list above it changed, find it by label instead.
  const twin =
    [all[key.index]].find((el) => el?.tagName === key.tag && controlLabel(el) === key.label) ??
    all.find((el) => el.tagName === key.tag && controlLabel(el) === key.label);
  twin?.focus({ preventScroll: true });
}

/** The user is typing (or has unsaved editor changes); a background refresh must wait. */
function userIsEditing(): boolean {
  if (state.editorDirty()) return true;
  const a = document.activeElement;
  if (a instanceof HTMLTextAreaElement) return true;
  return (
    a instanceof HTMLInputElement &&
    !['checkbox', 'radio', 'button', 'submit', 'file', 'range', 'color'].includes(a.type)
  );
}

let renderDeferred = false;

function renderWhenIdle(): void {
  if (!userIsEditing()) {
    render();
    return;
  }
  renderDeferred = true;
}

// A deferred refresh runs as soon as the user leaves the field (save and cancel render anyway).
document.addEventListener('focusout', () => {
  if (!renderDeferred) return;
  window.setTimeout(() => {
    if (renderDeferred && !userIsEditing()) render();
  }, 0);
});

function render(): void {
  renderDeferred = false;
  const focus = focusKey();
  const scroll = document.querySelector('.content')?.scrollTop ?? 0;
  clear(root!);
  const main = h('main', { class: 'content', attrs: { id: 'main', tabindex: '-1' } });
  if (state.warning) main.append(renderBanner(state.warning));
  main.append(content());
  // The URL hash selects the view, so the skip link must not follow "#main" (that would read as
  // an unknown view and open the library); it moves focus to the content instead.
  const skip = h('a', { class: 'skip-link', text: t('skipToContent'), attrs: { href: '#main' } });
  skip.addEventListener('click', (e) => {
    e.preventDefault();
    main.focus();
  });
  root!.append(skip, sidebar(), main);
  main.scrollTop = scroll;
  restoreFocus(focus);
}

let askingToLeave = false;
window.addEventListener('hashchange', () => {
  const next = viewFromHash();
  const id = idFromHash();
  if (id && next === 'library' && !state.editorDirty()) {
    openById(id);
    return;
  }
  if (next === state.view || askingToLeave) return;
  if (!state.editorDirty()) {
    showView(next);
    return;
  }
  // Stay on the current view while asking, with the same in-page dialog the rest of the
  // editor uses (window.confirm is unstyled, untranslated chrome and blocks the page).
  history.replaceState(null, '', `#${state.view}`);
  askingToLeave = true;
  void confirmDialog({
    title: t('discardTitle'),
    message: t('confirmLeaveEditor'),
    confirmLabel: t('actionDiscard'),
    danger: true,
  })
    .then((leave) => {
      if (!leave) return;
      history.replaceState(null, '', `#${next}`);
      showView(next);
    })
    .finally(() => {
      askingToLeave = false;
    });
});

function openById(id: string): void {
  const p = state.all.find((x) => x.id === id && isActive(x));
  state.view = 'library';
  state.selectedId = p ? p.id : null;
  state.creating = false;
  state.editorDirty = () => false;
  history.replaceState(null, '', '#library');
  render();
}

function showView(next: View): void {
  // "Customize first" in the gallery opens the library with a new prompt prefilled.
  const carry = next === 'library' && state.creating && state.initial !== null;
  state.view = next;
  state.selectedId = null;
  state.selecting = false;
  state.selection.clear();
  state.creating = carry;
  state.editorDirty = () => false;
  render();
  document.getElementById('main')?.focus({ preventScroll: true });
}

window.addEventListener('beforeunload', (e) => {
  if (state.editorDirty()) e.preventDefault();
});

// Keep the page in sync with edits made elsewhere (another tab, the popup, sync, a page using a
// prompt), without clobbering an open editor or a half-typed field: the data refreshes at once,
// the re-render waits until the user is not typing.
let refreshTimer: number | undefined;
chrome.storage.onChanged.addListener((changes, area) => {
  const keys = Object.keys(changes);
  const relevant =
    area === 'managed' ||
    keys.some(
      (k) =>
        k === 'pv:meta' ||
        k === 'pv:local' ||
        k === 'pv:stats' ||
        k === 'pv:draft' ||
        k === STORAGE_KEYS.extrasMeta ||
        k === STORAGE_KEYS.extrasLocal ||
        k === STORAGE_KEYS.activeContext,
    );
  if (area === 'local' && keys.includes(STORAGE_KEYS.syncRecovery)) void showSyncNotice();
  if (!relevant) return;
  window.clearTimeout(refreshTimer);
  refreshTimer = window.setTimeout(() => {
    void (async () => {
      await reload();
      if (keys.includes('pv:draft')) await consumePendingDraft(ctx);
      renderWhenIdle();
    })();
  }, 150);
});

/**
 * PV-080: when a sync clash replaced changes made on this device, say once what was kept (newer
 * text in Earlier versions, removed prompts as device-only prompts here).
 */
async function showSyncNotice(): Promise<void> {
  await applySyncRecovery().catch(() => 0);
  const { notice } = await readSyncRecovery();
  if (notice.edits === 0 && notice.kept === 0) return;
  await clearSyncNotice();
  toast(t('syncClashNotice', String(notice.edits), String(notice.kept)), {
    tone: 'info',
    duration: 15000,
  });
}

async function init(): Promise<void> {
  injectTokens();
  applyDocumentLocale();
  document.title = t('optionsTitle');
  state.view = viewFromHash();
  setUndoHooks({
    refresh: async () => {
      await reload();
      render();
    },
    warning: (w) => ctx.note(w),
  });
  await reload();
  await consumePendingDraft(ctx);
  const id = idFromHash();
  if (id) openById(id);
  else render();
  void showSyncNotice();
}

// Ctrl/Cmd+Z outside text fields undoes the last library action (text fields keep their own).
document.addEventListener('keydown', (e) => {
  if (!(e.ctrlKey || e.metaKey) || e.shiftKey || e.altKey || e.key.toLowerCase() !== 'z') return;
  const a = document.activeElement;
  if (
    a instanceof HTMLTextAreaElement ||
    (a instanceof HTMLInputElement && !['checkbox', 'radio', 'button'].includes(a.type)) ||
    (a instanceof HTMLElement && a.isContentEditable) ||
    document.querySelector('dialog[open]')
  )
    return;
  e.preventDefault();
  void undoLast();
});

void init();
