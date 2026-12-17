import { clipboardText } from '../shared/clipboard';
import { copyWithSelection } from './copy';
import { DEFAULT_SETTINGS, STORAGE_KEYS } from '../shared/constants';
import { t, uiLocale } from '../shared/i18n';
import type { TabMessage, TabResponse } from '../shared/messages';
import { focusIconAllowsHost, isHostBlocked, normalizeSettings } from '../shared/settingsRules';
import type { Prompt, PromptSummary, Settings } from '../shared/types';
import { countGraphemes, fillVariables, parseVariables } from '../shared/variables';
import { call, isOrphaned, onOrphaned, send } from './bridge';
import { insertText } from './insertion';
import { insertedWhole, signature } from './insertion/contentEditable';
import {
  buildAnchor,
  currentRect,
  currentSelectionText,
  deepActiveElement,
  eventTarget,
  isEditableTarget,
  resolveSurface,
  surfaceElement,
  textBefore,
  pageHostname,
  topHostname,
  type Anchor,
  type Surface,
} from './surface';
import { selectionFor } from './trigger/contentEditable';
import { matchTrigger, type TriggerMatch } from './trigger/detector';
import { qualifiesForFocusIcon } from './ui/iconPlacement';
import { SuggestionPopup } from './ui/suggestionPopup';
import { resolvePageTheme } from './ui/theme';
import { shortcutKey } from '../shared/shortcut';

// The content-script brain. Injected into every frame (all_frames), it stays fully lazy:
//   - load: passive listeners (input, beforeinput, focusin, compositionend, and timestamp-only
//     keydown/composition/paste/drop listeners) + a message listener.
//   - first input/focus on an editable surface: the first worker request (settings).
//   - first trigger/browse: the Shadow DOM host. Prompt data arrives as summaries; a prompt's
//     full text is fetched only when the user picks it.
// A frame the user never types into does no work and builds no DOM.

const MAX_ITEMS = 8;
const BROWSE_LIMIT = 200;
const FILTER_DEBOUNCE_MS = 40;

/** Where a picked prompt goes: into a field (replacing the trigger text) or the clipboard. */
type Target = { kind: 'field'; surface: Surface; match: TriggerMatch } | { kind: 'copy' };

interface DismissedTrigger {
  el: HTMLElement;
  /** Up to 32 characters before the trigger. */
  context: string;
  /** The context runs from the start of the field, so the trigger's position is exact. */
  fromStart: boolean;
}

interface State {
  disabled: boolean;
  /** The user paused inline suggestions on this site: no trigger, no icon (commands still work). */
  sitePaused: boolean;
  settings: Settings | null;
  clipboardDisabled: boolean;
  initPromise: Promise<boolean> | null;
  popup: SuggestionPopup | null;
  listenersAttached: boolean;
  /** Surface + trigger match of the open typed-trigger list. */
  activeSurface: Surface | null;
  activeMatch: TriggerMatch | null;
  listHasResults: boolean;
  searchSeq: number;
  /** Known expander shortcuts (lower-case); null = not loaded yet. */
  shortcuts: Set<string> | null;
  /** Restores focus/caret after browse or the form borrowed focus. */
  anchor: Anchor | null;
  iconSurface: Surface | null;
  iconBlurTimer: number | undefined;
  filterTimer: number | undefined;
  /**
   * The Escape-dismissed trigger, so the next keystroke doesn't instantly reopen it. Kept as the
   * text just before the trigger: positions shift once the field has more text than the
   * 256-character window that textBefore reads.
   */
  dismissed: DismissedTrigger | null;
  /** True while a pick is being resolved (prevents double-inserts on key repeat). */
  busy: boolean;
  /** True while Enter/Tab waits for a fresh list (see acceptAfterRefresh). */
  refreshing: boolean;
}

const state: State = {
  disabled: false,
  sitePaused: false,
  settings: null,
  clipboardDisabled: false,
  initPromise: null,
  popup: null,
  listenersAttached: false,
  activeSurface: null,
  activeMatch: null,
  listHasResults: false,
  searchSeq: 0,
  shortcuts: null,
  anchor: null,
  iconSurface: null,
  iconBlurTimer: undefined,
  filterTimer: undefined,
  dismissed: null,
  busy: false,
  refreshing: false,
};

/** How long to wait before asking a worker that missed a request (it may be starting up). */
const SETTINGS_RETRY_MS = 150;

async function loadSettings(): Promise<boolean> {
  const ruleHost = pageHostname() || topHostname() || '';
  const request = ruleHost ? { host: ruleHost } : {};
  let res = await call('GET_SETTINGS', request);
  // A worker that is starting (or restarting after an update) can miss the first request.
  if (!res && !isOrphaned()) {
    await new Promise((r) => setTimeout(r, SETTINGS_RETRY_MS));
    res = await call('GET_SETTINGS', request);
  }
  if (!res) {
    // Fail closed and ask again on the next keystroke. Falling back to defaults would ignore
    // the user's trigger and their blocked sites, including sites an administrator blocks.
    state.initPromise = null;
    return false;
  }
  const settings = normalizeSettings(res.settings);
  state.clipboardDisabled = res.clipboardDisabled;
  state.sitePaused = res.sitePaused === true;
  state.settings = settings;
  const host = pageHostname();
  // A frame nothing identifies (an opaque about:blank window) could belong to a blocked site.
  state.disabled =
    (host === '' && settings.blocklist.length > 0) ||
    isHostBlocked(settings.blocklist, host, topHostname());
  if (state.disabled) teardownUi();
  return !state.disabled;
}

function ensureInitialized(): Promise<boolean> {
  if (isOrphaned()) return Promise.resolve(false);
  state.initPromise ??= loadSettings();
  return state.initPromise;
}

/** Settings or the library changed (any device / any page): re-read lazily on next use. */
function onStorageChanged(changes: Record<string, unknown>, area: string): void {
  // Site rules (pause, trigger) live in the workspace extras record.
  if (area === 'managed' || STORAGE_KEYS.meta in changes || STORAGE_KEYS.extrasMeta in changes) {
    state.initPromise = null;
    state.shortcuts = null;
  }
}

function trigger(): string {
  return state.settings?.triggerSequence || DEFAULT_SETTINGS.triggerSequence;
}

function ceEnabled(): boolean {
  return state.settings?.contentEditableEnabled ?? DEFAULT_SETTINGS.contentEditableEnabled;
}

function focusIconEnabledHere(): boolean {
  const s = state.settings;
  return !!s && focusIconAllowsHost(s.focusIconMode, s.focusIconAllowlist, pageHostname());
}

function ensurePopup(near: Element | null): SuggestionPopup {
  if (!state.popup) {
    state.popup = new SuggestionPopup();
    attachPopupListeners();
  }
  const s = state.settings ?? DEFAULT_SETTINGS;
  state.popup.setAppearance(resolvePageTheme(s.theme, near), s.density);
  state.popup.mountNear(near);
  return state.popup;
}

function closePopup(): void {
  state.activeMatch = null;
  state.listHasResults = false;
  state.anchor = null;
  state.searchSeq++;
  state.popup?.hide();
  restoreFocusIcon();
}

function teardownUi(): void {
  state.popup?.destroy();
  state.popup = null;
  state.activeSurface = null;
  state.activeMatch = null;
}

/** After the popup/form closes, bring the focus icon back for the still-focused field. */
function restoreFocusIcon(): void {
  window.clearTimeout(state.iconBlurTimer);
  if (!focusIconEnabledHere()) return;
  const focused = resolveSurface(deepActiveElement(), ceEnabled());
  if (focused) showFieldIcon(focused);
}

/** Hand focus back to the page field on purpose (so the focus guard doesn't reclaim it). */
function restoreAnchor(): void {
  state.popup?.releaseFocus();
  state.anchor?.restore();
}

/** The window textBefore reads; shorter text is the whole field up to the caret. */
const TEXT_WINDOW = 256;

function dismissalOf(el: HTMLElement, text: string, match: TriggerMatch): DismissedTrigger {
  const start = text.length - match.removeBefore;
  const from = Math.max(0, start - 32);
  return {
    el,
    context: text.slice(from, start),
    fromStart: from === 0 && text.length < TEXT_WINDOW,
  };
}

/** Where the dismissed trigger starts in `text` now, or -1 once it is gone. */
function dismissedStart(text: string): number {
  const d = state.dismissed;
  if (!d) return -1;
  const needle = d.context + trigger();
  if (d.fromStart) return text.startsWith(needle) ? d.context.length : -1;
  const at = text.lastIndexOf(needle);
  return at === -1 ? -1 : at + d.context.length;
}

/** Returns true only when it rendered a list for the text in the field right now. */
async function update(surface: Surface): Promise<boolean> {
  // The typed trigger owns only the inline list. Browse and the fill-in form were opened on
  // purpose; a late debounced update (or a page script touching the field) must not close them.
  if (state.popup?.isOpen && !state.popup.isListMode) return false;
  const text = textBefore(surface);
  if (text === null) {
    closePopup();
    return false;
  }
  const el = surfaceElement(surface);
  const settings = state.settings ?? DEFAULT_SETTINGS;

  // Text expander: "<trigger><shortcut><space>" expands immediately.
  if (settings.expanderEnabled) {
    const spaced = matchTrigger(text, trigger(), { allowSpaces: true });
    // Escape on this trigger also cancels the expander (the user said "not now").
    const dismissedHere =
      !!spaced &&
      state.dismissed?.el === el &&
      dismissedStart(text) === text.length - spaced.removeBefore;
    if (spaced && !dismissedHere && /^\S+ $/.test(spaced.query)) {
      const keyword = shortcutKey(spaced.query.slice(0, -1));
      if (state.shortcuts === null || state.shortcuts.has(keyword)) {
        if (await tryExpand(surface, spaced, keyword)) return false;
      }
    }
  }

  // Spaces are allowed in the query only while the list is open with results, so ordinary
  // prose after a stray "//" never opens (or keeps open) the popup.
  const match = matchTrigger(text, trigger(), {
    allowSpaces: !!state.popup?.isListMode && state.listHasResults,
  });
  if (!match) {
    state.dismissed = null;
    closePopup();
    return false;
  }
  if (state.dismissed?.el === el && dismissedStart(text) === text.length - match.removeBefore) {
    return false; // the user pressed Escape on this trigger; stay closed until it changes
  }
  state.dismissed = null;
  state.activeSurface = surface;
  state.activeMatch = match;
  state.anchor = null; // the field keeps focus in list mode

  const seq = ++state.searchSeq;
  const res = await call('SEARCH', {
    query: match.query,
    limit: MAX_ITEMS,
    host: pageHostname(),
  });
  if (seq !== state.searchSeq || state.activeMatch !== match) return false; // superseded
  if (!res) {
    closePopup();
    return false;
  }
  state.shortcuts = new Set(res.shortcuts);
  const rect = currentRect(surface);
  if (!rect) {
    closePopup();
    return false;
  }
  if (res.results.length === 0 && match.query.includes(' ')) {
    closePopup(); // multi-word prose with no match: get out of the way
    return false;
  }
  state.listHasResults = res.results.length > 0;
  const emptyMessage = res.libraryEmpty ? t('emptyLibraryList') : t('emptyNoMatch', match.query);
  const preselect = match.query !== '' && settings.acceptKeys === 'enter-tab';
  const hints =
    settings.acceptKeys === 'tab'
      ? t('hintsListTab')
      : preselect
        ? t('hintsList')
        : t('hintsListNoSelection');
  ensurePopup(el).showList(
    res.results,
    (p) => void pick(p, { kind: 'field', surface, match }),
    rect,
    emptyMessage,
    {
      preselect,
      hints,
      trigger: trigger(),
    },
  );
  return true;
}

async function tryExpand(surface: Surface, match: TriggerMatch, keyword: string): Promise<boolean> {
  const res = await call('GET_BY_SHORTCUT', { shortcut: keyword });
  if (!res?.prompt) return false;
  // The user may have kept typing while we asked; only expand if the text is unchanged.
  const now = textBefore(surface);
  if (now === null || !now.endsWith(match.consumed)) return false;
  closePopup();
  await resolveAndInsert(res.prompt, res.lastValues, { kind: 'field', surface, match });
  return true;
}

function scheduleUpdate(surface: Surface): void {
  window.clearTimeout(state.filterTimer);
  state.filterTimer = window.setTimeout(() => void update(surface), FILTER_DEBOUNCE_MS);
}

// Page scripts can dispatch synthetic input/keydown events (isTrusted === false) at their own
// fields, or at our shadow host while browse or the form is open. If those counted, any page
// could type "//", press Tab and read prompt bodies back out of its own field, or submit the
// fill-in form on the user's behalf. Only events the browser generated from real input may open,
// navigate or accept. jsdom (unit tests) can only dispatch synthetic events, so tests opt in.

let acceptSyntheticEvents = false;

/** Unit tests only: let jsdom's synthetic events drive the controller. */
export function acceptSyntheticEventsForTests(accept: boolean): void {
  acceptSyntheticEvents = accept;
}

function isUserEvent(ev: Event): boolean {
  return ev.isTrusted || acceptSyntheticEvents;
}

// A page can also call document.execCommand('insertText') on its own field: the browser then
// fires trusted input events with no key press behind them, so isTrusted alone would let a page
// type "//<shortcut> " and read the expansion back. Field changes count only right after real
// typing, composition, paste or drop in that same field.
const USER_INPUT_WINDOW_MS = 1000;
let lastUserInput: { target: EventTarget | null; at: number } = { target: null, at: -Infinity };

function noteUserInput(ev: Event): void {
  if (ev.isTrusted) lastUserInput = { target: eventTarget(ev), at: performance.now() };
}

function followsUserInput(target: EventTarget | null): boolean {
  if (acceptSyntheticEvents) return true;
  if (performance.now() - lastUserInput.at > USER_INPUT_WINDOW_MS) return false;
  const from = lastUserInput.target;
  return (
    from === target ||
    (from instanceof Node &&
      target instanceof Node &&
      (from.contains(target) || target.contains(from)))
  );
}

async function onInput(ev: Event): Promise<void> {
  if (!isUserEvent(ev)) return;
  if ((ev as InputEvent).isComposing) return; // IME composition: wait for compositionend
  const target = eventTarget(ev);
  if (!isEditableTarget(target) || !followsUserInput(target)) return;
  if (state.popup?.contains(ev)) return; // typing inside our own UI
  await onEditableChange(target);
}

/**
 * Slate cancels beforeinput and renders typed characters itself, so Chrome sends no input event
 * for them (slatejs.org, measured without the extension) and the list opened only at the next
 * letter after the trigger. For Slate editors only, a real insert that Slate canceled counts as
 * input. Every other site keeps the input-event path.
 */
function onBeforeInput(ev: Event): void {
  if (!isUserEvent(ev) || (ev as InputEvent).isComposing) return;
  if (!(ev as InputEvent).inputType?.startsWith('insert')) return;
  const target = eventTarget(ev);
  if (!(target instanceof Element) || !target.closest('[data-slate-editor="true"]')) return;
  if (!followsUserInput(target)) return;
  if (!isEditableTarget(target) || state.popup?.contains(ev)) return;
  // Slate's own listener runs after this one; look once the event is over.
  window.setTimeout(() => {
    if (ev.defaultPrevented) void onEditableChange(target);
  }, 0);
}

async function onEditableChange(target: EventTarget | null): Promise<void> {
  // A dismissal only exists once initialized, so this runs synchronously, in the event's own
  // turn, before anything is awaited and before the next keystroke can change the field.
  if (state.dismissed) {
    const now = resolveSurface(target, ceEnabled());
    if (now) forgetDismissedIfGone(now);
  }
  if (!(await ensureInitialized()) || state.sitePaused) return;
  const surface = resolveSurface(target, ceEnabled());
  if (surface) scheduleUpdate(surface);
}

/**
 * Checked on EVERY input event, before the debounce: once the dismissed trigger is no longer in
 * the field, the dismissal is over. Without this, a field cleared by the page (chat apps clear
 * the composer on send, with no input event) followed by a quick "//" could coalesce into one
 * debounced update that looks identical to the dismissed trigger and never reopen.
 */
function forgetDismissedIfGone(surface: Surface): void {
  const d = state.dismissed;
  if (!d || d.el !== surfaceElement(surface)) return;
  const text = textBefore(surface);
  if (text === null || dismissedStart(text) === -1) state.dismissed = null;
}

async function onCompositionEnd(ev: Event): Promise<void> {
  if (!isUserEvent(ev)) return;
  const target = eventTarget(ev);
  if (!isEditableTarget(target) || state.popup?.contains(ev)) return;
  if (!(await ensureInitialized()) || state.sitePaused) return;
  const surface = resolveSurface(target, ceEnabled());
  if (surface) scheduleUpdate(surface);
}

async function pick(summary: PromptSummary, target: Target): Promise<void> {
  if (state.busy) return;
  state.busy = true;
  try {
    const res = await call('GET_PROMPT', { id: summary.id });
    if (!res?.prompt) {
      closePopup();
      state.popup?.toast(t('toastPromptMissing'), 'error');
      return;
    }
    await resolveAndInsert(res.prompt, res.lastValues, target);
  } finally {
    state.busy = false;
  }
}

async function readClipboard(): Promise<{ text: string; denied: boolean }> {
  if (state.clipboardDisabled) return { text: '', denied: true };
  try {
    return { text: await navigator.clipboard.readText(), denied: false };
  } catch {
    return { text: '', denied: true };
  }
}

/** Longest page selection {{@selection}} inserts (a huge selection is cut, never refused). */
const SELECTION_MAX = 20_000;

async function resolveAndInsert(
  prompt: Prompt,
  lastValues: Record<string, string>,
  target: Target,
): Promise<void> {
  const parsed = parseVariables(prompt.body);
  // {{@selection}}: read once, now, because the form and insertion change the selection. Only
  // read when the prompt asks for it.
  const selection = parsed.builtins.includes('selection')
    ? currentSelectionText().slice(0, SELECTION_MAX)
    : '';
  let clipboard = '';
  let note: string | null = null;
  if (parsed.hasClipboard) {
    const res = await readClipboard(); // still inside the user's Enter/click activation
    clipboard = res.text;
    if (res.denied)
      note = state.clipboardDisabled ? t('noteClipboardPolicy') : t('noteClipboardDenied');
    else if (clipboard === '') note = t('noteClipboardEmpty');
  }

  // A prompt that reads the clipboard always stops at the form, with the clipboard masked, so
  // nothing copied (a password, a code) lands in the page without a look first.
  if (parsed.fields.length === 0 && !parsed.hasClipboard) {
    finish(prompt, target, { clipboard, selection });
    return;
  }

  const field = target.kind === 'field' ? surfaceElement(target.surface) : null;
  if (target.kind === 'field' && !state.anchor) state.anchor = buildAnchor(target.surface);
  const caret = target.kind === 'field' ? currentRect(target.surface) : null;
  ensurePopup(field).showForm(
    parsed.fields,
    {
      title: prompt.title || undefined,
      initialValues: lastValues,
      clipboardPreview: parsed.hasClipboard && note === null ? clipboard : null,
      note,
      onSubmit: (values) => {
        if (parsed.fields.length > 0 && state.settings?.rememberValues) {
          send('SAVE_VALUES', { id: prompt.id, values });
        }
        finish(prompt, target, { values, clipboard, selection });
      },
      onCancel: () => {
        restoreAnchor();
        closePopup();
      },
    },
    caret,
  );
}

function finish(
  prompt: Prompt,
  target: Target,
  fill: { values?: Record<string, string>; clipboard?: string; selection?: string },
): void {
  const { selection, ...rest } = fill;
  const filled = fillVariables(prompt.body, {
    ...rest,
    context: {
      url: location.href,
      title: document.title,
      locale: uiLocale(),
      selection: selection ?? '',
      language: navigator.language,
    },
  });
  let { text, cursorOffset } = filled;
  // Fields store "\n"; a "\r" (Windows line endings from an import) would add stray characters
  // in rich editors and throw off the {{cursor}} position, which is counted in the raw text.
  if (text.includes('\r')) {
    const lf = (v: string): string => v.replace(/\r\n?/g, '\n');
    if (cursorOffset !== undefined) cursorOffset = lf(text.slice(0, cursorOffset)).length;
    text = lf(text);
  }

  if (target.kind === 'copy') {
    closePopup();
    void copyText(text).then((ok) => {
      state.popup?.toast(ok ? t('toastCopiedPaste') : t('toastCopyFailed'), ok ? 'ok' : 'error');
      if (ok) send('RECORD_USAGE', { id: prompt.id, host: pageHostname(), chars: text.length });
    });
    return;
  }

  const { surface } = target;
  let { match } = target;
  restoreAnchor(); // give focus/caret back after browse or the form
  const el = surfaceElement(surface);
  if (!el.isConnected) {
    closePopup();
    void fallbackCopy(text, null, 'detached');
    return;
  }

  // The user may have edited the field while the form was open. If the trigger text is no
  // longer right before the caret, insert at the caret instead of deleting the wrong text.
  // Picked straight from the list (no form), the prompt is meant to replace the trigger: if
  // keys typed past it or moved the caret while the prompt was being fetched, inserting at the
  // new caret would split what the user typed or land where they moved to. Copy it instead,
  // the same rule shortcut expansion follows.
  if (match.removeBefore > 0) {
    const before = textBefore(surface);
    if (before === null || !before.endsWith(match.consumed)) {
      if (fill.values === undefined) {
        closePopup();
        void fallbackCopy(text, el, 'moved', 'toastCopiedPaste');
        return;
      }
      match = { query: '', removeBefore: 0, consumed: '' };
    }
  }

  // A single-line input drops line breaks (words would run together): use spaces, 1:1 so the
  // {{cursor}} offset still holds.
  if (el instanceof HTMLInputElement) text = text.replace(/\n/g, ' ');
  // A maxlength field would silently cut the prompt short: insert nothing, copy it whole.
  if (
    (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) &&
    el.maxLength > 0 &&
    el.value.length - match.removeBefore + text.length > el.maxLength
  ) {
    closePopup();
    void fallbackCopy(text, el, 'maxlength');
    return;
  }

  const result = insertText(el, match.removeBefore, text, match.consumed);
  closePopup();

  if (!result.ok) {
    void fallbackCopy(text, el, result.reason);
    return;
  }
  // Rich editors re-render after an insert (whether they took the input over or reacted to the
  // DOM change) and set their own caret a frame later, which undid an earlier {{cursor}} move
  // (playground.lexical.dev, slatejs.org). Move the caret once the editor has settled, and only
  // if this is still the latest insert, the user has not typed or clicked since, and the caret is
  // still in that editor. Text fields have no such re-render.
  const settles = surface.kind !== 'textfield';
  if (settles) watchUserActions();
  const seq = ++insertSeq;
  const insertedAt = performance.now();
  const placeCursor = (): void => {
    if (cursorOffset === undefined) return;
    if (surface.kind === 'contenteditable') {
      if (seq !== insertSeq || lastUserActionAt > insertedAt || !el.isConnected) return;
      const sel = selectionFor(surface.host);
      if (!sel?.focusNode || !surface.host.contains(sel.focusNode)) return;
    }
    applyCursorOffset(surface, text, cursorOffset);
  };
  if (!settles) placeCursor();

  const succeed = (): void => {
    state.popup?.pulse(el.getBoundingClientRect());
    state.popup?.announce(t('srInserted'));
    send('RECORD_USAGE', { id: prompt.id, host: pageHostname(), chars: text.length });
  };
  const afterFrames = (fn: () => void): void => {
    requestAnimationFrame(() => requestAnimationFrame(fn));
  };
  const before = result.signatureBefore;
  // The editor inserted the prompt itself: report success only when the whole prompt is there.
  // Otherwise nothing is inserted again and nothing is undone: the prompt goes to the clipboard.
  const confirm = (): void => {
    if (result.editorApplied && before !== undefined && !insertedWhole(el, before, text)) {
      void fallbackCopy(text, el, 'incomplete');
      return;
    }
    placeCursor();
    succeed();
  };

  if (result.frameworkCanceledNoChange && before !== undefined) {
    // An editor took over the input (canceled it) with no change yet. Async editors apply it a
    // frame, or a little, later; only then is "not inserted" reported.
    afterFrames(() => {
      if (signature(el) !== before) {
        confirm();
        return;
      }
      window.setTimeout(() => {
        if (insertedWhole(el, before, text)) confirm();
        else void fallbackCopy(text, el, 'canceled');
      }, LATE_INSERT_MS);
    });
    return;
  }
  if (result.editorApplied) {
    afterFrames(confirm);
    return;
  }
  if (settles) afterFrames(placeCursor);
  if (result.tier === 3) send('LOG', { event: 'insert-manual-tier' });
  succeed();
}

/** How long a canceled insert may take to show up before it is reported as not inserted. */
const LATE_INSERT_MS = 500;

// Delayed {{cursor}} moves belong to one insert. A later insert, or any key or click by the user
// in between, makes them stale: they must never move a caret the user has moved since.
let insertSeq = 0;
let lastUserActionAt = 0;
let watchingUserActions = false;

function noteUserAction(ev: Event): void {
  if (isUserEvent(ev)) lastUserActionAt = performance.now();
}

function watchUserActions(): void {
  if (watchingUserActions) return;
  watchingUserActions = true;
  for (const type of ['keydown', 'pointerdown', 'mousedown', 'compositionstart']) {
    document.addEventListener(type, noteUserAction, { capture: true, passive: true });
  }
}

/**
 * Put text on the clipboard. Filled text is copied as is (a value may legitimately contain
 * "{{cursor}}"); a raw template has its {{cursor}} marker removed first.
 */
async function copyText(text: string, template = false): Promise<boolean> {
  const value = template ? clipboardText(text) : text;
  try {
    await navigator.clipboard.writeText(value);
    return true;
  } catch {
    return copyWithSelection(value);
  }
}

/** Insertion failed or was rejected: never lose the user's text; put it on the clipboard. */
async function fallbackCopy(
  text: string,
  el: HTMLElement | null,
  reason: string,
  copied: 'toastInsertFailedCopied' | 'toastCopiedPaste' = 'toastInsertFailedCopied',
): Promise<void> {
  send('LOG', { event: 'insert-fallback-copy', detail: reason });
  const ok = await copyText(text);
  const popup = state.popup ?? ensurePopup(el);
  popup.toast(
    ok ? t(copied) : copied === 'toastCopiedPaste' ? t('toastCopyFailed') : t('toastInsertFailed'),
    ok ? 'info' : 'error',
    el?.getBoundingClientRect() ?? null,
  );
}

/** Place the caret at the {{cursor}} position after insertion. */
function applyCursorOffset(surface: Surface, text: string, cursorOffset: number): void {
  if (surface.kind === 'textfield') {
    const el = surface.el;
    const end = el.selectionEnd ?? el.value.length;
    const caret = end - (text.length - cursorOffset);
    if (caret >= 0) el.setSelectionRange(caret, caret);
    return;
  }
  const sel = selectionFor(surface.host);
  if (!sel || typeof sel.modify !== 'function') return;
  const back = countGraphemes(text.slice(cursorOffset));
  for (let i = 0; i < back; i++) sel.modify('move', 'backward', 'character');
}

// Keyboard + page listeners (attached once, on first popup)

/**
 * The list on screen was built for an earlier query: the user typed faster than the debounced
 * search (`//a`, then `b` + Enter within ~40 ms). Accepting it would insert the wrong prompt and
 * leave `//ab` behind.
 */
function isStale(surface: Surface, match: TriggerMatch): boolean {
  const text = textBefore(surface);
  return text === null || !text.endsWith(match.consumed);
}

/** A trigger is still right before the caret (the user did not click or arrow away from it). */
function triggerAtCaret(surface: Surface): boolean {
  const text = textBefore(surface);
  return text !== null && !!matchTrigger(text, trigger(), { allowSpaces: state.listHasResults });
}

/**
 * Run the pending search now, then accept from the fresh list (the key was already consumed).
 * If that search is superseded (the user kept typing) or the text changed again meanwhile, the
 * key is dropped rather than accepting a list built for other text.
 */
async function acceptAfterRefresh(surface: Surface, key: 'Enter' | 'Tab'): Promise<void> {
  window.clearTimeout(state.filterTimer);
  state.refreshing = true;
  try {
    const rendered = await update(surface);
    const popup = state.popup;
    const match = state.activeMatch;
    if (!rendered || !popup?.isListMode || !match || state.activeSurface !== surface) return;
    if (isStale(surface, match)) return;
    const chosen =
      key === 'Enter'
        ? popup.hasSelection
          ? popup.selected()
          : undefined
        : (popup.selected() ?? popup.first());
    if (chosen) void pick(chosen, { kind: 'field', surface, match });
  } finally {
    state.refreshing = false;
  }
}

function onKeyDown(ev: KeyboardEvent): void {
  const popup = state.popup;
  if (!popup?.isListMode) return; // browse and form handle their own keys
  if (!isUserEvent(ev)) return;
  if (ev.isComposing || ev.keyCode === 229) return; // keys belong to the IME
  const settings = state.settings ?? DEFAULT_SETTINGS;
  const surface = state.activeSurface;
  const match = state.activeMatch;
  const consume = (): void => {
    ev.preventDefault();
    ev.stopPropagation();
    ev.stopImmediatePropagation();
  };
  if ((ev.key === 'Enter' || ev.key === 'Tab') && surface && match) {
    // The page removed or replaced the field (chat composer re-rendered, SPA navigation): the
    // list is orphaned. Close it and let the key do its normal job.
    if (!surfaceElement(surface).isConnected) {
      closePopup();
      return;
    }
    // The caret left the trigger before the list caught up: the key is the page's again.
    if (!state.refreshing && isStale(surface, match) && !triggerAtCaret(surface)) {
      closePopup();
      return;
    }
  }
  if ((ev.key === 'Enter' || ev.key === 'Tab') && state.refreshing) {
    // A second Enter/Tab while the fresh list loads: never let it reach the page (it would send
    // the half-typed trigger) and never accept twice.
    if (!(ev.shiftKey || ev.ctrlKey || ev.metaKey || ev.altKey)) consume();
    return;
  }
  switch (ev.key) {
    case 'ArrowDown':
      if (!state.listHasResults) return;
      consume();
      popup.move(1);
      break;
    case 'ArrowUp':
      if (!state.listHasResults) return;
      consume();
      popup.move(-1);
      break;
    case 'Enter': {
      // Enter belongs to the page (send message, new line) unless the user explicitly
      // highlighted a prompt, and never when the user chose "Tab only".
      if (ev.shiftKey || ev.ctrlKey || ev.metaKey || ev.altKey) return;
      if (settings.acceptKeys === 'tab') return;
      const chosen = popup.hasSelection ? popup.selected() : undefined;
      if (!chosen || !surface || !match) return;
      consume();
      if (isStale(surface, match)) void acceptAfterRefresh(surface, 'Enter');
      else void pick(chosen, { kind: 'field', surface, match });
      break;
    }
    case 'Tab': {
      if (ev.shiftKey || ev.ctrlKey || ev.metaKey || ev.altKey) return;
      const chosen = popup.selected() ?? popup.first();
      if (!chosen || !surface || !match) return;
      consume();
      if (isStale(surface, match)) void acceptAfterRefresh(surface, 'Tab');
      else void pick(chosen, { kind: 'field', surface, match });
      break;
    }
    case 'Escape': {
      consume();
      if (surface && match) {
        const text = textBefore(surface);
        if (text !== null) state.dismissed = dismissalOf(surfaceElement(surface), text, match);
      }
      closePopup();
      break;
    }
    default:
      break;
  }
}

function onFocusOut(ev: FocusEvent): void {
  if (state.popup?.contains(ev)) return;
  if (state.popup?.isListMode) closePopup();
  window.clearTimeout(state.iconBlurTimer);
  state.iconBlurTimer = window.setTimeout(hideFieldIcon, 150);
}

function onViewportChange(): void {
  const popup = state.popup;
  if (popup?.isListMode && state.activeSurface) {
    const rect = currentRect(state.activeSurface);
    if (rect) popup.reposition(rect);
  }
  if (state.iconSurface && popup?.iconVisible && !popup.isOpen) showFieldIcon(state.iconSurface);
}

function attachPopupListeners(): void {
  if (state.listenersAttached) return;
  state.listenersAttached = true;
  document.addEventListener('keydown', onKeyDown, { capture: true });
  document.addEventListener('focusout', onFocusOut, { passive: true, capture: true });
  window.addEventListener('scroll', onViewportChange, { passive: true, capture: true });
  window.addEventListener('resize', onViewportChange, { passive: true });
}

function detachPopupListeners(): void {
  if (!state.listenersAttached) return;
  state.listenersAttached = false;
  document.removeEventListener('keydown', onKeyDown, { capture: true });
  document.removeEventListener('focusout', onFocusOut, { capture: true });
  window.removeEventListener('scroll', onViewportChange, { capture: true });
  window.removeEventListener('resize', onViewportChange);
}

function showFieldIcon(surface: Surface): void {
  const el = surfaceElement(surface);
  const rect = el.getBoundingClientRect();
  if (!qualifiesForFocusIcon(rect, window.innerHeight)) {
    hideFieldIcon();
    return;
  }
  state.iconSurface = surface;
  ensurePopup(el).showIcon(rect, () => void openBrowse(surface));
}

function hideFieldIcon(): void {
  state.iconSurface = null;
  state.popup?.hideIcon();
}

/** Open browse on a field (insert) or, with no field, in copy mode. */
async function openBrowse(surface: Surface | null): Promise<void> {
  if (!(await ensureInitialized())) return;
  const raw = currentSelectionText();
  const selection = raw.trim() === '' ? null : raw;
  const field = surface ? surfaceElement(surface) : null;
  const match: TriggerMatch = { query: '', removeBefore: 0, consumed: '' };
  const target: Target = surface ? { kind: 'field', surface, match } : { kind: 'copy' };
  state.activeSurface = surface;
  state.activeMatch = surface ? match : null;
  state.anchor = surface ? buildAnchor(surface) : null;
  const anchorRect = field ? field.getBoundingClientRect() : null;
  const host = pageHostname();

  ensurePopup(field).showBrowse(
    {
      search: async (query) => {
        const res = await call('SEARCH', { query, limit: BROWSE_LIMIT, host });
        if (res) state.shortcuts = new Set(res.shortcuts);
        return res ?? { results: [], total: 0, libraryEmpty: false };
      },
      onPick: (p) => void pick(p, target),
      onClose: (reason) => {
        if (reason === 'escape') restoreAnchor();
        closePopup();
      },
      onTogglePin: (p) => call('SET_PINNED', { id: p.id, pinned: !p.pinned }),
      onCopy: async (p) => {
        const res = await call('GET_PROMPT', { id: p.id });
        return res?.prompt ? copyText(res.prompt.body, true) : false;
      },
      onCreate: (query) => {
        send('CREATE_FROM_QUERY', { title: query });
        closePopup();
      },
      loadPreview: async (p) => (await call('GET_PROMPT', { id: p.id }))?.prompt?.body ?? null,
      saveSelection: selection
        ? {
            preview: selection,
            onSave: () => {
              send('SAVE_SELECTION', { text: selection });
              closePopup();
            },
          }
        : undefined,
      copyMode: !surface,
      trigger: trigger(),
    },
    anchorRect,
  );
}

async function onFocusIn(ev: FocusEvent): Promise<void> {
  window.clearTimeout(state.iconBlurTimer);
  const target = eventTarget(ev);
  if (state.popup?.contains(ev)) return;
  if (!isEditableTarget(target)) return;
  if (!(await ensureInitialized()) || state.sitePaused) return;
  if (!focusIconEnabledHere()) return;
  if (state.popup?.isOpen) return;
  const surface = resolveSurface(target, ceEnabled());
  if (surface) showFieldIcon(surface);
}

/** This frame owns the keyboard focus (and it isn't just the frame hosting a focused iframe). */
function frameHasFocus(): boolean {
  if (!document.hasFocus()) return false;
  return !(deepActiveElement() instanceof HTMLIFrameElement);
}

/** This frame holds the focused field, even if the window itself lost focus to our popup. */
function focusedSurface(): Surface | null {
  const active = deepActiveElement();
  if (!active || active instanceof HTMLIFrameElement) return null;
  return resolveSurface(active, ceEnabled());
}

function onTabMessage(
  message: TabMessage,
  sender: { id?: string } | undefined,
  sendResponse: (r: TabResponse) => void,
): boolean {
  // Only this extension can message a content script, but check anyway (defense in depth).
  if (sender?.id !== chrome.runtime.id) return false;
  if (message?.type === 'OPEN_BROWSE') {
    if (!frameHasFocus()) return false; // another frame answers
    void ensureInitialized().then((ok) => {
      if (!ok) {
        sendResponse({ ok: false, reason: 'blocked' });
        return;
      }
      void openBrowse(focusedSurface());
      sendResponse({ ok: true });
    });
    return true;
  }

  if (message?.type === 'SAVE_SELECTION_COMMAND') {
    if (!frameHasFocus()) return false;
    const text = currentSelectionText();
    if (text.trim() === '') {
      sendResponse({ ok: false, reason: 'no-field' });
      return false;
    }
    send('SAVE_SELECTION', { text });
    sendResponse({ ok: true });
    return false;
  }

  if (message?.type === 'GET_SELECTION') {
    // Quick Capture asked explicitly (its shortcut, or the capture button in the toolbar popup
    // or side panel): answer with the selected text and nothing else from the page.
    // With the shortcut the page has focus, and only the focused frame answers. The toolbar
    // popup is a window of its own, so while it is open no frame of the page has focus; then
    // only a frame that actually holds a selection answers (frames with none stay silent).
    if (document.hasFocus() && !frameHasFocus()) return false;
    const text = currentSelectionText().slice(0, 100_000);
    if (text.trim() === '') {
      if (document.hasFocus()) sendResponse({ ok: false, reason: 'empty' });
      return false;
    }
    sendResponse({ ok: true, selection: text });
    return false;
  }

  if (message?.type === 'INSERT_PROMPT' || message?.type === 'REUSE_LAST') {
    const active = deepActiveElement();
    if (active instanceof HTMLIFrameElement) return false; // the child frame answers
    void ensureInitialized().then(async (ok) => {
      if (!ok) {
        sendResponse({ ok: false, reason: 'blocked' });
        return;
      }
      const surface = focusedSurface();
      if (!surface) {
        // Only the top frame reports "no field", so a child frame's answer is never pre-empted.
        if (window.top === window) sendResponse({ ok: false, reason: 'no-field' });
        return;
      }
      const res =
        message.type === 'INSERT_PROMPT'
          ? await call('GET_PROMPT', { id: message.id })
          : await call('GET_LAST_USED', {});
      if (!res?.prompt) {
        sendResponse({ ok: false, reason: message.type === 'REUSE_LAST' ? 'empty' : 'failed' });
        return;
      }
      sendResponse({ ok: true });
      const match: TriggerMatch = { query: '', removeBefore: 0, consumed: '' };
      state.anchor = buildAnchor(surface);
      await resolveAndInsert(res.prompt, res.lastValues, { kind: 'field', surface, match });
    });
    return true;
  }
  return false;
}

// Pages may react to keys or focus changes at the document level (e.g. ChatGPT-style "type
// anywhere to focus the composer"). Because our UI sits in a closed shadow root, such pages
// see focus on a plain <div> and redirect the keystroke into their own editor. These window
// capture listeners (attached at document_start, so they run before any page listener)
// keep every keyboard/input/focus/clipboard event that starts inside our UI away from the
// page and deliver it to our own handlers. If a page still pulls focus out of an open form or
// browse without the user clicking elsewhere, focus is put back.

const GUARDED_EVENTS = [
  'keydown',
  'keyup',
  'keypress',
  'beforeinput',
  'input',
  'compositionstart',
  'compositionupdate',
  'compositionend',
  'focusin',
  'focusout',
  'paste',
  'copy',
  'cut',
] as const;

/** When the user last pressed a pointer outside our UI (an intentional focus change). */
let lastOutsidePointer = -Infinity;

function onGuardedEvent(ev: Event): void {
  const popup = state.popup;
  if (!popup) return;
  if (popup.contains(ev)) {
    ev.stopImmediatePropagation();
    // A page can dispatch events at our host element; only real input reaches our handlers.
    if (isUserEvent(ev)) popup.deliver(ev);
    return;
  }
  if (ev.type === 'focusin' && popup.holdsFocus && performance.now() - lastOutsidePointer > 600) {
    popup.reclaimFocus();
  }
}

function onPointerGuard(ev: Event): void {
  if (state.popup && !state.popup.contains(ev)) lastOutsidePointer = performance.now();
}

function attachGuard(): void {
  for (const type of GUARDED_EVENTS)
    window.addEventListener(type, onGuardedEvent, { capture: true });
  window.addEventListener('pointerdown', onPointerGuard, { capture: true, passive: true });
  window.addEventListener('mousedown', onPointerGuard, { capture: true, passive: true });
}

function detachGuard(): void {
  for (const type of GUARDED_EVENTS)
    window.removeEventListener(type, onGuardedEvent, { capture: true });
  window.removeEventListener('pointerdown', onPointerGuard, { capture: true });
  window.removeEventListener('mousedown', onPointerGuard, { capture: true });
}

const USER_INPUT_EVENTS = ['keydown', 'compositionstart', 'compositionend', 'paste', 'drop'];
const onInputListener = (ev: Event): void => void onInput(ev);
const onBeforeInputListener = (ev: Event): void => onBeforeInput(ev);
const onFocusListener = (ev: Event): void => void onFocusIn(ev as FocusEvent);
const onCompositionListener = (ev: Event): void => void onCompositionEnd(ev);

let started = false;

/** Attach the load-time listeners. Idempotent. */
export function startContentScript(): void {
  if (started) return;
  started = true;
  attachGuard();
  for (const type of USER_INPUT_EVENTS) {
    document.addEventListener(type, noteUserInput, { passive: true, capture: true });
  }
  document.addEventListener('input', onInputListener, { passive: true, capture: true });
  document.addEventListener('beforeinput', onBeforeInputListener, { passive: true, capture: true });
  document.addEventListener('focusin', onFocusListener, { passive: true, capture: true });
  document.addEventListener('compositionend', onCompositionListener, {
    passive: true,
    capture: true,
  });
  try {
    chrome.runtime?.onMessage?.addListener(onTabMessage);
    chrome.storage?.onChanged?.addListener(onStorageChanged);
  } catch {
    /* not in an extension context (unit tests without chrome) */
  }
  onOrphaned(stopContentScript);
}

/** Remove every listener and our DOM (the extension was reloaded or updated). */
export function stopContentScript(): void {
  if (!started) return;
  started = false;
  // Pending timers must not act on a stopped (blocked, invalidated) content script.
  window.clearTimeout(state.filterTimer);
  window.clearTimeout(state.iconBlurTimer);
  detachGuard();
  document.removeEventListener('input', onInputListener, { capture: true });
  document.removeEventListener('beforeinput', onBeforeInputListener, { capture: true });
  for (const type of USER_INPUT_EVENTS) {
    document.removeEventListener(type, noteUserInput, { capture: true });
  }
  document.removeEventListener('focusin', onFocusListener, { capture: true });
  document.removeEventListener('compositionend', onCompositionListener, { capture: true });
  detachPopupListeners();
  insertSeq++; // pending {{cursor}} moves are stale
  if (watchingUserActions) {
    watchingUserActions = false;
    for (const type of ['keydown', 'pointerdown', 'mousedown', 'compositionstart']) {
      document.removeEventListener(type, noteUserAction, { capture: true });
    }
  }
  try {
    chrome.runtime?.onMessage?.removeListener(onTabMessage);
    chrome.storage?.onChanged?.removeListener(onStorageChanged);
  } catch {
    /* context already gone */
  }
  teardownUi();
}

/** Test seam: reset all module state between tests. */
export function resetContentStateForTests(): void {
  stopContentScript();
  state.disabled = false;
  state.sitePaused = false;
  state.settings = null;
  state.clipboardDisabled = false;
  state.initPromise = null;
  state.listHasResults = false;
  state.shortcuts = null;
  state.anchor = null;
  state.iconSurface = null;
  state.dismissed = null;
  state.busy = false;
  state.refreshing = false;
  lastOutsidePointer = -Infinity;
  lastUserActionAt = 0;
}
