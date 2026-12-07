import { composeTemplate, type ComposeIssue } from './compose';
import { IMPORT_LIMITS } from './importExport';
import { shortcutKey } from './shortcut';
import type { Block, Category, Prompt, Workspace } from './types';
import { conditionalsBalanced, parseToken } from './variables';

// Local prompt health check: deterministic rules only (no AI). Each issue says what is wrong in
// plain words through an i18n code; nothing is rewritten automatically.

export type HealthCode =
  | 'empty-body'
  | 'empty-title'
  | 'unbalanced-braces'
  | 'unknown-field-type'
  | 'unknown-builtin'
  | 'bad-reference'
  | 'unbalanced-conditional'
  | 'missing-block'
  | 'circular-block'
  | 'too-deep'
  | 'missing-variable'
  | 'duplicate-shortcut'
  | 'near-length-limit'
  | 'missing-category'
  | 'missing-workspace';

export interface HealthIssue {
  code: HealthCode;
  severity: 'error' | 'warning';
  /** The placeholder, key or shortcut concerned (shown verbatim). */
  detail?: string;
}

export interface HealthContext {
  blocks: readonly Block[];
  /** Global variable values of the active profile (keys with a value count as defined). */
  variables: Readonly<Record<string, string>> | null;
  prompts: readonly Prompt[];
  categories: readonly Category[];
  workspaces: readonly Workspace[];
}

const TOKEN_RE = /\{\{([^{}]{1,1000})\}\}/g;

function placeholderIssues(body: string): HealthIssue[] {
  const issues: HealthIssue[] = [];
  const opens = body.split('{{').length - 1;
  const closes = body.split('}}').length - 1;
  if (opens !== closes) issues.push({ code: 'unbalanced-braces', severity: 'warning' });
  for (const m of body.matchAll(TOKEN_RE)) {
    const inner = m[1]!.trim();
    if (parseToken(inner)) continue;
    if (/^block:|^profile\./.test(inner)) {
      // compose.ts handles valid ones; a malformed key is never resolved.
      if (
        !/^block:[a-z0-9][a-z0-9-]{0,47}$/.test(inner) &&
        !/^profile\.[a-z0-9][a-z0-9_-]{0,39}(\s*\|\s*(upper|lower|capitalize|trim))?$/.test(inner)
      )
        issues.push({ code: 'bad-reference', severity: 'error', detail: m[0] });
      continue;
    }
    if (inner.startsWith('@')) {
      issues.push({ code: 'unknown-builtin', severity: 'error', detail: m[0] });
      continue;
    }
    // {{name:word}} with an unknown one-word type is almost always a typo of long/bool/number.
    const colon = inner.indexOf(':');
    if (
      colon > 0 &&
      /^[a-z]+$/i.test(
        inner
          .slice(colon + 1)
          .split('=')[0]!
          .trim(),
      )
    )
      issues.push({ code: 'unknown-field-type', severity: 'warning', detail: m[0] });
  }
  if (!conditionalsBalanced(body))
    issues.push({ code: 'unbalanced-conditional', severity: 'error' });
  return issues;
}

function composeIssue(i: ComposeIssue): HealthIssue {
  switch (i.kind) {
    case 'missing-block':
      return { code: 'missing-block', severity: 'error', detail: i.key };
    case 'circular-block':
      return { code: 'circular-block', severity: 'error', detail: i.chain.join(' > ') };
    case 'too-deep':
      return { code: 'too-deep', severity: 'error', detail: i.key };
    case 'too-long':
      return { code: 'near-length-limit', severity: 'warning' };
    case 'missing-variable':
      return { code: 'missing-variable', severity: 'warning', detail: i.key };
  }
}

/** Issues for one prompt (title + body + metadata). */
export function checkPromptHealth(
  p: Pick<Prompt, 'id' | 'title' | 'body' | 'category' | 'shortcut' | 'workspace'>,
  ctx: HealthContext,
): HealthIssue[] {
  const issues: HealthIssue[] = [];
  if (p.body.trim() === '') issues.push({ code: 'empty-body', severity: 'error' });
  if (p.title.trim() === '') issues.push({ code: 'empty-title', severity: 'warning' });
  issues.push(...checkTemplateHealth(p.body, ctx));
  if (p.body.length >= IMPORT_LIMITS.BODY_CHARS * 0.9)
    issues.push({ code: 'near-length-limit', severity: 'warning' });
  if (p.shortcut) {
    const key = shortcutKey(p.shortcut);
    const clash = ctx.prompts.some(
      (o) => o.id !== p.id && !o.deletedAt && !!o.shortcut && shortcutKey(o.shortcut) === key,
    );
    if (clash) issues.push({ code: 'duplicate-shortcut', severity: 'error', detail: p.shortcut });
  }
  if (!ctx.categories.some((c) => c.id === p.category))
    issues.push({ code: 'missing-category', severity: 'warning' });
  if (p.workspace && !ctx.workspaces.some((w) => w.id === p.workspace))
    issues.push({ code: 'missing-workspace', severity: 'warning' });
  return dedupe(issues);
}

/** Template-only issues (placeholders, blocks, variables): blocks, workflow steps, the playground. */
export function checkTemplateHealth(
  body: string,
  ctx: Pick<HealthContext, 'blocks' | 'variables'>,
): HealthIssue[] {
  const issues = placeholderIssues(body);
  const composed = composeTemplate(body, { blocks: ctx.blocks, variables: ctx.variables });
  issues.push(...composed.issues.map(composeIssue));
  // Placeholders that only appear once blocks are expanded are checked too.
  if (composed.blocksUsed.length > 0)
    for (const i of placeholderIssues(composed.text))
      if (i.code !== 'unbalanced-braces') issues.push(i);
  return dedupe(issues);
}

function dedupe(issues: HealthIssue[]): HealthIssue[] {
  const seen = new Set<string>();
  return issues.filter((i) => {
    const k = `${i.code}|${i.detail ?? ''}`;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

/** Health of the whole active library: prompt id -> issues (only prompts with issues). */
export function libraryHealth(ctx: HealthContext): Map<string, HealthIssue[]> {
  const out = new Map<string, HealthIssue[]>();
  for (const p of ctx.prompts) {
    if (p.deletedAt) continue;
    const issues = checkPromptHealth(p, ctx);
    if (issues.length > 0) out.set(p.id, issues);
  }
  return out;
}
