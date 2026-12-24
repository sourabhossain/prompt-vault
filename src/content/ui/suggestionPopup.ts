import { formatNumber, t } from '../../shared/i18n';
import type { PromptSummary } from '../../shared/types';
import { pinIcon, plusIcon, slashMark } from '../../shared/ui/icons';
import type { VariableField } from '../../shared/variables';
import { positionPopup } from './position';
import { POPUP_STYLES } from './styles';
import { buildVariableForm, type VariableFormOptions } from './variableForm';

const ICON_SIZE = 20;
const ICON_PAD = 4;
const LIST_WIDTH = 320;
const BROWSE_WIDTH = 380;
const PREVIEW_WIDTH = 300;
const WIDE_VIEWPORT = 820;
const PREVIEW_DELAY_MS = 90;
const TOAST_MS = 2600;

/** Key names that appear in footer hints (kept in English in every locale). */
const HINT_KEYS = /(↑↓|Alt\+Enter|Alt\+C|Enter|Tab|Esc)/;
const HINT_KEY_EXACT = /^(↑↓|Alt\+Enter|Alt\+C|Enter|Tab|Esc)$/;

export interface BrowseResult {
  results: PromptSummary[];
  total: number;
  libraryEmpty: boolean;
}

export interface BrowseOptions {
  /** Ranked results for a query (async: answered by the service worker). */
  search: (query: string) => Promise<BrowseResult>;
  onPick: (p: PromptSummary) => void;
  onClose: (reason: 'escape' | 'outside') => void;
  /** Toggle pin on the given prompt (Alt+Enter); resolves once the change is stored. */
  onTogglePin?: (p: PromptSummary) => void | Promise<unknown>;
  /** Copy the prompt body to the clipboard (Alt+C); resolves true on success. */
  onCopy?: (p: PromptSummary) => Promise<boolean>;
  /** "Create '<query>' as a new prompt" action. */
  onCreate?: (query: string) => void;
  /** Full text for the preview pane (wide viewports only). */
  loadPreview?: (p: PromptSummary) => Promise<string | null>;
  /** "Save selected text as prompt" row, offered when the page has a selection. */
  saveSelection?: { preview: string; onSave: () => void };
  /** No field to insert into: Enter copies instead. */
  copyMode?: boolean;
  /** Initial query (e.g. what was typed after the trigger). */
  initialQuery?: string;
  /** Text expander shortcut prefix shown on badges, e.g. "//" (same as the list). */
  trigger?: string;
}

export interface ListOptions {
  /** Highlight the first row (Enter accepts it). Off for an empty query. */
  preselect: boolean;
  /** Footer hint text. */
  hints: string;
  /** Text expander shortcut prefix shown on badges, e.g. "//". */
  trigger?: string;
}

type Row =
  | { kind: 'prompt'; prompt: PromptSummary; el: HTMLElement }
  | { kind: 'action'; el: HTMLElement; run: () => void };

type Mode = 'closed' | 'list' | 'browse' | 'form';

/** A handler our UI registered for an event type, callable by the content script's guard. */
type Routed = (e: Event, target: Element | null) => void;

/** At most this many focus reclaims per second, so a page that fights back can't loop. */
const MAX_RECLAIMS_PER_SEC = 4;

let defaultShadowMode: 'open' | 'closed' = 'closed';

/** Test seam: integration tests open the shadow root so the UI can be inspected. */
export function setDefaultShadowModeForTests(mode: 'open' | 'closed'): void {
  defaultShadowMode = mode;
}

const supportsPopover = (): boolean =>
  typeof HTMLElement !== 'undefined' &&
  Object.prototype.hasOwnProperty.call(HTMLElement.prototype, 'popover');

/**
 * All extension UI lives in one CLOSED Shadow DOM host. The host is promoted to the browser's
 * top layer (Popover API) whenever something is visible, so it renders above any page z-index
 * and above modal dialogs; when the user is typing inside a modal <dialog> the host is mounted
 * inside that dialog so it stays interactive (everything outside a modal dialog is inert).
 *
 * Modes: list (typed trigger), browse (search + full list + preview), form (variables). A toast
 * and a screen-reader live region are always available. `shadowMode` is closed in production;
 * tests pass 'open' to inspect.
 */
export class SuggestionPopup {
  private readonly host: HTMLElement;
  private readonly root: ShadowRoot;
  private readonly popupEl: HTMLElement;
  private readonly iconEl: HTMLButtonElement;
  private readonly toastEl: HTMLElement;
  private readonly liveEl: HTMLElement;
  private readonly pulseEl: HTMLElement;
  private rows: Row[] = [];
  private selectedIndex = -1;
  private onPick: (p: PromptSummary) => void = () => undefined;
  private mode: Mode = 'closed';
  private iconOnClick: (() => void) | null = null;
  private browse: BrowseOptions | null = null;
  private browseSeq = 0;
  private browseRerender: (() => void) | null = null;
  private browseItems: PromptSummary[] = [];
  private previewEl: HTMLElement | null = null;
  private previewTimer: ReturnType<typeof setTimeout> | undefined;
  private previewCache = new Map<string, string>();
  private toastTimer: ReturnType<typeof setTimeout> | undefined;
  private outsideHandler: ((ev: Event) => void) | null = null;
  private listTrigger = '';
  /** Handlers for keyboard/input events, delivered by `deliver()` (see the content guard). */
  private routes = new Map<EventTarget, Map<string, Routed[]>>();
  /** The last element inside our UI that had focus, and whether to defend it. */
  private lastInner: HTMLElement | null = null;
  private guardFocus = false;
  private reclaimTimes: number[] = [];

  constructor(shadowMode: 'open' | 'closed' = defaultShadowMode) {
    this.host = document.createElement('div');
    this.host.setAttribute('data-prompt-vault-host', '');
    // The host is a zero-size, transparent container. These inline styles also neutralise the
    // UA's [popover] defaults (inset/margin/padding/border/background/overflow).
    Object.assign(this.host.style, {
      position: 'fixed',
      inset: '0 auto auto 0',
      width: '0',
      height: '0',
      margin: '0',
      padding: '0',
      border: '0',
      background: 'transparent',
      overflow: 'visible',
      zIndex: '2147483647',
      colorScheme: 'normal',
    });
    if (supportsPopover()) this.host.setAttribute('popover', 'manual');

    this.root = this.host.attachShadow({ mode: shadowMode });
    const style = document.createElement('style');
    style.textContent = POPUP_STYLES;

    this.iconEl = document.createElement('button');
    this.iconEl.type = 'button';
    this.iconEl.className = 'pv-icon';
    this.iconEl.appendChild(slashMark(document));
    this.iconEl.setAttribute('aria-label', t('iconAriaLabel'));
    this.iconEl.title = t('iconTitle');
    this.iconEl.style.display = 'none';
    this.iconEl.addEventListener('mousedown', (e) => e.preventDefault());
    this.iconEl.addEventListener('click', () => this.iconOnClick?.());

    this.popupEl = document.createElement('div');
    this.popupEl.className = 'pv-popup';
    this.popupEl.style.display = 'none';
    // Keystrokes typed into OUR UI (browse search, form fields) must not trigger the host
    // page's own keyboard shortcuts (e.g. "s" to search, "j/k" to navigate, "?" for help).
    for (const type of ['keydown', 'keyup', 'keypress', 'input', 'beforeinput'] as const) {
      this.popupEl.addEventListener(type, (e) => e.stopPropagation());
    }

    this.toastEl = document.createElement('div');
    this.toastEl.className = 'pv-toast';
    this.toastEl.setAttribute('role', 'status');
    this.toastEl.style.display = 'none';

    this.pulseEl = document.createElement('div');
    this.pulseEl.className = 'pv-pulse';
    this.pulseEl.style.display = 'none';

    this.liveEl = document.createElement('div');
    this.liveEl.className = 'pv-sr';
    this.liveEl.setAttribute('aria-live', 'polite');
    this.liveEl.setAttribute('role', 'status');

    this.root.append(style, this.iconEl, this.popupEl, this.toastEl, this.pulseEl, this.liveEl);
    this.root.addEventListener('focusin', (e) => {
      if (e.target instanceof HTMLElement) this.lastInner = e.target;
    });
    document.documentElement.appendChild(this.host);
  }

  get isOpen(): boolean {
    return this.mode !== 'closed';
  }

  get isListMode(): boolean {
    return this.mode === 'list';
  }

  get isBrowseMode(): boolean {
    return this.mode === 'browse';
  }

  get iconVisible(): boolean {
    return this.iconEl.style.display !== 'none';
  }

  /** True when the event came from inside our UI (used to ignore our own focus moves). */
  contains(ev: Event): boolean {
    return typeof ev.composedPath === 'function' && ev.composedPath().includes(this.host);
  }

  // Host pages often watch keys at the document level, e.g. "type anywhere to focus the chat
  // box". Our UI lives in a closed shadow root, so to the page `document.activeElement` is our
  // host <div> ("nothing editable is focused"), and it would steal the keystroke. The content
  // script therefore stops every keyboard/input/focus event that originates in our UI in the
  // window capture phase (before any page listener) and hands it to `deliver()`, which runs
  // our own handlers directly. Default actions (typing, caret movement) are unaffected.

  /**
   * Run our handlers for an event intercepted by the content script's guard. Walks from the
   * focused element inside our shadow root up to the root, like normal bubbling.
   */
  deliver(ev: Event): void {
    const target = this.root.activeElement;
    // The guard also swallows our own focusin, so remember the focused field here.
    if (ev.type === 'focusin' && target instanceof HTMLElement) this.lastInner = target;
    let node: Node | null = target;
    while (node && node !== this.root) {
      const fns = this.routes.get(node)?.get(ev.type);
      if (fns) for (const fn of fns) fn(ev, target);
      node = node.parentNode;
    }
  }

  /** True while a field in browse/form owns the keyboard and should keep it. */
  get holdsFocus(): boolean {
    return this.guardFocus && this.mode !== 'closed' && this.mode !== 'list';
  }

  /** Our code is deliberately handing focus back to the page (insert, cancel, close). */
  releaseFocus(): void {
    this.guardFocus = false;
  }

  /**
   * The page moved focus away from our field without the user clicking elsewhere (a
   * focus-stealing script): put it back. Rate-limited so a page that fights back can't loop.
   */
  reclaimFocus(): boolean {
    const el = this.lastInner;
    if (!this.holdsFocus || !el?.isConnected) return false;
    const now = performance.now();
    this.reclaimTimes = this.reclaimTimes.filter((t) => now - t < 1000);
    if (this.reclaimTimes.length >= MAX_RECLAIMS_PER_SEC) return false;
    this.reclaimTimes.push(now);
    el.focus({ preventScroll: true });
    return true;
  }

  /** Register a handler both as a DOM listener and for guard delivery. */
  private listen(el: EventTarget, type: string, fn: Routed): void {
    this.route(el, type, fn);
    el.addEventListener(type, (e) => fn(e, e.target instanceof Element ? e.target : null));
  }

  /** Register a handler for guard delivery only (the element attaches its own listener). */
  private route(el: EventTarget, type: string, fn: Routed): void {
    let byType = this.routes.get(el);
    if (!byType) this.routes.set(el, (byType = new Map()));
    byType.set(type, [...(byType.get(type) ?? []), fn]);
  }

  /** Theme/density attributes consumed by the token CSS (`:host([data-theme=…])`). */
  setAppearance(theme: 'light' | 'dark', density: 'compact' | 'comfortable'): void {
    this.host.setAttribute('data-theme', theme);
    if (density === 'comfortable') this.host.setAttribute('data-density', 'comfortable');
    else this.host.removeAttribute('data-density');
  }

  /** Mount next to the field: inside its modal dialog if it has one (outside would be inert). */
  mountNear(field: Element | null): void {
    let parent: Element = document.documentElement;
    const dialog = field?.closest('dialog');
    if (dialog?.open && safeMatches(dialog, ':modal')) parent = dialog;
    if (this.host.parentElement !== parent) {
      const wasShown = this.isPopoverShown();
      parent.appendChild(this.host);
      if (wasShown) this.promote(true);
    }
  }

  showIcon(fieldRect: DOMRect, onClick: () => void): void {
    this.iconOnClick = onClick;
    const left = Math.max(
      2,
      Math.min(fieldRect.right - ICON_SIZE - ICON_PAD, window.innerWidth - ICON_SIZE - 2),
    );
    const top = Math.max(
      2,
      Math.min(fieldRect.bottom - ICON_SIZE - ICON_PAD, window.innerHeight - ICON_SIZE - 2),
    );
    this.iconEl.style.left = `${left}px`;
    this.iconEl.style.top = `${top}px`;
    this.iconEl.style.display = 'grid';
    this.host.setAttribute('data-pv-icon-visible', '');
    this.promote();
  }

  hideIcon(): void {
    this.iconEl.style.display = 'none';
    this.host.removeAttribute('data-pv-icon-visible');
    this.maybeDemote();
  }

  // List mode (typed trigger)

  showList(
    items: PromptSummary[],
    onPick: (p: PromptSummary) => void,
    caret: DOMRect,
    emptyMessage: string,
    options: ListOptions = { preselect: true, hints: t('hintsList') },
  ): void {
    const wasOpen = this.mode === 'list';
    this.setMode('list');
    this.hideIcon();
    this.onPick = onPick;
    this.listTrigger = options.trigger ?? '';
    this.popupEl.textContent = '';
    this.popupEl.style.width = `${LIST_WIDTH}px`;
    const list = document.createElement('div');
    list.className = 'pv-list';
    list.id = 'pv-listbox';
    list.setAttribute('role', 'listbox');
    list.setAttribute('aria-label', t('listAriaLabel'));
    this.rows = [];
    if (items.length === 0) {
      list.appendChild(this.emptyEl(emptyMessage));
    } else {
      for (const p of items) this.rows.push(this.promptRow(p, list));
    }
    this.selectedIndex = options.preselect && this.rows.length > 0 ? 0 : -1;
    this.updateHighlight();
    this.popupEl.append(list, this.footerEl(options.hints));
    this.reveal(caret, !wasOpen);
    this.announce(items.length === 0 ? emptyMessage : t('srResults', items.length));
  }

  /** The highlighted prompt, or undefined when nothing (or an action row) is highlighted. */
  selected(): PromptSummary | undefined {
    const row = this.rows[this.selectedIndex];
    return row?.kind === 'prompt' ? row.prompt : undefined;
  }

  /** The first prompt in the list (Tab accepts it even when nothing is highlighted). */
  first(): PromptSummary | undefined {
    const row = this.rows.find((r) => r.kind === 'prompt');
    return row?.kind === 'prompt' ? row.prompt : undefined;
  }

  get hasSelection(): boolean {
    return this.selectedIndex >= 0;
  }

  move(delta: number): void {
    const n = this.rows.length;
    if (n === 0) return;
    if (this.selectedIndex === -1) this.selectedIndex = delta > 0 ? 0 : n - 1;
    else this.selectedIndex = (this.selectedIndex + delta + n) % n;
    this.updateHighlight();
    const row = this.rows[this.selectedIndex];
    row?.el.scrollIntoView?.({ block: 'nearest' });
    if (row && this.mode === 'list') {
      const title = row.kind === 'prompt' ? row.prompt.title || t('untitled') : row.el.textContent;
      this.announce(t('srPosition', title ?? '', this.selectedIndex + 1, n));
    }
    this.schedulePreview();
  }

  showBrowse(options: BrowseOptions, anchor: DOMRect | null): void {
    this.setMode('browse');
    this.hideIcon();
    this.browse = options;
    this.onPick = options.onPick;
    this.listTrigger = options.trigger ?? '';
    this.popupEl.textContent = '';
    this.previewCache.clear();

    const wide = !!options.loadPreview && window.innerWidth >= WIDE_VIEWPORT;
    this.popupEl.style.width = `${wide ? BROWSE_WIDTH + PREVIEW_WIDTH : BROWSE_WIDTH}px`;

    const main = document.createElement('div');
    main.className = 'pv-browse-main';

    const search = document.createElement('input');
    search.type = 'search';
    search.className = 'pv-browse-search';
    search.setAttribute('aria-label', t('browseSearchLabel'));
    search.setAttribute('role', 'combobox');
    search.setAttribute('aria-expanded', 'true');
    search.setAttribute('aria-controls', 'pv-results');
    search.setAttribute('aria-autocomplete', 'list');
    search.placeholder = options.copyMode
      ? t('browseSearchCopyPlaceholder')
      : t('browseSearchPlaceholder');
    search.autocomplete = 'off';
    search.spellcheck = false;
    search.value = options.initialQuery ?? '';

    const results = document.createElement('div');
    results.className = 'pv-results';
    results.id = 'pv-results';
    results.setAttribute('role', 'listbox');
    results.setAttribute('aria-label', t('listAriaLabel'));
    const footer = this.footerEl('');

    main.append(search, results, footer);
    this.popupEl.appendChild(main);
    if (wide) {
      const pane = document.createElement('div');
      pane.className = 'pv-preview-pane';
      pane.setAttribute('aria-hidden', 'true');
      this.previewEl = pane;
      this.popupEl.classList.add('pv-wide');
      this.popupEl.appendChild(pane);
    } else {
      this.previewEl = null;
      this.popupEl.classList.remove('pv-wide');
    }

    const render = (res: BrowseResult, keepSelection: boolean): void => {
      const query = search.value.trim();
      const previouslySelected = keepSelection ? this.selected()?.id : undefined;
      this.browseItems = res.results;
      results.textContent = '';
      this.rows = [];
      if (options.saveSelection) this.rows.push(this.saveRow(options.saveSelection, results));
      for (const p of res.results) this.rows.push(this.promptRow(p, results));
      if (res.results.length === 0) {
        results.appendChild(
          this.emptyEl(res.libraryEmpty ? t('emptyLibraryBrowse') : t('emptyNoMatch', query)),
        );
      }
      if (query !== '' && options.onCreate)
        this.rows.push(this.createRow(query, options.onCreate, results));

      const firstPrompt = this.rows.findIndex((r) => r.kind === 'prompt');
      const keep = previouslySelected
        ? this.rows.findIndex((r) => r.kind === 'prompt' && r.prompt.id === previouslySelected)
        : -1;
      this.selectedIndex =
        keep >= 0 ? keep : firstPrompt >= 0 ? firstPrompt : this.rows.length > 0 ? 0 : -1;
      this.updateHighlight();
      search.setAttribute('aria-activedescendant', this.rows[this.selectedIndex]?.el.id ?? '');

      footer.textContent = '';
      footer.append(
        this.hintSpan(options.copyMode ? t('hintsBrowseCopy') : t('hintsBrowse')),
        this.countSpan(res.results.length, res.total),
      );
      this.announce(
        res.results.length === 0 ? t('srNoResults') : t('srResults', res.results.length),
      );
      this.schedulePreview();
    };

    const rerender = (keepSelection = false): void => {
      const seq = ++this.browseSeq;
      void options.search(search.value).then(
        (res) => {
          // A slower, older response must never overwrite a newer one.
          if (seq === this.browseSeq && this.mode === 'browse') render(res, keepSelection);
        },
        () => undefined,
      );
    };
    this.browseRerender = () => rerender(true);

    this.listen(search, 'input', () => rerender());
    this.listen(search, 'keydown', (e) => this.onBrowseKey(e as KeyboardEvent, search));

    this.reveal(anchor, true);
    rerender();
    search.focus({ preventScroll: true });
    if (search.value) search.select();
    this.lastInner = search;
    this.guardFocus = true;

    // Browse can reopen without a close in between; never stack a second document listener.
    if (this.outsideHandler) {
      document.removeEventListener('pointerdown', this.outsideHandler, { capture: true });
    }
    this.outsideHandler = (ev: Event) => {
      if (!this.contains(ev)) this.browse?.onClose('outside');
    };
    document.addEventListener('pointerdown', this.outsideHandler, { capture: true });
  }

  /** Update a prompt's pin state in place (after Alt+Enter), then refresh ordering. */
  markPinned(id: string, pinned: boolean): void {
    const item = this.browseItems.find((p) => p.id === id);
    if (item) item.pinned = pinned;
    this.browseRerender?.();
  }

  private onBrowseKey(e: KeyboardEvent, search: HTMLInputElement): void {
    if (e.isComposing || e.keyCode === 229) return; // IME is composing; keys belong to it
    const opts = this.browse;
    if (!opts) return;
    // Alt+C copies the highlighted prompt. Match the PHYSICAL key: on macOS Option+C yields
    // e.key "ç", which would miss the shortcut and leak the character into the search box.
    if (e.altKey && e.code === 'KeyC' && opts.onCopy) {
      const sel = this.selected();
      if (sel) {
        e.preventDefault();
        void opts.onCopy(sel).then((ok) => {
          this.toast(ok ? t('toastCopied') : t('toastCopyFailed'), ok ? 'ok' : 'error');
        });
      }
      return;
    }

    switch (e.key) {
      case 'ArrowDown':
        this.move(1);
        e.preventDefault();
        break;
      case 'ArrowUp':
        this.move(-1);
        e.preventDefault();
        break;
      case 'PageDown':
        this.move(5);
        e.preventDefault();
        break;
      case 'PageUp':
        this.move(-5);
        e.preventDefault();
        break;
      case 'Enter': {
        e.preventDefault();
        const row = this.rows[this.selectedIndex];
        if (!row) break;
        if (row.kind === 'action') {
          if (!e.altKey) row.run();
          break;
        }
        if (e.altKey) {
          // Alt+Enter toggles pin: a modifier combo with no browser-shortcut collision.
          if (opts.onTogglePin) {
            // Optimistic: flip the row now, re-rank only after the write is stored, so the
            // refreshed results can never show the stale pin state.
            const { id } = row.prompt;
            const next = !row.prompt.pinned;
            row.prompt.pinned = next;
            this.announce(next ? t('srPinned') : t('srUnpinned'));
            void Promise.resolve(opts.onTogglePin({ ...row.prompt, pinned: !next })).then(
              () => this.markPinned(id, next),
              () => this.markPinned(id, !next),
            );
          }
        } else {
          this.onPick(row.prompt);
        }
        break;
      }
      case 'Escape':
        e.preventDefault();
        if (search.value !== '') {
          // First Escape clears the query; the second closes.
          search.value = '';
          search.dispatchEvent(new Event('input'));
        } else {
          opts.onClose('escape');
        }
        break;
      default:
        break;
    }
    search.setAttribute('aria-activedescendant', this.rows[this.selectedIndex]?.el.id ?? '');
  }

  private schedulePreview(): void {
    const pane = this.previewEl;
    const load = this.browse?.loadPreview;
    if (!pane || !load || this.mode !== 'browse') return;
    clearTimeout(this.previewTimer);
    const sel = this.selected();
    if (!sel) {
      pane.textContent = '';
      pane.appendChild(this.previewPlaceholder());
      return;
    }
    const cached = this.previewCache.get(sel.id);
    if (cached !== undefined) {
      this.renderPreview(sel, cached);
      return;
    }
    this.renderPreview(sel, sel.preview);
    this.previewTimer = setTimeout(() => {
      void load(sel).then((body) => {
        if (body === null) return;
        this.previewCache.set(sel.id, body);
        if (this.selected()?.id === sel.id) this.renderPreview(sel, body);
      });
    }, PREVIEW_DELAY_MS);
  }

  private renderPreview(p: PromptSummary, body: string): void {
    const pane = this.previewEl;
    if (!pane) return;
    pane.textContent = '';
    const title = document.createElement('div');
    title.className = 'pv-preview-title';
    title.textContent = p.title || t('untitled');
    const text = document.createElement('div');
    text.className = 'pv-preview-body';
    text.textContent = body;
    pane.append(title, text);
  }

  private previewPlaceholder(): HTMLElement {
    const el = document.createElement('div');
    el.className = 'pv-preview-empty';
    el.textContent = t('previewEmpty');
    return el;
  }

  showForm(
    fields: ReadonlyArray<string | VariableField>,
    options: VariableFormOptions,
    caret: DOMRect | null,
  ): void {
    this.setMode('form');
    this.hideIcon();
    this.rows = [];
    this.selectedIndex = -1;
    this.popupEl.textContent = '';
    this.popupEl.classList.remove('pv-wide');
    this.popupEl.style.width = `${LIST_WIDTH}px`;
    const form = buildVariableForm(document, fields, options);
    this.route(form.element, 'keydown', (e, target) =>
      form.handleKeydown(e as KeyboardEvent, target),
    );
    this.popupEl.appendChild(form.element);
    this.reveal(caret, true);
    form.focusFirst();
    this.guardFocus = true;
  }

  /** A transient message. Positioned near `near` when given, else bottom-centre. */
  toast(
    message: string,
    tone: 'ok' | 'info' | 'error' = 'info',
    near: DOMRect | null = null,
  ): void {
    clearTimeout(this.toastTimer);
    this.toastEl.textContent = message;
    this.toastEl.dataset.tone = tone;
    this.toastEl.style.display = 'block';
    const width = Math.min(360, window.innerWidth - 16);
    this.toastEl.style.maxWidth = `${width}px`;
    if (near) {
      const top = near.bottom + 8 + 40 > window.innerHeight ? near.top - 44 : near.bottom + 8;
      this.toastEl.style.top = `${Math.max(8, top)}px`;
      this.toastEl.style.left = `${Math.max(8, Math.min(near.left, window.innerWidth - width - 8))}px`;
      this.toastEl.style.bottom = '';
      this.toastEl.style.transform = '';
    } else {
      this.toastEl.style.top = '';
      this.toastEl.style.left = '50%';
      this.toastEl.style.bottom = '24px';
      this.toastEl.style.transform = 'translateX(-50%)';
    }
    this.promote();
    this.announce(message);
    this.toastTimer = setTimeout(() => {
      this.toastEl.style.display = 'none';
      this.maybeDemote();
    }, TOAST_MS);
  }

  /** A short accent outline around the field that just received text. */
  pulse(rect: DOMRect): void {
    const el = this.pulseEl;
    Object.assign(el.style, {
      display: 'block',
      left: `${rect.left - 2}px`,
      top: `${rect.top - 2}px`,
      width: `${rect.width + 4}px`,
      height: `${rect.height + 4}px`,
    });
    el.classList.remove('pv-pulse-run');
    void el.offsetWidth; // restart the animation
    el.classList.add('pv-pulse-run');
    this.promote();
    setTimeout(() => {
      el.style.display = 'none';
      el.classList.remove('pv-pulse-run');
      this.maybeDemote();
    }, 700);
  }

  /** Polite screen-reader announcement (inside our shadow root; never touches the page). */
  announce(message: string): void {
    this.liveEl.textContent = '';
    this.liveEl.textContent = message;
  }

  hide(): void {
    this.setMode('closed');
    this.lastInner = null;
    this.popupEl.style.display = 'none';
    this.popupEl.classList.remove('pv-wide');
    this.rows = [];
    this.selectedIndex = -1;
    this.browse = null;
    this.browseRerender = null;
    this.browseSeq++;
    this.previewEl = null;
    clearTimeout(this.previewTimer);
    if (this.outsideHandler) {
      document.removeEventListener('pointerdown', this.outsideHandler, { capture: true });
      this.outsideHandler = null;
    }
    this.maybeDemote();
  }

  /** Follow the caret on scroll, with no re-render, no re-animate. */
  reposition(caret: DOMRect): void {
    if (this.mode === 'closed') return;
    this.positionAt(caret);
  }

  destroy(): void {
    this.hide();
    clearTimeout(this.toastTimer);
    this.host.remove();
  }

  private isPopoverShown(): boolean {
    return safeMatches(this.host, ':popover-open');
  }

  /** Enter (or re-enter, to rise above a newer dialog) the top layer. */
  private promote(force = false): void {
    if (!this.host.hasAttribute('popover') || !this.host.isConnected) return;
    try {
      if (this.isPopoverShown()) {
        if (!force) return;
        this.host.hidePopover();
      }
      this.host.showPopover();
    } catch {
      /* not supported in this context; z-index fallback applies */
    }
  }

  private maybeDemote(): void {
    if (this.mode !== 'closed' || this.iconVisible || this.toastEl.style.display !== 'none') return;
    if (this.pulseEl.style.display !== 'none') return;
    if (!this.host.hasAttribute('popover')) return;
    try {
      if (this.isPopoverShown()) this.host.hidePopover();
    } catch {
      /* ignore */
    }
  }

  private reveal(anchor: DOMRect | null, animate: boolean): void {
    this.popupEl.style.display = 'flex';
    if (animate) {
      this.popupEl.classList.remove('pv-anim');
      void this.popupEl.offsetWidth;
      this.popupEl.classList.add('pv-anim');
    }
    this.promote(animate);
    this.positionAt(anchor);
  }

  private setMode(mode: Mode): void {
    this.mode = mode;
    this.routes.clear();
    this.guardFocus = false;
    this.host.setAttribute('data-pv-mode', mode);
  }

  private positionAt(anchor: DOMRect | null): void {
    const width = this.popupEl.offsetWidth || parseInt(this.popupEl.style.width, 10) || LIST_WIDTH;
    const height = this.popupEl.offsetHeight || 0;
    if (!anchor) {
      // No caret (copy mode / shortcut without a field): centre in the upper third.
      this.popupEl.style.left = `${Math.max(8, (window.innerWidth - width) / 2)}px`;
      this.popupEl.style.top = `${Math.max(8, window.innerHeight * 0.18)}px`;
      return;
    }
    const { left, top } = positionPopup(
      anchor,
      width,
      height,
      window.innerWidth,
      window.innerHeight,
    );
    this.popupEl.style.left = `${left}px`;
    this.popupEl.style.top = `${top}px`;
  }

  private emptyEl(message: string): HTMLElement {
    const el = document.createElement('div');
    el.className = 'pv-empty';
    const mark = document.createElement('span');
    mark.className = 'pv-mark';
    mark.setAttribute('aria-hidden', 'true');
    mark.appendChild(slashMark(document));
    const text = document.createElement('span');
    text.textContent = message;
    el.append(mark, text);
    return el;
  }

  /**
   * Footer key hints. The localized string lists hints separated by " · " (e.g. "↑↓ choose ·
   * Esc close"); each becomes its own group, and key names inside it become keycaps, so the
   * footer reads as keys and verbs instead of a dotted string.
   */
  private hintSpan(text: string): HTMLElement {
    const span = document.createElement('span');
    span.className = 'pv-hints';
    for (const part of text.split(' · ')) {
      const group = document.createElement('span');
      group.className = 'pv-hint';
      for (const piece of part.split(HINT_KEYS)) {
        if (piece === '') continue;
        if (HINT_KEY_EXACT.test(piece)) {
          const key = document.createElement('kbd');
          key.className = 'pv-key';
          key.textContent = piece;
          group.appendChild(key);
        } else group.appendChild(document.createTextNode(piece));
      }
      span.appendChild(group);
    }
    return span;
  }

  private countSpan(shown: number, total: number): HTMLElement {
    const span = document.createElement('span');
    span.className = 'pv-count';
    const num = document.createElement('span');
    num.className = 'pv-num';
    num.textContent =
      shown === total ? formatNumber(shown) : `${formatNumber(shown)}/${formatNumber(total)}`;
    span.appendChild(num);
    return span;
  }

  private footerEl(hints: string): HTMLElement {
    const footer = document.createElement('div');
    footer.className = 'pv-footer';
    if (hints) footer.appendChild(this.hintSpan(hints));
    return footer;
  }

  private rowId(): string {
    return `pv-opt-${this.rows.length}`;
  }

  /** Title text with matched characters wrapped in <mark>. */
  private titleEl(p: PromptSummary): HTMLElement {
    const title = document.createElement('div');
    title.className = 'pv-title';
    const text = p.title || t('untitled');
    const matches = new Set(p.title ? (p.titleMatches ?? []) : []);
    if (matches.size === 0) {
      title.textContent = text;
      return title;
    }
    let run = '';
    let runMarked = false;
    const flush = (): void => {
      if (run === '') return;
      if (runMarked) {
        const mark = document.createElement('mark');
        mark.textContent = run;
        title.appendChild(mark);
      } else {
        title.appendChild(document.createTextNode(run));
      }
      run = '';
    };
    for (let i = 0; i < text.length; i++) {
      const marked = matches.has(i);
      if (marked !== runMarked) {
        flush();
        runMarked = marked;
      }
      run += text[i];
    }
    flush();
    return title;
  }

  private promptRow(p: PromptSummary, parent: HTMLElement): Row {
    const index = this.rows.length;
    const item = document.createElement('div');
    item.className = 'pv-item';
    item.id = this.rowId();
    item.setAttribute('role', 'option');
    item.setAttribute('aria-selected', 'false');

    const main = document.createElement('div');
    main.className = 'pv-item-main';
    main.appendChild(this.titleEl(p));
    if (p.preview && p.preview !== p.title) {
      const preview = document.createElement('div');
      preview.className = 'pv-preview';
      // Fill-in names in a lighter style, as in the toolbar popup's rows (see preview.ts).
      let at = 0;
      for (const [start, end] of p.previewVars ?? []) {
        if (start < at || end > p.preview.length) continue;
        if (start > at) preview.appendChild(document.createTextNode(p.preview.slice(at, start)));
        const name = document.createElement('span');
        name.className = 'pv-preview-var';
        name.textContent = p.preview.slice(start, end);
        preview.appendChild(name);
        at = end;
      }
      if (at < p.preview.length) preview.appendChild(document.createTextNode(p.preview.slice(at)));
      main.appendChild(preview);
    }
    item.appendChild(main);

    if (p.shortcut) {
      const badge = document.createElement('span');
      badge.className = 'pv-badge';
      const trig = this.listTrigger;
      if (trig) {
        const mark = document.createElement('span');
        mark.className = 'pv-trig';
        mark.textContent = trig;
        badge.appendChild(mark);
      }
      badge.appendChild(document.createTextNode(p.shortcut));
      badge.title = t('shortcutBadgeTitle');
      item.appendChild(badge);
    }
    if (p.pinned) {
      const pin = document.createElement('span');
      pin.className = 'pv-pin';
      pin.appendChild(pinIcon(document, true));
      pin.setAttribute('role', 'img');
      pin.setAttribute('aria-label', t('pinnedLabel'));
      item.appendChild(pin);
    }

    item.addEventListener('mousedown', (e) => e.preventDefault());
    item.addEventListener('mousemove', () => {
      if (this.selectedIndex === index) return;
      this.selectedIndex = index;
      this.updateHighlight();
      this.schedulePreview();
    });
    item.addEventListener('click', () => this.onPick(p));
    parent.appendChild(item);
    return { kind: 'prompt', prompt: p, el: item };
  }

  private actionRow(
    parent: HTMLElement,
    label: string,
    detail: string,
    run: () => void,
    extraClass: string,
  ): Row {
    const index = this.rows.length;
    const item = document.createElement('div');
    item.className = `pv-item pv-action ${extraClass}`;
    item.id = this.rowId();
    item.setAttribute('role', 'option');
    item.setAttribute('aria-selected', 'false');
    const icon = document.createElement('span');
    icon.className = 'pv-action-icon';
    icon.setAttribute('aria-hidden', 'true');
    icon.appendChild(plusIcon(document));
    const main = document.createElement('div');
    main.className = 'pv-item-main';
    const title = document.createElement('div');
    title.className = 'pv-title';
    title.textContent = label;
    main.appendChild(title);
    if (detail) {
      const preview = document.createElement('div');
      preview.className = 'pv-preview';
      preview.textContent = detail;
      main.appendChild(preview);
    }
    item.append(icon, main);
    item.addEventListener('mousedown', (e) => e.preventDefault());
    item.addEventListener('mousemove', () => {
      if (this.selectedIndex === index) return;
      this.selectedIndex = index;
      this.updateHighlight();
      this.schedulePreview();
    });
    item.addEventListener('click', run);
    parent.appendChild(item);
    return { kind: 'action', el: item, run };
  }

  private saveRow(saveSel: { preview: string; onSave: () => void }, parent: HTMLElement): Row {
    const line = saveSel.preview.trim().split('\n', 1)[0] ?? '';
    const preview = line.length > 80 ? `${line.slice(0, 80)}…` : line;
    return this.actionRow(
      parent,
      t('browseSaveSelection'),
      preview,
      saveSel.onSave,
      'pv-save-item',
    );
  }

  private createRow(query: string, onCreate: (q: string) => void, parent: HTMLElement): Row {
    return this.actionRow(
      parent,
      t('browseCreate', query),
      '',
      () => onCreate(query),
      'pv-create-item',
    );
  }

  private updateHighlight(): void {
    this.rows.forEach((row, i) => {
      const on = i === this.selectedIndex;
      row.el.classList.toggle('selected', on);
      row.el.setAttribute('aria-selected', on ? 'true' : 'false');
    });
  }
}

function safeMatches(el: Element, selector: string): boolean {
  try {
    return el.matches(selector);
  } catch {
    return false;
  }
}
