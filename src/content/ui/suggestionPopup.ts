import type { Prompt } from '../../shared/types';
import { positionPopup } from './position';
import { POPUP_STYLES } from './styles';
import { buildVariableForm, type VariableFormOptions } from './variableForm';

const MAX_PREVIEW = 80;

function firstLine(body: string): string {
  const line = body.split('\n', 1)[0] ?? '';
  return line.length > MAX_PREVIEW ? `${line.slice(0, MAX_PREVIEW)}…` : line;
}

/**
 * The inline UI rendered inside a CLOSED Shadow DOM attached to a host appended to
 * documentElement, so host-page CSS can neither leak in nor be affected. It has two
 * modes: a display-only suggestion "list" (navigation driven externally while the text
 * field keeps focus) and a "form" for filling {{variables}} (which owns focus itself).
 */
export class SuggestionPopup {
  private readonly host: HTMLElement;
  private readonly root: ShadowRoot;
  private readonly listEl: HTMLElement;
  private items: Prompt[] = [];
  private itemEls: HTMLElement[] = [];
  private selectedIndex = 0;
  private onPick: (p: Prompt) => void = () => undefined;
  private mode: 'closed' | 'list' | 'form' = 'closed';

  constructor() {
    this.host = document.createElement('div');
    this.host.setAttribute('data-prompt-vault-host', '');
    Object.assign(this.host.style, {
      position: 'fixed',
      top: '0',
      left: '0',
      margin: '0',
      padding: '0',
      border: '0',
      zIndex: '2147483647',
      display: 'none',
    });

    this.root = this.host.attachShadow({ mode: 'closed' });
    const style = document.createElement('style');
    style.textContent = POPUP_STYLES;
    this.listEl = document.createElement('div');
    this.listEl.className = 'pv-popup';
    this.root.append(style, this.listEl);
    document.documentElement.appendChild(this.host);
  }

  get isOpen(): boolean {
    return this.mode !== 'closed';
  }

  /** Nav keys are only intercepted in list mode; in form mode the form handles its keys. */
  get isListMode(): boolean {
    return this.mode === 'list';
  }

  setItems(items: Prompt[], onPick: (p: Prompt) => void): void {
    this.items = items;
    this.onPick = onPick;
    this.selectedIndex = 0;
    this.renderList();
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
    this.mode = 'list';
    this.host.style.display = 'block';
    this.positionAt(caret);
  }

  /** Switch to form mode: render the variable fill-in form and focus its first field. */
  showForm(fields: string[], options: VariableFormOptions, caret: DOMRect): void {
    this.mode = 'form';
    this.itemEls = [];
    this.listEl.textContent = '';
    this.listEl.removeAttribute('role'); // the form carries role="dialog"
    this.listEl.removeAttribute('aria-label');
    const form = buildVariableForm(this.host.ownerDocument, fields, options);
    this.listEl.appendChild(form.element);
    this.host.style.display = 'block';
    this.positionAt(caret);
    form.focusFirst();
  }

  hide(): void {
    this.mode = 'closed';
    this.host.style.display = 'none';
  }

  destroy(): void {
    this.host.remove();
  }

  private positionAt(caret: DOMRect): void {
    const width = this.listEl.offsetWidth || 300;
    const height = this.listEl.offsetHeight || 0;
    const { left, top } = positionPopup(
      caret,
      width,
      height,
      window.innerWidth,
      window.innerHeight,
    );
    this.host.style.left = `${left}px`;
    this.host.style.top = `${top}px`;
  }

  private renderList(): void {
    this.listEl.textContent = '';
    this.listEl.setAttribute('role', 'listbox');
    this.listEl.setAttribute('aria-label', 'Prompt suggestions');
    this.itemEls = this.items.map((p, i) => {
      const item = document.createElement('div');
      item.className = i === this.selectedIndex ? 'pv-item selected' : 'pv-item';
      item.setAttribute('role', 'option');
      item.setAttribute('aria-selected', i === this.selectedIndex ? 'true' : 'false');

      const title = document.createElement('div');
      title.className = 'pv-title';
      title.textContent = p.title || '(untitled)';

      const preview = document.createElement('div');
      preview.className = 'pv-preview';
      preview.textContent = firstLine(p.body);

      item.append(title, preview);
      // Keep the text field focused when clicking an item.
      item.addEventListener('mousedown', (e) => e.preventDefault());
      item.addEventListener('mouseenter', () => {
        this.selectedIndex = i;
        this.updateHighlight();
      });
      item.addEventListener('click', () => this.onPick(p));
      this.listEl.appendChild(item);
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
