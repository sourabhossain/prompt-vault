import { promptsToCsv, promptsToMarkdown, promptsToText } from '../shared/csv';
import { downloadExport, downloadText, fileStamp } from '../shared/dataTransfer';
import { isBangla, plural, t, uiLocale } from '../shared/i18n';
import { buildPack } from '../shared/packs';
import type { Prompt } from '../shared/types';
import { h } from '../shared/ui/dom';
import { toast } from '../shared/ui/toast';
import type { OptionsContext } from './context';

// Export in other formats: JSON backup, CSV (spreadsheet-safe), Markdown, plain text and a
// shareable prompt pack. Everything is generated on this device and downloaded as a file.

export type ExportFormat = 'json' | 'csv' | 'markdown' | 'text' | 'pack';

/** Today's date as people write it in the UI language, e.g. "23 December 2026". */
function exportDate(): string {
  try {
    return new Intl.DateTimeFormat(uiLocale(), { dateStyle: 'long' }).format(new Date());
  } catch {
    return fileStamp();
  }
}

export function exportPrompts(ctx: OptionsContext, prompts: Prompt[], format: ExportFormat): void {
  const { state } = ctx;
  const stamp = fileStamp();
  // Files people read are written in the UI language; import reads either language back.
  const lang = isBangla() ? 'bn' : 'en';
  switch (format) {
    case 'json':
      downloadExport({ prompts, categories: state.categories, settings: state.settings });
      break;
    case 'csv':
      downloadText(
        promptsToCsv(prompts, state.categories, state.extras.workspaces, lang),
        `prompt-vault-${stamp}.csv`,
        'text/csv;charset=utf-8',
      );
      break;
    case 'markdown':
      downloadText(
        promptsToMarkdown(prompts, state.categories, {
          workspaces: state.extras.workspaces,
          lang,
          heading: {
            title: 'Prompt Vault',
            summary: t('exportFileSummary', plural('exportCount', prompts.length), exportDate()),
          },
          untitled: t('untitled'),
        }),
        `prompt-vault-${stamp}.md`,
        'text/markdown;charset=utf-8',
      );
      break;
    case 'text':
      downloadText(
        promptsToText(prompts, { untitled: t('untitled') }),
        `prompt-vault-${stamp}.txt`,
      );
      break;
    case 'pack': {
      const res = buildPack(t('packDefaultName'), prompts, state.categories, state.extras.blocks);
      downloadText(
        JSON.stringify(res.pack, null, 2),
        `prompt-vault-pack-${stamp}.json`,
        'application/json',
      );
      if (res.skippedDeviceOnly > 0 || res.skippedBlocks.length > 0)
        toast(
          t(
            'packSkipped',
            res.skippedDeviceOnly,
            res.skippedBlocks.length > 0 ? res.skippedBlocks.join(', ') : '-',
          ),
          { tone: 'info', duration: 7000 },
        );
      return;
    }
  }
  toast(t('toastExported'), { tone: 'ok' });
}

/** A small dialog: export the selected prompts in a chosen format. */
export function exportSelection(ctx: OptionsContext, prompts: Prompt[]): void {
  if (prompts.length === 0) return;
  const formats: Array<{ id: ExportFormat; label: string; help: string }> = [
    { id: 'json', label: t('formatJson'), help: t('formatJsonHelp') },
    { id: 'csv', label: t('formatCsv'), help: t('formatCsvHelp') },
    { id: 'markdown', label: t('formatMarkdown'), help: t('formatMarkdownHelp') },
    { id: 'text', label: t('formatText'), help: t('formatTextHelp') },
    { id: 'pack', label: t('formatPack'), help: t('formatPackHelp') },
  ];
  const titleId = 'pv-export-title';
  const dialog = h('dialog', { class: 'dialog', attrs: { 'aria-labelledby': titleId } });
  const choices = formats.map((f) => {
    const btn = h(
      'button',
      { class: 'choice', attrs: { type: 'button' } },
      h('span', { class: 'choice-label', text: f.label }),
      h('span', { class: 'choice-help', text: f.help }),
    );
    btn.addEventListener('click', () => {
      dialog.close();
      exportPrompts(ctx, prompts, f.id);
    });
    return btn;
  });
  const cancel = h('button', { class: 'btn', text: t('actionCancel'), attrs: { type: 'button' } });
  cancel.addEventListener('click', () => dialog.close());
  dialog.append(
    h(
      'div',
      { class: 'dialog-stack' },
      h('h2', { class: 'dialog-title', text: t('exportTitle'), attrs: { id: titleId } }),
      h('p', { class: 'dialog-text', text: plural('exportCount', prompts.length) }),
      h('div', { class: 'choices' }, ...choices),
      h('div', { class: 'dialog-actions' }, cancel),
    ),
  );
  document.body.append(dialog);
  dialog.addEventListener('close', () => dialog.remove(), { once: true });
  dialog.showModal();
  choices[0]?.focus();
}
