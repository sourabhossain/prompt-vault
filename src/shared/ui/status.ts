import { formatNumber, t } from '../i18n';
import type { StorageWarning } from '../storage';
import type { SyncStatus } from '../types';
import { h } from './dom';

// Shared, localized status UI: storage warnings and the sync status pill/meter.

export function warningText(warning: StorageWarning): string {
  switch (warning.kind) {
    case 'quota-fallback':
      return t('warnQuotaFallback');
    case 'sync-restored':
      return t('warnSyncRestored');
    case 'recovered-from-cache':
      return t('warnRecovered');
    case 'data-lost':
      return t('warnDataLost');
  }
}

export function warningTone(warning: StorageWarning): 'warn' | 'ok' | 'info' | 'error' {
  if (warning.kind === 'quota-fallback') return 'warn';
  if (warning.kind === 'sync-restored') return 'ok';
  if (warning.kind === 'data-lost') return 'error';
  return 'info';
}

export function syncLabel(status: SyncStatus): string {
  if (status.mode === 'sync') return status.pending ? t('syncPending') : t('syncOn');
  if (status.mode === 'managed-local') return t('syncManaged');
  return t('syncLocal');
}

/** Compact pill: "Synced" / "This device only". */
export function syncPill(status: SyncStatus, onClick?: () => void): HTMLElement {
  const tone = status.mode === 'sync' && !status.pending ? 'ok' : 'warn';
  const label = syncLabel(status);
  const el = h(
    onClick ? 'button' : 'span',
    {
      class: `pill pill-${tone}`,
      attrs: onClick
        ? { type: 'button', title: t('syncPillTitle') }
        : { title: t('syncPillTitle') },
    },
    h('span', { class: 'pill-dot', attrs: { 'aria-hidden': 'true' } }),
    h('span', { class: 'pill-label', text: label }),
  );
  if (onClick) el.addEventListener('click', onClick);
  return el;
}

/** Usage meter for the sync quota. */
export function syncMeter(status: SyncStatus): HTMLElement {
  const pct = Math.min(100, Math.round((status.bytes / status.quota) * 100));
  const kb = (n: number): string => formatNumber(Math.round(n / 102.4) / 10);
  const meter = h('div', {
    class: `meter ${pct >= 80 ? 'meter-warn' : ''}`,
    attrs: {
      role: 'meter',
      'aria-valuemin': '0',
      'aria-valuemax': '100',
      'aria-valuenow': String(pct),
      'aria-label': t('syncMeterLabel'),
    },
  });
  meter.append(h('span', { class: 'meter-fill', attrs: { style: `width:${pct}%` } }));
  return h(
    'div',
    { class: 'meter-wrap' },
    meter,
    h('div', {
      class: 'meter-text',
      text: t('syncMeterText', kb(status.bytes), kb(status.quota), pct),
    }),
  );
}
