import '../shared/ui/app.css';
import '../shared/ui/controls.css';
import '../shared/ui/rows.css';
import './options.css';
import { DEFAULT_SETTINGS } from '../shared/constants';
import { applyDocumentLocale, t } from '../shared/i18n';
import {
  getSyncStatus,
  isActive,
  isRestorable,
  readManagedPolicy,
  readVault,
  type StorageWarning,
} from '../shared/storage';
import { confirmDialog } from '../shared/ui/dialog';
import { button, clear, h } from '../shared/ui/dom';
import {
  dashedCircleIcon,
  infoIcon,
  layersIcon,
  pinIcon,
  settingsIcon,
  slashMark,
  syncIcon,
  tagIcon,
  trashIcon,
} from '../shared/ui/icons';
import { syncPill, warningText, warningTone } from '../shared/ui/status';
import { applyAppearance, injectTokens } from '../shared/ui/tokens';
import { buildAbout } from './about';
import type { OptionsContext, OptionsState, View } from './context';
import { buildData } from './data';
import { buildLibrary, consumePendingDraft } from './library';
import { buildCategories, buildSettings } from './settings';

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
  'categories',
  'settings',
  'data',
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
  selectedId: null,
  creating: false,
  editorDirty: () => false,
  warning: null,
  draftNotice: null,
  initial: null,
};

function viewFromHash(): View {
  const v = location.hash.replace('#', '') as View;
  return VIEWS.includes(v) ? v : 'library';
}

async function reload(): Promise<void> {
  const [read, policy, sync] = await Promise.all([
    readVault(),
    readManagedPolicy(),
    getSyncStatus().catch(() => null),
  ]);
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
      h('span', { class: 'brand-name', text: t('extName') }),
    ),
    h(
      'div',
      { class: 'nav-group' },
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
    h(
      'div',
      { class: 'nav-group' },
      navItem('categories', tagIcon(document), t('navCategories')),
      navItem('settings', settingsIcon(document), t('navSettings')),
      navItem('data', syncIcon(document), t('navData')),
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
  root!.append(
    h('a', { class: 'skip-link', text: t('skipToContent'), attrs: { href: '#main' } }),
    sidebar(),
    main,
  );
  main.scrollTop = scroll;
  restoreFocus(focus);
}

let askingToLeave = false;
window.addEventListener('hashchange', () => {
  const next = viewFromHash();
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

function showView(next: View): void {
  state.view = next;
  state.selectedId = null;
  state.creating = false;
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
    keys.some((k) => k === 'pv:meta' || k === 'pv:local' || k === 'pv:stats' || k === 'pv:draft');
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

async function init(): Promise<void> {
  injectTokens();
  applyDocumentLocale();
  document.title = t('optionsTitle');
  state.view = viewFromHash();
  await reload();
  await consumePendingDraft(ctx);
  render();
}

void init();
