// Pure validation/normalization for settings inputs. No DOM, no chrome, so it is unit-testable.

import { DEFAULT_FOCUS_ICON_ALLOWLIST, DEFAULT_SETTINGS } from './constants';
import type { FocusIconMode, ManagedPolicy, Settings } from './types';

const COMMON_SINGLE = new Set(['/', '@', '#', '.', ',', ';', ':', '-', '_', '!', '?']);

export type TriggerError = 'empty' | 'whitespace' | 'length';

/**
 * Result codes, not sentences: this module stays pure (no chrome.i18n), and each surface maps
 * the code to a localized message.
 */
export interface TriggerValidation {
  ok: boolean;
  error?: TriggerError;
  /** Non-blocking caution: a single common char likely to fire accidentally. */
  warning?: 'common-single';
}

/** Trigger must be 1–3 visible characters, no whitespace, non-empty. */
export function validateTriggerSequence(sequence: string): TriggerValidation {
  if (sequence.length === 0) return { ok: false, error: 'empty' };
  if (/\s/.test(sequence)) return { ok: false, error: 'whitespace' };
  const codePoints = [...sequence];
  if (codePoints.length > 3) return { ok: false, error: 'length' };
  if (codePoints.length === 1 && COMMON_SINGLE.has(codePoints[0]!)) {
    return { ok: true, warning: 'common-single' };
  }
  return { ok: true };
}

/**
 * Normalize a blocklist entry to a bare hostname (strip scheme/path/query/port,
 * lowercase). Returns null when nothing usable remains. The content script gates on
 * `location.hostname`, so entries must match that shape.
 */
export function normalizeHostname(input: string): string | null {
  let value = input.trim().toLowerCase();
  if (value === '') return null;
  value = value.replace(/^[a-z][a-z0-9+.-]*:\/\//, ''); // scheme://
  value = value.split('/')[0] ?? value; // path
  value = value.split('?')[0] ?? value; // query
  value = value.split('#')[0] ?? value; // hash
  value = value.replace(/^(\*\.|\.)+/, ''); // "*.example.com" means the domain and subdomains
  if (value === '') return null;
  // Let the URL parser do the rest, so the entry has exactly the shape of location.hostname:
  // port dropped, IPv6 kept in brackets, Unicode domains in punycode. Unparseable: rejected.
  try {
    const host = new URL(`https://${value}`).hostname.replace(/\.+$/, '');
    return host === '' ? null : host;
  } catch {
    return null;
  }
}

/**
 * Normalize a list of raw host inputs to deduped, cleaned hostnames, preserving order.
 * Reuses normalizeHostname per entry so the allowlist and blocklist share one rule.
 */
export function normalizeHostList(inputs: Iterable<string>): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const raw of inputs) {
    const host = normalizeHostname(raw);
    if (host && !seen.has(host)) {
      seen.add(host);
      out.push(host);
    }
  }
  return out;
}

/**
 * Focus-icon allowlist matching rule: an entry matches the hostname itself AND any of its
 * subdomains, but NOT a parent domain. Formally, `hostname === entry` or `hostname` ends
 * with `"." + entry`. So `claude.ai` matches `claude.ai` and `app.claude.ai`, while
 * `gemini.google.com` matches `gemini.google.com` but NOT `mail.google.com` or `google.com`.
 */
export function hostnameMatchesEntry(hostname: string, entry: string): boolean {
  // "example.com." (fully qualified, trailing dot) is the same site as "example.com".
  const h = hostname.trim().toLowerCase().replace(/\.+$/, '');
  const e = entry.trim().toLowerCase().replace(/\.+$/, '');
  if (h === '' || e === '') return false;
  return h === e || h.endsWith(`.${e}`);
}

/** True when `hostname` matches any entry in the allowlist by {@link hostnameMatchesEntry}. */
export function hostnameInAllowlist(hostname: string, allowlist: readonly string[]): boolean {
  return allowlist.some((entry) => hostnameMatchesEntry(hostname, entry));
}

/**
 * Whether Prompt Vault is disabled on this frame. Uses the SAME host-or-subdomain rule as the
 * allowlist (so blocking `google.com` also blocks `mail.google.com`), and checks the top-level
 * page too, so an editor embedded in an iframe on a blocked site is blocked as well.
 */
export function isHostBlocked(
  blocklist: readonly string[],
  hostname: string,
  topHostname: string | null = null,
): boolean {
  if (hostnameInAllowlist(hostname, blocklist)) return true;
  return topHostname !== null && topHostname !== '' && hostnameInAllowlist(topHostname, blocklist);
}

/** The effective blocklist: the user's entries plus any admin-forced entries. */
export function effectiveBlocklist(settings: Settings, policy: ManagedPolicy): string[] {
  return normalizeHostList([...settings.blocklist, ...(policy.forcedBlocklist ?? [])]);
}

/** Whether the floating focus icon should appear on `hostname` given the mode + allowlist. */
export function focusIconAllowsHost(
  mode: FocusIconMode,
  allowlist: readonly string[],
  hostname: string,
): boolean {
  if (mode === 'off') return false;
  if (mode === 'all') return true;
  return hostnameInAllowlist(hostname, allowlist);
}

/**
 * Backfill settings read from storage to the current shape. Fields absent in data written
 * before they existed read as their default, on every read path (primary read AND LKG
 * recovery). The one non-static default is `focusIconMode`: when absent (a pre-v1.0.2
 * vault) it is DERIVED from the legacy `showFocusIcon` boolean so existing users keep their
 * exact behavior: `false` -> "off", `true`/absent -> "all". Fresh installs are seeded with
 * `focusIconMode: "allowlist"` in DEFAULT_SETTINGS, so the field is present and the derive
 * never runs for them.
 */
export function normalizeSettings(raw: Partial<Settings> | undefined): Settings {
  const s = raw ?? {};
  const pick = <T extends string>(value: unknown, allowed: readonly T[], fallback: T): T =>
    allowed.includes(value as T) ? (value as T) : fallback;
  return {
    ...DEFAULT_SETTINGS,
    ...s,
    focusIconMode: s.focusIconMode ?? (s.showFocusIcon === false ? 'off' : 'all'),
    focusIconAllowlist: s.focusIconAllowlist ?? [...DEFAULT_FOCUS_ICON_ALLOWLIST],
    blocklist: Array.isArray(s.blocklist) ? s.blocklist : [],
    acceptKeys: pick(s.acceptKeys, ['enter-tab', 'tab'] as const, DEFAULT_SETTINGS.acceptKeys),
    theme: pick(s.theme, ['auto', 'light', 'dark'] as const, DEFAULT_SETTINGS.theme),
    density: pick(s.density, ['compact', 'comfortable'] as const, DEFAULT_SETTINGS.density),
    defaultSort: pick(
      s.defaultSort,
      ['recent', 'most-used', 'alphabetical', 'created'] as const,
      DEFAULT_SETTINGS.defaultSort,
    ),
    historyDays:
      typeof s.historyDays === 'number' && Number.isFinite(s.historyDays)
        ? Math.min(365, Math.max(1, Math.round(s.historyDays)))
        : DEFAULT_SETTINGS.historyDays,
    contextRanking: s.contextRanking !== false,
    historyEnabled: s.historyEnabled !== false,
    statsEnabled: s.statsEnabled !== false,
  };
}

/** Apply the admin policy on top of user settings (what the content script actually obeys). */
export function effectiveSettings(settings: Settings, policy: ManagedPolicy): Settings {
  return {
    ...settings,
    blocklist: effectiveBlocklist(settings, policy),
    rememberValues: settings.rememberValues && policy.disableRememberValues !== true,
  };
}
