import { findDuplicates } from '../duplicates';
import { checkPromptHealth } from '../health';
import { t } from '../i18n';
import { profileValues, resolveBody, type ResolveEnv } from '../resolve';
import type { Category, Prompt } from '../types';
import type { EditorProps, EditorSaveData } from './editor';

// The editor props every surface (options, popup, side panel, Quick Capture) derives the same
// way from the library and the workspace extras.

export function editorSupport(input: {
  prompts: readonly Prompt[];
  categories: readonly Category[];
  env: ResolveEnv;
  /** The prompt being edited (excluded from duplicates and shortcut clashes). */
  selfId: string | null;
}): Pick<EditorProps, 'workspaces' | 'health' | 'compose' | 'insertables'> & {
  findDuplicates: (data: EditorSaveData) => ReturnType<typeof findDuplicates>;
} {
  const { prompts, categories, env, selfId } = input;
  const active = prompts.filter((p) => p.deletedAt === undefined);
  const variables = profileValues(env);
  const variableKeys = new Set<string>([
    ...env.extras.profiles.flatMap((p) => Object.keys(p.values)),
    ...env.extras.localKeys,
  ]);
  return {
    workspaces: env.extras.workspaces,
    compose: (body) => resolveBody(body, env).text,
    health: (body) =>
      checkPromptHealth(
        { id: selfId ?? '', title: 'x', body, category: categories[0]?.id ?? 'general' },
        {
          blocks: env.extras.blocks,
          variables,
          prompts: active,
          categories,
          workspaces: env.extras.workspaces,
        },
      ).filter((i) => i.code !== 'empty-title' && i.code !== 'missing-category'),
    insertables: [
      ...env.extras.blocks.map((b) => ({
        token: `{{block:${b.key}}}`,
        label: t('insertBlock', b.title),
      })),
      ...[...variableKeys].sort().map((k) => ({
        token: `{{profile.${k}}}`,
        label: t('insertVariable', k),
      })),
    ],
    findDuplicates: (data) =>
      findDuplicates(
        { id: selfId ?? undefined, title: data.title, body: data.body, shortcut: data.shortcut },
        active,
      ),
  };
}
