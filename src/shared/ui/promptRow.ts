import { h } from './dom';
import {
  checkIcon,
  clipboardIcon,
  duplicateIcon,
  pencilIcon,
  pinIcon,
  slashMark,
  trashIcon,
} from './icons';
import { categoryDotColor } from './categoryColor';
import { formatRelativeTime } from '../relativeTime';
import { copyPromptBody, type CopyResult } from '../clipboard';
import { plural, t } from '../i18n';
import { previewParts, type PreviewPart } from '../preview';
import { announce } from './live';
import { toast } from './toast';
import type { Prompt } from '../types';

// Shared prompt-list row for the toolbar popup, the side panel and the options page.
//   line 1: title (+ pinned / shortcut / device-only markers), the category on the right; on
//           hover or keyboard focus the action buttons take the category's place
//   line 2: one-line body preview (omitted when it just repeats the title), see preview.ts
//   line 3: usage on the left, recency on the right; only once the prompt has been used
//
// The row itself is focusable: Enter runs the primary action (insert in the popup, open in
// the options page). Deleting moves the prompt to the trash immediately; the caller offers Undo.

type RowAction = (p: Prompt) => void | Promise<void>;

export interface RowHandlers {
  /** Primary action (row click / Enter). */
  onOpen: RowAction;
  onEdit: RowAction;
  onDuplicate: RowAction;
  onTogglePin: RowAction;
  onDelete: RowAction;
}

/** Run a row action so a failed write (quota, sync throttling) shows a toast, never vanishes. */
function runAction(action: RowAction, p: Prompt): void {
  Promise.resolve()
    .then(() => action(p))
    .catch(() => toast(t('toastActionFailed'), { tone: 'error' }));
}

export interface RowOptions {
  categoryName: string;
  now: number;
  /** Matched title character indexes (search highlighting). */
  titleMatches?: number[];
  /** Visually selected (options two-pane). */
  selected?: boolean;
  /** Accessible description of the primary action, e.g. "Insert into page". */
  openLabel: string;
  /** Hide the edit button (when the primary action already edits). */
  hideEdit?: boolean;
  /** The user's trigger, shown before the shortcut in its keycap. Defaults to "//". */
  trigger?: string;
  /** Expand reusable blocks and profile variables before copying (what an insert would use). */
  resolve?: (p: Prompt) => Prompt;
  /**
   * Popup and side panel: for a prompt with fill-ins, open the "Fill in and copy" form instead
   * of copying the template at once. Returns null when there is nothing to fill in (Copy stays
   * one click), else resolves with the copy result, or null when the form closed without one.
   */
  fillCopy?: (p: Prompt) => Promise<CopyResult | null> | null;
}

function iconButton(
  icon: SVGElement,
  label: string,
  onClick: () => void,
  opts: { danger?: boolean; pressed?: boolean } = {},
): HTMLButtonElement {
  const attrs: Record<string, string> = { type: 'button', 'aria-label': label, title: label };
  if (opts.pressed !== undefined) attrs['aria-pressed'] = String(opts.pressed);
  const btn = h(
    'button',
    { class: opts.danger ? 'icon-btn danger-hover' : 'icon-btn', attrs },
    icon,
  );
  btn.addEventListener('click', (e) => {
    e.stopPropagation(); // never trigger the row's primary action
    onClick();
  });
  return btn;
}

/**
 * Copy button with inline feedback: the icon swaps to a check for 1200ms (announced politely),
 * or flashes danger on failure. Copying is not "usage" (usage means insertion).
 */
function copyButton(
  p: Prompt,
  resolve?: (p: Prompt) => Prompt,
  fillCopy?: RowOptions['fillCopy'],
): HTMLButtonElement {
  const label = t('actionCopy');
  const btn = h(
    'button',
    { class: 'icon-btn', attrs: { type: 'button', 'aria-label': label, title: label } },
    clipboardIcon(document),
  );
  let timer: ReturnType<typeof setTimeout> | undefined;
  const reset = (): void => {
    btn.classList.remove('copied', 'copy-failed');
    btn.replaceChildren(clipboardIcon(document));
    btn.setAttribute('aria-label', label);
    btn.setAttribute('title', label);
  };
  btn.addEventListener('click', (e) => {
    e.stopPropagation();
    void (async () => {
      const form = fillCopy?.(p) ?? null;
      const result = form ? await form : await copyPromptBody(resolve ? resolve(p) : p);
      if (form) btn.focus(); // the form closed: back to where the user started
      if (!result) return;
      const { ok } = result;
      clearTimeout(timer);
      const text = ok ? t('toastCopied') : t('toastCopyFailed');
      btn.classList.toggle('copied', ok);
      btn.classList.toggle('copy-failed', !ok);
      if (ok) btn.replaceChildren(checkIcon(document));
      btn.setAttribute('aria-label', text);
      btn.setAttribute('title', text);
      announce(text);
      timer = setTimeout(reset, 1200);
    })();
  });
  return btn;
}

function categoryTag(p: Prompt, categoryName: string): HTMLElement {
  return h(
    'span',
    { class: 'meta-cat' },
    h('span', {
      class: 'cat-dot',
      attrs: { style: `background:${categoryDotColor(p.category)}`, 'aria-hidden': 'true' },
    }),
    h('span', { class: 'meta-cat-name', text: categoryName }),
  );
}

/**
 * Usage and recency, once a prompt has been used. "Never used" repeated on every row of a fresh
 * library is noise (the Never used view lists those), and a creation time beside it would read
 * as "used just now", so an unused prompt has no third line.
 */
function metaLine(p: Prompt, now: number): HTMLElement | null {
  if (p.usageCount === 0) return null;
  const usage = h('span', { class: 'meta-usage', text: plural('metaUsed', p.usageCount) });
  const lastUsed = h('span', { class: 'meta-time', text: formatRelativeTime(p.lastUsedAt, now) });
  return h('div', { class: 'row-meta' }, usage, lastUsed);
}

/** The preview line: fill-ins by name, in a lighter style. */
function previewLine(parts: PreviewPart[]): HTMLElement {
  return h(
    'div',
    { class: 'preview' },
    ...parts.map((part) =>
      part.variable
        ? h('span', { class: 'preview-var', text: part.text })
        : document.createTextNode(part.text),
    ),
  );
}

/** Shortcut keycap: the trigger in green, then the shortcut ("//hi"). */
export function shortcutKey(shortcut: string, trigger: string): HTMLElement {
  return h(
    'span',
    { class: 'key shortcut-key', attrs: { title: t('shortcutBadgeTitle') } },
    h('span', { class: 'trig', text: trigger }),
    h('span', { text: shortcut }),
  );
}

function titleNode(text: string, matches: number[] | undefined): HTMLElement {
  const el = h('div', { class: 'card-title', attrs: { title: text } });
  const marks = new Set(matches ?? []);
  if (marks.size === 0) {
    el.textContent = text;
    return el;
  }
  let run = '';
  let marked = false;
  const flush = (): void => {
    if (!run) return;
    el.append(marked ? h('mark', { text: run }) : document.createTextNode(run));
    run = '';
  };
  for (let i = 0; i < text.length; i++) {
    const m = marks.has(i);
    if (m !== marked) {
      flush();
      marked = m;
    }
    run += text[i];
  }
  flush();
  return el;
}

export function renderPromptRow(p: Prompt, hnd: RowHandlers, opts: RowOptions): HTMLElement {
  const titleText = p.title || t('untitled');
  const titleWrap = h(
    'div',
    { class: 'row-title-wrap' },
    titleNode(titleText, p.title ? opts.titleMatches : undefined),
  );
  if (p.pinned) {
    titleWrap.append(
      h(
        'span',
        {
          class: 'pin-indicator',
          attrs: { role: 'img', 'aria-label': t('pinnedLabel'), title: t('pinnedLabel') },
        },
        pinIcon(document, true),
      ),
    );
  }
  if (p.shortcut) titleWrap.append(shortcutKey(p.shortcut, opts.trigger ?? '//'));
  if (p.localOnly) {
    titleWrap.append(
      h('span', {
        class: 'badge',
        text: t('badgeDeviceOnly'),
        attrs: { title: t('localOnlyHelp') },
      }),
    );
  }

  const actions = h(
    'div',
    { class: 'row-actions' },
    copyButton(p, opts.resolve, opts.fillCopy),
    iconButton(
      pinIcon(document, p.pinned),
      p.pinned ? t('actionUnpin') : t('actionPin'),
      () => runAction(hnd.onTogglePin, p),
      { pressed: p.pinned },
    ),
    opts.hideEdit
      ? null
      : iconButton(pencilIcon(document), t('actionEdit'), () => runAction(hnd.onEdit, p)),
    iconButton(duplicateIcon(document), t('actionDuplicate'), () => runAction(hnd.onDuplicate, p)),
    iconButton(trashIcon(document), t('actionDelete'), () => runAction(hnd.onDelete, p), {
      danger: true,
    }),
  );

  const head = h(
    'div',
    { class: 'row-head' },
    titleWrap,
    h('div', { class: 'row-end' }, categoryTag(p, opts.categoryName), actions),
  );
  const card = h('div', {
    class: opts.selected ? 'card selected' : 'card',
    attrs: {
      tabindex: '-1',
      role: 'listitem',
      'aria-label': `${titleText}. ${opts.openLabel}`,
      'data-id': p.id,
    },
  });
  if (opts.selected) card.setAttribute('aria-current', 'true');
  card.append(head);

  const parts = previewParts(p.body);
  const previewText = parts.map((part) => part.text).join('');
  if (previewText && previewText !== titleText) card.append(previewLine(parts));
  const meta = metaLine(p, opts.now);
  if (meta) card.append(meta);

  card.addEventListener('click', (e) => {
    if ((e.target as HTMLElement).closest('button')) return;
    runAction(hnd.onOpen, p);
  });
  card.addEventListener('keydown', (e) => {
    if (e.target !== card) return;
    if (e.key === 'Enter') {
      e.preventDefault();
      runAction(hnd.onOpen, p);
    } else if (e.key === 'Delete') {
      e.preventDefault();
      runAction(hnd.onDelete, p);
    } else if (e.key.toLowerCase() === 'e' && !opts.hideEdit && !e.ctrlKey && !e.metaKey) {
      e.preventDefault();
      runAction(hnd.onEdit, p);
    }
  });
  return card;
}

/**
 * Roving focus for a list of rows: ArrowUp/Down/Home/End move between rows. `fromSearch`
 * lets a search box hand focus to the first row on ArrowDown.
 */
/** Rows built before the list is first shown; the rest follow in batches (PV-067). */
export const FIRST_ROWS = 60;
// Batches start small (the user is most likely to type or scroll right after opening) and
// double up to a cap: every batch makes the browser lay the list out again, so fewer, larger
// batches finish sooner, while the cap keeps any one task short.
const BATCH_START = 200;
const BATCH_MAX = 1000;

/**
 * Append one row per item to `list`. The first `first` rows (at least FIRST_ROWS) are built now,
 * so the list shows at once even in a library of thousands; the rest are appended in growing
 * batches, each in its own task, so typing and scrolling stay responsive while they arrive. Every row is
 * still built: End and Ctrl+F (Cmd+F) finish the list at once, and everything else sees the whole
 * list a moment later.
 *
 * Batches use a MessageChannel task rather than a timer or animation frame, which a background
 * tab would throttle or pause. A list that has been replaced (no longer in the document) stops.
 */
export function appendRows<T>(
  list: HTMLElement,
  items: readonly T[],
  build: (item: T, index: number) => HTMLElement,
  first = FIRST_ROWS,
): void {
  let i = 0;
  const batch = (n: number): void => {
    const end = Math.min(items.length, i + n);
    const frag = list.ownerDocument.createDocumentFragment();
    for (; i < end; i++) frag.append(build(items[i]!, i));
    list.append(frag);
  };
  batch(Math.max(first, FIRST_ROWS));
  if (i >= items.length) return;
  const channel = new MessageChannel();
  const done = (): void => {
    channel.port1.close();
    pendingLists.delete(list);
    list.dispatchEvent(new CustomEvent('pv-rows-complete'));
  };
  let size = BATCH_START;
  channel.port1.onmessage = () => {
    if (!list.isConnected) {
      channel.port1.close();
      pendingLists.delete(list);
      return;
    }
    batch(size);
    size = Math.min(size * 2, BATCH_MAX);
    if (i < items.length) channel.port2.postMessage(null);
    else done();
  };
  // Build everything now: End must reach the real last row, and find-in-page must see it all.
  pendingLists.set(list, () => {
    batch(items.length - i);
    done();
  });
  watchFindShortcut(list.ownerDocument);
  channel.port2.postMessage(null);
}

/** Lists still being built, with a function that finishes each at once. */
const pendingLists = new Map<HTMLElement, () => void>();

/** Finish building `list` now if it is still filling in. */
function finishRows(list: HTMLElement): void {
  pendingLists.get(list)?.();
}

/**
 * Ctrl+F / Cmd+F: finish every list still filling in before the browser's find bar searches the
 * page. The key is not consumed, so the find bar opens as usual. (Find opened from Chrome's menu
 * sends no key to the page; the list is complete about a second later anyway.)
 */
const watchedDocs = new WeakSet<Document>();
function watchFindShortcut(doc: Document): void {
  if (watchedDocs.has(doc)) return;
  watchedDocs.add(doc);
  doc.addEventListener(
    'keydown',
    (e) => {
      if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === 'f')
        for (const list of [...pendingLists.keys()])
          if (list.ownerDocument === doc) finishRows(list);
    },
    true,
  );
}

export function enableRovingFocus(list: HTMLElement, onEscapeTop?: () => void): void {
  list.addEventListener('keydown', (e) => {
    if (e.key === 'End') finishRows(list);
    const rows = [...list.querySelectorAll<HTMLElement>('.card')];
    const current = (e.target as HTMLElement).closest<HTMLElement>('.card');
    if (!current || e.target !== current) return;
    const i = rows.indexOf(current);
    let next: HTMLElement | undefined;
    if (e.key === 'ArrowDown') next = rows[i + 1];
    else if (e.key === 'ArrowUp') {
      if (i === 0 && onEscapeTop) {
        e.preventDefault();
        onEscapeTop();
        return;
      }
      next = rows[i - 1];
    } else if (e.key === 'Home') next = rows[0];
    else if (e.key === 'End') next = rows[rows.length - 1];
    if (next) {
      e.preventDefault();
      next.focus();
      next.scrollIntoView({ block: 'nearest' });
    }
  });
}

/** Signature-mark empty state, with an optional call to action. */
export function renderEmpty(
  message: string,
  action?: HTMLElement | null,
  hint?: string,
): HTMLElement {
  return h(
    'div',
    { class: 'empty' },
    h('div', { class: 'empty-mark', attrs: { 'aria-hidden': 'true' } }, slashMark(document)),
    h('div', { class: 'empty-text', text: message }),
    hint ? h('div', { class: 'empty-hint', text: hint }) : null,
    action ?? null,
  );
}
