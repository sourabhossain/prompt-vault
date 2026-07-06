import { button, h } from './dom';
import type { Category, Prompt } from '../shared/types';

export interface EditorSaveData {
  title: string;
  body: string;
  category: string;
  tags: string[];
  /** When set, the controller creates this category and uses its id. */
  newCategory?: string;
}

export interface EditorProps {
  prompt: Prompt | null; // null = creating a new prompt
  categories: Category[];
  onSave: (data: EditorSaveData) => void;
  onCancel: () => void;
}

const NEW_CATEGORY = '__new__';

export function renderEditor(props: EditorProps): HTMLElement {
  const p = props.prompt;

  const titleInput = h('input', {
    class: 'field',
    attrs: { type: 'text', placeholder: 'Title', value: p?.title ?? '' },
  });

  const bodyInput = h('textarea', {
    class: 'field body',
    attrs: { placeholder: 'Prompt body…  Use {{variable}} placeholders (Phase 4).', rows: '6' },
  });
  bodyInput.value = p?.body ?? '';

  const tagsInput = h('input', {
    class: 'field',
    attrs: { type: 'text', placeholder: 'tags, comma, separated', value: p?.tags.join(', ') ?? '' },
  });

  const categorySelect = h(
    'select',
    { class: 'field' },
    ...props.categories.map((c) => {
      const opt = h('option', { text: c.name, attrs: { value: c.id } });
      if (p ? p.category === c.id : c.id === 'general') opt.selected = true;
      return opt;
    }),
    h('option', { text: '➕ New category…', attrs: { value: NEW_CATEGORY } }),
  );

  const newCategoryInput = h('input', {
    class: 'field hidden',
    attrs: { type: 'text', placeholder: 'New category name' },
  });
  categorySelect.addEventListener('change', () => {
    newCategoryInput.classList.toggle('hidden', categorySelect.value !== NEW_CATEGORY);
  });

  const error = h('div', { class: 'error hidden' });
  function fail(message: string): void {
    error.textContent = message;
    error.classList.remove('hidden');
  }

  function submit(): void {
    const title = titleInput.value.trim();
    const body = bodyInput.value;
    if (title === '' && body.trim() === '') {
      fail('Add a title or body before saving.');
      return;
    }

    const tags = tagsInput.value
      .split(',')
      .map((t) => t.trim())
      .filter((t) => t !== '');

    let category = categorySelect.value;
    let newCategory: string | undefined;
    if (category === NEW_CATEGORY) {
      newCategory = newCategoryInput.value.trim();
      if (newCategory === '') {
        fail('Name the new category.');
        return;
      }
      category = 'general'; // placeholder; controller resolves the created category id
    }

    props.onSave({ title: title || '(untitled)', body, category, tags, newCategory });
  }

  return h(
    'div',
    { class: 'editor' },
    h('h2', { class: 'editor-title', text: p ? 'Edit prompt' : 'New prompt' }),
    titleInput,
    bodyInput,
    h('label', { class: 'label', text: 'Category' }),
    categorySelect,
    newCategoryInput,
    h('label', { class: 'label', text: 'Tags' }),
    tagsInput,
    error,
    h(
      'div',
      { class: 'editor-actions' },
      button('Save', { class: 'btn primary', onClick: submit }),
      button('Cancel', { class: 'btn', onClick: props.onCancel }),
    ),
  );
}
