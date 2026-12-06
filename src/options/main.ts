import '../shared/ui/app.css';
import '../shared/ui/controls.css';
import '../shared/ui/rows.css';
import './options.css';
import { DEFAULT_SETTINGS } from '../shared/constants';
import { applyDocumentLocale, t } from '../shared/i18n';
import {
  getSyncStatus,
  readManagedPolicy,
  readVault,
  type StorageWarning,
} from '../shared/storage';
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
  const active = state.all.filter((p) => p.deletedAt === undefined);
  const trashed = state.all.length - active.length;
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

function render(): void {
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
}

window.addEventListener('hashchange', () => {
  const next = viewFromHash();
  if (next === state.view) return;
  if (state.editorDirty() && !window.confirm(t('confirmLeaveEditor'))) {
    history.replaceState(null, '', `#${state.view}`);
    return;
  }
  state.view = next;
  state.selectedId = null;
  state.creating = false;
  state.editorDirty = () => false;
  render();
  document.getElementById('main')?.focus({ preventScroll: true });
});

window.addEventListener('beforeunload', (e) => {
  if (state.editorDirty()) e.preventDefault();
});

// Keep the page in sync with edits made elsewhere, without clobbering an open editor.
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
      render();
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
