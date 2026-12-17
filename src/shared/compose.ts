import { applyFilter, type TextFilter } from './variables';
import type { Block } from './types';

// Composition: expand reusable blocks ({{block:key}}) and global variables
// ({{profile.key}}, optionally {{profile.key|upper}}) before the template engine runs.
// Pure, deterministic and bounded: blocks may reference blocks, but a cycle, an expansion
// deeper than MAX_DEPTH or longer than MAX_CHARS stops and is reported, never loops.
// A reference that cannot be resolved stays in the text verbatim, so it is visible instead of
// silently disappearing, and is reported to the caller (playground, health check, editor).

/**
 * MAX_EXPANSIONS bounds the total number of block expansions in one compose. Without it,
 * blocks that fan out to empty text (say 9 references per level, 8 levels deep) never trip
 * MAX_CHARS and expand exponentially, which hangs the page or the service worker.
 */
export const COMPOSE_LIMITS = { MAX_DEPTH: 8, MAX_CHARS: 200_000, MAX_EXPANSIONS: 10_000 } as const;

export type ComposeIssue =
  | { kind: 'missing-block'; key: string }
  | { kind: 'circular-block'; chain: string[] }
  | { kind: 'too-deep'; key: string }
  | { kind: 'too-long' }
  | { kind: 'missing-variable'; key: string };

export interface ComposeContext {
  blocks: readonly Block[];
  /** Resolved global variable values for the active profile (null: no profile). */
  variables: Readonly<Record<string, string>> | null;
}

export interface ComposeResult {
  text: string;
  issues: ComposeIssue[];
  /** Block keys that were expanded (first-seen order). */
  blocksUsed: string[];
  /** Variable keys referenced (first-seen order), resolved or not. */
  variablesUsed: string[];
}

const REF_RE =
  /\{\{\s*(?:block:([a-z0-9][a-z0-9-]{0,47})|profile\.([a-z0-9][a-z0-9_-]{0,39})(?:\s*\|\s*(upper|lower|capitalize|trim))?)\s*\}\}/g;

/** Block keys and variable keys a body references directly (not following blocks). */
export function directReferences(body: string): { blocks: string[]; variables: string[] } {
  const blocks = new Set<string>();
  const variables = new Set<string>();
  for (const m of body.matchAll(REF_RE)) {
    if (m[1]) blocks.add(m[1]);
    else if (m[2]) variables.add(m[2]);
  }
  return { blocks: [...blocks], variables: [...variables] };
}

export function composeTemplate(body: string, ctx: ComposeContext): ComposeResult {
  const byKey = new Map(ctx.blocks.map((b) => [b.key, b]));
  const issues: ComposeIssue[] = [];
  const reported = new Set<string>();
  const blocksUsed: string[] = [];
  const variablesUsed: string[] = [];
  const report = (issue: ComposeIssue, key: string): void => {
    if (reported.has(key)) return;
    reported.add(key);
    issues.push(issue);
  };
  let tooLong = false;
  let expansions = 0;

  const expand = (text: string, chain: string[]): string => {
    let out = '';
    let last = 0;
    for (const m of text.matchAll(REF_RE)) {
      if (tooLong) break;
      out += text.slice(last, m.index);
      last = m.index + m[0].length;
      const [whole, blockKey, varKey, filter] = m;
      if (blockKey) {
        const block = byKey.get(blockKey);
        if (!block) {
          report({ kind: 'missing-block', key: blockKey }, `mb:${blockKey}`);
          out += whole;
        } else if (chain.includes(blockKey)) {
          report({ kind: 'circular-block', chain: [...chain, blockKey] }, `cb:${blockKey}`);
          out += whole;
        } else if (chain.length >= COMPOSE_LIMITS.MAX_DEPTH) {
          report({ kind: 'too-deep', key: blockKey }, `td:${blockKey}`);
          out += whole;
        } else if (++expansions > COMPOSE_LIMITS.MAX_EXPANSIONS) {
          tooLong = true;
          break;
        } else {
          if (!blocksUsed.includes(blockKey)) blocksUsed.push(blockKey);
          out += expand(block.body, [...chain, blockKey]);
        }
      } else if (varKey) {
        if (!variablesUsed.includes(varKey)) variablesUsed.push(varKey);
        const value =
          ctx.variables && Object.hasOwn(ctx.variables, varKey) ? ctx.variables[varKey] : undefined;
        if (value === undefined || value === '') {
          report({ kind: 'missing-variable', key: varKey }, `mv:${varKey}`);
          out += whole;
        } else out += applyFilter(value, filter as TextFilter | undefined);
      }
      if (out.length > COMPOSE_LIMITS.MAX_CHARS) {
        tooLong = true;
        break;
      }
    }
    out += text.slice(last);
    return out;
  };

  let text = expand(body, []);
  if (tooLong || text.length > COMPOSE_LIMITS.MAX_CHARS) {
    text = text.slice(0, COMPOSE_LIMITS.MAX_CHARS);
    issues.push({ kind: 'too-long' });
  }
  return { text, issues, blocksUsed, variablesUsed };
}

/**
 * Every block that (directly or through other blocks) references `key`, and every prompt body
 * that does: what changes when that block changes.
 */
export function blockDependents(
  key: string,
  blocks: readonly Block[],
  bodies: ReadonlyArray<{ id: string; body: string }>,
): { blocks: string[]; prompts: string[] } {
  const users = new Set<string>([key]);
  let grew = true;
  while (grew) {
    grew = false;
    for (const b of blocks) {
      if (users.has(b.key)) continue;
      if (directReferences(b.body).blocks.some((k) => users.has(k))) {
        users.add(b.key);
        grew = true;
      }
    }
  }
  users.delete(key);
  const prompts = bodies
    .filter((p) => directReferences(p.body).blocks.some((k) => k === key || users.has(k)))
    .map((p) => p.id);
  return { blocks: [...users], prompts };
}

/** Replace every {{block:key}} in `body` with the block's current text (convert to static). */
export function inlineBlock(body: string, key: string, blockBody: string): string {
  return body.replace(
    new RegExp(`\\{\\{\\s*block:${key.replace(/[-]/g, '\\-')}\\s*\\}\\}`, 'g'),
    () => blockBody,
  );
}

/** Rename references from one block key to another. */
export function renameBlockRefs(body: string, from: string, to: string): string {
  return body.replace(
    new RegExp(`\\{\\{(\\s*)block:${from.replace(/[-]/g, '\\-')}(\\s*)\\}\\}`, 'g'),
    (_m, a: string, b: string) => `{{${a}block:${to}${b}}}`,
  );
}
