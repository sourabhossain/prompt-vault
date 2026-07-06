import { DEFAULT_SETTINGS } from '../shared/constants';
import { sendMessage } from '../shared/messages';
import { searchPrompts, sortPrompts } from '../shared/search';
import type { Prompt, Settings } from '../shared/types';
import { insertText } from './insertion';
import type { TextField } from './insertion/textField';
import { asTextField, caretRect, textBeforeCaret } from './trigger/caret';
import { matchTrigger, type TriggerMatch } from './trigger/detector';
import { SuggestionPopup } from './ui/suggestionPopup';

const MAX_ITEMS = 8;
const FILTER_DEBOUNCE_MS = 40;

// This file is injected into EVERY frame (all_frames: true). To keep idle iframes cheap
// and reduce fingerprinting, initialization is fully lazy:
//   - load time: attach ONE passive `input` listener; nothing else.
//   - first input into a text field: the FIRST storage read (settings) happens here.
//   - first trigger match: create the Shadow DOM host + caret mirror, fetch prompts,
//     and attach the nav/scroll listeners.
// A frame the user never types into does zero storage reads, builds no DOM, and runs no
// caret measurement.

let disabled = false;
let settings: Settings | null = null;
let initPromise: Promise<boolean> | null = null;

let popup: SuggestionPopup | null = null;
let popupListenersAttached = false;
let activeField: TextField | null = null;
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

// --- Lazy init: the first storage read happens here, on first field input ------------

function ensureInitialized(): Promise<boolean> {
  if (disabled) return Promise.resolve(false);
  initPromise ??= (async () => {
    const loaded = await fetchSettings();
    if (loaded.blocklist.includes(location.hostname)) {
      disabled = true; // per-site disable: stay inert for the rest of this frame's life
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
  if (!activeField || !activeMatch) return;
  const result = insertText(activeField, activeMatch.removeBefore, chosen.body);
  closePopup();
  if (result.ok) reportUsage(chosen.id);
}

async function update(el: TextField): Promise<void> {
  const match = matchTrigger(textBeforeCaret(el), triggerSequence());
  if (!match) {
    closePopup();
    return;
  }
  activeField = el;
  activeMatch = match;

  if (!triggerActive) {
    cachedPrompts = await fetchPrompts();
    triggerActive = true;
  }

  const ranked = match.query
    ? searchPrompts(cachedPrompts, match.query)
    : sortPrompts(cachedPrompts, 'recent');
  const items = ranked.slice(0, MAX_ITEMS);

  const p = ensurePopup();
  if (items.length === 0) {
    p.hide();
    return;
  }
  p.setItems(items, performInsert);
  const rect = caretRect(el);
  if (rect) p.showAt(rect);
  else p.hide();
}

function scheduleUpdate(el: TextField): void {
  window.clearTimeout(filterTimer);
  filterTimer = window.setTimeout(() => void update(el), FILTER_DEBOUNCE_MS);
}

async function onInput(ev: Event): Promise<void> {
  const el = asTextField(ev.target);
  if (!el) return;
  if (!(await ensureInitialized())) return;
  scheduleUpdate(el);
}

function attachPopupListeners(): void {
  if (popupListenersAttached) return;
  popupListenersAttached = true;

  // Intercept navigation keys ONLY while the popup is open, so host-page shortcuts are
  // never affected otherwise.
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
    if (popup?.isOpen && activeField) {
      const rect = caretRect(activeField);
      if (rect) popup.showAt(rect);
    }
  };
  window.addEventListener('scroll', reposition, { passive: true, capture: true });
  window.addEventListener('resize', reposition, { passive: true });
}

// The ONLY load-time footprint: a single passive input listener per frame.
document.addEventListener('input', (ev) => void onInput(ev), { passive: true });
