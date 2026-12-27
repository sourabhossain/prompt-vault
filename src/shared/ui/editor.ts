import { aiStatus, aiUnsupportedText, parseTags, runAi, type AiTask } from '../ai';
import { categoryDisplayName } from '../categoryName';
import { IMPORT_LIMITS } from '../importExport';
import { formatRelativeTime } from '../relativeTime';
import { formatNumber, t, type MessageKey } from '../i18n';
import { isValidShortcut, shortcutKey } from '../shortcut';
import { detectSecrets, type SecretKind } from '../secrets';
import { diffStats, diffWords } from '../diff';
import type { DuplicateMatch } from '../duplicates';
import type { HealthCode, HealthIssue } from '../health';
import type { Category, Prompt, PromptVersion, Workspace } from '../types';
import { fillVariables, parseVariables, previewFieldValue, tokenizeTemplate } from '../variables';
import { renderBuilder } from './builderView';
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
  /** Workspace id ('' or absent: none). */
  workspace?: string;
}

export interface EditorInitial {
  title?: string;
  body?: string;
  category?: string;
  tags?: string[];
  shortcut?: string;
  localOnly?: boolean;
  workspace?: string;
}

/** Duplicate handling the page offers next to a match (never automatic). */
export interface DuplicateActions {
  find(data: EditorSaveData): DuplicateMatch[];
  open?(id: string): void;
  /** Replace the existing prompt's text with this one (the caller confirms first). */
  replace?(id: string, data: EditorSaveData): void | Promise<void>;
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
  /** Workspaces to file the prompt under (the select is hidden when there are none). */
  workspaces?: Workspace[];
  /** Duplicate detection while typing (new prompts and Quick Capture). */
  duplicates?: DuplicateActions;
  /** Local health check of the body (placeholders, blocks, variables). */
  health?: (body: string) => HealthIssue[];
  /** Expand blocks and global variables for the preview. */
  compose?: (body: string) => string;
  /** Extra entries for the insert menu (blocks, global variables). */
  insertables?: Array<{ token: string; label: string }>;
}

export interface EditorHandle {
  element: HTMLElement;
  isDirty(): boolean;
  focus(): void;
}

const NEW_CATEGORY = '__new__';

const INSERTABLE: Array<{ token: string; label: () => string }> = [
  { token: '{{name}}', label: () => t('varText') },
  { token: '{{name!}}', label: () => t('varRequired') },
  { token: '{{details:long}}', label: () => t('varLong') },
  { token: '{{tone:formal|friendly}}', label: () => t('varChoice') },
  { token: '{{formal:bool}}', label: () => t('varBool') },
  { token: '{{count:number=3}}', label: () => t('varNumber') },
  { token: '{{deadline:date}}', label: () => t('varDatePicker') },
  { token: '{{#if formal}}{{/if}}', label: () => t('varIf') },
  { token: '{{name|capitalize}}', label: () => t('varFilter') },
  { token: '{{@selection}}', label: () => t('varSelection') },
  { token: '{{@language}}', label: () => t('varLanguage') },
  { token: '{{clipboard}}', label: () => t('varClipboard') },
  { token: '{{cursor}}', label: () => t('varCursor') },
  { token: '{{@date}}', label: () => t('varDate') },
  { token: '{{@time}}', label: () => t('varTime') },
  { token: '{{@url}}', label: () => t('varUrl') },
  { token: '{{@title}}', label: () => t('varPageTitle') },
];

/** Plain-language text for a health issue (the raw placeholder is shown verbatim after it). */
export function healthText(code: HealthCode): string {
  const keys: Record<HealthCode, MessageKey> = {
    'empty-body': 'healthEmptyBody',
    'empty-title': 'healthEmptyTitle',
    'unbalanced-braces': 'healthUnbalancedBraces',
    'unknown-field-type': 'healthUnknownFieldType',
    'unknown-builtin': 'healthUnknownBuiltin',
    'bad-reference': 'healthBadReference',
    'unbalanced-conditional': 'healthUnbalancedConditional',
    'missing-block': 'healthMissingBlock',
    'circular-block': 'healthCircularBlock',
    'too-deep': 'healthTooDeep',
    'missing-variable': 'healthMissingVariable',
    'duplicate-shortcut': 'healthDuplicateShortcut',
    'near-length-limit': 'healthNearLimit',
    'missing-category': 'healthMissingCategory',
    'missing-workspace': 'healthMissingWorkspace',
  };
  return t(keys[code]);
}

function duplicateReason(m: DuplicateMatch): string {
  switch (m.reason) {
    case 'exact':
      return t('dupExact');
    case 'shortcut':
      return t('dupShortcut');
    case 'similar':
      return t('dupSimilar', Math.round(m.similarity * 100));
    case 'title':
      return t('dupTitle');
  }
}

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
    case 'auth-header':
      return t('secretAuthHeader');
  }
}

/** Whether the on-device AI disclosure was left open; null until the user opens or closes it. */
let aiOpen: boolean | null = null;

export function renderEditor(props: EditorProps): EditorHandle {
  const p = props.prompt;
  const init: Required<Omit<EditorInitial, 'shortcut'>> & { shortcut: string } = {
    title: props.initial?.title ?? p?.title ?? '',
    body: props.initial?.body ?? p?.body ?? '',
    category: props.initial?.category ?? p?.category ?? 'general',
    tags: props.initial?.tags ?? p?.tags ?? [],
    shortcut: props.initial?.shortcut ?? p?.shortcut ?? '',
    localOnly: props.initial?.localOnly ?? p?.localOnly ?? false,
    workspace: props.initial?.workspace ?? p?.workspace ?? '',
  };
  const original = {
    title: p?.title ?? '',
    body: p?.body ?? '',
    category: p?.category ?? 'general',
    tags: (p?.tags ?? []).join(', '),
    shortcut: p?.shortcut ?? '',
    localOnly: p?.localOnly ?? false,
    workspace: p?.workspace ?? '',
  };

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
  // The name, then the token in its own span: the open list shows the token as a quiet keycap
  // (customizable select). The text stays "name  token", as a native list or a screen reader
  // reads it.
  const insertOption = (label: string, token: string): HTMLOptionElement =>
    h(
      'option',
      { attrs: { value: token } },
      h('span', { text: label }),
      document.createTextNode('  '),
      h('span', { class: 'opt-token', text: token }),
    );
  for (const item of INSERTABLE) insertMenu.append(insertOption(item.label(), item.token));
  if (props.insertables && props.insertables.length > 0) {
    const group = h('optgroup', { attrs: { label: t('editorInsertLibrary') } });
    for (const item of props.insertables) group.append(insertOption(item.label, item.token));
    insertMenu.append(group);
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
    const nameMatch = /^\{\{([^:=}@!|#.]+)/.exec(token);
    if (nameMatch && !['clipboard', 'cursor', 'block', 'profile'].includes(nameMatch[1]!)) {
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
      ...props.categories.map((c) => ({ value: c.id, label: categoryDisplayName(c) })),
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

  const workspaces = props.workspaces ?? [];
  const workspaceSelect = selectEl(
    [
      { value: '', label: t('workspaceNone') },
      ...workspaces.map((w) => ({ value: w.id, label: w.name })),
    ],
    workspaces.some((w) => w.id === init.workspace) ? init.workspace : '',
    undefined,
    'input',
  );
  workspaceSelect.id = 'pv-ws';

  const healthBox = h('ul', { class: 'health-list hidden', attrs: { 'aria-live': 'polite' } });
  const dupBox = h('div', { class: 'dup-box hidden', attrs: { role: 'status' } });
  let dupDismissed = false;

  // Visual builder: edits the same text as the textarea (lossless both ways).
  let builderOn = false;
  const builder = renderBuilder((text) => {
    bodyInput.value = text;
    changed();
  });
  builder.element.classList.add('hidden');
  const builderBtn = button(t('editorBuilder'), {
    class: 'btn tiny',
    onClick: () => {
      builderOn = !builderOn;
      builderBtn.setAttribute('aria-pressed', String(builderOn));
      if (builderOn) builder.load(bodyInput.value);
      builder.element.classList.toggle('hidden', !builderOn);
      bodyWrap.classList.toggle('hidden', builderOn);
      if (builderOn) builder.element.querySelector<HTMLElement>('textarea, input, button')?.focus();
      else bodyInput.focus();
    },
  });
  builderBtn.setAttribute('aria-pressed', 'false');

  const error = h('div', { class: 'inline-error hidden', attrs: { role: 'alert' } });

  // AI assist (feature-detected). A disclosure, so four buttons and a note do not push the
  // category and shortcut fields below the fold: closed at first in the popup and Quick Capture,
  // open in the library; it stays as the user left it for the rest of the visit.
  const aiRow = h('details', { class: 'ai-row hidden' });
  aiRow.open = aiOpen ?? !props.compact;
  aiRow.addEventListener('toggle', () => (aiOpen = aiRow.open));
  const aiResult = h('div', { class: 'ai-result hidden', attrs: { 'aria-live': 'polite' } });
  let aiAbort: AbortController | null = null;
  const aiButton = (task: AiTask, label: string): HTMLButtonElement =>
    button(label, { class: 'btn tiny', onClick: () => void runTask(task) });
  const aiButtons = [
    aiButton('improve', t('aiImprove')),
    aiButton('variation', t('aiVariation')),
    aiButton('title', t('aiTitle')),
    aiButton('tags', t('aiTags')),
  ];
  const aiLangNote = h('span', { class: 'subtle hidden', text: t('aiNoBangla') });
  const aiDownloadNote = h('span', { class: 'subtle hidden', text: t('aiDownloadNote') });
  aiRow.append(
    h('summary', { class: 'ai-label', text: t('aiLabel') }),
    h('div', { class: 'ai-actions' }, ...aiButtons),
    aiLangNote,
    aiDownloadNote,
  );
  /** Bangla text: the buttons are disabled and the note says why. */
  const syncAiLanguage = (): void => {
    const unsupported = aiUnsupportedText(`${titleInput.value}\n${bodyInput.value}`);
    for (const b of aiButtons) b.disabled = unsupported;
    aiLangNote.classList.toggle('hidden', !unsupported);
  };
  void aiStatus().then((status) => {
    const ok = status !== 'unavailable';
    aiRow.classList.toggle('hidden', !ok);
    // The model is not on this computer yet: the first click makes Chrome download it.
    aiDownloadNote.classList.toggle(
      'hidden',
      status !== 'downloadable' && status !== 'downloading',
    );
    if (ok) syncAiLanguage();
  });

  /**
   * Show a suggestion with Use this / Discard. If the field changed after the request was made,
   * the first click only explains that accepting replaces those edits; a second click replaces.
   */
  function offer(text: string, field: HTMLInputElement | HTMLTextAreaElement, asked: string): void {
    const stale = h('p', { class: 'subtle hidden', text: t('aiStale') });
    let confirmed = false;
    const accept = button(t('aiAccept'), {
      class: 'btn tiny primary',
      onClick: () => {
        if (field.value !== asked && !confirmed) {
          confirmed = true;
          stale.classList.remove('hidden');
          accept.textContent = t('aiAcceptAnyway');
          return;
        }
        field.value = text;
        aiResult.classList.add('hidden');
        changed();
      },
    });
    const discard = button(t('aiDiscard'), {
      class: 'btn tiny',
      onClick: () => aiResult.classList.add('hidden'),
    });
    aiResult.replaceChildren(
      h('div', { class: 'ai-suggestion', text }),
      stale,
      h('div', { class: 'row gap' }, accept, discard),
    );
  }

  async function runTask(task: AiTask): Promise<void> {
    const body = bodyInput.value;
    const title = titleInput.value;
    if (body.trim() === '') {
      fail(t('aiNeedsBody'));
      return;
    }
    if (aiUnsupportedText(`${titleInput.value}\n${body}`)) {
      syncAiLanguage();
      return;
    }
    aiAbort?.abort();
    const ctrl = new AbortController();
    aiAbort = ctrl;
    aiResult.classList.remove('hidden');
    // While it runs: what is happening (working, or Chrome downloading its model) and a way out.
    const status = h('span', { class: 'muted', text: t('aiWorking') });
    const cancel = button(t('aiStop'), {
      class: 'btn tiny',
      onClick: () => {
        ctrl.abort();
        aiResult.classList.add('hidden');
        aiResult.replaceChildren();
      },
    });
    aiResult.replaceChildren(h('div', { class: 'row gap ai-working' }, status, cancel));
    const onDownload = (loaded: number): void => {
      status.textContent =
        loaded >= 1 ? t('aiPreparing') : t('aiDownloading', Math.floor(loaded * 100));
    };
    try {
      const out = await runAi(task, { title: titleInput.value, body }, ctrl.signal, onDownload);
      // The model is on this computer now: the "first use downloads it" note no longer applies.
      aiDownloadNote.classList.add('hidden');
      if (task === 'title') {
        const suggested = out.replace(/^["'“”]+|["'“”]+$/g, '').slice(0, 120);
        if (titleInput.value === title) {
          titleInput.value = suggested;
          aiResult.classList.add('hidden');
          changed();
        } else offer(suggested, titleInput, title); // never overwrite a title typed meanwhile
      } else if (task === 'tags') {
        const merged = new Set([...currentTags(), ...parseTags(out)]);
        tagsInput.value = [...merged].join(', ');
        aiResult.classList.add('hidden');
        changed();
      } else {
        offer(out, bodyInput, body);
      }
    } catch {
      // A newer request (or closing the editor) aborted this one; its status is not ours.
      if (ctrl.signal.aborted) return;
      aiResult.replaceChildren(h('div', { class: 'inline-error', text: t('aiFailed') }));
    }
  }

  // History (options)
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
          h(
            'div',
            { class: 'row gap' },
            button(t('historyCompare'), {
              class: 'btn tiny',
              onClick: () => toggleDiff(v),
            }),
            button(t('historyRestore'), {
              class: 'btn tiny',
              onClick: () => {
                titleInput.value = v.title;
                bodyInput.value = v.body;
                if (builderOn) builder.load(v.body);
                changed();
                bodyInput.focus();
              },
            }),
          ),
          h('div', { class: 'diff hidden', dataset: { at: String(v.savedAt) } }),
        ),
      ),
    );
  }

  /** Word diff from an earlier version to the current text (removed struck, added marked). */
  function toggleDiff(v: PromptVersion): void {
    const box = historyEl?.querySelector<HTMLElement>(`.diff[data-at="${v.savedAt}"]`);
    if (!box) return;
    if (!box.classList.contains('hidden')) {
      box.classList.add('hidden');
      return;
    }
    const parts = diffWords(v.body, bodyInput.value);
    const st = diffStats(parts);
    box.replaceChildren(
      h('div', { class: 'muted', text: t('historyDiffStats', st.added, st.removed) }),
      h(
        'div',
        { class: 'diff-body' },
        ...parts.map((part) =>
          part.type === 'same'
            ? document.createTextNode(part.text)
            : h(part.type === 'added' ? 'ins' : 'del', { text: part.text }),
        ),
      ),
    );
    box.classList.remove('hidden');
  }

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
    for (const f of parsed.fields) values[f.name] = previewFieldValue(f);
    const composed = props.compose ? props.compose(bodyInput.value) : bodyInput.value;
    const parsedComposed = parseVariables(composed);
    for (const f of parsedComposed.fields) values[f.name] ??= previewFieldValue(f);
    const { text } = fillVariables(composed, {
      values,
      clipboard: `[${t('varClipboard')}]`,
      context: {
        url: 'https://example.com/page',
        title: t('previewPageTitle'),
        locale: navigator.language,
        selection: `[${t('varSelection')}]`,
        language: navigator.language,
      },
    });
    previewBox.textContent = text || t('previewNothing');
  }

  let checkTimer: ReturnType<typeof setTimeout> | undefined;
  function scheduleChecks(): void {
    clearTimeout(checkTimer);
    checkTimer = setTimeout(() => {
      renderHealth();
      renderDuplicates();
    }, 300);
  }

  function renderHealth(): void {
    if (!props.health) return;
    const body = bodyInput.value;
    // An empty body is the normal starting state, not a problem to point at.
    const issues = body.trim() === '' ? [] : props.health(body);
    healthBox.replaceChildren(
      ...issues.map((i) =>
        h(
          'li',
          { class: i.severity === 'error' ? 'health-item error' : 'health-item' },
          h('span', { text: healthText(i.code) }),
          i.detail ? h('code', { text: i.detail }) : null,
        ),
      ),
    );
    healthBox.classList.toggle('hidden', issues.length === 0);
  }

  function renderDuplicates(): void {
    const dups = props.duplicates;
    if (!dups || dupDismissed) return;
    const matches = bodyInput.value.trim() === '' ? [] : dups.find(collect());
    if (matches.length === 0) {
      dupBox.classList.add('hidden');
      dupBox.replaceChildren();
      return;
    }
    dupBox.replaceChildren(
      h('div', { class: 'dup-head', text: t('dupHeading') }),
      h(
        'ul',
        { class: 'dup-list' },
        ...matches.map((m) =>
          h(
            'li',
            { class: 'dup-item' },
            h('span', { class: 'dup-title', text: m.prompt.title || t('untitled') }),
            h('span', { class: 'muted', text: duplicateReason(m) }),
            h(
              'span',
              { class: 'row gap' },
              dups.open
                ? button(t('dupOpen'), {
                    class: 'btn tiny',
                    onClick: () => dups.open?.(m.prompt.id),
                  })
                : null,
              dups.replace && m.reason !== 'shortcut'
                ? button(t('dupReplace'), {
                    class: 'btn tiny',
                    onClick: () => void dups.replace?.(m.prompt.id, collect()),
                  })
                : null,
            ),
          ),
        ),
      ),
      h(
        'div',
        { class: 'row gap' },
        button(t('dupKeepBoth'), {
          class: 'btn tiny',
          onClick: () => {
            dupDismissed = true;
            dupBox.classList.add('hidden');
          },
        }),
        button(t('dupVariation'), {
          class: 'btn tiny',
          onClick: () => {
            const base = titleInput.value.trim() || matches[0]!.prompt.title;
            titleInput.value = t('dupVariationTitle', base).slice(0, 500);
            dupDismissed = true;
            dupBox.classList.add('hidden');
            changed();
            titleInput.focus();
          },
        }),
      ),
    );
    dupBox.classList.remove('hidden');
  }

  let draftTimer: ReturnType<typeof setTimeout> | undefined;
  function changed(): void {
    syncAiLanguage();
    renderBackdrop();
    renderChips();
    renderStats();
    renderPreview();
    scheduleSecretScan();
    scheduleChecks();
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
    if (workspaceSelect.value) data.workspace = workspaceSelect.value;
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
    clearTimeout(checkTimer);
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
  workspaceSelect.addEventListener('change', changed);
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
        h('div', { class: 'row gap' }, insertMenu, builderBtn, previewBtn),
      ),
      bodyWrap,
      builder.element,
      h('div', { class: 'row space' }, chips, stats),
      previewBox,
      dupBox,
      healthBox,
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
      workspaces.length > 0 ? field(t('editorWorkspace'), workspaceSelect) : null,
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
    } else if (
      e.key === 'Escape' &&
      !e.isComposing && // Escape that cancels an IME composition must not discard the form
      e.keyCode !== 229 &&
      // Escape inside a menu only closes the menu. With a customizable select the key comes
      // from the <option> under the keyboard, so test the ancestor, not the target itself.
      !(e.target instanceof Element && e.target.closest('select'))
    ) {
      e.preventDefault();
      cancel();
    }
  });

  changed();
  clearTimeout(draftTimer); // rendering the initial state is not an edit

  // What the selects show at start is the baseline: a new prompt pre-filed in the active
  // workspace, or a prompt whose category or workspace no longer exists (the select falls
  // back), has not been edited. Values the caller passed for an existing prompt still count.
  if (!p || props.initial?.category === undefined) original.category = categorySelect.value;
  if (!p || props.initial?.workspace === undefined) original.workspace = workspaceSelect.value;

  return {
    element,
    isDirty: () =>
      titleInput.value !== original.title ||
      bodyInput.value !== original.body ||
      (categorySelect.value === NEW_CATEGORY ? true : categorySelect.value !== original.category) ||
      currentTags().join(', ') !== original.tags ||
      shortcutInput.value.trim() !== original.shortcut ||
      localOnly !== original.localOnly ||
      (workspaces.length > 0 && workspaceSelect.value !== original.workspace),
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
