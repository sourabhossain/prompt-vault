import { DEFAULT_SETTINGS } from '../shared/constants';
import { copyPromptBody } from '../shared/clipboard';
import { sendMessage, type TabMessage } from '../shared/messages';
import { pinnedFirst, searchPrompts, sortPrompts } from '../shared/search';
import {
  countGraphemes,
  fillVariables,
  parseVariables,
  type ParsedVariables,
} from '../shared/variables';
import type { Prompt, Settings } from '../shared/types';
import { insertText } from './insertion';
import type { TextField } from './insertion/textField';
import { isUnsupportedEditor } from './insertion/unsupportedEditors';
import { asTextField, caretRect, textBeforeCaret } from './trigger/caret';
import { caretRectCE, editingHostOf, matchTriggerCE } from './trigger/contentEditable';
import { matchTrigger, type TriggerMatch } from './trigger/detector';
import { qualifiesForFocusIcon } from './ui/iconPlacement';
import { SuggestionPopup } from './ui/suggestionPopup';

const MAX_ITEMS = 8;
const FILTER_DEBOUNCE_MS = 40;

// Injected into EVERY frame (all_frames: true). Initialization stays fully lazy:
//   - load time: attach TWO passive listeners (`input`, `focusin`); nothing else.
//   - first input/focus on an editable surface: the FIRST storage read (settings).
//   - first focus: the focus icon (v1.1). First trigger/browse: Shadow DOM host + prompts.
// A frame the user never interacts with does zero storage reads and builds no DOM.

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

// v1.1 discoverability: focus icon + browse mode.
let insertionAnchor: Anchor | null = null;
let iconField: Surface | null = null;
let iconBlurTimer: number | undefined;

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

function reportPin(id: string, pinned: boolean): void {
  void sendMessage({ type: 'SET_PINNED', id, pinned }).catch(() => undefined);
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
  insertionAnchor = null;
  popup?.hide();
  restoreFocusIcon();
}

/**
 * Bring the focus icon back after the popup/form closes if a supported, non-blocklisted
 * editable element still holds focus. This must NOT depend on the module's `iconField`: browse
 * mode and the variable form move focus into the overlay, which fired a focusout that scheduled
 * the grace-hide, nulling `iconField` before the overlay closed. So resolve the icon from the
 * currently focused element instead, and cancel the pending grace-hide so it cannot immediately
 * hide the icon we just restored. Reuses resolveSurface + showFieldIcon (no duplicate logic).
 * Runs only after popup.hide(), so it never reintroduces the icon while the popup is open.
 */
function restoreFocusIcon(): void {
  window.clearTimeout(iconBlurTimer);
  if (!settings?.showFocusIcon) return; // also null on blocklisted sites => no icon
  const focused = resolveSurface(document.activeElement); // honors contentEditableEnabled + unsupported
  if (focused) showFieldIcon(focused); // showFieldIcon applies small-field suppression
}

interface Anchor {
  restore(): void;
}

/** Capture the insertion target so it can be restored after the form steals focus. */
function buildAnchor(surface: Surface): Anchor {
  if (surface.kind === 'textfield') {
    const el = surface.el;
    const start = el.selectionStart;
    const end = el.selectionEnd;
    return {
      restore() {
        el.focus();
        if (start !== null && end !== null) el.setSelectionRange(start, end);
      },
    };
  }
  const host = surface.host;
  const saved = ceRange(host)?.cloneRange() ?? null;
  return {
    restore() {
      if (saved) {
        const sel = host.ownerDocument.defaultView?.getSelection?.();
        if (sel) {
          sel.removeAllRanges();
          sel.addRange(saved);
        }
      }
      host.focus();
    },
  };
}

async function readClipboardText(): Promise<{ text: string; denied: boolean }> {
  try {
    return { text: await navigator.clipboard.readText(), denied: false };
  } catch {
    return { text: '', denied: true };
  }
}

function performInsert(chosen: Prompt): void {
  if (!activeSurface || !activeMatch) return;
  const parsed = parseVariables(chosen.body);
  if (parsed.names.length === 0 && !parsed.hasClipboard && !parsed.hasCursor) {
    finishInsert(chosen, {});
    return;
  }
  void resolveVariables(chosen, parsed);
}

async function resolveVariables(chosen: Prompt, parsed: ParsedVariables): Promise<void> {
  const surface = activeSurface;
  if (!surface) return;

  let clipboard = '';
  let clipboardDenied = false;
  if (parsed.hasClipboard) {
    const res = await readClipboardText(); // at the Enter/click user gesture
    clipboard = res.text;
    clipboardDenied = res.denied;
  }

  // Show the form when there are fields to fill, OR to surface the required denial note.
  const needsForm = parsed.names.length > 0 || (parsed.hasClipboard && clipboardDenied);
  if (!needsForm) {
    finishInsert(chosen, { clipboard });
    return;
  }

  // Capture the field anchor before the form steals focus (unless browse already did).
  if (!insertionAnchor) insertionAnchor = buildAnchor(surface);
  const caret = currentRect(surface) ?? new DOMRect();
  const note = clipboardDenied
    ? 'Clipboard access was denied. {{clipboard}} will be inserted as empty.'
    : null;
  ensurePopup().showForm(
    parsed.names,
    {
      onSubmit: (values) => finishInsert(chosen, { values, clipboard }), // finishInsert restores anchor
      onCancel: () => {
        insertionAnchor?.restore(); // focus restoration to the editable field
        closePopup();
      },
      title: chosen.title || undefined,
      clipboardPreview: parsed.hasClipboard && !clipboardDenied ? clipboard : null,
      note,
    },
    caret,
  );
}

function finishInsert(
  chosen: Prompt,
  fill: { values?: Record<string, string>; clipboard?: string },
): void {
  if (!activeSurface || !activeMatch) {
    closePopup();
    return;
  }
  insertionAnchor?.restore(); // return focus/selection to the field (browse & variable form)
  const { text, cursorOffset } = fillVariables(chosen.body, fill);
  const el = activeSurface.kind === 'textfield' ? activeSurface.el : activeSurface.host;
  const result = insertText(el, activeMatch.removeBefore, text);
  // Diagnostic for manual testing (no prompt content): which tier ran and whether the
  // change was verified. console.debug is filtered out unless verbose logging is on.
  if (result.ok && result.tier !== undefined) {
    const flags = `verified=${result.verified === true}${result.frameworkCanceledNoChange ? ' canceledNoChange' : ''}`;
    console.debug(`[Prompt Vault] contenteditable insert: tier=${result.tier} ${flags}`);
  }
  if (result.ok && cursorOffset !== undefined) {
    applyCursorOffset(activeSurface, text, cursorOffset);
  }
  const id = chosen.id;
  closePopup();
  if (result.ok) reportUsage(id);
}

/**
 * Place the caret at the {{cursor}} position after insertion. Exact for single-line text;
 * best-effort across line breaks in contenteditable (selection.modify walks graphemes).
 */
function applyCursorOffset(surface: Surface, text: string, cursorOffset: number): void {
  if (surface.kind === 'textfield') {
    const el = surface.el;
    const end = el.selectionEnd ?? el.value.length;
    const caret = end - (text.length - cursorOffset);
    if (caret >= 0) el.setSelectionRange(caret, caret);
    return;
  }
  const sel = surface.host.ownerDocument.defaultView?.getSelection?.();
  if (!sel || typeof sel.modify !== 'function') return;
  const back = countGraphemes(text.slice(cursorOffset));
  for (let i = 0; i < back; i++) sel.modify('move', 'backward', 'character');
}

async function update(surface: Surface): Promise<void> {
  const detected = detectTrigger(surface);
  if (!detected) {
    closePopup();
    return;
  }
  activeSurface = surface;
  activeMatch = detected.match;
  insertionAnchor = null; // typed trigger keeps the field focused; no restore needed

  if (!triggerActive) {
    cachedPrompts = await fetchPrompts();
    triggerActive = true;
  }

  const ranked = detected.match.query
    ? searchPrompts(cachedPrompts, detected.match.query)
    : sortPrompts(cachedPrompts, 'recent');
  const items = pinnedFirst(ranked).slice(0, MAX_ITEMS);
  if (!detected.rect) {
    closePopup(); // can't anchor without a caret rect
    return;
  }
  const emptyMessage =
    cachedPrompts.length === 0
      ? 'No prompts yet. Add some from the toolbar popup.'
      : `No prompts match "${detected.match.query}"`;
  ensurePopup().showList(items, performInsert, detected.rect, emptyMessage);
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
      if (!popup || !popup.isListMode) return; // form mode handles its own keys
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

  // Close on blur only in list mode; browse/form legitimately hold focus.
  document.addEventListener(
    'focusout',
    () => {
      if (popup?.isListMode) closePopup();
      // Grace-hide the icon; a re-focus (focusin) cancels this timer so clicking the
      // icon itself never hides it.
      window.clearTimeout(iconBlurTimer);
      iconBlurTimer = window.setTimeout(() => hideFieldIcon(), 150);
    },
    { passive: true },
  );

  const reposition = (): void => {
    // Only the list popup tracks the caret on scroll; browse/form stay put.
    if (popup?.isListMode && activeSurface) {
      const rect = currentRect(activeSurface);
      if (rect) popup.reposition(rect);
    }
    // Keep the icon glued to its field, or hide it if the field scrolled out of view.
    if (iconField && popup?.iconVisible && !popup.isOpen) {
      showFieldIcon(iconField);
    }
  };
  window.addEventListener('scroll', reposition, { passive: true, capture: true });
  window.addEventListener('resize', reposition, { passive: true });
}

// --- Focus icon + browse mode (v1.1 discoverability) ---------------------------------

function fieldElementOf(surface: Surface): HTMLElement {
  return surface.kind === 'textfield' ? surface.el : surface.host;
}

function showFieldIcon(surface: Surface): void {
  const rect = fieldElementOf(surface).getBoundingClientRect();
  if (!qualifiesForFocusIcon(rect, window.innerHeight)) {
    hideFieldIcon();
    return;
  }
  iconField = surface;
  ensurePopup().showIcon(rect, () => void openBrowse(surface));
}

function hideFieldIcon(): void {
  iconField = null;
  popup?.hideIcon();
}

async function openBrowse(surface: Surface): Promise<void> {
  if (!(await ensureInitialized())) return;
  // Capture the page selection now, before search.focus() can disturb it. When present, browse
  // offers a "save selected text as prompt" row that routes through the SAME pv:draft flow as
  // the context menu / shortcut (worker SAVE_SELECTION), never duplicating the save logic.
  const raw = currentSelectionText();
  const selection = raw.trim() === '' ? null : raw;
  cachedPrompts = await fetchPrompts();
  triggerActive = true;
  activeSurface = surface;
  activeMatch = { query: '', removeBefore: 0 }; // no trigger text to consume
  insertionAnchor = buildAnchor(surface);
  const rect = fieldElementOf(surface).getBoundingClientRect();
  ensurePopup().showBrowse(
    {
      filter: (q) =>
        pinnedFirst(
          q.trim() ? searchPrompts(cachedPrompts, q) : sortPrompts(cachedPrompts, 'recent'),
        ),
      onPick: performInsert,
      onClose: (reason) => {
        if (reason === 'escape') insertionAnchor?.restore();
        closePopup();
      },
      onTogglePin: (p) => {
        const target = cachedPrompts.find((x) => x.id === p.id);
        const next = !(target?.pinned ?? p.pinned);
        if (target) target.pinned = next; // optimistic; popup re-renders from cachedPrompts
        reportPin(p.id, next);
      },
      onCopy: (p) => copyPromptBody(p).then((r) => r.ok),
      saveSelection: selection
        ? {
            preview: selection,
            onSave: () => {
              void sendMessage({ type: 'SAVE_SELECTION', text: selection }).catch(() => undefined);
              closePopup();
            },
          }
        : undefined,
    },
    rect,
  );
}

async function onFocusIn(ev: FocusEvent): Promise<void> {
  window.clearTimeout(iconBlurTimer); // a re-focus cancels a pending grace-hide
  if (!isEditableTarget(ev.target)) return;
  if (!(await ensureInitialized())) return; // blocklist/disabled => no icon
  if (!settings?.showFocusIcon) return;
  if (popup?.isOpen) return; // don't show the icon over an open popup/form
  const surface = resolveSurface(ev.target);
  if (!surface) return; // contentEditableEnabled off / unsupported => no icon
  showFieldIcon(surface);
}

// Feature C: the global shortcut arrives as a message from the background worker. It can
// come before any input/focus, so ensureInitialized() runs on demand here. If no supported
// editable field is focused, do nothing visible.
async function onCommandOpenBrowse(): Promise<void> {
  if (!(await ensureInitialized())) return; // respects the blocklist
  const surface = resolveSurface(document.activeElement); // respects contentEditableEnabled + unsupported
  if (!surface) return; // no qualifying focused field → no-op
  void openBrowse(surface);
}

/**
 * Read the current selection as plain text. A selection inside a focused <input>/<textarea>
 * is NOT part of the document Selection API, so read those from the field's own value;
 * everything else (contentEditable, page text) comes from window.getSelection().
 */
function currentSelectionText(): string {
  const tf = asTextField(document.activeElement);
  if (tf && tf.selectionStart !== null && tf.selectionEnd !== null) {
    const value = tf.value.slice(tf.selectionStart, tf.selectionEnd);
    if (value !== '') return value;
  }
  return window.getSelection()?.toString() ?? '';
}

// Save-selection shortcut: read the selection here (the worker cannot see the page), then hand
// the plain text to the worker, which routes it through the same pv:draft flow as the
// right-click "Save selection" item. Nothing is inserted into the page. No selection => no-op.
async function onCommandSaveSelection(): Promise<void> {
  if (!(await ensureInitialized())) return; // respects the blocklist
  const text = currentSelectionText();
  if (text.trim() === '') return;
  void sendMessage({ type: 'SAVE_SELECTION', text }).catch(() => undefined);
}

// Load-time footprint: passive input + focusin listeners, plus a runtime message listener
// for the global-shortcut commands (no work until a message arrives).
document.addEventListener('input', (ev) => void onInput(ev), { passive: true });
document.addEventListener('focusin', (ev) => void onFocusIn(ev), { passive: true });
// Optional chaining guards test environments with a partial chrome mock; the real
// content-script runtime always provides onMessage.
chrome.runtime.onMessage?.addListener((message: TabMessage) => {
  if (message.type === 'OPEN_BROWSE') void onCommandOpenBrowse();
  else if (message.type === 'SAVE_SELECTION') void onCommandSaveSelection();
});
