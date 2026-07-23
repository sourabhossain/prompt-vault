// Pure validation/normalization for settings inputs. No DOM, no chrome — unit-testable.

import { DEFAULT_FOCUS_ICON_ALLOWLIST, DEFAULT_SETTINGS } from './constants';
import type { FocusIconMode, Settings } from './types';

const COMMON_SINGLE = new Set(['/', '@', '#', '.', ',', ';', ':', '-', '_', '!', '?']);

export interface TriggerValidation {
  ok: boolean;
  error?: string;
  /** Non-blocking caution (e.g. a single common char likely to fire accidentally). */
  warning?: string;
}

/** Trigger must be 1–3 visible characters, no whitespace, non-empty. */
export function validateTriggerSequence(sequence: string): TriggerValidation {
  if (sequence.length === 0) return { ok: false, error: 'Trigger cannot be empty.' };
  if (/\s/.test(sequence)) return { ok: false, error: 'Trigger cannot contain whitespace.' };
  const codePoints = [...sequence];
  if (codePoints.length > 3) return { ok: false, error: 'Trigger must be 1–3 characters.' };
  if (codePoints.length === 1 && COMMON_SINGLE.has(codePoints[0]!)) {
    return {
      ok: true,
      warning: `"${sequence}" is a single common character and may fire while you type normally.`,
    };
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
  value = value.split(':')[0] ?? value; // port
  return value === '' ? null : value;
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
  const h = hostname.trim().toLowerCase();
  const e = entry.trim().toLowerCase();
  if (h === '' || e === '') return false;
  return h === e || h.endsWith(`.${e}`);
}

/** True when `hostname` matches any entry in the allowlist by {@link hostnameMatchesEntry}. */
export function hostnameInAllowlist(hostname: string, allowlist: readonly string[]): boolean {
  return allowlist.some((entry) => hostnameMatchesEntry(hostname, entry));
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
 * exact behavior — `false` -> "off", `true`/absent -> "all". Fresh installs are seeded with
 * `focusIconMode: "allowlist"` in DEFAULT_SETTINGS, so the field is present and the derive
 * never runs for them.
 */
export function normalizeSettings(raw: Partial<Settings> | undefined): Settings {
  const s = raw ?? {};
  return {
    ...DEFAULT_SETTINGS,
    ...s,
    focusIconMode: s.focusIconMode ?? (s.showFocusIcon === false ? 'off' : 'all'),
    focusIconAllowlist: s.focusIconAllowlist ?? [...DEFAULT_FOCUS_ICON_ALLOWLIST],
  };
}
