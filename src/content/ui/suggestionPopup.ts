import type { Prompt } from '../../shared/types';
import { pinIcon, slashMark } from '../../shared/ui/icons';
import { positionPopup } from './position';
import { POPUP_STYLES } from './styles';
import { buildVariableForm, type VariableFormOptions } from './variableForm';

const MAX_PREVIEW = 80;
const ICON_SIZE = 20;
const ICON_PAD = 4;
const LIST_HINTS = '↑↓ navigate · ↵ insert · esc close';
const BROWSE_HINTS = '↑↓ navigate · ↵ insert · alt+↵ pin · alt+c copy · esc';

function firstLine(body: string): string {
  const line = body.split('\n', 1)[0] ?? '';
  return line.length > MAX_PREVIEW ? `${line.slice(0, MAX_PREVIEW)}…` : line;
}

export interface BrowseOptions {
  filter: (query: string) => Prompt[];
  onPick: (p: Prompt) => void;
  onClose: (reason: 'escape' | 'outside') => void;
  /** Toggle pin on the given prompt (Alt+Enter while browsing). */
  onTogglePin?: (p: Prompt) => void;
  /** Copy the prompt body to the clipboard (Alt+C); resolves true on success. */
  onCopy?: (p: Prompt) => Promise<boolean>;
}

/**
 * All extension UI lives in one CLOSED Shadow DOM host appended to documentElement. The
 * host is a zero-size container; the popup and the focus icon are each position:fixed and
 * positioned independently. Modes: list (typed trigger), browse (search + full list),
 * form (variable fill-in). `shadowMode` defaults to closed; tests pass 'open' to inspect.
 */
export class SuggestionPopup {
  private readonly host: HTMLElement;
  private readonly root: ShadowRoot;
  private readonly popupEl: HTMLElement;
  private readonly iconEl: HTMLButtonElement;
  private items: Prompt[] = [];
  private itemEls: HTMLElement[] = [];
  private selectedIndex = 0;
  private onPick: (p: Prompt) => void = () => undefined;
  private mode: 'closed' | 'list' | 'browse' | 'form' = 'closed';
  private iconOnClick: (() => void) | null = null;
  private browseOnClose: ((reason: 'escape' | 'outside') => void) | null = null;
  private browseTogglePin: ((p: Prompt) => void) | null = null;
  private browseCopy: ((p: Prompt) => Promise<boolean>) | null = null;
  private browseCountEl: HTMLElement | null = null;
  private browseMatchCount = 0;
  private browseCopyTimer: ReturnType<typeof setTimeout> | undefined;
  private outsideHandler: ((ev: Event) => void) | null = null;

  constructor(shadowMode: 'open' | 'closed' = 'closed') {
    this.host = document.createElement('div');
    this.host.setAttribute('data-prompt-vault-host', '');
    Object.assign(this.host.style, {
      position: 'fixed',
      top: '0',
      left: '0',
      width: '0',
      height: '0',
      zIndex: '2147483647',
    });

    this.root = this.host.attachShadow({ mode: shadowMode });
    const style = document.createElement('style');
    style.textContent = POPUP_STYLES;

    this.iconEl = document.createElement('button');
    this.iconEl.type = 'button';
    this.iconEl.className = 'pv-icon';
    this.iconEl.appendChild(slashMark(document));
    this.iconEl.setAttribute('aria-label', 'Open Prompt Vault');
    this.iconEl.style.display = 'none';
    this.iconEl.addEventListener('mousedown', (e) => e.preventDefault());
    this.iconEl.addEventListener('click', () => this.iconOnClick?.());

    this.popupEl = document.createElement('div');
    this.popupEl.className = 'pv-popup';
    this.popupEl.style.display = 'none';

    this.root.append(style, this.iconEl, this.popupEl);
    document.documentElement.appendChild(this.host);
  }

  get isOpen(): boolean {
    return this.mode !== 'closed';
  }

  get isListMode(): boolean {
    return this.mode === 'list';
  }

  get iconVisible(): boolean {
    return this.iconEl.style.display !== 'none';
  }

  // --- Focus icon --------------------------------------------------------------------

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
    this.iconEl.style.display = 'block';
    this.host.setAttribute('data-pv-icon-visible', '');
  }

  hideIcon(): void {
    this.iconEl.style.display = 'none';
    this.host.removeAttribute('data-pv-icon-visible');
  }

  // --- Typed-trigger list mode -------------------------------------------------------

  showList(
    items: Prompt[],
    onPick: (p: Prompt) => void,
    caret: DOMRect,
    emptyMessage: string,
  ): void {
    this.setMode('list');
    this.hideIcon();
    this.onPick = onPick;
    this.popupEl.textContent = '';
    const list = document.createElement('div');
    list.className = 'pv-list';
    if (items.length === 0) {
      this.items = [];
      this.itemEls = [];
      list.appendChild(this.emptyEl(emptyMessage));
    } else {
      this.renderOptions(list, items);
    }
    this.popupEl.append(list, this.footerEl(LIST_HINTS));
    this.reveal(caret);
  }

  selected(): Prompt | undefined {
    return this.items[this.selectedIndex];
  }

  move(delta: number): void {
    if (this.items.length === 0) return;
    const n = this.items.length;
    this.selectedIndex = (this.selectedIndex + delta + n) % n;
    this.updateHighlight();
    this.itemEls[this.selectedIndex]?.scrollIntoView({ block: 'nearest' });
  }

  // --- Browse mode -------------------------------------------------------------------

  showBrowse(options: BrowseOptions, caret: DOMRect): void {
    this.setMode('browse');
    this.hideIcon();
    this.onPick = options.onPick;
    this.browseOnClose = options.onClose;
    this.browseTogglePin = options.onTogglePin ?? null;
    this.browseCopy = options.onCopy ?? null;
    this.popupEl.textContent = '';

    const search = document.createElement('input');
    search.type = 'search';
    search.className = 'pv-browse-search';
    search.setAttribute('aria-label', 'Search prompts');
    search.placeholder = 'Search prompts…';

    const results = document.createElement('div');
    results.className = 'pv-results';
    const footer = this.footerEl('');

    const rerender = (): void => {
      const matches = options.filter(search.value);
      results.textContent = '';
      if (matches.length === 0) {
        this.items = [];
        this.itemEls = [];
        results.appendChild(
          this.emptyEl(
            search.value.trim() ? `No prompts match "${search.value}"` : 'No prompts yet.',
          ),
        );
      } else {
        this.renderOptions(results, matches);
      }
      footer.textContent = '';
      const count = this.countSpan(matches.length, 'shown');
      this.browseCountEl = count;
      this.browseMatchCount = matches.length;
      footer.append(this.hintSpan(BROWSE_HINTS), count);
    };

    search.addEventListener('input', rerender);
    search.addEventListener('keydown', (e) => this.onBrowseKey(e, rerender));

    this.popupEl.append(search, results, footer);
    this.reveal(caret);
    rerender();
    search.focus();

    this.outsideHandler = (ev: Event) => {
      if (ev.target !== this.host) this.browseOnClose?.('outside');
    };
    document.addEventListener('pointerdown', this.outsideHandler, { capture: true });
  }

  private onBrowseKey(e: KeyboardEvent, rerender: () => void): void {
    // Alt+C copies the highlighted prompt's body to the clipboard without closing the popup.
    // Match the PHYSICAL key (e.code === 'KeyC'), not e.key: on macOS Option+C yields e.key
    // "ç", which would miss the shortcut AND leak the character into the search box. The call
    // runs inside this keydown (a user gesture, required by the clipboard API); writeText does
    // not move focus, so the anchored field keeps it.
    if (e.altKey && e.code === 'KeyC' && this.browseCopy) {
      const sel = this.selected();
      if (sel) {
        e.preventDefault();
        void this.browseCopy(sel).then((ok) => this.showBrowseCopyFeedback(ok));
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
      case 'Enter': {
        // Enter (and Alt+Enter) is safe to match on e.key: Option/Alt does not remap Enter to
        // a character on any platform, so e.key stays 'Enter'.
        const sel = this.selected();
        if (!sel) break;
        e.preventDefault();
        e.stopPropagation();
        if (e.altKey) {
          // Alt+Enter toggles pin on the selected item — a modifier combo (not typed
          // text) with no browser-shortcut collision, unlike Ctrl/Cmd+P (print).
          if (this.browseTogglePin) {
            this.browseTogglePin(sel);
            rerender();
          }
        } else {
          this.onPick(sel);
        }
        break;
      }
      case 'Escape':
        e.preventDefault();
        e.stopPropagation();
        this.browseOnClose?.('escape');
        break;
      default:
        break;
    }
  }

  /** Transient (1200ms) "Copied" / "Copy failed" note in the footer's count slot. */
  private showBrowseCopyFeedback(ok: boolean): void {
    const el = this.browseCountEl;
    if (!el) return;
    clearTimeout(this.browseCopyTimer);
    el.textContent = ok ? 'Copied' : 'Copy failed';
    el.classList.add(ok ? 'pv-copied' : 'pv-copy-failed');
    this.browseCopyTimer = setTimeout(() => {
      el.classList.remove('pv-copied', 'pv-copy-failed');
      el.textContent = '';
      const num = document.createElement('span');
      num.className = 'pv-num';
      num.textContent = String(this.browseMatchCount);
      el.append(num, ' shown');
    }, 1200);
  }

  // --- Variable form mode ------------------------------------------------------------

  showForm(fields: string[], options: VariableFormOptions, caret: DOMRect): void {
    this.setMode('form');
    this.hideIcon();
    this.items = [];
    this.itemEls = [];
    this.popupEl.textContent = '';
    const form = buildVariableForm(this.host.ownerDocument, fields, options);
    this.popupEl.appendChild(form.element);
    this.reveal(caret);
    form.focusFirst();
  }

  hide(): void {
    this.setMode('closed');
    this.popupEl.style.display = 'none';
    if (this.outsideHandler) {
      document.removeEventListener('pointerdown', this.outsideHandler, { capture: true });
      this.outsideHandler = null;
    }
  }

  /** Move an already-open popup to follow the caret on scroll — no re-render, no re-animate. */
  reposition(caret: DOMRect): void {
    if (this.mode === 'closed') return;
    this.positionAt(caret);
  }

  destroy(): void {
    this.hide();
    this.host.remove();
  }

  // --- internals ---------------------------------------------------------------------

  private reveal(caret: DOMRect): void {
    this.popupEl.style.display = 'block';
    this.positionAt(caret);
  }

  private setMode(mode: 'closed' | 'list' | 'browse' | 'form'): void {
    this.mode = mode;
    this.host.setAttribute('data-pv-mode', mode);
  }

  private positionAt(caret: DOMRect): void {
    const width = this.popupEl.offsetWidth || 300;
    const height = this.popupEl.offsetHeight || 0;
    const { left, top } = positionPopup(
      caret,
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

  private hintSpan(text: string): HTMLElement {
    const span = document.createElement('span');
    span.textContent = text;
    return span;
  }

  /** A footer count with the number in the tabular mono role (e.g. "3 shown"). */
  private countSpan(n: number, label: string): HTMLElement {
    const span = document.createElement('span');
    const num = document.createElement('span');
    num.className = 'pv-num';
    num.textContent = String(n);
    span.append(num, ` ${label}`);
    return span;
  }

  private footerEl(hints: string): HTMLElement {
    const footer = document.createElement('div');
    footer.className = 'pv-footer';
    if (hints) footer.appendChild(this.hintSpan(hints));
    return footer;
  }

  private renderOptions(host: HTMLElement, items: Prompt[]): void {
    this.items = items;
    this.selectedIndex = 0;
    host.textContent = '';
    host.setAttribute('role', 'listbox');
    host.setAttribute('aria-label', 'Prompts');
    this.itemEls = items.map((p, i) => {
      const item = document.createElement('div');
      item.className = i === 0 ? 'pv-item selected' : 'pv-item';
      item.setAttribute('role', 'option');
      item.setAttribute('aria-selected', i === 0 ? 'true' : 'false');

      const main = document.createElement('div');
      main.className = 'pv-item-main';

      const titleText = p.title || '(untitled)';
      const title = document.createElement('div');
      title.className = 'pv-title';
      title.textContent = titleText;
      main.appendChild(title);

      // Show the preview only when it adds information — never a second line that just
      // repeats the title (short single-line prompts).
      const previewText = firstLine(p.body);
      if (previewText && previewText !== titleText) {
        const preview = document.createElement('div');
        preview.className = 'pv-preview';
        preview.textContent = previewText;
        main.appendChild(preview);
      }

      item.appendChild(main);

      if (p.pinned) {
        const pin = document.createElement('span');
        pin.className = 'pv-pin';
        pin.appendChild(pinIcon(document, true));
        pin.setAttribute('aria-label', 'pinned');
        item.appendChild(pin);
      }

      item.addEventListener('mousedown', (e) => e.preventDefault());
      item.addEventListener('mouseenter', () => {
        this.selectedIndex = i;
        this.updateHighlight();
      });
      item.addEventListener('click', () => this.onPick(p));
      host.appendChild(item);
      return item;
    });
  }

  private updateHighlight(): void {
    this.itemEls.forEach((el, i) => {
      const on = i === this.selectedIndex;
      el.classList.toggle('selected', on);
      el.setAttribute('aria-selected', on ? 'true' : 'false');
    });
  }
}
