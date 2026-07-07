import { button, h } from './dom';
import { pinIcon, slashMark } from '../shared/ui/icons';
import { categoryDotColor } from '../shared/ui/categoryColor';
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

/** Quiet category metadata: a 6px color dot + muted text (no filled pill). */
function categoryLabel(id: string, name: string): HTMLElement {
  return h(
    'span',
    { class: 'meta-cat' },
    h('span', {
      class: 'cat-dot',
      attrs: { style: `background:${categoryDotColor(id)}`, 'aria-hidden': 'true' },
    }),
    h('span', { text: name }),
  );
}

function usageLabel(count: number): HTMLElement {
  return h(
    'span',
    { class: 'muted' },
    'used ',
    h('span', { class: 'num', text: String(count) }),
    '×',
  );
}

function pinButton(p: Prompt, onToggle: (p: Prompt) => void): HTMLElement {
  return h(
    'button',
    {
      class: p.pinned ? 'pin-btn pinned' : 'pin-btn',
      attrs: {
        type: 'button',
        'aria-label': p.pinned ? 'Unpin' : 'Pin',
        title: p.pinned ? 'Unpin' : 'Pin',
      },
      on: { click: () => onToggle(p) },
    },
    pinIcon(document, p.pinned),
  );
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
    categoryLabel(p.category, categoryName(categories, p.category)),
    p.usageCount > 0 ? usageLabel(p.usageCount) : null,
  );

  const tags = p.tags.length
    ? h('div', { class: 'tags' }, ...p.tags.map((t) => h('span', { class: 'tag', text: `#${t}` })))
    : null;

  // Two-step delete — a prompt is never removed on a single click. The first action is
  // quiet; only the confirmation step is danger-styled.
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
          button('Delete', { class: 'btn', onClick: () => hnd.onDeleteRequest(p) }),
        );

  const titleRow = h(
    'div',
    { class: 'card-title-row' },
    pinButton(p, hnd.onTogglePin),
    h('div', { class: 'card-title', text: p.title || '(untitled)' }),
  );

  return h('div', { class: p.pinned ? 'card pinned' : 'card' }, titleRow, meta, tags, actions);
}

function emptyState(message: string): HTMLElement {
  return h(
    'div',
    { class: 'empty' },
    h('div', { class: 'empty-mark', attrs: { 'aria-hidden': 'true' } }, slashMark(document)),
    h('div', { text: message }),
  );
}

export function renderResults(
  prompts: Prompt[],
  categories: Category[],
  deletingId: string | null,
  hnd: CardHandlers,
  emptyMessage: string,
): HTMLElement {
  if (prompts.length === 0) {
    return emptyState(emptyMessage);
  }
  return h(
    'div',
    { class: 'results' },
    ...prompts.map((p) => renderCard(p, categories, deletingId, hnd)),
  );
}
