import { SCHEMA_VERSION } from '../shared/constants';
import { getMeta, readVault, writeVault } from '../shared/storage';
import type { VaultData } from '../shared/types';

// Versioned migration runner. Even at v1 (no migrations yet) the machinery ships so
// future schema changes are safe and testable. The pure chaining logic
// (`applyMigrations`) is separated from the chrome.storage-bound orchestration
// (`runMigrations`) so it can be unit-tested without mocking the whole storage layer.

/** Transforms fully-assembled vault data from one schema version to the next. */
export type Migration = (data: VaultData) => VaultData;

/**
 * Migrations keyed by the version they migrate FROM. Register future migrations here
 * in order, e.g.:
 *   2: (data) => ({ ...data, prompts: data.prompts.map(addNewField) }),
 */
export const MIGRATIONS: Record<number, Migration> = {};

export interface MigrationOutcome {
  from: number;
  to: number;
  /** The `from` versions whose migrations ran, in order. */
  ran: number[];
}

/**
 * Pure migration chaining. Applies migrations[from], migrations[from+1], ... until
 * `toVersion` is reached, stamping the final schemaVersion. Throws if a required
 * step is missing so an incomplete migration path fails loudly instead of silently
 * corrupting data.
 */
export function applyMigrations(
  data: VaultData,
  fromVersion: number,
  toVersion: number,
  migrations: Record<number, Migration> = MIGRATIONS,
): { data: VaultData; ran: number[] } {
  let from = fromVersion;
  let current = data;
  const ran: number[] = [];

  while (from < toVersion) {
    const migrate = migrations[from];
    if (!migrate) {
      throw new Error(`No migration registered from schema version ${from}`);
    }
    current = migrate(current);
    ran.push(from);
    from += 1;
  }

  if (ran.length > 0) {
    current = { ...current, schemaVersion: toVersion };
  }
  return { data: current, ran };
}

/**
 * Bring stored data up to SCHEMA_VERSION. Idempotent and safe to call on every
 * startup: it no-ops when already current and seeds a fresh vault on first run.
 */
export async function runMigrations(): Promise<MigrationOutcome> {
  const meta = await getMeta();

  if (!meta) {
    // First run: readVault() returns a seeded empty vault; persist it so meta exists.
    const { data } = await readVault();
    await writeVault(data);
    return { from: SCHEMA_VERSION, to: SCHEMA_VERSION, ran: [] };
  }

  if (meta.schemaVersion >= SCHEMA_VERSION) {
    return { from: meta.schemaVersion, to: meta.schemaVersion, ran: [] };
  }

  const { data } = await readVault();
  const result = applyMigrations(data, meta.schemaVersion, SCHEMA_VERSION);
  await writeVault(result.data);
  return { from: meta.schemaVersion, to: SCHEMA_VERSION, ran: result.ran };
}
