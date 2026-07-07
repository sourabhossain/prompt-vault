import { h } from './dom';
import { copyIcon, pencilIcon, pinIcon, slashMark, trashIcon } from '../shared/ui/icons';
import { categoryDotColor } from '../shared/ui/categoryColor';
import { formatRelativeTime } from '../shared/relativeTime';
import type { Prompt } from '../shared/types';

// Shared prompt-list row for the toolbar popup and the options page. Anatomy:
//   line 1 — title (+ pinned indicator) … hover/focus-revealed action cluster (or delete confirm)
//   line 2 — one-line body preview (omitted when it just repeats the title)
//   line 3 — quiet meta: category dot+name · usage (mono) · relative last-used time

export interface RowHandlers {
  onEdit: (p: Prompt) => void;
  onDuplicate: (p: Prompt) => void;
  onTogglePin: (p: Prompt) => void;
  onDeleteRequest: (p: Prompt) => void;
  onDeleteConfirm: (p: Prompt) => void;
  onDeleteCancel: () => void;
}

function firstLine(body: string): string {
  const nl = body.indexOf('\n');
  return (nl === -1 ? body : body.slice(0, nl)).trim();
}

function iconButton(
  icon: SVGElement,
  label: string,
  onClick: () => void,
  opts: { danger?: boolean; pressed?: boolean } = {},
): HTMLButtonElement {
  const attrs: Record<string, string> = { type: 'button', 'aria-label': label, title: label };
  if (opts.pressed !== undefined) attrs['aria-pressed'] = String(opts.pressed);
  return h(
    'button',
    {
      class: opts.danger ? 'icon-btn danger-hover' : 'icon-btn',
      attrs,
      on: { click: onClick },
    },
    icon,
  );
}

function metaLine(p: Prompt, categoryName: string, now: number): HTMLElement {
  const sep = (): HTMLElement =>
    h('span', { class: 'meta-sep', attrs: { 'aria-hidden': 'true' }, text: '·' });

  const category = h(
    'span',
    { class: 'meta-cat' },
    h('span', {
      class: 'cat-dot',
      attrs: { style: `background:${categoryDotColor(p.category)}`, 'aria-hidden': 'true' },
    }),
    h('span', { text: categoryName }),
  );

  const usage =
    p.usageCount > 0
      ? h(
          'span',
          {},
          'used ',
          h('span', { class: 'num', text: String(p.usageCount) }),
          p.usageCount === 1 ? ' time' : ' times',
        )
      : h('span', { text: 'never used' });

  const lastUsed = h('span', { text: formatRelativeTime(p.lastUsedAt ?? p.createdAt, now) });

  return h('div', { class: 'row-meta' }, category, sep(), usage, sep(), lastUsed);
}

export function renderPromptRow(
  p: Prompt,
  categoryName: string,
  deleting: boolean,
  hnd: RowHandlers,
  now: number,
): HTMLElement {
  const titleText = p.title || '(untitled)';

  const titleWrap = h(
    'div',
    { class: 'row-title-wrap' },
    h('div', { class: 'card-title', text: titleText }),
  );
  if (p.pinned) {
    titleWrap.appendChild(
      h(
        'span',
        { class: 'pin-indicator', attrs: { 'aria-label': 'pinned', title: 'Pinned' } },
        pinIcon(document, true),
      ),
    );
  }

  const right = deleting
    ? h(
        'div',
        { class: 'row-confirm' },
        h('span', { class: 'confirm-text', text: 'Delete?' }),
        h(
          'button',
          {
            class: 'confirm-btn danger',
            attrs: { type: 'button' },
            on: { click: () => hnd.onDeleteConfirm(p) },
          },
          'Delete',
        ),
        h(
          'button',
          {
            class: 'confirm-btn',
            attrs: { type: 'button' },
            on: { click: () => hnd.onDeleteCancel() },
          },
          'Cancel',
        ),
      )
    : h(
        'div',
        { class: 'row-actions' },
        iconButton(
          pinIcon(document, p.pinned),
          p.pinned ? 'Unpin prompt' : 'Pin prompt',
          () => hnd.onTogglePin(p),
          { pressed: p.pinned },
        ),
        iconButton(pencilIcon(document), 'Edit prompt', () => hnd.onEdit(p)),
        iconButton(copyIcon(document), 'Duplicate prompt', () => hnd.onDuplicate(p)),
        iconButton(trashIcon(document), 'Delete prompt', () => hnd.onDeleteRequest(p), {
          danger: true,
        }),
      );

  const head = h(
    'div',
    { class: 'row-head' },
    titleWrap,
    h('span', { class: 'row-spacer' }),
    right,
  );

  const card = h('div', { class: 'card' }, head);

  const previewText = firstLine(p.body);
  if (previewText && previewText !== titleText) {
    card.appendChild(h('div', { class: 'preview', text: previewText }));
  }
  card.appendChild(metaLine(p, categoryName, now));

  return card;
}

/** Signature-mark empty state (no results / empty vault). */
export function renderEmpty(message: string): HTMLElement {
  return h(
    'div',
    { class: 'empty' },
    h('div', { class: 'empty-mark', attrs: { 'aria-hidden': 'true' } }, slashMark(document)),
    h('div', { text: message }),
  );
}

/**
 * While a delete confirm is showing, Escape or a pointer-down outside the confirm cancels it.
 * Returns a cleanup function; the caller must call it when the confirm is dismissed or replaced.
 */
export function armConfirmDismiss(onDismiss: () => void): () => void {
  const onKey = (e: KeyboardEvent): void => {
    if (e.key === 'Escape') {
      e.preventDefault();
      onDismiss();
    }
  };
  const onDown = (e: Event): void => {
    const target = e.target as HTMLElement | null;
    if (!target?.closest?.('.row-confirm')) onDismiss();
  };
  document.addEventListener('keydown', onKey, true);
  document.addEventListener('pointerdown', onDown, true);
  return () => {
    document.removeEventListener('keydown', onKey, true);
    document.removeEventListener('pointerdown', onDown, true);
  };
}
