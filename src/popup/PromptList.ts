import { button, h } from './dom';
import type { Category, Prompt } from '../shared/types';

export interface CardHandlers {
  onEdit: (p: Prompt) => void;
  onDuplicate: (p: Prompt) => void;
  onTogglePin: (p: Prompt) => void;
  onDeleteRequest: (p: Prompt) => void;
  onDeleteConfirm: (p: Prompt) => void;
  onDeleteCancel: () => void;
}

function categoryName(categories: Category[], id: string): string {
  return categories.find((c) => c.id === id)?.name ?? 'General';
}

function renderCard(
  p: Prompt,
  categories: Category[],
  deletingId: string | null,
  hnd: CardHandlers,
): HTMLElement {
  const meta = h(
    'div',
    { class: 'card-meta' },
    h('span', { class: 'chip', text: categoryName(categories, p.category) }),
    p.usageCount > 0 ? h('span', { class: 'muted', text: `used ${p.usageCount}×` }) : null,
  );

  const tags = p.tags.length
    ? h('div', { class: 'tags' }, ...p.tags.map((t) => h('span', { class: 'tag', text: `#${t}` })))
    : null;

  // Two-step delete — a prompt is never removed on a single click.
  const actions =
    deletingId === p.id
      ? h(
          'div',
          { class: 'card-actions confirm' },
          h('span', { class: 'confirm-label', text: 'Delete this prompt?' }),
          button('Delete', { class: 'btn danger', onClick: () => hnd.onDeleteConfirm(p) }),
          button('Cancel', { class: 'btn', onClick: () => hnd.onDeleteCancel() }),
        )
      : h(
          'div',
          { class: 'card-actions' },
          button('Edit', { class: 'btn', onClick: () => hnd.onEdit(p) }),
          button('Duplicate', { class: 'btn', onClick: () => hnd.onDuplicate(p) }),
          button('Delete', { class: 'btn danger-outline', onClick: () => hnd.onDeleteRequest(p) }),
        );

  const titleRow = h(
    'div',
    { class: 'card-title-row' },
    h('button', {
      class: p.pinned ? 'pin-btn pinned' : 'pin-btn',
      text: p.pinned ? '★' : '☆',
      attrs: {
        type: 'button',
        'aria-label': p.pinned ? 'Unpin' : 'Pin',
        title: p.pinned ? 'Unpin' : 'Pin',
      },
      on: { click: () => hnd.onTogglePin(p) },
    }),
    h('div', { class: 'card-title', text: p.title || '(untitled)' }),
  );

  return h('div', { class: p.pinned ? 'card pinned' : 'card' }, titleRow, meta, tags, actions);
}

export function renderResults(
  prompts: Prompt[],
  categories: Category[],
  deletingId: string | null,
  hnd: CardHandlers,
  emptyMessage: string,
): HTMLElement {
  if (prompts.length === 0) {
    return h('div', { class: 'empty', text: emptyMessage });
  }
  return h(
    'div',
    { class: 'results' },
    ...prompts.map((p) => renderCard(p, categories, deletingId, hnd)),
  );
}
