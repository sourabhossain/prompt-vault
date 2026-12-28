import { plural, t, uiLocale } from '../i18n';
import { defaultPackFor, packToImport } from '../starterPacks';
import { importData, type StorageWarning } from '../storage';
import { button } from './dom';
import { toast } from './toast';

// "Add ready-made prompts" on the first-run page and in the empty toolbar popup: the starter pack
// in the interface language. One import runs at a time however many of these buttons are clicked,
// and the import skips prompts that are already there, so the pack is never added twice.

export interface StarterPackResult {
  ok: boolean;
  imported: number;
  warning?: StorageWarning;
}

let running: Promise<StarterPackResult> | null = null;

async function importPack(): Promise<StarterPackResult> {
  try {
    const res = await importData(packToImport(defaultPackFor(uiLocale())), 'merge');
    if (res.imported > 0) toast(plural('packAdded', res.imported), { tone: 'ok' });
    else toast(t('packNothingNew'), { tone: 'info' });
    return res.warning
      ? { ok: true, imported: res.imported, warning: res.warning }
      : { ok: true, imported: res.imported };
  } catch {
    toast(t('packAddFailed'), { tone: 'error' });
    return { ok: false, imported: 0 };
  }
}

/** Add the starter pack and say how it went (added, nothing new, or failed). */
export function addStarterPack(): Promise<StarterPackResult> {
  // Cleared in a later task, so a run that settles at once still blocks a second click first.
  running ??= importPack().finally(() => {
    running = null;
  });
  return running;
}

/**
 * A button that adds the starter pack. It is disabled while the import runs; when prompts were
 * added, `onAdded` decides what replaces it, otherwise it is enabled again (with focus back if it
 * had it) so the user can retry.
 */
export function starterPackButton(
  label: string,
  className: string,
  onAdded: (result: StarterPackResult) => void,
): HTMLButtonElement {
  const el = button(label, {
    class: className,
    onClick: () => {
      if (el.disabled) return;
      const hadFocus = document.activeElement === el;
      el.disabled = true;
      el.setAttribute('aria-busy', 'true');
      void addStarterPack().then((result) => {
        el.removeAttribute('aria-busy');
        if (result.ok && result.imported > 0) {
          onAdded(result);
          return;
        }
        el.disabled = false;
        if (hadFocus && el.isConnected) el.focus();
      });
    },
  });
  return el;
}
