import { DEFAULT_SETTINGS } from '../shared/constants';
import { sendMessage } from '../shared/messages';
import { searchPrompts, sortPrompts } from '../shared/search';
import type { Prompt, Settings } from '../shared/types';
import { insertText } from './insertion';
import type { TextField } from './insertion/textField';
import { isUnsupportedEditor } from './insertion/unsupportedEditors';
import { asTextField, caretRect, textBeforeCaret } from './trigger/caret';
import { caretRectCE, editingHostOf, matchTriggerCE } from './trigger/contentEditable';
import { matchTrigger, type TriggerMatch } from './trigger/detector';
import { SuggestionPopup } from './ui/suggestionPopup';

const MAX_ITEMS = 8;
const FILTER_DEBOUNCE_MS = 40;

// Injected into EVERY frame (all_frames: true). Initialization stays fully lazy:
//   - load time: attach ONE passive `input` listener; nothing else.
//   - first input into an editable surface: the FIRST storage read (settings).
//   - first trigger match: create the Shadow DOM host, fetch prompts, attach nav/scroll.
// A frame the user never types into does zero storage reads and builds no DOM.

type Surface =
  { kind: 'textfield'; el: TextField } | { kind: 'contenteditable'; host: HTMLElement };

let disabled = false;
let settings: Settings | null = null;
let initPromise: Promise<boolean> | null = null;

let popup: SuggestionPopup | null = null;
let popupListenersAttached = false;
let activeSurface: Surface | null = null;
let activeMatch: TriggerMatch | null = null;
let triggerActive = false;
let cachedPrompts: Prompt[] = [];
let filterTimer: number | undefined;

// --- Storage access — strictly via the background worker (never chrome.storage) -------

async function fetchSettings(): Promise<Settings> {
  try {
    const res = await sendMessage({ type: 'GET_SETTINGS' });
    return res.type === 'SETTINGS' ? res.settings : DEFAULT_SETTINGS;
  } catch {
    return DEFAULT_SETTINGS;
  }
}

async function fetchPrompts(): Promise<Prompt[]> {
  try {
    const res = await sendMessage({ type: 'GET_PROMPTS' });
    return res.type === 'PROMPTS' ? res.prompts : [];
  } catch {
    return [];
  }
}

function reportUsage(id: string): void {
  void sendMessage({ type: 'INCREMENT_USAGE', id }).catch(() => undefined);
}

// --- Lazy init: the first storage read happens here, on first editable input ---------

function ensureInitialized(): Promise<boolean> {
  if (disabled) return Promise.resolve(false);
  initPromise ??= (async () => {
    const loaded = await fetchSettings();
    if (loaded.blocklist.includes(location.hostname)) {
      disabled = true;
      return false;
    }
    settings = loaded;
    return true;
  })();
  return initPromise;
}

function triggerSequence(): string {
  return settings?.triggerSequence || DEFAULT_SETTINGS.triggerSequence;
}

// --- Surface resolution --------------------------------------------------------------

/** Cheap pre-filter (no settings needed) — is the event target editable at all? */
function isEditableTarget(target: EventTarget | null): boolean {
  if (asTextField(target)) return true;
  return target instanceof Element && editingHostOf(target) !== null;
}

/** Resolve the concrete surface, honoring the contentEditableEnabled toggle. */
function resolveSurface(target: EventTarget | null): Surface | null {
  const tf = asTextField(target);
  if (tf) return { kind: 'textfield', el: tf };
  if (!settings?.contentEditableEnabled) return null; // toggle off => Phase 2 behavior
  if (!(target instanceof Element)) return null;
  const host = editingHostOf(target);
  if (host && !isUnsupportedEditor(host)) return { kind: 'contenteditable', host };
  return null;
}

function ceRange(host: HTMLElement): Range | null {
  const sel = host.ownerDocument.defaultView?.getSelection?.();
  if (!sel || sel.rangeCount === 0) return null;
  const range = sel.getRangeAt(0);
  if (!range.collapsed || !host.contains(range.startContainer)) return null;
  return range;
}

function detectTrigger(surface: Surface): { match: TriggerMatch; rect: DOMRect | null } | null {
  const trigger = triggerSequence();
  if (surface.kind === 'textfield') {
    const match = matchTrigger(textBeforeCaret(surface.el), trigger);
    return match ? { match, rect: caretRect(surface.el) } : null;
  }
  const range = ceRange(surface.host);
  if (!range) return null;
  const match = matchTriggerCE(surface.host, range, trigger);
  return match ? { match, rect: caretRectCE(range) } : null;
}

// --- Popup lifecycle (Shadow DOM host + listeners created on first trigger) ----------

function ensurePopup(): SuggestionPopup {
  if (!popup) {
    popup = new SuggestionPopup();
    attachPopupListeners();
  }
  return popup;
}

function closePopup(): void {
  triggerActive = false;
  activeMatch = null;
  popup?.hide();
}

function performInsert(chosen: Prompt): void {
  if (!activeSurface || !activeMatch) return;
  const el = activeSurface.kind === 'textfield' ? activeSurface.el : activeSurface.host;
  const result = insertText(el, activeMatch.removeBefore, chosen.body);
  // Diagnostic for manual testing (no prompt content): which tier ran and whether the
  // change was verified. console.debug is filtered out unless verbose logging is on.
  if (result.ok && result.tier !== undefined) {
    const flags = `verified=${result.verified === true}${result.frameworkCanceledNoChange ? ' canceledNoChange' : ''}`;
    console.debug(`[Prompt Vault] contenteditable insert: tier=${result.tier} ${flags}`);
  }
  closePopup();
  if (result.ok) reportUsage(chosen.id);
}

async function update(surface: Surface): Promise<void> {
  const detected = detectTrigger(surface);
  if (!detected) {
    closePopup();
    return;
  }
  activeSurface = surface;
  activeMatch = detected.match;

  if (!triggerActive) {
    cachedPrompts = await fetchPrompts();
    triggerActive = true;
  }

  const ranked = detected.match.query
    ? searchPrompts(cachedPrompts, detected.match.query)
    : sortPrompts(cachedPrompts, 'recent');
  const items = ranked.slice(0, MAX_ITEMS);

  const p = ensurePopup();
  if (items.length === 0) {
    p.hide();
    return;
  }
  p.setItems(items, performInsert);
  if (detected.rect) p.showAt(detected.rect);
  else p.hide();
}

function scheduleUpdate(surface: Surface): void {
  window.clearTimeout(filterTimer);
  filterTimer = window.setTimeout(() => void update(surface), FILTER_DEBOUNCE_MS);
}

async function onInput(ev: Event): Promise<void> {
  if (!isEditableTarget(ev.target)) return;
  if (!(await ensureInitialized())) return;
  const surface = resolveSurface(ev.target);
  if (!surface) return;
  scheduleUpdate(surface);
}

function currentRect(surface: Surface): DOMRect | null {
  if (surface.kind === 'textfield') return caretRect(surface.el);
  const range = ceRange(surface.host);
  return range ? caretRectCE(range) : null;
}

function attachPopupListeners(): void {
  if (popupListenersAttached) return;
  popupListenersAttached = true;

  // Intercept navigation keys ONLY while the popup is open.
  document.addEventListener(
    'keydown',
    (ev) => {
      if (!popup || !popup.isOpen) return;
      switch (ev.key) {
        case 'ArrowDown':
          popup.move(1);
          ev.preventDefault();
          ev.stopPropagation();
          break;
        case 'ArrowUp':
          popup.move(-1);
          ev.preventDefault();
          ev.stopPropagation();
          break;
        case 'Enter':
        case 'Tab': {
          const sel = popup.selected();
          if (sel) {
            ev.preventDefault();
            ev.stopPropagation();
            performInsert(sel);
          }
          break;
        }
        case 'Escape':
          ev.preventDefault();
          ev.stopPropagation();
          closePopup();
          break;
        default:
          break;
      }
    },
    { capture: true },
  );

  document.addEventListener('focusout', () => closePopup(), { passive: true });

  const reposition = (): void => {
    if (!popup?.isOpen || !activeSurface) return;
    const rect = currentRect(activeSurface);
    if (rect) popup.showAt(rect);
  };
  window.addEventListener('scroll', reposition, { passive: true, capture: true });
  window.addEventListener('resize', reposition, { passive: true });
}

// The ONLY load-time footprint: a single passive input listener per frame.
document.addEventListener('input', (ev) => void onInput(ev), { passive: true });
