// Minimal typed DOM helpers for the vanilla-TS extension pages. Text is always set via
// textContent / createTextNode — never innerHTML — so user prompt data can never be
// interpreted as markup.

export type Child = Node | string | null | undefined | false;

export interface Props {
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
  label: string | Node,
  opts: { class?: string; onClick: () => void; title?: string; disabled?: boolean },
): HTMLButtonElement {
  const attrs: Record<string, string> = { type: 'button' };
  if (opts.title) attrs.title = opts.title;
  const el = h('button', { class: opts.class ?? 'btn', attrs, on: { click: opts.onClick } });
  if (typeof label === 'string') el.textContent = label;
  else el.append(label);
  if (opts.disabled) el.disabled = true;
  return el;
}

/** A button with an icon and a visible label. */
export function iconLabelButton(
  icon: SVGElement,
  label: string,
  opts: { class?: string; onClick: () => void; title?: string },
): HTMLButtonElement {
  const el = button(icon, opts);
  el.append(h('span', { text: label }));
  return el;
}

export function clear(node: Node): void {
  while (node.firstChild) node.removeChild(node.firstChild);
}

/** A labelled form row: caption, control, optional help text (wired via aria-describedby). */
let fieldSeq = 0;
export function field(
  label: string,
  control: HTMLElement,
  help?: string | Node,
  extraClass = '',
): HTMLElement {
  const id = control.id || `pv-f-${++fieldSeq}`;
  control.id = id;
  const children: Child[] = [
    h('label', { class: 'field-label', text: label, attrs: { for: id } }),
    control,
  ];
  if (help) {
    const helpId = `${id}-help`;
    const helpEl = h('div', { class: 'field-help', attrs: { id: helpId } });
    helpEl.append(help);
    control.setAttribute('aria-describedby', helpId);
    children.push(helpEl);
  }
  return h('div', { class: `form-row ${extraClass}`.trim() }, ...children);
}

/** A switch-style checkbox row. */
export function toggle(
  label: string,
  checked: boolean,
  onChange: (checked: boolean) => void,
  opts: { help?: string; disabled?: boolean } = {},
): HTMLElement {
  const input = h('input', { attrs: { type: 'checkbox', role: 'switch' } });
  input.checked = checked;
  input.disabled = opts.disabled === true;
  input.addEventListener('change', () => onChange(input.checked));
  const text = h(
    'span',
    { class: 'toggle-text' },
    h('span', { class: 'toggle-label', text: label }),
  );
  if (opts.help) text.append(h('span', { class: 'toggle-help', text: opts.help }));
  return h(
    'label',
    { class: 'toggle' },
    input,
    h('span', { class: 'switch', attrs: { 'aria-hidden': 'true' } }),
    text,
  );
}

export function selectEl(
  options: Array<{ value: string; label: string }>,
  value: string,
  onChange?: (value: string) => void,
  className = 'control',
): HTMLSelectElement {
  const select = h('select', { class: className });
  for (const o of options) {
    const opt = h('option', { text: o.label, attrs: { value: o.value } });
    if (o.value === value) opt.selected = true;
    select.append(opt);
  }
  if (onChange) select.addEventListener('change', () => onChange(select.value));
  return select;
}

/**
 * Render a localized sentence whose substitutions are elements (keycaps, links). Pass the
 * message through `t()` with `slot(i)` markers as the substitutions, then hand the result
 * here with the nodes to put in their place:
 *   withSlots(t('shortcutHint', slot(0), slot(1)), [kbd('Alt+Shift+P'), kbd('//')])
 */
export function slot(i: number): string {
  return String.fromCharCode(0xe000 + i);
}

export function withSlots(text: string, nodes: Node[]): DocumentFragment {
  const frag = document.createDocumentFragment();
  let run = '';
  for (const ch of text) {
    const code = ch.charCodeAt(0);
    const node = code >= 0xe000 && code < 0xe000 + nodes.length ? nodes[code - 0xe000] : null;
    if (node) {
      if (run) frag.append(run);
      run = '';
      frag.append(node);
    } else run += ch;
  }
  if (run) frag.append(run);
  return frag;
}

/** A keycap. */
export function kbd(keys: string): HTMLElement {
  return h('kbd', { text: keys });
}

/**
 * A settings-style section: title and description on the left, controls on the right (one
 * column on narrow widths). Sections are separated by hairlines, not boxed into cards.
 */
export function section(
  title: string,
  description: string | null,
  ...children: Array<Node | null>
): HTMLElement {
  return h(
    'section',
    { class: 'panel' },
    h(
      'div',
      { class: 'panel-head' },
      h('h2', { text: title }),
      description ? h('p', { class: 'panel-desc', text: description }) : null,
    ),
    h('div', { class: 'panel-body' }, ...children),
  );
}
