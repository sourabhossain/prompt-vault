import { t, uiLocale } from './i18n';

// Compact relative-time formatting for the "last used" meta line, e.g. "just now", "5m ago",
// "2h ago", "3d ago". Beyond 30 days it falls back to a short absolute date ("Jan 15", or
// "Jan 15, 2024" when the year differs). Localized via the browser UI locale. Pure: takes both
// timestamps as arguments so it is fully deterministic and unit-testable (no ambient clock).

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/**
 * @param fromMs  the past timestamp (e.g. prompt.lastUsedAt)
 * @param nowMs   the reference "now"
 * @param locale  BCP-47 locale (defaults to the browser UI locale)
 */
export function formatRelativeTime(fromMs: number, nowMs: number, locale = uiLocale()): string {
  const diff = nowMs - fromMs;

  // Future timestamps (clock skew / sync races) and anything under ~45s read as "just now".
  if (diff < 45_000) return t('timeJustNow');

  const relative = new Intl.RelativeTimeFormat(locale, { style: 'narrow', numeric: 'always' });
  const minutes = Math.round(diff / MINUTE);
  if (minutes < 60) return relative.format(-minutes, 'minute');

  const hours = Math.round(diff / HOUR);
  if (hours < 24) return relative.format(-hours, 'hour');

  const days = Math.round(diff / DAY);
  if (days <= 30) return relative.format(-days, 'day');

  const from = new Date(fromMs);
  const now = new Date(nowMs);
  const sameYear = from.getFullYear() === now.getFullYear();
  return new Intl.DateTimeFormat(locale, {
    month: 'short',
    day: 'numeric',
    ...(sameYear ? {} : { year: 'numeric' }),
  }).format(from);
}
