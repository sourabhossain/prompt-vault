import { t } from '../shared/i18n';
import { toast } from '../shared/ui/toast';

// Page-wide Undo for the last few reversible actions (delete, bulk edits, workspace and block
// changes). The toast's Undo button and Ctrl/Cmd+Z (outside text fields) run the same entry.
// Entries live only in this page's memory; nothing is stored.

interface Entry {
  label: string;
  run: () => Promise<void>;
}

const stack: Entry[] = [];
const MAX = 20;

/** Register an undoable action and show the toast offering it. */
export function offerUndo(message: string, run: () => Promise<void>): void {
  stack.push({ label: message, run });
  if (stack.length > MAX) stack.shift();
  toast(message, {
    action: { label: t('actionUndo'), run: () => void undoLast() },
  });
}

/** Undo the most recent action. Returns false when there is nothing to undo. */
export async function undoLast(): Promise<boolean> {
  const entry = stack.pop();
  if (!entry) {
    toast(t('undoNothing'), { tone: 'info' });
    return false;
  }
  try {
    await entry.run();
    toast(t('undoDone', entry.label), { tone: 'ok' });
  } catch {
    toast(t('toastActionFailed'), { tone: 'error' });
  }
  return true;
}

export function canUndo(): boolean {
  return stack.length > 0;
}
