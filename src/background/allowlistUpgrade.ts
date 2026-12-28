import { DEFAULT_FOCUS_ICON_ALLOWLIST } from '../shared/constants';
import { normalizeHostList } from '../shared/settingsRules';
import { reviseSettings } from '../shared/storage';

// One-time upgrade of the stored floating-icon allowlist after a release changed the default
// list. A stored list is the user's own (normalizeSettings never replaces it), so without this
// an existing user would keep hosts that now only redirect and never get the hosts that serve
// the same chat today. Pure helpers plus one small storage call, so the rules are unit-testable.
// No schema bump and no new stored field: older devices on the same sync account keep working.

/** The default list shipped from 1.0.2 (when the allowlist arrived) through 1.2.1. */
export const FOCUS_ICON_ALLOWLIST_1_0_2 = [
  'chatgpt.com',
  'chat.openai.com',
  'gemini.google.com',
  'claude.ai',
  'grok.com',
  'perplexity.ai',
  'copilot.microsoft.com',
  'chat.deepseek.com',
  'poe.com',
  'meta.ai',
  'chat.mistral.ai',
  'chat.qwen.ai',
  'kimi.com',
  'chat.z.ai',
  'huggingface.co',
  'lmarena.ai',
  't3.chat',
] as const;

/** The last release whose default was FOCUS_ICON_ALLOWLIST_1_0_2. */
export const LAST_VERSION_WITH_1_0_2_LIST = '1.2.1';

/**
 * Hosts whose chat moved after 1.2.1, each with the hosts that serve it now. Checked in
 * December 2026: lmarena.ai redirects to arena.ai; copilot.microsoft.com redirects to
 * copilot.com, and the work chat opens on copilot.cloud.microsoft and m365.cloud.microsoft.
 */
export const MOVED_CHAT_HOSTS: Readonly<Record<string, readonly string[]>> = {
  'lmarena.ai': ['arena.ai'],
  'copilot.microsoft.com': ['copilot.com', 'copilot.cloud.microsoft', 'm365.cloud.microsoft'],
};

/** Numeric compare of dotted extension versions, so "1.2.10" is newer than "1.2.9". */
export function compareVersions(a: string, b: string): number {
  const pa = a.split('.').map((n) => Number.parseInt(n, 10) || 0);
  const pb = b.split('.').map((n) => Number.parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const diff = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (diff !== 0) return diff < 0 ? -1 : 1;
  }
  return 0;
}

/** Whether this onInstalled event is an update from a release that shipped the old list. */
export function shouldUpgradeAllowlist(
  reason: string,
  previousVersion: string | undefined,
): boolean {
  if (reason !== 'update' || !previousVersion) return false;
  return compareVersions(previousVersion, LAST_VERSION_WITH_1_0_2_LIST) <= 0;
}

function sameHosts(list: readonly string[], other: readonly string[]): boolean {
  const set = new Set(list);
  return set.size === new Set(other).size && other.every((host) => set.has(host));
}

/**
 * The upgraded allowlist, or null when the list needs no change.
 *  - The untouched old default (the same hosts, in any order) becomes the current default, so
 *    the user ends up exactly where a fresh install starts.
 *  - Any other list is the user's own. For each moved host still in it, the hosts that serve
 *    that chat now are added right after it, and the old entry stays. A host the user removed
 *    is never brought back, and hosts that are simply new to the default are not added.
 */
export function upgradeFocusIconAllowlist(list: readonly string[]): string[] | null {
  const current = normalizeHostList(list);
  if (sameHosts(current, FOCUS_ICON_ALLOWLIST_1_0_2)) return [...DEFAULT_FOCUS_ICON_ALLOWLIST];
  const seen = new Set(current);
  const next: string[] = [];
  for (const host of current) {
    next.push(host);
    for (const successor of MOVED_CHAT_HOSTS[host] ?? []) {
      if (seen.has(successor)) continue;
      seen.add(successor);
      next.push(successor);
    }
  }
  return next.length === current.length ? null : next;
}

/**
 * Run the upgrade once, on the update from a release with the old list. Writes only when the
 * stored list changes. A device without a stored record reads the current default already, and
 * a vault served from the local backup copy at that moment is left alone (see reviseSettings):
 * that user keeps the old list, as before this upgrade existed. Resolves true when the list was
 * changed.
 */
export async function upgradeStoredAllowlist(
  reason: string,
  previousVersion: string | undefined,
): Promise<boolean> {
  if (!shouldUpgradeAllowlist(reason, previousVersion)) return false;
  return reviseSettings((settings) => {
    const next = upgradeFocusIconAllowlist(settings.focusIconAllowlist);
    return next ? { focusIconAllowlist: next } : null;
  });
}
