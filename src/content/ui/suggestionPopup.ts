import type { Prompt } from '../../shared/types';
import { positionPopup } from './position';
import { POPUP_STYLES } from './styles';

const MAX_PREVIEW = 80;

function firstLine(body: string): string {
  const line = body.split('\n', 1)[0] ?? '';
  return line.length > MAX_PREVIEW ? `${line.slice(0, MAX_PREVIEW)}…` : line;
}

/**
 * The inline suggestion popup. Rendered inside a CLOSED Shadow DOM attached to a host
 * appended to documentElement, so host-page CSS can neither leak in nor be affected.
 * It is display-only: keyboard navigation is driven externally (the text field keeps
 * focus), and the popup exposes move()/selected()/showAt()/hide().
 */
export class SuggestionPopup {
  private readonly host: HTMLElement;
  private readonly root: ShadowRoot;
  private readonly listEl: HTMLElement;
  private items: Prompt[] = [];
  private itemEls: HTMLElement[] = [];
  private selectedIndex = 0;
  private onPick: (p: Prompt) => void = () => undefined;
  private open = false;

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
    return this.open;
  }

  setItems(items: Prompt[], onPick: (p: Prompt) => void): void {
    this.items = items;
    this.onPick = onPick;
    this.selectedIndex = 0;
    this.render();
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
    this.open = true;
    this.host.style.display = 'block';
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

  hide(): void {
    this.open = false;
    this.host.style.display = 'none';
  }

  destroy(): void {
    this.host.remove();
  }

  private render(): void {
    this.listEl.textContent = '';
    this.itemEls = this.items.map((p, i) => {
      const item = document.createElement('div');
      item.className = i === this.selectedIndex ? 'pv-item selected' : 'pv-item';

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
      el.classList.toggle('selected', i === this.selectedIndex);
    });
  }
}
