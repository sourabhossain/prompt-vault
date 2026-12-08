import { STORAGE_KEYS } from '../shared/constants';
import { extrasStatus, splitExtras } from '../shared/extras';
import { formatNumber, t } from '../shared/i18n';
import {
  clearEditorDraft,
  clearLastValues,
  clearRecentSearches,
  clearUsageHistory,
  clearUsageStats,
} from '../shared/localData';
import { isActive } from '../shared/storage';
import { clearCapture } from '../shared/capture';
import { clearRuns } from '../shared/workflowRuns';
import { actionButton } from '../shared/ui/actions';
import { confirmDialog } from '../shared/ui/dialog';
import { field, h, section, selectEl, toggle } from '../shared/ui/dom';
import { toast } from '../shared/ui/toast';
import type { OptionsContext } from './context';
import { apply } from './settings';
import { clearUndo, undoCount } from './undo';

// Privacy dashboard: what Prompt Vault keeps, where, and the switches to stop or clear it.
// Counts come from this browser's own storage; nothing is sent anywhere.

interface LocalCounts {
  stats: number;
  history: number;
  values: number;
  recent: number;
  runs: number;
  drafts: number;
  undo: number;
  diagnostics: number;
  extrasLocal: boolean;
  extrasBytes: number;
}

let counts: LocalCounts | null = null;
let loading = false;

async function load(): Promise<LocalCounts> {
  const res = await chrome.storage.local.get([
    STORAGE_KEYS.stats,
    STORAGE_KEYS.usageHistory,
    STORAGE_KEYS.lastValues,
    STORAGE_KEYS.recentSearches,
    STORAGE_KEYS.workflowRuns,
    STORAGE_KEYS.editorDraft,
    STORAGE_KEYS.capture,
  ]);
  const len = (v: unknown): number =>
    Array.isArray(v) ? v.length : v && typeof v === 'object' ? Object.keys(v).length : 0;
  const session = (chrome.storage as { session?: chrome.storage.StorageArea }).session;
  const diag = session ? await session.get(STORAGE_KEYS.diagnostics) : {};
  const status = await extrasStatus();
  return {
    stats: len(res[STORAGE_KEYS.stats]),
    history: len(res[STORAGE_KEYS.usageHistory]),
    values: len(res[STORAGE_KEYS.lastValues]),
    recent: len(res[STORAGE_KEYS.recentSearches]),
    runs: len(res[STORAGE_KEYS.workflowRuns]),
    drafts: (res[STORAGE_KEYS.editorDraft] ? 1 : 0) + (res[STORAGE_KEYS.capture] ? 1 : 0),
    undo: await undoCount(),
    diagnostics: len(diag[STORAGE_KEYS.diagnostics]),
    extrasLocal: status.local,
    extrasBytes: status.bytes,
  };
}

function row(
  label: string,
  where: string,
  detail: string,
  action: HTMLElement | null,
): HTMLElement {
  return h(
    'tr',
    {},
    h('th', { attrs: { scope: 'row' }, text: label }),
    h('td', { text: where }),
    h('td', { class: 'num', text: detail }),
    h('td', {}, action),
  );
}

function clearButton(ctx: OptionsContext, label: string, run: () => Promise<void>): HTMLElement {
  return actionButton(t('privacyClear'), {
    class: 'btn tiny',
    title: label,
    run: async () => {
      const ok = await confirmDialog({
        title: t('privacyClearTitle', label),
        message: t('privacyClearMessage'),
        confirmLabel: t('privacyClear'),
        danger: true,
      });
      if (!ok) return;
      await run();
      counts = null;
      ctx.render();
      toast(t('privacyCleared', label), { tone: 'ok' });
    },
  });
}

export function buildPrivacy(ctx: OptionsContext): HTMLElement {
  const { state } = ctx;
  const s = state.settings;
  if (!counts && !loading) {
    loading = true;
    void load().then((c) => {
      counts = c;
      loading = false;
      ctx.render();
    });
  }
  const c = counts;
  const active = state.all.filter(isActive);
  const deviceOnly = active.filter((p) => p.localOnly).length;
  const synced = active.length - deviceOnly;
  const { local } = splitExtras(state.extras);
  const deviceValues = Object.values(local.values).reduce((n, v) => n + Object.keys(v).length, 0);
  const syncWhere =
    state.sync?.mode === 'sync' ? t('privacyWhereSync') : t('privacyWhereThisDevice');
  const here = t('privacyWhereThisDevice');
  const n = (v: number | undefined): string => (v === undefined ? '…' : formatNumber(v));

  const table = h(
    'table',
    { class: 'var-table privacy-table' },
    h(
      'thead',
      {},
      h(
        'tr',
        {},
        h('th', { attrs: { scope: 'col' }, text: t('privacyWhat') }),
        h('th', { attrs: { scope: 'col' }, text: t('privacyWhere') }),
        h('th', { attrs: { scope: 'col' }, text: t('privacyAmount') }),
        h('th', { attrs: { scope: 'col', 'aria-label': t('variableActions') } }),
      ),
    ),
    h(
      'tbody',
      {},
      row(t('privacyPrompts'), syncWhere, formatNumber(synced), null),
      row(t('privacyDevicePrompts'), here, formatNumber(deviceOnly), null),
      row(
        t('privacyExtras'),
        c?.extrasLocal || state.sync?.mode !== 'sync' ? here : t('privacyWhereSync'),
        t('privacyBytes', formatNumber(Math.round((c?.extrasBytes ?? 0) / 1024))),
        null,
      ),
      row(t('privacyDeviceExtras'), here, formatNumber(local.blocks.length + deviceValues), null),
      row(
        t('privacyStats'),
        here,
        n(c?.stats),
        clearButton(ctx, t('privacyStats'), clearUsageStats),
      ),
      row(
        t('privacyHistory'),
        here,
        n(c?.history),
        clearButton(ctx, t('privacyHistory'), clearUsageHistory),
      ),
      row(
        t('privacyValues'),
        here,
        n(c?.values),
        clearButton(ctx, t('privacyValues'), clearLastValues),
      ),
      row(
        t('privacyRecent'),
        here,
        n(c?.recent),
        clearButton(ctx, t('privacyRecent'), clearRecentSearches),
      ),
      row(t('privacyRuns'), here, n(c?.runs), clearButton(ctx, t('privacyRuns'), clearRuns)),
      row(
        t('privacyDrafts'),
        here,
        n(c?.drafts),
        clearButton(ctx, t('privacyDrafts'), async () => {
          await Promise.all([clearEditorDraft(), clearCapture()]);
        }),
      ),
      row(
        t('privacyUndo'),
        t('privacyWhereSession'),
        n(c?.undo),
        clearButton(ctx, t('privacyUndo'), async () => {
          await clearUndo();
        }),
      ),
      row(t('privacyDiagnostics'), t('privacyWhereSession'), n(c?.diagnostics), null),
    ),
  );

  const days = selectEl(
    [7, 14, 30, 90, 180, 365].map((d) => ({ value: String(d), label: t('privacyDays', d) })),
    String(s.historyDays),
    (v) => void apply(ctx, { historyDays: Number(v) }),
    'input',
  );

  return h(
    'div',
    { class: 'privacy' },
    h('header', { class: 'page-head' }, h('h1', { text: t('navPrivacy') })),
    h('div', { class: 'banner info', text: t('privacyPromise') }),
    section(
      t('privacyInventory'),
      t('privacyInventoryHelp'),
      h('div', { class: 'table-wrap' }, table),
    ),
    section(
      t('privacyControls'),
      null,
      toggle(
        t('privacyHistoryToggle'),
        s.historyEnabled,
        (v) => void apply(ctx, { historyEnabled: v }),
        {
          help: t('privacyHistoryHelp'),
        },
      ),
      s.historyEnabled ? field(t('privacyRetention'), days) : null,
      toggle(t('privacyStatsToggle'), s.statsEnabled, (v) => void apply(ctx, { statsEnabled: v }), {
        help: t('privacyStatsHelp'),
      }),
      toggle(
        t('settingsContextRanking'),
        s.contextRanking,
        (v) => void apply(ctx, { contextRanking: v }),
        {
          help: t('settingsContextRankingHelp'),
        },
      ),
    ),
    section(t('privacyNotVaultTitle'), t('variablesNotVault')),
    section(t('privacyNetworkTitle'), t('privacyNetwork')),
  );
}
