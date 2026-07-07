// Compact relative-time formatting for the "last used" meta line, e.g. "just now", "5m ago",
// "2h ago", "3d ago". Beyond 30 days it falls back to a short absolute date ("Jan 15", or
// "Jan 15, 2024" when the year differs). Pure: takes both timestamps as arguments so it is
// fully deterministic and unit-testable (no ambient clock).

const RELATIVE = new Intl.RelativeTimeFormat('en', { style: 'narrow', numeric: 'always' });
const ABS_DATE = new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric' });

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/**
 * @param fromMs  the past timestamp (e.g. prompt.lastUsedAt)
 * @param nowMs   the reference "now"
 */
export function formatRelativeTime(fromMs: number, nowMs: number): string {
  const diff = nowMs - fromMs;

  // Future timestamps (clock skew / sync races) and anything under ~45s read as "just now".
  if (diff < 45_000) return 'just now';

  const minutes = Math.round(diff / MINUTE);
  if (minutes < 60) return RELATIVE.format(-minutes, 'minute');

  const hours = Math.round(diff / HOUR);
  if (hours < 24) return RELATIVE.format(-hours, 'hour');

  const days = Math.round(diff / DAY);
  if (days <= 30) return RELATIVE.format(-days, 'day');

  const from = new Date(fromMs);
  const now = new Date(nowMs);
  return from.getFullYear() === now.getFullYear()
    ? ABS_DATE.format(from)
    : `${ABS_DATE.format(from)}, ${from.getFullYear()}`;
}
