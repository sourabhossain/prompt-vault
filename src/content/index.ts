import { DEFAULT_SETTINGS } from '../shared/constants';
import { sendMessage } from '../shared/messages';
import { searchPrompts, sortPrompts } from '../shared/search';
import type { Prompt, Settings } from '../shared/types';
import { insertText } from './insertion';
import { asTextField, caretRect, textBeforeCaret } from './trigger/caret';
import { matchTrigger, type TriggerMatch } from './trigger/detector';
import { SuggestionPopup } from './ui/suggestionPopup';
import type { TextField } from './insertion/textField';

const MAX_ITEMS = 8;
const FILTER_DEBOUNCE_MS = 40;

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

// --- Controller ----------------------------------------------------------------------

function start(settings: Settings): void {
  const trigger = settings.triggerSequence || DEFAULT_SETTINGS.triggerSequence;

  let popup: SuggestionPopup | null = null;
  let activeField: TextField | null = null;
  let activeMatch: TriggerMatch | null = null;
  let triggerActive = false;
  let cachedPrompts: Prompt[] = [];
  let filterTimer: number | undefined;

  const getPopup = (): SuggestionPopup => (popup ??= new SuggestionPopup());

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
    const match = matchTrigger(textBeforeCaret(el), trigger);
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

    const p = getPopup();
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

  // Input on any text field drives trigger detection.
  document.addEventListener(
    'input',
    (ev) => {
      const el = asTextField(ev.target);
      if (!el) return;
      scheduleUpdate(el);
    },
    { passive: true },
  );

  // Keyboard navigation is intercepted ONLY while the popup is open, so host-page
  // shortcuts are never affected otherwise. Capture phase + stopPropagation keep the
  // key from reaching the page when we handle it.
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

  // Close on focus loss. Item clicks preventDefault their mousedown, so picking never
  // triggers this.
  document.addEventListener('focusout', () => closePopup(), { passive: true });

  // Keep the popup glued to the caret while the page or a scroll container moves.
  const reposition = (): void => {
    if (popup?.isOpen && activeField) {
      const rect = caretRect(activeField);
      if (rect) popup.showAt(rect);
    }
  };
  window.addEventListener('scroll', reposition, { passive: true, capture: true });
  window.addEventListener('resize', reposition, { passive: true });
}

async function bootstrap(): Promise<void> {
  const settings = await fetchSettings();
  if (settings.blocklist.includes(location.hostname)) return; // per-site disable
  start(settings);
}

void bootstrap();
