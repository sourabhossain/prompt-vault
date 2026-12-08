# Migration Strategy: 1.0.2 and 1.1 to 1.2

## Principle

1.2 is additive. No stored record is rewritten on update, so updating cannot lose data and a
device that stays on 1.0.2 (the version on the store) or 1.1 keeps working next to one on 1.2.
Everything below applies to both older versions; it was checked by running their real storage
code (MIGRATION_TEST_REPORT.md).

| Change                                                                                          | How it is handled                                                                                                                                                                                                                                                                                          |
| ----------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| New prompt fields `workspace`, `sourceUrl`                                                      | Optional. 1.0.2 and 1.1 read prompts with `{ ...p }`, so they keep fields they do not know when they rewrite the library.                                                                                                                                                                                  |
| New settings (`contextRanking`, `historyEnabled`, `historyDays`, `statsEnabled`, `defaultSort`) | Defaults applied on read when absent. 1.0.2 and 1.1 normalize settings with `{ ...settings }`, so a device on either keeps the new settings when it rewrites them (verified).                                                                                                                              |
| Extras record (blocks, profiles, workspaces, workflows, saved searches, site rules)             | New keyspace `pv:x:*`. Absent means empty. 1.1 never touches it.                                                                                                                                                                                                                                           |
| Editor draft moved from session to local storage                                                | A draft that existed in session storage at the moment of updating is not carried over (session storage is cleared on browser restart anyway).                                                                                                                                                              |
| Backups                                                                                         | A 1.2 backup adds a top-level `extras` key; older versions ignore it. 1.2 keeps a prompt's workspace and source page when an older backup does not carry them (PV-059). An older version importing in update mode clears the workspace of matching prompts (PV-062): update every device before importing. |
| New template syntax                                                                             | Old syntax parses exactly as before (unit-tested). Prompts that use new syntax show the raw tokens if inserted by a 1.1 device.                                                                                                                                                                            |

`SCHEMA_VERSION` is unchanged, so `runMigrations()` runs no new step.

## Rollback

Installing 1.1 over 1.2 (for example from a saved package) keeps the library. Workspace extras
stay in `pv:x:*` unused and come back when 1.2 is installed again. Prompts keep their workspace
id. New syntax in prompt bodies shows literally under 1.1.

## Verification

- `tests/migrations.test.ts` and `tests/v12-core.test.ts`: settings defaults, extras
  normalization, last-good recovery, quota fallback and return, managed `disableSync`.
- Real-Chrome audit: restart persistence, encrypted backup restored into a new profile with a
  field-by-field match.
- `tests/cross-version.test.ts`: the real 1.0.2 and 1.1.0 storage code writing to and reading
  from a library 1.2 created, against a simulated Chrome Sync (11 tests).
- Not tested: a real two-device setup on one Google account (no test account was available).
  Manual steps: MIGRATION_TEST_REPORT.md section 5.
