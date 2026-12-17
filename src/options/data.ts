import { directReferences } from '../shared/compose';
import { CSV_COLUMNS, guessMapping, parseCsv, rowsFromCsv, type CsvColumn } from '../shared/csv';
import { normalizeForCompare } from '../shared/duplicates';
import { EXTRAS_LIMITS, mergeExtras, mutateExtras, newId } from '../shared/extras';
import { isBangla, plural, t } from '../shared/i18n';
import {
  decodeShareCode,
  IMPORT_LIMITS,
  mergeImport,
  type ImportMode,
} from '../shared/importExport';
import { PACK_FORMAT, packPromptsToImport, parsePack, type PackFile } from '../shared/packs';
import {
  decryptImport,
  downloadEncryptedExport,
  downloadExport,
  readImportFile,
} from '../shared/dataTransfer';
import { STARTER_PACKS, packToImport } from '../shared/starterPacks';
import { importData, isActive, retrySync } from '../shared/storage';
import type { Block, Category, Extras, Prompt } from '../shared/types';
import { passphraseDialog } from '../shared/ui/dialog';
import { button, h, section, selectEl } from '../shared/ui/dom';
import { syncLabel, syncMeter } from '../shared/ui/status';
import { toast } from '../shared/ui/toast';
import { uuid } from '../shared/uuid';
import type { OptionsContext } from './context';
import { actionButton } from '../shared/ui/actions';
import { exportSelection } from './exportFormats';

// Data & sync: sync status, backups (plain or passphrase-encrypted), import with a preview of
// exactly what will change, share codes and starter packs.

interface PendingImport {
  name: string;
  /** recordsWorkspaces: the file is a 1.2 backup, so a prompt without a workspace has none. */
  data: { prompts: Prompt[]; categories: Category[]; recordsWorkspaces: boolean };
  /** Blocks, variables, workspaces and workflows from a 1.2 backup; merged, never overwritten. */
  extras?: Extras;
}

interface PendingCsv {
  name: string;
  header: string[];
  rows: string[][];
  mapping: Partial<Record<CsvColumn, number>>;
  skipDuplicates: boolean;
}

interface PendingPack {
  name: string;
  pack: PackFile;
  selected: Set<string>;
}

let pending: PendingImport | null = null;
let pendingCsv: PendingCsv | null = null;
let pendingPack: PendingPack | null = null;
let mode: ImportMode = 'merge';

function exportData(ctx: OptionsContext): {
  prompts: Prompt[];
  categories: Category[];
  settings: typeof ctx.state.settings;
  extras: Extras;
} {
  return {
    prompts: ctx.state.all.filter(isActive),
    categories: ctx.state.categories,
    settings: ctx.state.settings,
    extras: ctx.state.extras,
  };
}

function clearPending(): void {
  pending = null;
  pendingCsv = null;
  pendingPack = null;
}

function showPreview(ctx: OptionsContext): void {
  ctx.render();
  document.getElementById('pv-import-preview')?.scrollIntoView({ block: 'nearest' });
}

/** CSV and pack files are recognised first; everything else goes through the backup reader. */
async function sniff(ctx: OptionsContext, file: File): Promise<boolean> {
  if (file.size > IMPORT_LIMITS.FILE_BYTES) return false;
  const isCsv = /\.csv$/i.test(file.name) || file.type === 'text/csv';
  if (isCsv) {
    const table = parseCsv(await file.text());
    const [header, ...rows] = table;
    if (!header || rows.length === 0) {
      toast(t('csvEmpty'), { tone: 'error', duration: 6000 });
      return true;
    }
    clearPending();
    pendingCsv = {
      name: file.name,
      header,
      rows,
      mapping: guessMapping(header),
      skipDuplicates: true,
    };
    showPreview(ctx);
    return true;
  }
  let raw: unknown;
  try {
    raw = JSON.parse(await file.text());
  } catch {
    return false;
  }
  if (!raw || typeof raw !== 'object' || (raw as { format?: unknown }).format !== PACK_FORMAT)
    return false;
  const parsed = parsePack(raw);
  if (!parsed.ok) {
    const message = parsed.error === 'empty' ? t('packEmpty') : t('packInvalid', parsed.error);
    toast(message, { tone: 'error', duration: 6000 });
    return true;
  }
  clearPending();
  pendingPack = {
    name: file.name,
    pack: parsed.pack,
    selected: new Set(parsed.pack.prompts.map((p) => p.id)),
  };
  showPreview(ctx);
  return true;
}

/** Merge incoming extras into the stored ones; existing ids and block keys always win. */
async function mergeIncomingExtras(incoming: Extras): Promise<{ added: number; skipped: number }> {
  return mutateExtras((x) => {
    const res = mergeExtras(x, incoming);
    Object.assign(x, res.next);
    return { value: { added: res.added, skipped: res.skipped }, write: res.added > 0 };
  });
}

/**
 * Apply a backup. Workspaces, blocks, variables and workflows go first: prompts refer to them by
 * id and key, so if the second write fails the library never holds a prompt pointing at
 * something missing. Both steps skip what is already there, so running the import again after a
 * failure finishes it without duplicates.
 */
export async function applyBackup(
  data: PendingImport['data'],
  extras: Extras | undefined,
  importMode: ImportMode,
): Promise<Awaited<ReturnType<typeof importData>>> {
  if (extras) await mergeIncomingExtras(extras);
  return importData(data, importMode);
}

async function handleFile(ctx: OptionsContext, file: File): Promise<void> {
  if (await sniff(ctx, file)) return;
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
  clearPending();
  pending = {
    name: file.name,
    data: {
      prompts: result.data.prompts,
      categories: result.data.categories,
      recordsWorkspaces: result.data.extras !== undefined,
    },
    ...(result.data.extras ? { extras: result.data.extras } : {}),
  };
  showPreview(ctx);
}

function extrasCount(x: Extras): number {
  return (
    x.blocks.length +
    x.profiles.length +
    x.workspaces.length +
    x.workflows.length +
    x.siteRules.length
  );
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
  // A real <label for>: clicking the caption focuses the select, and it names it.
  modeSelect.id = 'pv-import-mode';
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
      h('label', {
        class: 'field-label',
        text: t('importModeLabel'),
        attrs: { for: modeSelect.id },
      }),
      modeSelect,
      h('div', { class: 'field-help', text: t(`importModeHelp_${mode}`) }),
    ),
    summary,
    pending.extras && extrasCount(pending.extras) > 0
      ? h('p', { class: 'subtle', text: plural('importExtrasNote', extrasCount(pending.extras)) })
      : null,
    h(
      'div',
      { class: 'row gap' },
      actionButton(t('actionImport'), {
        class: mode === 'replace' ? 'btn danger' : 'btn primary',
        run: async () => {
          if (!pending) return;
          const res = await applyBackup(pending.data, pending.extras, mode);
          // Cleared only after the write: a failed import keeps the preview so it can be retried.
          pending = null;
          ctx.note(res.warning);
          await ctx.reload();
          ctx.render();
          toast(t('importDone', res.imported, res.updated, res.skipped), {
            tone: 'ok',
            duration: 5000,
          });
        },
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

const CSV_LABEL: Record<
  CsvColumn,
  | 'csvColTitle'
  | 'csvColBody'
  | 'csvColCategory'
  | 'csvColTags'
  | 'csvColShortcut'
  | 'csvColPinned'
  | 'csvColWorkspace'
  | 'csvColDeviceOnly'
> = {
  title: 'csvColTitle',
  body: 'csvColBody',
  category: 'csvColCategory',
  tags: 'csvColTags',
  shortcut: 'csvColShortcut',
  pinned: 'csvColPinned',
  workspace: 'csvColWorkspace',
  'device only': 'csvColDeviceOnly',
};

/** Turn mapped CSV rows into new prompts, creating missing categories and workspaces by name. */
async function importCsv(ctx: OptionsContext, csv: PendingCsv): Promise<void> {
  const { state } = ctx;
  const existing = new Set(state.all.filter(isActive).map((p) => normalizeForCompare(p.body)));
  let rows = rowsFromCsv(csv.rows, csv.mapping);
  const before = rows.length;
  if (csv.skipDuplicates) {
    const seen = new Set(existing);
    rows = rows.filter((r) => {
      const k = normalizeForCompare(r.body);
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    });
  }
  const dupes = before - rows.length;
  const now = Date.now();
  const catByName = new Map(state.categories.map((c) => [c.name.trim().toLowerCase(), c.id]));
  const newCats: Category[] = [];
  const categoryFor = (name: string): string => {
    const key = name.trim().toLowerCase();
    if (!key) return 'general';
    const found = catByName.get(key);
    if (found) return found;
    const id = uuid();
    newCats.push({ id, name: name.trim().slice(0, 60), createdAt: now });
    catByName.set(key, id);
    return id;
  };
  const wsByName = new Map(state.extras.workspaces.map((w) => [w.name.trim().toLowerCase(), w.id]));
  const newWs: Array<{ id: string; name: string; createdAt: number }> = [];
  const workspaceFor = (name: string): string | undefined => {
    const key = name.trim().toLowerCase();
    if (!key) return undefined;
    const found = wsByName.get(key);
    if (found) return found;
    if (state.extras.workspaces.length + newWs.length >= EXTRAS_LIMITS.WORKSPACES) return undefined;
    const id = newId();
    newWs.push({ id, name: name.trim().slice(0, EXTRAS_LIMITS.WORKSPACE_NAME), createdAt: now });
    wsByName.set(key, id);
    return id;
  };
  const prompts: Prompt[] = rows.map((r) => {
    const p: Prompt = {
      id: uuid(),
      title: r.title.slice(0, IMPORT_LIMITS.TITLE_CHARS),
      body: r.body.slice(0, IMPORT_LIMITS.BODY_CHARS),
      category: categoryFor(r.category),
      tags: r.tags.slice(0, IMPORT_LIMITS.TAGS),
      pinned: r.pinned,
      createdAt: now,
      updatedAt: now,
      lastUsedAt: now,
      usageCount: 0,
    };
    if (r.shortcut) p.shortcut = r.shortcut;
    if (r.localOnly) p.localOnly = true;
    const ws = workspaceFor(r.workspace);
    if (ws) p.workspace = ws;
    return p;
  });
  if (newWs.length > 0)
    await mutateExtras((x) => {
      x.workspaces.push(...newWs);
      return { value: null };
    });
  const res = await importData({ prompts, categories: newCats }, 'merge');
  pendingCsv = null;
  ctx.note(res.warning);
  await ctx.reload();
  ctx.render();
  toast(t('csvDone', res.imported, dupes + res.skipped), { tone: 'ok', duration: 5000 });
}

function csvPreview(ctx: OptionsContext): HTMLElement | null {
  const csv = pendingCsv;
  if (!csv) return null;
  const options = [
    { value: '', label: t('csvColumnNone') },
    ...csv.header.map((name, i) => ({
      value: String(i),
      label: name.trim() || t('csvColumnN', i + 1),
    })),
  ];
  const mapRows = CSV_COLUMNS.map((col) => {
    const sel = selectEl(
      options,
      csv.mapping[col] === undefined ? '' : String(csv.mapping[col]),
      (v) => {
        if (v === '') delete csv.mapping[col];
        else csv.mapping[col] = Number(v);
        ctx.render();
      },
      'input',
    );
    sel.id = `pv-csv-${col}`;
    return h(
      'tr',
      {},
      h(
        'th',
        { attrs: { scope: 'row' } },
        h('label', { text: t(CSV_LABEL[col]), attrs: { for: sel.id } }),
      ),
      h('td', {}, sel),
    );
  });
  const mapped = rowsFromCsv(csv.rows, csv.mapping);
  const sample = mapped.slice(0, 3);
  const skip = h('input', { attrs: { type: 'checkbox', id: 'pv-csv-dupes' } });
  skip.checked = csv.skipDuplicates;
  skip.addEventListener('change', () => (csv.skipDuplicates = skip.checked));
  const ready = csv.mapping.body !== undefined && mapped.length > 0;
  return h(
    'div',
    {
      class: 'import-preview',
      attrs: { id: 'pv-import-preview', role: 'region', 'aria-label': t('importPreviewLabel') },
    },
    h(
      'div',
      { class: 'row space' },
      h('strong', { text: csv.name }),
      h('span', { class: 'subtle', text: plural('csvRowCount', csv.rows.length) }),
    ),
    h('p', { class: 'subtle', text: t('csvMapHelp') }),
    h(
      'div',
      { class: 'table-wrap' },
      h('table', { class: 'var-table' }, h('tbody', {}, ...mapRows)),
    ),
    csv.mapping.body === undefined
      ? h('p', { class: 'inline-warn', text: t('csvNeedBody') })
      : h(
          'div',
          { class: 'stack' },
          h('span', { class: 'field-label', text: plural('csvWillAdd', mapped.length) }),
          ...sample.map((r) =>
            h(
              'div',
              { class: 'history-body' },
              h('strong', { text: r.title || t('untitled') }),
              h('div', { text: r.body.slice(0, 160) }),
            ),
          ),
        ),
    h(
      'label',
      { class: 'toggle-inline', attrs: { for: skip.id } },
      skip,
      h('span', { text: t('csvSkipDuplicates') }),
    ),
    h(
      'div',
      { class: 'row gap' },
      actionButton(t('actionImport'), {
        class: 'btn primary',
        disabled: !ready,
        run: () => importCsv(ctx, csv),
      }),
      button(t('actionCancel'), {
        class: 'btn',
        onClick: () => {
          pendingCsv = null;
          ctx.render();
        },
      }),
    ),
  );
}

/** Add the pack's blocks whose key is free; a block with a taken key is reported, not replaced. */
async function importPackBlocks(pack: PackFile): Promise<string[]> {
  return mutateExtras((x) => {
    const taken = new Set(x.blocks.map((b) => b.key));
    const skipped: string[] = [];
    const now = Date.now();
    for (const b of pack.blocks) {
      if (taken.has(b.key) || x.blocks.length >= EXTRAS_LIMITS.BLOCKS) {
        skipped.push(b.key);
        continue;
      }
      const block: Block = {
        id: newId(),
        key: b.key,
        title: b.title || b.key,
        body: b.body,
        createdAt: now,
        updatedAt: now,
      };
      x.blocks.push(block);
      taken.add(b.key);
    }
    return { value: skipped, write: skipped.length < pack.blocks.length };
  });
}

function packPreview(ctx: OptionsContext): HTMLElement | null {
  const pp = pendingPack;
  if (!pp) return null;
  const { pack } = pp;
  const ids = new Set(ctx.state.all.map((p) => p.id));
  const takenKeys = new Set(ctx.state.extras.blocks.map((b) => b.key));
  const profileKeys = new Set(ctx.state.extras.profiles.flatMap((p) => Object.keys(p.values)));
  const missingVars = pack.variables.filter((v) => !profileKeys.has(v));
  // Blocks the chosen prompts (or the pack's own blocks) use that neither the pack nor this
  // library has: those references would stay unresolved after the import.
  const available = new Set([...takenKeys, ...pack.blocks.map((b) => b.key)]);
  const missingBlocks = [
    ...new Set(
      [
        ...pack.prompts.filter((p) => pp.selected.has(p.id)).map((p) => p.body),
        ...pack.blocks.map((b) => b.body),
      ].flatMap((body) => directReferences(body).blocks.filter((k) => !available.has(k))),
    ),
  ];
  const clashKeys = pack.blocks.filter((b) => takenKeys.has(b.key)).map((b) => b.key);
  const items = pack.prompts.map((p) => {
    const box = h('input', {
      attrs: { type: 'checkbox', 'aria-label': t('bulkSelectOne', p.title || t('untitled')) },
    });
    const have = ids.has(p.id);
    box.checked = pp.selected.has(p.id) && !have;
    box.disabled = have;
    box.addEventListener('change', () => {
      if (box.checked) pp.selected.add(p.id);
      else pp.selected.delete(p.id);
    });
    return h(
      'li',
      { class: 'pack-item' },
      h('label', { class: 'toggle-inline' }, box, h('strong', { text: p.title || t('untitled') })),
      have ? h('span', { class: 'badge ok', text: t('tplAdded') }) : null,
      h('div', { class: 'subtle', text: p.body.slice(0, 160) }),
    );
  });
  return h(
    'div',
    {
      class: 'import-preview',
      attrs: { id: 'pv-import-preview', role: 'region', 'aria-label': t('importPreviewLabel') },
    },
    h(
      'div',
      { class: 'row space' },
      h('strong', { text: pack.name }),
      h('span', { class: 'subtle', text: plural('importFileCount', pack.prompts.length) }),
    ),
    pack.description ? h('p', { class: 'subtle', text: pack.description }) : null,
    h('ul', { class: 'pack-items block-list' }, ...items),
    pack.blocks.length > 0
      ? h('p', { class: 'subtle', text: plural('packBlocksNote', pack.blocks.length) })
      : null,
    clashKeys.length > 0
      ? h('p', { class: 'inline-warn', text: t('packBlockClash', clashKeys.join(', ')) })
      : null,
    missingBlocks.length > 0
      ? h('p', {
          class: 'inline-warn',
          text: t('packMissingBlocks', missingBlocks.map((k) => `{{block:${k}}}`).join(', ')),
        })
      : null,
    missingVars.length > 0
      ? h('p', {
          class: 'subtle',
          text: t('packVariablesNote', missingVars.map((v) => `{{profile.${v}}}`).join(', ')),
        })
      : null,
    h(
      'div',
      { class: 'row gap' },
      actionButton(t('actionImport'), {
        class: 'btn primary',
        run: async () => {
          const chosen = new Set([...pp.selected].filter((id) => !ids.has(id)));
          const res = await importData(packPromptsToImport(pack, chosen), 'merge');
          const skippedBlocks = await importPackBlocks(pack);
          pendingPack = null;
          ctx.note(res.warning);
          await ctx.reload();
          ctx.render();
          toast(plural('packAdded', res.imported), { tone: 'ok' });
          if (skippedBlocks.length > 0)
            toast(t('packBlockClash', skippedBlocks.join(', ')), { tone: 'info', duration: 7000 });
        },
      }),
      button(t('actionCancel'), {
        class: 'btn',
        onClick: () => {
          pendingPack = null;
          ctx.render();
        },
      }),
    ),
  );
}

function shareImport(ctx: OptionsContext): HTMLElement {
  const area = h('textarea', {
    class: 'input code-text',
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
    { class: 'stack share-import' },
    area,
    error,
    actionButton(t('actionAddFromCode'), {
      class: 'btn',
      run: async () => {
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
          // importData drops a shared shortcut that would collide with one of yours.
          if (p.shortcut) prompt.shortcut = p.shortcut;
          return prompt;
        });
        const res = await importData({ prompts, categories: [] }, 'merge');
        ctx.note(res.warning);
        area.value = '';
        error.textContent = '';
        await ctx.reload();
        ctx.render();
        toast(plural('shareAdded', res.imported), { tone: 'ok' });
      },
    }),
  );
}

function starterPacks(ctx: OptionsContext): HTMLElement {
  const ids = new Set(ctx.state.all.filter(isActive).map((p) => p.id));
  // Packs in the interface language first; a stable sort keeps the rest in their given order.
  const ownLanguage = (lang: string) => (isBangla() === (lang === 'bn') ? 0 : 1);
  const packs = [...STARTER_PACKS].sort((a, b) => ownLanguage(a.lang) - ownLanguage(b.lang));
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
        actionButton(installed ? t('packInstalled') : t('actionInstall'), {
          class: installed ? 'btn tiny' : 'btn tiny primary',
          disabled: installed,
          run: async () => {
            const res = await importData(packToImport(pack), 'merge');
            ctx.note(res.warning);
            await ctx.reload();
            ctx.render();
            toast(plural('packAdded', res.imported), { tone: 'ok' });
          },
        }),
      );
    }),
  );
}

export function buildData(ctx: OptionsContext): HTMLElement {
  const { state } = ctx;
  const fileInput = h('input', {
    class: 'hidden',
    attrs: { type: 'file', accept: 'application/json,.json,text/csv,.csv' },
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
      ? actionButton(t('actionTrySync'), {
          class: 'btn',
          run: async () => {
            const res = await retrySync();
            ctx.note(res.warning);
            await ctx.reload();
            ctx.render();
            toast(res.status.mode === 'sync' ? t('toastSyncBack') : t('toastSyncStillFull'), {
              tone: res.status.mode === 'sync' ? 'ok' : 'info',
            });
          },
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
        button(t('actionExportFormats'), {
          class: 'btn',
          onClick: () => exportSelection(ctx, ctx.state.all.filter(isActive)),
        }),
        actionButton(t('actionExportEncrypted'), {
          class: 'btn',
          run: async () => {
            const pass = await passphraseDialog({
              title: t('exportEncryptedTitle'),
              message: t('exportEncryptedMessage'),
              submitLabel: t('actionExport'),
              confirm: true,
            });
            if (pass === null) return;
            await downloadEncryptedExport(exportData(ctx), pass);
            toast(t('toastExported'), { tone: 'ok' });
          },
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
      csvPreview(ctx),
      packPreview(ctx),
    ),
    section(t('dataShare'), t('dataShareHelp'), shareImport(ctx)),
    section(t('dataStarter'), t('dataStarterHelp'), starterPacks(ctx)),
  );
}
