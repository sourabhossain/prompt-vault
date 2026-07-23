import './options.css';
import '../shared/ui/controls.css';
import '../shared/ui/rows.css';
import { injectTokens } from '../shared/ui/tokens';
import { plusIcon } from '../shared/ui/icons';
import { button, clear, h } from '../popup/dom';
import {
  armConfirmDismiss,
  renderEmpty,
  renderPromptRow,
  type RowHandlers,
} from '../popup/promptRow';
import {
  clearDraft,
  createCategory,
  createPrompt,
  deleteCategory,
  deletePrompt,
  duplicatePrompt,
  importData,
  readDraft,
  readVault,
  renameCategory,
  setPinned,
  updatePrompt,
  updateSettings,
  type StorageWarning,
} from '../shared/storage';
import { pinnedFirst, searchPrompts, sortPrompts, type SortMode } from '../shared/search';
import { DEFAULT_FOCUS_ICON_ALLOWLIST, MAX_DRAFT_LENGTH, STORAGE_KEYS } from '../shared/constants';
import { downloadExport, readImportFile } from '../shared/dataTransfer';
import {
  normalizeHostList,
  normalizeHostname,
  validateTriggerSequence,
} from '../shared/settingsRules';
import { ONBOARDING_PATH } from '../background/onboarding';
import type { Category, FocusIconMode, Prompt, Settings } from '../shared/types';

const root = document.getElementById('app');
if (!root) throw new Error('Prompt Vault: options root #app not found');

const NEW_CATEGORY = '__new__';

interface Banner {
  kind: 'ok' | 'warn' | 'error' | 'info';
  text: string;
}

interface State {
  prompts: Prompt[];
  categories: Category[];
  settings: Settings;
  query: string;
  sort: SortMode;
  categoryFilter: string;
  view: { mode: 'list' } | { mode: 'edit'; prompt: Prompt | null };
  deletingPromptId: string | null;
  deletingCategoryId: string | null;
  banner: Banner | null;
}

const state: State = {
  prompts: [],
  categories: [],
  settings: {
    triggerSequence: '//',
    contentEditableEnabled: true,
    showFocusIcon: true,
    focusIconMode: 'allowlist',
    focusIconAllowlist: [],
    blocklist: [],
    backupHintDismissed: false,
  },
  query: '',
  sort: 'recent',
  categoryFilter: 'all',
  view: { mode: 'list' },
  deletingPromptId: null,
  deletingCategoryId: null,
  banner: null,
};

let promptListHost: HTMLElement | null = null;
// A captured selection waiting to become a new prompt (consumed by the editor).
let pendingDraft: { body: string; truncated: boolean } | null = null;

async function reload(): Promise<void> {
  const { data } = await readVault();
  state.prompts = data.prompts;
  state.categories = data.categories;
  state.settings = data.settings;
}

function setBanner(banner: Banner | null): void {
  state.banner = banner;
}

function warn(warning?: StorageWarning): void {
  if (warning) setBanner({ kind: 'warn', text: warning.message });
}

function categoryName(id: string): string {
  return state.categories.find((c) => c.id === id)?.name ?? 'General';
}

function visiblePrompts(): Prompt[] {
  let list = state.prompts;
  if (state.categoryFilter !== 'all')
    list = list.filter((p) => p.category === state.categoryFilter);
  const ordered =
    state.query.trim() !== '' ? searchPrompts(list, state.query) : sortPrompts(list, state.sort);
  return pinnedFirst(ordered);
}

function optionEl(value: string, label: string, selected: string): HTMLOptionElement {
  const opt = h('option', { text: label, attrs: { value } });
  if (value === selected) opt.selected = true;
  return opt;
}

// --- Prompt list + editor ------------------------------------------------------------

// Cleanup for the Esc/outside-click dismiss while a delete confirm is showing.
let disarmConfirm: (() => void) | null = null;
function clearConfirmArm(): void {
  disarmConfirm?.();
  disarmConfirm = null;
}

const rowHandlers: RowHandlers = {
  onEdit: (p) => {
    clearConfirmArm();
    state.deletingPromptId = null;
    state.view = { mode: 'edit', prompt: p };
    render();
  },
  onDuplicate: (p) => {
    void (async () => {
      const { warning } = await duplicatePrompt(p.id);
      warn(warning);
      await reload();
      render();
    })();
  },
  onTogglePin: (p) => {
    void (async () => {
      const { warning } = await setPinned(p.id, !p.pinned);
      warn(warning);
      await reload();
      render();
    })();
  },
  onDeleteRequest: (p) => {
    clearConfirmArm();
    state.deletingPromptId = p.id;
    renderPromptList();
    disarmConfirm = armConfirmDismiss(() => rowHandlers.onDeleteCancel());
  },
  onDeleteCancel: () => {
    clearConfirmArm();
    state.deletingPromptId = null;
    renderPromptList();
  },
  onDeleteConfirm: (p) => {
    clearConfirmArm();
    void (async () => {
      const { warning } = await deletePrompt(p.id);
      warn(warning);
      state.deletingPromptId = null;
      await reload();
      render();
    })();
  },
};

function renderPromptList(): void {
  if (!promptListHost) return;
  clear(promptListHost);
  const list = visiblePrompts();
  if (list.length === 0) {
    const message =
      state.query.trim() !== ''
        ? 'Nothing matches that search yet.'
        : 'No prompts yet. Create your first one.';
    promptListHost.append(renderEmpty(message));
    return;
  }
  const now = Date.now();
  const results = h('div', { class: 'results' });
  for (const p of list) {
    results.append(
      renderPromptRow(
        p,
        categoryName(p.category),
        state.deletingPromptId === p.id,
        rowHandlers,
        now,
      ),
    );
  }
  promptListHost.append(results);
}

function buildPromptsSection(): HTMLElement {
  const search = h('input', {
    class: 'grow',
    attrs: { type: 'search', placeholder: 'Search prompts…', value: state.query },
  });
  search.addEventListener('input', () => {
    state.query = search.value;
    state.deletingPromptId = null;
    renderPromptList();
  });

  const sortSelect = h(
    'select',
    {},
    optionEl('recent', 'Recently used', state.sort),
    optionEl('most-used', 'Most used', state.sort),
    optionEl('alphabetical', 'A–Z', state.sort),
  );
  sortSelect.addEventListener('change', () => {
    state.sort = sortSelect.value as SortMode;
    renderPromptList();
  });

  const catSelect = h(
    'select',
    {},
    optionEl('all', 'All categories', state.categoryFilter),
    ...state.categories.map((c) => optionEl(c.id, c.name, state.categoryFilter)),
  );
  catSelect.addEventListener('change', () => {
    state.categoryFilter = catSelect.value;
    state.deletingPromptId = null;
    renderPromptList();
  });

  promptListHost = h('div', {});
  const section = h(
    'section',
    {},
    h(
      'div',
      { class: 'row', attrs: { style: 'margin-bottom:12px' } },
      h('h2', { text: 'Prompts', attrs: { style: 'margin:0' } }),
      h('div', { class: 'spacer' }),
      h(
        'button',
        {
          class: 'btn primary',
          attrs: { type: 'button' },
          on: {
            click: () => {
              state.view = { mode: 'edit', prompt: null };
              render();
            },
          },
        },
        plusIcon(document),
        h('span', { text: 'New prompt' }),
      ),
    ),
    h('div', { class: 'controls' }, search, sortSelect, catSelect),
    promptListHost,
  );
  renderPromptList();
  return section;
}

function buildEditorView(prompt: Prompt | null): HTMLElement {
  const titleInput = h('input', {
    attrs: { type: 'text', placeholder: 'Title', value: prompt?.title ?? '' },
  });
  const bodyInput = h('textarea', {
    attrs: {
      placeholder: 'Prompt body. Use {{variable}}, {{clipboard}}, or {{cursor}} placeholders.',
      rows: '12',
    },
  });
  bodyInput.value = prompt?.body ?? '';

  // Prefill a new prompt's body from a captured selection draft.
  let draftNotice: HTMLElement | null = null;
  if (prompt === null && pendingDraft) {
    bodyInput.value = pendingDraft.body;
    if (pendingDraft.truncated) {
      draftNotice = h('div', {
        class: 'inline-warn',
        text: `The selection was long and was truncated to ${MAX_DRAFT_LENGTH} characters.`,
      });
    }
    pendingDraft = null; // consumed
    // The body is prefilled; drop the caret into the empty title so the user can name it
    // immediately. rAF defers until after render() has appended the field to the document.
    requestAnimationFrame(() => titleInput.focus());
  }

  const tagsInput = h('input', {
    attrs: {
      type: 'text',
      placeholder: 'tags, comma, separated',
      value: prompt?.tags.join(', ') ?? '',
    },
  });

  const catSelect = h(
    'select',
    {},
    ...state.categories.map((c) => {
      const opt = h('option', { text: c.name, attrs: { value: c.id } });
      if (prompt ? prompt.category === c.id : c.id === 'general') opt.selected = true;
      return opt;
    }),
    h('option', { text: 'New category…', attrs: { value: NEW_CATEGORY } }),
  );
  const newCatInput = h('input', {
    class: 'hidden',
    attrs: { type: 'text', placeholder: 'New category name' },
  });
  catSelect.addEventListener('change', () => {
    newCatInput.classList.toggle('hidden', catSelect.value !== NEW_CATEGORY);
  });

  const error = h('div', { class: 'inline-error hidden' });

  function save(): void {
    const title = titleInput.value.trim();
    const body = bodyInput.value;
    if (title === '' && body.trim() === '') {
      error.textContent = 'Add a title or body before saving.';
      error.classList.remove('hidden');
      return;
    }
    const tags = tagsInput.value
      .split(',')
      .map((t) => t.trim())
      .filter((t) => t !== '');

    void (async () => {
      let categoryId = catSelect.value;
      if (categoryId === NEW_CATEGORY) {
        const name = newCatInput.value.trim();
        if (name === '') {
          error.textContent = 'Name the new category.';
          error.classList.remove('hidden');
          return;
        }
        const { category, warning } = await createCategory(name);
        warn(warning);
        categoryId = category.id;
      }
      if (prompt) {
        const { warning } = await updatePrompt(prompt.id, {
          title: title || '(untitled)',
          body,
          category: categoryId,
          tags,
        });
        warn(warning);
      } else {
        const { warning } = await createPrompt({
          title: title || '(untitled)',
          body,
          category: categoryId,
          tags,
        });
        warn(warning);
      }
      state.view = { mode: 'list' };
      await reload();
      render();
    })();
  }

  return h(
    'section',
    {},
    h('h2', { text: prompt ? 'Edit prompt' : 'New prompt' }),
    h('label', { class: 'field' }, h('span', { text: 'Title' }), titleInput),
    h('label', { class: 'field' }, h('span', { text: 'Body' }), bodyInput),
    ...(draftNotice ? [draftNotice] : []),
    h('label', { class: 'field' }, h('span', { text: 'Category' }), catSelect),
    newCatInput,
    h(
      'label',
      { class: 'field', attrs: { style: 'margin-top:12px' } },
      h('span', { text: 'Tags' }),
      tagsInput,
    ),
    error,
    h(
      'div',
      { class: 'row', attrs: { style: 'margin-top:12px' } },
      button('Save prompt', { class: 'btn primary', onClick: save }),
      button('Cancel', {
        class: 'btn',
        onClick: () => {
          state.view = { mode: 'list' };
          render();
        },
      }),
    ),
  );
}

// --- Categories ----------------------------------------------------------------------

function buildCategoriesSection(): HTMLElement {
  const rows = state.categories.map((c) => {
    const nameInput = h('input', { class: 'cat-name', attrs: { type: 'text', value: c.name } });
    const isDefault = c.id === 'general';
    const affected = state.prompts.filter((p) => p.category === c.id).length;

    const actions =
      state.deletingCategoryId === c.id
        ? [
            h('span', {
              class: 'inline-warn',
              text: `Delete "${c.name}"? ${affected} prompt(s) move to General.`,
            }),
            button('Delete', {
              class: 'btn danger',
              onClick: () => {
                void (async () => {
                  const { reassigned, warning } = await deleteCategory(c.id);
                  warn(warning);
                  state.deletingCategoryId = null;
                  setBanner({
                    kind: 'ok',
                    text: `Category deleted; ${reassigned} prompt(s) moved to General.`,
                  });
                  await reload();
                  render();
                })();
              },
            }),
            button('Cancel', {
              class: 'btn',
              onClick: () => {
                state.deletingCategoryId = null;
                render();
              },
            }),
          ]
        : [
            button('Rename', {
              class: 'btn',
              onClick: () => {
                void (async () => {
                  const name = nameInput.value.trim();
                  if (name === '') return;
                  const { warning } = await renameCategory(c.id, name);
                  warn(warning);
                  await reload();
                  render();
                })();
              },
            }),
            isDefault
              ? h('span', { class: 'muted', text: 'default' })
              : button('Delete', {
                  class: 'btn danger-outline',
                  onClick: () => {
                    state.deletingCategoryId = c.id;
                    render();
                  },
                }),
          ];

    return h('div', { class: 'cat-row' }, nameInput, ...actions);
  });

  return h('section', {}, h('h2', { text: 'Categories' }), ...rows);
}

// --- Settings ------------------------------------------------------------------------

function buildSettingsSection(): HTMLElement {
  // Trigger sequence
  const triggerInput = h('input', {
    attrs: { type: 'text', value: state.settings.triggerSequence, maxlength: '3' },
  });
  const triggerMsg = h('div', {});
  function refreshTriggerMsg(): void {
    const v = validateTriggerSequence(triggerInput.value);
    clear(triggerMsg);
    if (!v.ok) triggerMsg.append(h('div', { class: 'inline-error', text: v.error ?? 'Invalid.' }));
    else if (v.warning) triggerMsg.append(h('div', { class: 'inline-warn', text: v.warning }));
  }
  triggerInput.addEventListener('input', refreshTriggerMsg);
  const saveTrigger = button('Save trigger', {
    class: 'btn',
    onClick: () => {
      const v = validateTriggerSequence(triggerInput.value);
      if (!v.ok) {
        refreshTriggerMsg();
        return;
      }
      void (async () => {
        const { warning } = await updateSettings({ triggerSequence: triggerInput.value });
        warn(warning);
        await reload();
        setBanner({ kind: 'ok', text: `Trigger set to "${triggerInput.value}".` });
        render();
      })();
    },
  });

  // contentEditable toggle
  const toggle = h('input', { attrs: { type: 'checkbox' } });
  toggle.checked = state.settings.contentEditableEnabled;
  toggle.addEventListener('change', () => {
    void (async () => {
      const { warning } = await updateSettings({ contentEditableEnabled: toggle.checked });
      warn(warning);
      await reload();
    })();
  });

  // Focus-icon mode (three-way): allowlist (default) | all sites | off.
  function setIconMode(mode: FocusIconMode): void {
    if (mode === state.settings.focusIconMode) return;
    void (async () => {
      const { warning } = await updateSettings({ focusIconMode: mode });
      warn(warning);
      await reload();
      render();
    })();
  }
  function modeRadio(mode: FocusIconMode, label: string): HTMLElement {
    const input = h('input', { attrs: { type: 'radio', name: 'pv-focus-icon-mode' } });
    input.checked = state.settings.focusIconMode === mode;
    input.addEventListener('change', () => {
      if (input.checked) setIconMode(mode);
    });
    return h('label', { class: 'toggle' }, input, h('span', { text: label }));
  }

  // Allowlist editor (only rendered in allowlist mode).
  const allowInput = h('input', {
    class: 'grow',
    attrs: { type: 'text', placeholder: 'chatgpt.com' },
  });
  function addAllowHost(): void {
    const host = normalizeHostname(allowInput.value);
    if (!host) return;
    if (state.settings.focusIconAllowlist.includes(host)) {
      allowInput.value = '';
      return;
    }
    void (async () => {
      const next = [...state.settings.focusIconAllowlist, host];
      const { warning } = await updateSettings({ focusIconAllowlist: next });
      warn(warning);
      await reload();
      render();
    })();
  }
  const allowRows = state.settings.focusIconAllowlist.map((host) =>
    h(
      'div',
      { class: 'block-row' },
      h('span', { class: 'host', text: host }),
      button('Remove', {
        class: 'btn',
        onClick: () => {
          void (async () => {
            const next = state.settings.focusIconAllowlist.filter((x) => x !== host);
            const { warning } = await updateSettings({ focusIconAllowlist: next });
            warn(warning);
            await reload();
            render();
          })();
        },
      }),
    ),
  );
  function restoreAllowDefaults(): void {
    void (async () => {
      const { warning } = await updateSettings({
        focusIconAllowlist: normalizeHostList(DEFAULT_FOCUS_ICON_ALLOWLIST),
      });
      warn(warning);
      await reload();
      render();
    })();
  }

  // Blocklist
  const blockInput = h('input', {
    class: 'grow',
    attrs: { type: 'text', placeholder: 'example.com' },
  });
  function addHost(): void {
    const host = normalizeHostname(blockInput.value);
    if (!host) return;
    if (state.settings.blocklist.includes(host)) {
      blockInput.value = '';
      return;
    }
    void (async () => {
      const next = [...state.settings.blocklist, host];
      const { warning } = await updateSettings({ blocklist: next });
      warn(warning);
      await reload();
      render();
    })();
  }
  const blockRows = state.settings.blocklist.map((host) =>
    h(
      'div',
      { class: 'block-row' },
      h('span', { class: 'host', text: host }),
      button('Remove', {
        class: 'btn',
        onClick: () => {
          void (async () => {
            const next = state.settings.blocklist.filter((x) => x !== host);
            const { warning } = await updateSettings({ blocklist: next });
            warn(warning);
            await reload();
            render();
          })();
        },
      }),
    ),
  );

  return h(
    'section',
    {},
    h('h2', { text: 'Settings' }),
    h(
      'label',
      { class: 'field' },
      h('span', { text: 'Trigger sequence' }),
      h('div', { class: 'row' }, triggerInput, saveTrigger),
    ),
    triggerMsg,
    h(
      'div',
      { class: 'toggle', attrs: { style: 'margin:14px 0 8px' } },
      toggle,
      h('span', { text: 'Enable insertion into rich (contenteditable) editors' }),
    ),
    h('label', { class: 'field' }, h('span', { text: 'Floating focus icon' })),
    h(
      'div',
      { class: 'muted', attrs: { style: 'margin:0 0 8px' } },
      'This only controls the floating icon. The slash trigger works on every site.',
    ),
    modeRadio('allowlist', 'AI chat sites (default)'),
    modeRadio('all', 'All sites'),
    modeRadio('off', 'Off'),
    ...(state.settings.focusIconMode === 'allowlist'
      ? [
          h(
            'div',
            { class: 'row', attrs: { style: 'margin:10px 0 8px' } },
            allowInput,
            button('Add', { class: 'btn', onClick: addAllowHost }),
          ),
          ...(allowRows.length > 0
            ? allowRows
            : [h('div', { class: 'muted', text: 'No sites in the list.' })]),
          h(
            'div',
            { attrs: { style: 'margin:8px 0 14px' } },
            button('Restore defaults', { class: 'btn', onClick: restoreAllowDefaults }),
          ),
        ]
      : [h('div', { attrs: { style: 'margin-bottom:14px' } })]),
    h('label', { class: 'field' }, h('span', { text: 'Disabled sites (blocklist)' })),
    h(
      'div',
      { class: 'row', attrs: { style: 'margin-bottom:8px' } },
      blockInput,
      button('Add', { class: 'btn', onClick: addHost }),
    ),
    ...(blockRows.length > 0
      ? blockRows
      : [h('div', { class: 'muted', text: 'No sites blocked.' })]),
    h(
      'div',
      { class: 'muted', attrs: { style: 'margin-top:8px' } },
      'Changes apply the next time a page loads.',
    ),
  );
}

// --- Data (export / import) ----------------------------------------------------------

function doExport(): void {
  downloadExport({
    prompts: state.prompts,
    categories: state.categories,
    settings: state.settings,
  });
}

function doImport(file: File): void {
  void (async () => {
    const result = await readImportFile(file);
    if (!result.ok) {
      setBanner({
        kind: 'error',
        text:
          result.kind === 'invalid-json'
            ? 'Import failed: file is not valid JSON.'
            : `Import rejected: ${result.error}.`,
      });
      render();
      return;
    }
    const { imported, skipped, warning } = await importData({
      prompts: result.data.prompts,
      categories: result.data.categories,
    });
    warn(warning);
    await reload();
    if (!warning) {
      setBanner({
        kind: 'ok',
        text: `Imported ${imported} prompt(s); skipped ${skipped} duplicate(s).`,
      });
    }
    render();
  })();
}

function buildDataSection(): HTMLElement {
  const fileInput = h('input', {
    class: 'hidden',
    attrs: { type: 'file', accept: 'application/json,.json' },
  });
  fileInput.addEventListener('change', () => {
    const file = fileInput.files?.[0];
    if (file) doImport(file);
    fileInput.value = '';
  });

  return h(
    'section',
    {},
    h('h2', { text: 'Data' }),
    h(
      'div',
      { class: 'row wrap' },
      button('Export all as JSON', { class: 'btn', onClick: doExport }),
      button('Import from JSON…', { class: 'btn', onClick: () => fileInput.click() }),
      fileInput,
    ),
    h(
      'div',
      { class: 'muted', attrs: { style: 'margin-top:8px' } },
      'Import skips prompts whose id already exists; it never overwrites.',
    ),
  );
}

// --- Top-level render ----------------------------------------------------------------

function renderBanner(banner: Banner): HTMLElement {
  return h(
    'div',
    { class: `banner ${banner.kind}` },
    h('span', { class: 'spacer', text: banner.text }),
    button('Dismiss', {
      class: 'btn',
      onClick: () => {
        state.banner = null;
        render();
      },
    }),
  );
}

function render(): void {
  clear(root!);
  promptListHost = null;
  root!.append(h('h1', { text: 'Prompt Vault Options' }));
  if (state.banner) root!.append(renderBanner(state.banner));

  if (state.view.mode === 'edit') {
    root!.append(buildEditorView(state.view.prompt));
    return;
  }
  root!.append(
    buildPromptsSection(),
    buildCategoriesSection(),
    buildSettingsSection(),
    buildDataSection(),
    buildFooter(),
  );
}

function buildFooter(): HTMLElement {
  return h(
    'footer',
    { class: 'row', attrs: { style: 'justify-content:center;margin-top:4px' } },
    button('View onboarding again', {
      class: 'btn',
      onClick: () => {
        void chrome.tabs.create({ url: chrome.runtime.getURL(ONBOARDING_PATH) });
      },
    }),
  );
}

/** If a captured-selection draft is pending, open the new-prompt editor on it. */
async function loadDraftIfAny(): Promise<void> {
  const draft = await readDraft();
  if (draft === null) return;
  await clearDraft();
  pendingDraft = { body: draft, truncated: draft.length >= MAX_DRAFT_LENGTH };
  state.view = { mode: 'edit', prompt: null };
  render();
}

async function init(): Promise<void> {
  injectTokens();
  const { warning } = await readVault();
  await reload();
  warn(warning);
  render();
  await loadDraftIfAny();
  // If the options page is already open when the context-menu draft is saved, react to it.
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && changes[STORAGE_KEYS.draft]?.newValue !== undefined) {
      void loadDraftIfAny();
    }
  });
}

void init();
