import '../shared/ui/app.css';
import '../shared/ui/controls.css';
import './capture.css';
import {
  clearCapture,
  readCapture,
  setCapture,
  suggestTitle,
  type CapturePayload,
} from '../shared/capture';
import { applyDocumentLocale, t } from '../shared/i18n';
import { loadResolveEnv } from '../shared/resolve';
import { shortcutKey } from '../shared/shortcut';
import {
  createCategory,
  createPrompt,
  isActive,
  readVault,
  sanitizeSourceUrl,
  undoCreate,
  updatePrompt,
} from '../shared/storage';
import { confirmDialog } from '../shared/ui/dialog';
import { button, h, toggle } from '../shared/ui/dom';
import { renderEditor, type EditorSaveData } from '../shared/ui/editor';
import { editorSupport } from '../shared/ui/editorSupport';
import { slashMark } from '../shared/ui/icons';
import { toast } from '../shared/ui/toast';
import { applyAppearance, injectTokens } from '../shared/ui/tokens';

// Quick Capture: a small window opened from the context menu or the Quick Capture shortcut. It
// saves the selected text as a prompt with a suggested title, checks for duplicates, and offers
// Undo after saving. The page address is kept only when the user turns that on, and then
// without its query string or fragment.

const root = document.getElementById('app')!;

function closeWindow(): void {
  window.close();
}

async function init(): Promise<void> {
  injectTokens();
  applyDocumentLocale();
  document.title = t('captureTitle');
  const [read, env, capture] = await Promise.all([readVault(), loadResolveEnv(), readCapture()]);
  const { data } = read;
  applyAppearance(document.documentElement, data.settings.theme, data.settings.density);
  const payload: CapturePayload = capture ?? { text: '', at: Date.now() };
  const draft = payload.draft;
  const source = sanitizeSourceUrl(payload.url);
  let pinned = draft?.pinned ?? false;
  let keepSource = draft?.keepSource ?? false;

  const support = editorSupport({
    prompts: data.prompts,
    categories: data.categories,
    env,
    selfId: null,
  });
  const taken = new Set(
    data.prompts.filter(isActive).flatMap((p) => (p.shortcut ? [shortcutKey(p.shortcut)] : [])),
  );

  const saveDraft = (d: EditorSaveData): void => {
    void setCapture({ ...payload, draft: { ...d, pinned, keepSource } });
  };

  const extras = h(
    'div',
    { class: 'capture-extras' },
    toggle(t('capturePin'), pinned, (v) => {
      pinned = v;
    }),
    source
      ? toggle(
          t('captureKeepSource'),
          keepSource,
          (v) => {
            keepSource = v;
          },
          { help: t('captureKeepSourceHelp', source) },
        )
      : null,
  );

  const editor = renderEditor({
    prompt: null,
    initial: {
      title: draft?.title ?? suggestTitle(payload.text),
      body: draft?.body ?? payload.text,
      category: draft?.category,
      tags: draft?.tags,
      shortcut: draft?.shortcut,
      localOnly: draft?.localOnly,
      workspace: draft?.workspace ?? env.active.workspaceId ?? undefined,
    },
    categories: data.categories,
    takenShortcuts: taken,
    compact: true,
    trigger: data.settings.triggerSequence,
    notice: payload.text === '' && !draft ? t('captureNoSelection') : null,
    workspaces: support.workspaces,
    health: support.health,
    compose: support.compose,
    insertables: support.insertables,
    duplicates: {
      find: support.findDuplicates,
      open: (id) => {
        void chrome.tabs.create({
          url: `${chrome.runtime.getURL('src/options/index.html')}#library?id=${encodeURIComponent(id)}`,
        });
      },
      replace: async (id, d) => {
        const existing = data.prompts.find((p) => p.id === id);
        const ok = await confirmDialog({
          title: t('dupReplaceTitle'),
          message: t('dupReplaceMessage', existing?.title || t('untitled')),
          confirmLabel: t('dupReplace'),
        });
        if (!ok) return;
        const res = await updatePrompt(id, { body: d.body });
        if (!res.prompt) {
          toast(t('toastReplaceGone'), { tone: 'error' });
          return;
        }
        await clearCapture();
        showDone(t('captureReplaced'), null);
      },
    },
    onDraft: saveDraft,
    onCancel: () => {
      void clearCapture().then(closeWindow);
    },
    onSave: async (d) => {
      let category = d.category;
      if (d.newCategory) category = (await createCategory(d.newCategory)).category.id;
      const { prompt, fingerprint } = await createPrompt({
        title: d.title,
        body: d.body,
        category,
        tags: d.tags,
        shortcut: d.shortcut,
        localOnly: d.localOnly,
        pinned,
        workspace: d.workspace,
        sourceUrl: keepSource ? source : undefined,
      });
      await clearCapture();
      showDone(t('captureSaved'), { id: prompt.id, fingerprint });
    },
  });

  root.replaceChildren(
    h(
      'header',
      { class: 'capture-head' },
      h('span', { class: 'brand-mark', attrs: { 'aria-hidden': 'true' } }, slashMark(document)),
      h('h1', { text: t('captureTitle') }),
    ),
    editor.element,
    extras,
  );
  // The pin and source switches belong with the form's options, just above its buttons.
  editor.element.querySelector('.editor-actions')?.before(extras);
  editor.focus();
}

/** After saving: Undo, open the library, or close. Closes by itself unless the user stays. */
function showDone(message: string, created: { id: string; fingerprint: string } | null): void {
  let timer = window.setTimeout(closeWindow, 6000);
  const stay = (): void => {
    window.clearTimeout(timer);
    timer = 0;
  };
  const undo = created
    ? button(t('actionUndo'), {
        class: 'btn',
        onClick: () => {
          stay();
          void undoCreate(created.id, created.fingerprint).then(() => {
            toast(t('captureUndone'), { tone: 'info' });
            window.setTimeout(closeWindow, 1200);
          });
        },
      })
    : null;
  const done = h(
    'section',
    { class: 'capture-done', attrs: { role: 'status' } },
    h('p', { class: 'capture-done-text', text: message }),
    h(
      'div',
      { class: 'row gap' },
      undo,
      button(t('captureOpenLibrary'), {
        class: 'btn',
        onClick: () => {
          stay();
          void chrome.runtime.openOptionsPage().then(closeWindow);
        },
      }),
      button(t('captureClose'), { class: 'btn primary', onClick: closeWindow }),
    ),
    h('p', { class: 'muted', text: t('captureAutoClose') }),
  );
  done.addEventListener('pointerdown', stay);
  done.addEventListener('keydown', stay);
  root.replaceChildren(done);
  (undo ?? done.querySelector('button'))?.focus();
}

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && document.querySelector('.capture-done')) closeWindow();
});

void init();
