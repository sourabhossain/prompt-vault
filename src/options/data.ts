import { isBangla, plural, t } from '../shared/i18n';
import { decodeShareCode, mergeImport, type ImportMode } from '../shared/importExport';
import {
  decryptImport,
  downloadEncryptedExport,
  downloadExport,
  readImportFile,
} from '../shared/dataTransfer';
import { STARTER_PACKS, packToImport } from '../shared/starterPacks';
import { importData, isActive, retrySync } from '../shared/storage';
import type { Category, Prompt } from '../shared/types';
import { passphraseDialog } from '../shared/ui/dialog';
import { button, h, selectEl } from '../shared/ui/dom';
import { syncLabel, syncMeter } from '../shared/ui/status';
import { toast } from '../shared/ui/toast';
import { uuid } from '../shared/uuid';
import type { OptionsContext } from './context';

// Data & sync: sync status, backups (plain or passphrase-encrypted), import with a preview of
// exactly what will change, share codes and starter packs.

interface PendingImport {
  name: string;
  data: { prompts: Prompt[]; categories: Category[] };
}

let pending: PendingImport | null = null;
let mode: ImportMode = 'merge';

function section(
  title: string,
  description: string | null,
  ...children: Array<HTMLElement | null>
): HTMLElement {
  return h(
    'section',
    { class: 'panel' },
    h('h2', { text: title }),
    description ? h('p', { class: 'panel-desc', text: description }) : null,
    ...children,
  );
}

function exportData(ctx: OptionsContext): {
  prompts: Prompt[];
  categories: Category[];
  settings: typeof ctx.state.settings;
} {
  return {
    prompts: ctx.state.all.filter(isActive),
    categories: ctx.state.categories,
    settings: ctx.state.settings,
  };
}

async function handleFile(ctx: OptionsContext, file: File): Promise<void> {
  let result = await readImportFile(file);
  if (!result.ok && result.kind === 'encrypted') {
    let error: string | undefined;
    for (;;) {
      const pass = await passphraseDialog({
        title: t('importEncryptedTitle'),
        message: t('importEncryptedMessage'),
        submitLabel: t('actionDecrypt'),
        error,
      });
      if (pass === null) return;
      const decrypted = await decryptImport(result.envelope, pass);
      if (!decrypted.ok && decrypted.kind === 'wrong-passphrase') {
        error = t('importWrongPassphrase');
        continue;
      }
      result = decrypted;
      break;
    }
  }
  if (!result.ok) {
    const message =
      result.kind === 'invalid-json'
        ? t('importInvalidJson')
        : result.kind === 'too-large'
          ? t('importTooLarge')
          : t('importInvalidData', result.error);
    toast(message, { tone: 'error', duration: 6000 });
    return;
  }
  pending = {
    name: file.name,
    data: { prompts: result.data.prompts, categories: result.data.categories },
  };
  ctx.render();
  document.getElementById('pv-import-preview')?.scrollIntoView({ block: 'nearest' });
}

function importPreview(ctx: OptionsContext): HTMLElement | null {
  if (!pending) return null;
  const dry = mergeImport(
    { prompts: ctx.state.all, categories: ctx.state.categories },
    pending.data,
    mode,
  );
  const modeSelect = selectEl(
    [
      { value: 'merge', label: t('importModeMerge') },
      { value: 'update', label: t('importModeUpdate') },
      { value: 'replace', label: t('importModeReplace') },
    ],
    mode,
    (v) => {
      mode = v as ImportMode;
      ctx.render();
    },
    'input',
  );
  modeSelect.setAttribute('aria-label', t('importModeLabel'));
  const summary = h(
    'ul',
    { class: 'import-summary' },
    h('li', { text: plural('importWillAdd', dry.imported) }),
    h('li', { text: plural('importWillUpdate', dry.updated) }),
    h('li', { text: plural('importWillSkip', dry.skipped) }),
    dry.trashed > 0
      ? h('li', { class: 'danger-text', text: plural('importWillTrash', dry.trashed) })
      : null,
  );
  return h(
    'div',
    {
      class: 'import-preview',
      attrs: { id: 'pv-import-preview', role: 'region', 'aria-label': t('importPreviewLabel') },
    },
    h(
      'div',
      { class: 'row space' },
      h('strong', { text: pending.name }),
      h('span', { class: 'subtle', text: plural('importFileCount', pending.data.prompts.length) }),
    ),
    h(
      'div',
      { class: 'form-row' },
      h('label', { class: 'field-label', text: t('importModeLabel') }),
      modeSelect,
      h('div', { class: 'field-help', text: t(`importModeHelp_${mode}`) }),
    ),
    summary,
    h(
      'div',
      { class: 'row gap' },
      button(t('actionImport'), {
        class: mode === 'replace' ? 'btn danger' : 'btn primary',
        onClick: () =>
          void (async () => {
            const data = pending!.data;
            pending = null;
            const res = await importData(data, mode);
            ctx.note(res.warning);
            await ctx.reload();
            ctx.render();
            toast(t('importDone', res.imported, res.updated, res.skipped), {
              tone: 'ok',
              duration: 5000,
            });
          })(),
      }),
      button(t('actionCancel'), {
        class: 'btn',
        onClick: () => {
          pending = null;
          ctx.render();
        },
      }),
    ),
  );
}

function shareImport(ctx: OptionsContext): HTMLElement {
  const area = h('textarea', {
    class: 'input mono',
    attrs: {
      rows: '3',
      placeholder: 'PV1.…',
      'aria-label': t('shareCodeLabel'),
      spellcheck: 'false',
    },
  });
  const error = h('div', { class: 'inline-error', attrs: { role: 'alert' } });
  return h(
    'div',
    { class: 'stack' },
    area,
    error,
    button(t('actionAddFromCode'), {
      class: 'btn',
      onClick: () =>
        void (async () => {
          const decoded = decodeShareCode(area.value);
          if (!decoded.ok) {
            error.textContent = t('shareCodeInvalid');
            area.focus();
            return;
          }
          const now = Date.now();
          const prompts: Prompt[] = decoded.prompts.map((p) => {
            const prompt: Prompt = {
              id: uuid(),
              title: p.title,
              body: p.body,
              category: 'general',
              tags: p.tags,
              pinned: false,
              createdAt: now,
              updatedAt: now,
              lastUsedAt: now,
              usageCount: 0,
            };
            // A shared shortcut is dropped if it would collide with one of yours.
            const taken = new Set(
              ctx.state.all
                .filter(isActive)
                .flatMap((x) => (x.shortcut ? [x.shortcut.toLowerCase()] : [])),
            );
            if (p.shortcut && !taken.has(p.shortcut.toLowerCase())) prompt.shortcut = p.shortcut;
            return prompt;
          });
          const res = await importData({ prompts, categories: [] }, 'merge');
          ctx.note(res.warning);
          area.value = '';
          error.textContent = '';
          await ctx.reload();
          ctx.render();
          toast(plural('shareAdded', res.imported), { tone: 'ok' });
        })(),
    }),
  );
}

function starterPacks(ctx: OptionsContext): HTMLElement {
  const ids = new Set(ctx.state.all.filter(isActive).map((p) => p.id));
  const packs = [...STARTER_PACKS].sort((a) => (isBangla() === (a.lang === 'bn') ? -1 : 1));
  return h(
    'div',
    { class: 'packs' },
    ...packs.map((pack) => {
      const installed = pack.prompts.every((p) => ids.has(p.id));
      return h(
        'div',
        { class: 'pack' },
        h(
          'div',
          { class: 'grow' },
          h('div', { class: 'pack-name', text: t(pack.nameKey) }),
          h('div', { class: 'subtle', text: plural('packCount', pack.prompts.length) }),
        ),
        button(installed ? t('packInstalled') : t('actionInstall'), {
          class: installed ? 'btn tiny' : 'btn tiny primary',
          disabled: installed,
          onClick: () =>
            void (async () => {
              const res = await importData(packToImport(pack), 'merge');
              ctx.note(res.warning);
              await ctx.reload();
              ctx.render();
              toast(plural('packAdded', res.imported), { tone: 'ok' });
            })(),
        }),
      );
    }),
  );
}

export function buildData(ctx: OptionsContext): HTMLElement {
  const { state } = ctx;
  const fileInput = h('input', {
    class: 'hidden',
    attrs: { type: 'file', accept: 'application/json,.json' },
  });
  fileInput.addEventListener('change', () => {
    const file = fileInput.files?.[0];
    fileInput.value = '';
    if (file) void handleFile(ctx, file);
  });

  const sync = state.sync;
  const syncSection = section(
    t('dataSync'),
    sync?.mode === 'managed-local'
      ? t('syncManagedHelp')
      : sync?.mode === 'local'
        ? t('syncLocalHelp')
        : t('syncOnHelp'),
    sync ? h('div', { class: 'row gap' }, h('strong', { text: syncLabel(sync) })) : null,
    sync && sync.mode !== 'managed-local' ? syncMeter(sync) : null,
    sync?.mode === 'local'
      ? button(t('actionTrySync'), {
          class: 'btn',
          onClick: () =>
            void (async () => {
              const res = await retrySync();
              ctx.note(res.warning);
              await ctx.reload();
              ctx.render();
              toast(res.status.mode === 'sync' ? t('toastSyncBack') : t('toastSyncStillFull'), {
                tone: res.status.mode === 'sync' ? 'ok' : 'info',
              });
            })(),
        })
      : null,
    h('p', { class: 'subtle', text: t('localOnlyExplainer') }),
  );

  return h(
    'div',
    { class: 'data' },
    h('header', { class: 'page-head' }, h('h1', { text: t('navData') })),
    syncSection,
    section(
      t('dataBackup'),
      t('dataBackupHelp'),
      h(
        'div',
        { class: 'row gap wrap' },
        button(t('actionExport'), { class: 'btn', onClick: () => downloadExport(exportData(ctx)) }),
        button(t('actionExportEncrypted'), {
          class: 'btn',
          onClick: () =>
            void (async () => {
              const pass = await passphraseDialog({
                title: t('exportEncryptedTitle'),
                message: t('exportEncryptedMessage'),
                submitLabel: t('actionExport'),
                confirm: true,
              });
              if (pass === null) return;
              await downloadEncryptedExport(exportData(ctx), pass);
              toast(t('toastExported'), { tone: 'ok' });
            })(),
        }),
      ),
      h('p', { class: 'subtle', text: t('dataBackupPrivacy') }),
    ),
    section(
      t('dataImport'),
      t('dataImportHelp'),
      h(
        'div',
        {},
        button(t('actionChooseFile'), { class: 'btn', onClick: () => fileInput.click() }),
        fileInput,
      ),
      importPreview(ctx),
    ),
    section(t('dataShare'), t('dataShareHelp'), shareImport(ctx)),
    section(t('dataStarter'), t('dataStarterHelp'), starterPacks(ctx)),
  );
}
