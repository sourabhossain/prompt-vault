import { STORAGE_KEYS } from './constants';
import type { Workflow, WorkflowRun } from './types';

// Progress through workflows, kept on this device so a run survives closing the page or a
// browser restart. A run only records which step the user is on and what they marked done or
// skipped; it never sends, submits or reads anything from a page.

type Runs = Record<string, WorkflowRun>;

function clean(v: unknown): Runs {
  const out: Runs = {};
  if (!v || typeof v !== 'object') return out;
  for (const [id, r] of Object.entries(v as Record<string, unknown>)) {
    if (id === '__proto__' || id in Object.prototype || !r || typeof r !== 'object') continue;
    const run = r as Partial<WorkflowRun>;
    if (typeof run.step !== 'number') continue;
    out[id] = {
      workflowId: id,
      step: Math.max(0, Math.floor(run.step)),
      done: Array.isArray(run.done) ? run.done.filter((x) => typeof x === 'string') : [],
      skipped: Array.isArray(run.skipped) ? run.skipped.filter((x) => typeof x === 'string') : [],
      startedAt: typeof run.startedAt === 'number' ? run.startedAt : 0,
      updatedAt: typeof run.updatedAt === 'number' ? run.updatedAt : 0,
    };
  }
  return out;
}

export async function readRuns(): Promise<Runs> {
  const res = await chrome.storage.local.get(STORAGE_KEYS.workflowRuns);
  return clean(res[STORAGE_KEYS.workflowRuns]);
}

export async function saveRun(run: WorkflowRun | null, workflowId: string): Promise<void> {
  const runs = await readRuns();
  if (run) runs[workflowId] = { ...run, updatedAt: Date.now() };
  else delete runs[workflowId];
  await chrome.storage.local.set({ [STORAGE_KEYS.workflowRuns]: runs });
}

export async function clearRuns(): Promise<void> {
  await chrome.storage.local.remove(STORAGE_KEYS.workflowRuns);
}

export function startRun(w: Workflow, now = Date.now()): WorkflowRun {
  return { workflowId: w.id, step: 0, done: [], skipped: [], startedAt: now, updatedAt: now };
}

/** Move to the next step after marking the current one done or skipped. */
export function advance(run: WorkflowRun, w: Workflow, how: 'done' | 'skip'): WorkflowRun {
  const step = w.steps[run.step];
  if (!step) return run;
  const done = run.done.filter((x) => x !== step.id);
  const skipped = run.skipped.filter((x) => x !== step.id);
  (how === 'done' ? done : skipped).push(step.id);
  return { ...run, done, skipped, step: Math.min(run.step + 1, w.steps.length) };
}

export function back(run: WorkflowRun): WorkflowRun {
  return { ...run, step: Math.max(0, run.step - 1) };
}

export function isFinished(run: WorkflowRun, w: Workflow): boolean {
  return run.step >= w.steps.length;
}
