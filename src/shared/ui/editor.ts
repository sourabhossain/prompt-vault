import { aiAvailable, parseTags, runAi, type AiTask } from '../ai';
import { IMPORT_LIMITS } from '../importExport';
import { formatRelativeTime } from '../relativeTime';
import { formatNumber, t } from '../i18n';
import { isValidShortcut, shortcutKey } from '../shortcut';
import { detectSecrets, type SecretKind } from '../secrets';
import type { Category, Prompt, PromptVersion } from '../types';
import { fillVariables, parseVariables, tokenizeTemplate } from '../variables';
import { button, field, h, selectEl, toggle } from './dom';

// The one prompt editor, shared by the popup, side panel and options page.
//
//   • Template-aware body: {{variables}} are highlighted in place (a backdrop layer behind a
//     transparent-background textarea, so native editing, IME, spellcheck and undo all work).
//   • Insert-variable menu, detected-variable chips, live character / token estimate, preview.
//   • Text-expander shortcut, device-only toggle, secret detection (card numbers, API keys…).
//   • Optional on-device AI (Chrome's built-in model): improve wording, suggest title / tags.
//   • Version history with restore (options page).

export interface EditorSaveData {
  title: string;
  body: string;
  category: string;
  /** When set, the caller creates this category and uses its id. */
  newCategory?: string;
  tags: string[];
  shortcut?: string;
  localOnly: boolean;
}

export interface EditorInitial {
  title?: string;
  body?: string;
  category?: string;
  tags?: string[];
  shortcut?: string;
  localOnly?: boolean;
}

export interface EditorProps {
  prompt: Prompt | null; // null = new
  initial?: EditorInitial; // overrides (draft restore, captured selection)
  categories: Category[];
  /** Shortcuts already used by OTHER prompts (lower-case). */
  takenShortcuts: ReadonlySet<string>;
  onSave: (data: EditorSaveData) => void | Promise<void>;
  onCancel: () => void;
  /** Called (debounced) with the current state, for draft autosave. */
  onDraft?: (data: EditorSaveData) => void;
  /** Earlier versions (options page). */
  history?: PromptVersion[];
  /** Compact layout (popup / side panel). */
  compact?: boolean;
  /** Notice shown above the form, e.g. "Captured text was shortened". */
  notice?: string | null;
  /** The user's trigger, shown as a fixed prefix in the shortcut field. Defaults to "//". */
  trigger?: string;
}

export interface EditorHandle {
  element: HTMLElement;
  isDirty(): boolean;
  focus(): void;
}

const NEW_CATEGORY = '__new__';

const INSERTABLE: Array<{ token: string; label: () => string }> = [
  { token: '{{name}}', label: () => t('varText') },
  { token: '{{details:long}}', label: () => t('varLong') },
  { token: '{{tone:formal|friendly}}', label: () => t('varChoice') },
  { token: '{{clipboard}}', label: () => t('varClipboard') },
  { token: '{{cursor}}', label: () => t('varCursor') },
  { token: '{{@date}}', label: () => t('varDate') },
  { token: '{{@time}}', label: () => t('varTime') },
  { token: '{{@url}}', label: () => t('varUrl') },
  { token: '{{@title}}', label: () => t('varPageTitle') },
];

function secretLabel(kind: SecretKind): string {
  switch (kind) {
    case 'card':
      return t('secretCard');
    case 'private-key':
      return t('secretPrivateKey');
    case 'cloud-key':
      return t('secretCloudKey');
    case 'api-token':
      return t('secretApiToken');
    case 'password':
      return t('secretPassword');
  }
}

export function renderEditor(props: EditorProps): EditorHandle {
  const p = props.prompt;
  const init: Required<Omit<EditorInitial, 'shortcut'>> & { shortcut: string } = {
    title: props.initial?.title ?? p?.title ?? '',
    body: props.initial?.body ?? p?.body ?? '',
    category: props.initial?.category ?? p?.category ?? 'general',
    tags: props.initial?.tags ?? p?.tags ?? [],
    shortcut: props.initial?.shortcut ?? p?.shortcut ?? '',
    localOnly: props.initial?.localOnly ?? p?.localOnly ?? false,
  };
  const original = {
    title: p?.title ?? '',
    body: p?.body ?? '',
    category: p?.category ?? 'general',
    tags: (p?.tags ?? []).join(', '),
    shortcut: p?.shortcut ?? '',
    localOnly: p?.localOnly ?? false,
  };

  // --- Controls -------------------------------------------------------------------------
  const titleInput = h('input', {
    class: 'input',
    attrs: {
      type: 'text',
      maxlength: '500',
      placeholder: t('editorTitlePlaceholder'),
      autocomplete: 'off',
    },
  });
  titleInput.value = init.title;

  const bodyInput = h('textarea', {
    class: 'input body-input',
    attrs: {
      rows: props.compact ? '7' : '12',
      // The same limits a restore enforces, so every saved prompt survives export + import.
      maxlength: String(IMPORT_LIMITS.BODY_CHARS),
      placeholder: t('editorBodyPlaceholder'),
      spellcheck: 'true',
      'aria-describedby': 'pv-body-stats',
    },
  });
  bodyInput.value = init.body;
  const backdrop = h('div', { class: 'body-backdrop', attrs: { 'aria-hidden': 'true' } });
  const bodyWrap = h('div', { class: 'body-wrap' }, backdrop, bodyInput);

  const chips = h('div', { class: 'chips', attrs: { 'aria-live': 'polite' } });
  const stats = h('div', { class: 'body-stats', attrs: { id: 'pv-body-stats' } });
  const secretWarn = h('div', { class: 'inline-warn hidden', attrs: { role: 'status' } });

  const insertMenu = h('select', {
    class: 'control insert-var',
    attrs: { 'aria-label': t('editorInsertVariable') },
  });
  insertMenu.append(h('option', { text: t('editorInsertVariable'), attrs: { value: '' } }));
  for (const item of INSERTABLE) {
    insertMenu.append(
      h('option', { text: `${item.label()}  ${item.token}`, attrs: { value: item.token } }),
    );
  }
  insertMenu.addEventListener('change', () => {
    const token = insertMenu.value;
    insertMenu.value = '';
    if (!token) return;
    bodyInput.focus();
    const start = bodyInput.selectionStart;
    const end = bodyInput.selectionEnd;
    bodyInput.setRangeText(token, start, end, 'end');
    // Select the placeholder name so the user can type over it.
    const nameMatch = /^\{\{([^:=}@]+)/.exec(token);
    if (nameMatch && !['clipboard', 'cursor'].includes(nameMatch[1]!)) {
      bodyInput.setSelectionRange(start + 2, start + 2 + nameMatch[1]!.length);
    }
    bodyInput.dispatchEvent(new Event('input', { bubbles: true }));
  });

  const previewBox = h('div', { class: 'preview-box hidden', attrs: { 'aria-live': 'polite' } });
  const previewBtn = button(t('editorPreview'), {
    class: 'btn tiny',
    onClick: () => togglePreview(),
  });
  previewBtn.setAttribute('aria-pressed', 'false');

  const categorySelect = selectEl(
    [
      ...props.categories.map((c) => ({ value: c.id, label: c.name })),
      { value: NEW_CATEGORY, label: t('editorNewCategory') },
    ],
    props.categories.some((c) => c.id === init.category) ? init.category : 'general',
    undefined,
    'input',
  );
  const newCategoryInput = h('input', {
    class: 'input hidden',
    attrs: {
      type: 'text',
      maxlength: '60',
      placeholder: t('editorNewCategoryPlaceholder'),
      'aria-label': t('editorNewCategoryPlaceholder'),
    },
  });
  categorySelect.addEventListener('change', () => {
    newCategoryInput.classList.toggle('hidden', categorySelect.value !== NEW_CATEGORY);
    if (categorySelect.value === NEW_CATEGORY) newCategoryInput.focus();
  });

  const tagsInput = h('input', {
    class: 'input',
    attrs: { type: 'text', placeholder: t('editorTagsPlaceholder'), autocomplete: 'off' },
  });
  tagsInput.value = init.tags.join(', ');

  const shortcutInput = h('input', {
    class: 'input prefixed-input',
    attrs: {
      type: 'text',
      maxlength: '32',
      placeholder: t('editorShortcutPlaceholder'),
      autocomplete: 'off',
      spellcheck: 'false',
    },
  });
  shortcutInput.value = init.shortcut;
  const shortcutError = h('div', { class: 'inline-error hidden', attrs: { role: 'alert' } });

  let localOnly = init.localOnly;
  const localToggle = toggle(
    t('editorLocalOnly'),
    localOnly,
    (v) => {
      localOnly = v;
      changed();
    },
    { help: t('localOnlyHelp') },
  );

  const error = h('div', { class: 'inline-error hidden', attrs: { role: 'alert' } });

  // --- AI assist (feature-detected) -----------------------------------------------------
  const aiRow = h('div', { class: 'ai-row hidden' });
  const aiResult = h('div', { class: 'ai-result hidden', attrs: { 'aria-live': 'polite' } });
  let aiAbort: AbortController | null = null;
  const aiButton = (task: AiTask, label: string): HTMLButtonElement =>
    button(label, { class: 'btn tiny', onClick: () => void runTask(task) });
  aiRow.append(
    h('span', { class: 'ai-label', text: t('aiLabel') }),
    aiButton('improve', t('aiImprove')),
    aiButton('title', t('aiTitle')),
    aiButton('tags', t('aiTags')),
  );
  void aiAvailable().then((ok) => aiRow.classList.toggle('hidden', !ok));

  async function runTask(task: AiTask): Promise<void> {
    const body = bodyInput.value;
    if (body.trim() === '') {
      fail(t('aiNeedsBody'));
      return;
    }
    aiAbort?.abort();
    const ctrl = new AbortController();
    aiAbort = ctrl;
    aiResult.classList.remove('hidden');
    aiResult.replaceChildren(h('div', { class: 'muted', text: t('aiWorking') }));
    try {
      const out = await runAi(task, { title: titleInput.value, body }, ctrl.signal);
      if (task === 'title') {
        titleInput.value = out.replace(/^["'“”]+|["'“”]+$/g, '').slice(0, 120);
        aiResult.classList.add('hidden');
        changed();
      } else if (task === 'tags') {
        const merged = new Set([...currentTags(), ...parseTags(out)]);
        tagsInput.value = [...merged].join(', ');
        aiResult.classList.add('hidden');
        changed();
      } else {
        const accept = button(t('aiAccept'), {
          class: 'btn tiny primary',
          onClick: () => {
            bodyInput.value = out;
            aiResult.classList.add('hidden');
            changed();
          },
        });
        const discard = button(t('aiDiscard'), {
          class: 'btn tiny',
          onClick: () => aiResult.classList.add('hidden'),
        });
        aiResult.replaceChildren(
          h('div', { class: 'ai-suggestion', text: out }),
          h('div', { class: 'row gap' }, accept, discard),
        );
      }
    } catch {
      // A newer request (or closing the editor) aborted this one; its status is not ours.
      if (ctrl.signal.aborted) return;
      aiResult.replaceChildren(h('div', { class: 'inline-error', text: t('aiFailed') }));
    }
  }

  // --- History (options) ------------------------------------------------------------------
  let historyEl: HTMLElement | null = null;
  if (props.history && props.history.length > 0) {
    const now = Date.now();
    historyEl = h(
      'details',
      { class: 'history' },
      h('summary', { text: t('historyTitle', props.history.length) }),
      ...props.history.map((v) =>
        h(
          'div',
          { class: 'history-item' },
          h(
            'div',
            { class: 'history-meta' },
            h('span', { class: 'history-title', text: v.title || t('untitled') }),
            h('span', { class: 'muted', text: formatRelativeTime(v.savedAt, now) }),
          ),
          h('div', { class: 'history-body', text: v.body.slice(0, 280) }),
          button(t('historyRestore'), {
            class: 'btn tiny',
            onClick: () => {
              titleInput.value = v.title;
              bodyInput.value = v.body;
              changed();
              bodyInput.focus();
            },
          }),
        ),
      ),
    );
  }

  // --- Behaviour ----------------------------------------------------------------------------
  function currentTags(): string[] {
    return [
      ...new Set(
        tagsInput.value
          .split(',')
          .map((s) => s.trim().slice(0, IMPORT_LIMITS.TAG_CHARS))
          .filter((s) => s !== ''),
      ),
    ].slice(0, IMPORT_LIMITS.TAGS);
  }

  function renderBackdrop(): void {
    backdrop.textContent = '';
    for (const seg of tokenizeTemplate(bodyInput.value)) {
      if (seg.type === 'text') backdrop.append(document.createTextNode(seg.text));
      else backdrop.append(h('mark', { class: `tok tok-${seg.type}`, text: seg.text }));
    }
    // A trailing newline needs a character after it to take up a line in the backdrop.
    backdrop.append(document.createTextNode('​'));
    backdrop.scrollTop = bodyInput.scrollTop;
  }

  function renderChips(): void {
    const parsed = parseVariables(bodyInput.value);
    chips.textContent = '';
    const items: string[] = [
      ...parsed.fields.map((f) => f.name),
      ...(parsed.hasClipboard ? ['clipboard'] : []),
      ...(parsed.hasCursor ? ['cursor'] : []),
      ...parsed.builtins.map((b) => `@${b}`),
    ];
    if (items.length === 0) return;
    chips.append(h('span', { class: 'chips-label', text: t('editorVariables') }));
    for (const item of items) chips.append(h('span', { class: 'chip var-chip', text: item }));
  }

  function renderStats(): void {
    const chars = [...bodyInput.value].length;
    const tokens = Math.ceil(bodyInput.value.length / 4);
    // maxlength stops a paste at the limit without telling anyone; say so where the user looks.
    const full = bodyInput.value.length >= IMPORT_LIMITS.BODY_CHARS;
    stats.textContent = full
      ? t('editorBodyFull', formatNumber(IMPORT_LIMITS.BODY_CHARS))
      : t('editorStats', formatNumber(chars), formatNumber(tokens));
    stats.classList.toggle('warn-text', full);
  }

  let secretTimer: ReturnType<typeof setTimeout> | undefined;
  function scheduleSecretScan(): void {
    clearTimeout(secretTimer);
    secretTimer = setTimeout(() => {
      const findings = detectSecrets(`${titleInput.value}\n${bodyInput.value}`);
      if (findings.length === 0) {
        secretWarn.classList.add('hidden');
        return;
      }
      const kinds = [...new Set(findings.map((f) => secretLabel(f.kind)))].join(', ');
      secretWarn.textContent = localOnly ? t('secretWarnLocal', kinds) : t('secretWarnSync', kinds);
      secretWarn.classList.remove('hidden');
    }, 250);
  }

  let previewOn = false;
  function togglePreview(): void {
    previewOn = !previewOn;
    previewBtn.setAttribute('aria-pressed', String(previewOn));
    previewBox.classList.toggle('hidden', !previewOn);
    renderPreview();
  }
  function renderPreview(): void {
    if (!previewOn) return;
    const parsed = parseVariables(bodyInput.value);
    const values: Record<string, string> = {};
    for (const f of parsed.fields) values[f.name] = f.default || `[${f.name}]`;
    const { text } = fillVariables(bodyInput.value, {
      values,
      clipboard: `[${t('varClipboard')}]`,
      context: {
        url: 'https://example.com/page',
        title: t('previewPageTitle'),
        locale: navigator.language,
      },
    });
    previewBox.textContent = text || t('previewNothing');
  }

  let draftTimer: ReturnType<typeof setTimeout> | undefined;
  function changed(): void {
    renderBackdrop();
    renderChips();
    renderStats();
    renderPreview();
    scheduleSecretScan();
    error.classList.add('hidden');
    if (props.onDraft) {
      clearTimeout(draftTimer);
      draftTimer = setTimeout(() => props.onDraft?.(collect()), 400);
    }
  }

  function collect(): EditorSaveData {
    const shortcut = shortcutInput.value.trim();
    const data: EditorSaveData = {
      title: titleInput.value.trim(),
      body: bodyInput.value,
      category: categorySelect.value === NEW_CATEGORY ? 'general' : categorySelect.value,
      tags: currentTags(),
      localOnly,
    };
    if (shortcut) data.shortcut = shortcut;
    if (categorySelect.value === NEW_CATEGORY) data.newCategory = newCategoryInput.value.trim();
    return data;
  }

  function fail(message: string, focus?: HTMLElement): void {
    error.textContent = message;
    error.classList.remove('hidden');
    focus?.focus();
  }

  function validateShortcut(): boolean {
    const v = shortcutInput.value.trim();
    let message = '';
    if (v !== '' && !isValidShortcut(v)) message = t('shortcutInvalid');
    else if (v !== '' && props.takenShortcuts.has(shortcutKey(v))) message = t('shortcutTaken');
    shortcutError.textContent = message;
    shortcutError.classList.toggle('hidden', message === '');
    shortcutInput.setAttribute('aria-invalid', String(message !== ''));
    return message === '';
  }

  /** Leaving the editor: nothing scheduled may run afterwards (a late autosave would bring a
   * saved or cancelled draft back as "Resume draft"). */
  function stopPendingWork(): void {
    clearTimeout(draftTimer);
    aiAbort?.abort();
  }

  function cancel(): void {
    stopPendingWork();
    props.onCancel();
  }

  let saving = false;
  async function submit(): Promise<void> {
    if (saving) return;
    const data = collect();
    if (data.title === '' && data.body.trim() === '') {
      fail(t('editorNeedContent'), titleInput);
      return;
    }
    if (categorySelect.value === NEW_CATEGORY && !data.newCategory) {
      fail(t('editorNeedCategoryName'), newCategoryInput);
      return;
    }
    if (!validateShortcut()) {
      shortcutInput.focus();
      return;
    }
    saving = true;
    saveBtn.disabled = true;
    stopPendingWork();
    try {
      await props.onSave(data);
    } catch {
      // Storage refused the write (quota, sync throttling). The text stays in the editor.
      fail(t('editorSaveFailed')); // role=alert announces it
      props.onDraft?.(collect()); // keep the autosave that stopPendingWork() cancelled
    } finally {
      saving = false;
      saveBtn.disabled = false;
    }
  }

  bodyInput.addEventListener('input', changed);
  bodyInput.addEventListener('scroll', () => {
    backdrop.scrollTop = bodyInput.scrollTop;
  });
  titleInput.addEventListener('input', changed);
  tagsInput.addEventListener('input', changed);
  categorySelect.addEventListener('change', changed);
  newCategoryInput.addEventListener('input', changed);
  shortcutInput.addEventListener('input', () => {
    validateShortcut();
    changed();
  });

  const saveBtn = button(p ? t('editorSave') : t('editorCreate'), {
    class: 'btn primary',
    onClick: () => void submit(),
  });
  const cancelBtn = button(t('actionCancel'), { class: 'btn', onClick: cancel });

  const element = h(
    'form',
    { class: props.compact ? 'editor compact' : 'editor', attrs: { novalidate: '' } },
    h('h2', { class: 'editor-heading', text: p ? t('editorEditHeading') : t('editorNewHeading') }),
    props.notice ? h('div', { class: 'banner info', text: props.notice }) : null,
    field(t('editorTitle'), titleInput),
    h(
      'div',
      { class: 'form-row' },
      h(
        'div',
        { class: 'row space' },
        h('label', { class: 'field-label', text: t('editorBody'), attrs: { for: 'pv-body' } }),
        h('div', { class: 'row gap' }, insertMenu, previewBtn),
      ),
      bodyWrap,
      h('div', { class: 'row space' }, chips, stats),
      previewBox,
      secretWarn,
      aiRow,
      aiResult,
    ),
    h(
      'div',
      { class: props.compact ? 'grid-1' : 'grid-2' },
      h(
        'div',
        { class: 'form-row' },
        h('label', { class: 'field-label', text: t('editorCategory'), attrs: { for: 'pv-cat' } }),
        categorySelect,
        newCategoryInput,
      ),
      field(t('editorTags'), tagsInput),
    ),
    h(
      'div',
      { class: 'form-row' },
      h('label', {
        class: 'field-label',
        text: t('editorShortcut'),
        attrs: { for: 'pv-shortcut' },
      }),
      h(
        'div',
        { class: 'prefixed' },
        h('span', {
          class: 'prefix',
          text: props.trigger ?? '//',
          attrs: { 'aria-hidden': 'true' },
        }),
        shortcutInput,
      ),
      h('div', { class: 'field-help', text: t('editorShortcutHelp') }),
      shortcutError,
    ),
    localToggle,
    historyEl,
    error,
    h('div', { class: 'editor-actions' }, cancelBtn, saveBtn),
  );
  bodyInput.id = 'pv-body';
  categorySelect.id = 'pv-cat';
  shortcutInput.id = 'pv-shortcut';

  element.addEventListener('submit', (e) => {
    e.preventDefault();
    void submit();
  });
  element.addEventListener('keydown', (e) => {
    const mod = e.ctrlKey || e.metaKey;
    if ((mod && e.key.toLowerCase() === 's') || (mod && e.key === 'Enter')) {
      e.preventDefault();
      void submit();
    } else if (e.key === 'Escape' && !(e.target instanceof HTMLSelectElement)) {
      e.preventDefault();
      cancel();
    }
  });

  changed();
  clearTimeout(draftTimer); // rendering the initial state is not an edit

  return {
    element,
    isDirty: () =>
      titleInput.value !== original.title ||
      bodyInput.value !== original.body ||
      (categorySelect.value === NEW_CATEGORY ? true : categorySelect.value !== original.category) ||
      currentTags().join(', ') !== original.tags ||
      shortcutInput.value.trim() !== original.shortcut ||
      localOnly !== original.localOnly,
    focus: () => {
      if (titleInput.value === '' && bodyInput.value !== '') titleInput.focus();
      else if (titleInput.value === '') titleInput.focus();
      else {
        bodyInput.focus();
        bodyInput.setSelectionRange(bodyInput.value.length, bodyInput.value.length);
      }
    },
  };
}
