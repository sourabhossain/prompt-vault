import { describe, expect, it } from 'vitest';
import { applyMigrations, type Migration } from '../src/background/migrations';
import type { Prompt, VaultData } from '../src/shared/types';

function mkPrompt(id: string): Prompt {
  return {
    id,
    title: id,
    body: '',
    category: 'general',
    tags: [],
    pinned: false,
    createdAt: 1,
    updatedAt: 1,
    lastUsedAt: 1,
    usageCount: 0,
  };
}

function baseVault(schemaVersion = 1): VaultData {
  return {
    schemaVersion,
    prompts: [],
    categories: [{ id: 'general', name: 'General', createdAt: 1 }],
    settings: {
      triggerSequence: '//',
      contentEditableEnabled: true,
      showFocusIcon: true,
      focusIconMode: 'all',
      focusIconAllowlist: [],
      blocklist: [],
      backupHintDismissed: false,
      acceptKeys: 'enter-tab',
      expanderEnabled: true,
      theme: 'auto',
      density: 'compact',
      rememberValues: true,
      ratePromptDismissed: false,
      contextRanking: true,
      historyEnabled: true,
      historyDays: 30,
      statsEnabled: true,
      defaultSort: 'recent',
    },
  };
}

describe('applyMigrations', () => {
  it('no-ops when already at the target version', () => {
    const { data, ran } = applyMigrations(baseVault(1), 1, 1, {});
    expect(ran).toEqual([]);
    expect(data.schemaVersion).toBe(1);
  });

  it('runs migrations in order across multiple versions', () => {
    const migrations: Record<number, Migration> = {
      1: (d) => ({ ...d, prompts: [...d.prompts, mkPrompt('from-1')] }),
      2: (d) => ({ ...d, prompts: [...d.prompts, mkPrompt('from-2')] }),
    };
    const { data, ran } = applyMigrations(baseVault(1), 1, 3, migrations);
    expect(ran).toEqual([1, 2]);
    expect(data.prompts.map((p) => p.id)).toEqual(['from-1', 'from-2']);
    expect(data.schemaVersion).toBe(3);
  });

  it('stamps the target version even if a migration forgets to set it', () => {
    const migrations: Record<number, Migration> = {
      1: (d) => ({ ...d }), // does not bump schemaVersion itself
    };
    const { data, ran } = applyMigrations(baseVault(1), 1, 2, migrations);
    expect(ran).toEqual([1]);
    expect(data.schemaVersion).toBe(2);
  });

  it('throws loudly when a required migration is missing', () => {
    expect(() => applyMigrations(baseVault(1), 1, 3, {})).toThrow(
      /No migration registered from schema version 1/,
    );
  });
});
