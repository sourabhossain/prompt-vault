import type { Prompt } from '../../shared/types';
import { positionPopup } from './position';
import { POPUP_STYLES } from './styles';
import { buildVariableForm, type VariableFormOptions } from './variableForm';

const MAX_PREVIEW = 80;
const ICON_SIZE = 20;
const ICON_PAD = 4;

function firstLine(body: string): string {
  const line = body.split('\n', 1)[0] ?? '';
  return line.length > MAX_PREVIEW ? `${line.slice(0, MAX_PREVIEW)}…` : line;
}

export interface BrowseOptions {
  filter: (query: string) => Prompt[];
  onPick: (p: Prompt) => void;
  onClose: (reason: 'escape' | 'outside') => void;
}

/**
 * All extension UI lives in one CLOSED Shadow DOM host appended to documentElement, so
 * host-page CSS can neither leak in nor be affected. The host is a zero-size container;
 * the popup and the focus icon are each `position: fixed` and positioned independently.
 *
 * Modes: `list` (typed-trigger suggestions, navigation driven externally while the field
 * keeps focus), `browse` (full list + search input; owns focus), `form` (variable fill-in;
 * owns focus). The focus icon is independent of the popup mode.
 *
 * `shadowMode` defaults to `closed` in production; tests may pass `open` to inspect it.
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
  private outsideHandler: ((ev: Event) => void) | null = null;

  constructor(shadowMode: 'open' | 'closed' = 'closed') {
    this.host = document.createElement('div');
    this.host.setAttribute('data-prompt-vault-host', '');
    // Zero-size container: fixed-positioned children are viewport-relative regardless,
    // and a 0×0 host never blocks page interaction.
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
    this.iconEl.textContent = '//';
    this.iconEl.setAttribute('aria-label', 'Open Prompt Vault');
    this.iconEl.style.display = 'none';
    this.iconEl.addEventListener('mousedown', (e) => e.preventDefault()); // don't blur field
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

  /** Nav keys are only intercepted in list mode; browse/form handle their own keys. */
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

  setItems(items: Prompt[], onPick: (p: Prompt) => void): void {
    this.onPick = onPick;
    this.renderOptions(this.popupEl, items);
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

  showAt(caret: DOMRect): void {
    this.setMode('list');
    this.hideIcon();
    this.popupEl.style.display = 'block';
    this.positionAt(caret);
  }

  // --- Browse mode -------------------------------------------------------------------

  showBrowse(options: BrowseOptions, caret: DOMRect): void {
    this.setMode('browse');
    this.hideIcon();
    this.onPick = options.onPick;
    this.browseOnClose = options.onClose;

    this.popupEl.textContent = '';
    this.popupEl.removeAttribute('role');
    this.popupEl.removeAttribute('aria-label');

    const search = document.createElement('input');
    search.type = 'search';
    search.className = 'pv-browse-search';
    search.setAttribute('aria-label', 'Search prompts');
    search.placeholder = 'Search prompts…';

    const results = document.createElement('div');
    results.className = 'pv-results';

    const rerender = (): void => this.renderOptions(results, options.filter(search.value));
    search.addEventListener('input', rerender);
    search.addEventListener('keydown', (e) => {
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
          const sel = this.selected();
          if (sel) {
            e.preventDefault();
            e.stopPropagation();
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
    });

    this.popupEl.append(search, results);
    this.popupEl.style.display = 'block';
    this.positionAt(caret);
    this.renderOptions(results, options.filter(''));
    search.focus();

    // Close when the user clicks outside the popup.
    this.outsideHandler = (ev: Event) => {
      if (ev.target !== this.host) this.browseOnClose?.('outside');
    };
    document.addEventListener('pointerdown', this.outsideHandler, { capture: true });
  }

  // --- Variable form mode ------------------------------------------------------------

  showForm(fields: string[], options: VariableFormOptions, caret: DOMRect): void {
    this.setMode('form');
    this.hideIcon();
    this.itemEls = [];
    this.popupEl.textContent = '';
    this.popupEl.removeAttribute('role');
    this.popupEl.removeAttribute('aria-label');
    const form = buildVariableForm(this.host.ownerDocument, fields, options);
    this.popupEl.appendChild(form.element);
    this.popupEl.style.display = 'block';
    this.positionAt(caret);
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

  destroy(): void {
    this.hide();
    this.host.remove();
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

  private renderOptions(host: HTMLElement, items: Prompt[]): void {
    this.items = items;
    this.selectedIndex = 0;
    host.textContent = '';
    host.setAttribute('role', 'listbox');
    host.setAttribute('aria-label', 'Prompt suggestions');
    this.itemEls = items.map((p, i) => {
      const item = document.createElement('div');
      item.className = i === 0 ? 'pv-item selected' : 'pv-item';
      item.setAttribute('role', 'option');
      item.setAttribute('aria-selected', i === 0 ? 'true' : 'false');

      const title = document.createElement('div');
      title.className = 'pv-title';
      title.textContent = p.title || '(untitled)';

      const preview = document.createElement('div');
      preview.className = 'pv-preview';
      preview.textContent = firstLine(p.body);

      item.append(title, preview);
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
