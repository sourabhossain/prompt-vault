import { composeTemplate, type ComposeResult } from './compose';
import { activeProfile, readActiveContext, readExtras, type ActiveContext } from './extras';
import type { Extras, Prompt, SiteRule } from './types';

// What "using a prompt" means once workspaces exist: its body with reusable blocks and the
// active profile's global variables expanded. Shared by the service worker (in-page insertion),
// the popup and side panel (copy / insert), the playground and the workflow runner, so every
// surface inserts the same text.

export interface ResolveEnv {
  extras: Extras;
  active: ActiveContext;
}

export async function loadResolveEnv(): Promise<ResolveEnv> {
  const [extras, active] = await Promise.all([readExtras(), readActiveContext()]);
  return { extras, active };
}

/** Values {{profile.key}} resolves to right now (null when there is no profile). */
export function profileValues(env: ResolveEnv): Record<string, string> | null {
  return activeProfile(env.extras, env.active)?.values ?? null;
}

export function resolveBody(body: string, env: ResolveEnv): ComposeResult {
  return composeTemplate(body, { blocks: env.extras.blocks, variables: profileValues(env) });
}

/** A copy of the prompt whose body is ready for the template engine. */
export function resolvePrompt(prompt: Prompt, env: ResolveEnv): Prompt {
  const { text } = resolveBody(prompt.body, env);
  return text === prompt.body ? prompt : { ...prompt, body: text };
}

/**
 * The rule for a hostname: an exact rule, else the closest parent-domain rule
 * ("docs.example.com" uses a rule for "example.com").
 */
export function siteRuleFor(rules: readonly SiteRule[], host: string): SiteRule | null {
  const h = host.toLowerCase().replace(/\.$/, '');
  if (!h) return null;
  let best: SiteRule | null = null;
  for (const r of rules) {
    if ((h === r.host || h.endsWith(`.${r.host}`)) && (!best || r.host.length > best.host.length))
      best = r;
  }
  return best;
}
