// Minimal typed DOM helpers for the vanilla-TS popup. Text is always set via
// textContent / createTextNode — never innerHTML — so user prompt data can never be
// interpreted as markup.

type Child = Node | string | null | undefined | false;

interface Props {
  class?: string;
  text?: string;
  attrs?: Record<string, string>;
  dataset?: Record<string, string>;
  on?: Record<string, (ev: Event) => void>;
}

export function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: Props = {},
  ...children: Child[]
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  if (props.class) el.className = props.class;
  if (props.text !== undefined) el.textContent = props.text;
  if (props.attrs) {
    for (const [k, v] of Object.entries(props.attrs)) el.setAttribute(k, v);
  }
  if (props.dataset) {
    for (const [k, v] of Object.entries(props.dataset)) el.dataset[k] = v;
  }
  if (props.on) {
    for (const [type, listener] of Object.entries(props.on)) el.addEventListener(type, listener);
  }
  for (const child of children) {
    if (child === null || child === undefined || child === false) continue;
    el.append(typeof child === 'string' ? document.createTextNode(child) : child);
  }
  return el;
}

export function button(
  label: string,
  opts: { class?: string; onClick: () => void },
): HTMLButtonElement {
  return h('button', {
    class: opts.class,
    text: label,
    attrs: { type: 'button' },
    on: { click: opts.onClick },
  });
}

export function clear(node: Node): void {
  while (node.firstChild) node.removeChild(node.firstChild);
}
