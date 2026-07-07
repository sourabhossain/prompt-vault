import { h } from './dom';
import { renderEmpty, renderPromptRow, type RowHandlers } from './promptRow';
import type { Category, Prompt } from '../shared/types';

export type CardHandlers = RowHandlers;

function categoryName(categories: Category[], id: string): string {
  return categories.find((c) => c.id === id)?.name ?? 'General';
}

export function renderResults(
  prompts: Prompt[],
  categories: Category[],
  deletingId: string | null,
  hnd: CardHandlers,
  emptyMessage: string,
): HTMLElement {
  if (prompts.length === 0) {
    return renderEmpty(emptyMessage);
  }
  const now = Date.now();
  return h(
    'div',
    { class: 'results' },
    ...prompts.map((p) =>
      renderPromptRow(p, categoryName(categories, p.category), deletingId === p.id, hnd, now),
    ),
  );
}
