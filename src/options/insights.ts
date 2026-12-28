import { categoryDisplayName } from '../shared/categoryName';
import { formatNumber, plural, t } from '../shared/i18n';
import { readInsights, readUsageStats } from '../shared/localData';
import { isActive } from '../shared/storage';
import { h, section } from '../shared/ui/dom';
import { renderEmpty } from '../shared/ui/promptRow';
import type { OptionsContext } from './context';

// Productivity insights from this device's own usage statistics. Nothing leaves the device;
// statistics can be turned off (Privacy) and the method is stated on the page.

/** Typing speed used for the time-saved estimate: 40 words a minute at ~5 characters a word. */
const CHARS_PER_MINUTE = 200;

let loaded: {
  insights: Awaited<ReturnType<typeof readInsights>>;
  stats: Awaited<ReturnType<typeof readUsageStats>>;
} | null = null;
let loading = false;
/** The numbers on screen were read for this render. */
let fresh = false;
/** The last read failed (nothing to show yet, and no endless "Loading"). */
let failed = false;

export const INSIGHTS_PART_ID = 'pv-insights';

/** The Insights part of the "Health and insights" page, under the Health check. */
function part(...children: Array<Node | null>): HTMLElement {
  return h(
    'section',
    { class: 'insights review-part', attrs: { id: INSIGHTS_PART_ID, tabindex: '-1' } },
    ...children,
  );
}

function bar(label: string, value: number, max: number, text: string): HTMLElement {
  const pct = max > 0 ? Math.max(2, Math.round((value / max) * 100)) : 0;
  const fill = h('span', { class: 'bar-fill' });
  fill.style.setProperty('--pct', `${pct}%`);
  return h(
    'li',
    { class: 'bar-row' },
    h('span', { class: 'bar-label', text: label }),
    h('span', { class: 'bar-track', attrs: { 'aria-hidden': 'true' } }, fill),
    h('span', { class: 'bar-value num', text }),
  );
}

function minutes(chars: number): string {
  const m = Math.round(chars / CHARS_PER_MINUTE);
  return m >= 60
    ? t('insightHours', formatNumber(Math.round(m / 6) / 10))
    : t('insightMinutes', formatNumber(m));
}

export function buildInsights(ctx: OptionsContext): HTMLElement {
  const { state } = ctx;
  const head = h('header', { class: 'part-head' }, h('h2', { text: t('navInsights') }));
  if (!state.settings.statsEnabled)
    return part(head, renderEmpty(t('insightsOff'), null, t('insightsOffHint')));
  if (!fresh && !loading) {
    loading = true;
    void Promise.all([readInsights(), readUsageStats()])
      .then(
        ([insights, stats]) => {
          loaded = { insights, stats };
          failed = false;
        },
        () => {
          // Keep the last numbers if there are any. The next render of the page tries again;
          // this one does not, so a read that keeps failing cannot loop.
          failed = true;
        },
      )
      .then(() => {
        loading = false;
        fresh = true;
        ctx.render();
        // Fresh numbers on the next render. Until they arrive the last ones stay on screen, so a
        // change in the Health check above does not make this part shrink to "Loading" and back.
        setTimeout(() => (fresh = false), 0);
      });
  }
  if (!loaded && failed)
    return part(head, h('p', { class: 'subtle', text: t('toastActionFailed') }));
  if (!loaded) {
    const waiting = part(head, h('p', { class: 'subtle', text: t('loading') }));
    waiting.setAttribute('aria-busy', 'true');
    return waiting;
  }
  const { insights, stats } = loaded;
  const active = state.all.filter(isActive);
  const used = active
    .map((p) => ({ p, n: Math.max(p.usageCount, stats[p.id]?.u ?? 0) }))
    .filter((r) => r.n > 0)
    .sort((a, b) => b.n - a.n);
  const top = used.slice(0, 8);
  const hosts = new Map<string, number>();
  for (const s of Object.values(stats))
    for (const [host, n] of Object.entries(s.h ?? {})) hosts.set(host, (hosts.get(host) ?? 0) + n);
  const topHosts = [...hosts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6);
  const cats = new Map<string, number>();
  for (const p of active) cats.set(p.category, (cats.get(p.category) ?? 0) + 1);
  const catName = (id: string): string => {
    const category = state.categories.find((c) => c.id === id);
    return category ? categoryDisplayName(category) : t('categoryGeneral');
  };
  const unused = active.length - used.length;
  // Nothing inserted on this device yet: one line on how the numbers start, not four zeros.
  const counted = insights.total.inserts > 0;
  return part(
    head,
    !counted
      ? h('p', { class: 'subtle', text: t('insightNoneYet') })
      : h(
          'div',
          { class: 'stat-grid' },
          h(
            'div',
            { class: 'stat' },
            h('span', { class: 'stat-value num', text: formatNumber(insights.thisWeek.inserts) }),
            h('span', { class: 'stat-label', text: t('insightThisWeek') }),
          ),
          h(
            'div',
            { class: 'stat' },
            h('span', { class: 'stat-value num', text: formatNumber(insights.total.inserts) }),
            h('span', { class: 'stat-label', text: t('insightTotal') }),
          ),
          h(
            'div',
            { class: 'stat' },
            h('span', { class: 'stat-value num', text: minutes(insights.total.chars) }),
            h('span', { class: 'stat-label', text: t('insightSaved') }),
          ),
          h(
            'div',
            { class: 'stat' },
            h('span', { class: 'stat-value num', text: formatNumber(unused) }),
            h('span', { class: 'stat-label', text: t('insightUnused') }),
          ),
        ),
    section(
      t('insightTop'),
      null,
      top.length > 0
        ? h(
            'ul',
            { class: 'bars' },
            ...top.map(({ p, n }) => bar(p.title || t('untitled'), n, top[0]!.n, formatNumber(n))),
          )
        : h('p', { class: 'subtle', text: t('insightNoUse') }),
    ),
    topHosts.length > 0
      ? section(
          t('insightSites'),
          t('insightSitesHelp'),
          h(
            'ul',
            { class: 'bars' },
            ...topHosts.map(([host, n]) => bar(host, n, topHosts[0]![1], formatNumber(n))),
          ),
        )
      : null,
    section(
      t('insightCategories'),
      null,
      h(
        'ul',
        { class: 'bars' },
        ...[...cats.entries()]
          .sort((a, b) => b[1] - a[1])
          .map(([id, n]) =>
            bar(catName(id), n, Math.max(...cats.values()), plural('categoryCount', n)),
          ),
      ),
    ),
    section(
      t('insightMethodTitle'),
      null,
      h('p', { class: 'subtle', text: t('insightMethod', CHARS_PER_MINUTE) }),
    ),
  );
}
