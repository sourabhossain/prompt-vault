# Migration Strategy: 1.1 to 1.2

## Principle

1.2 is additive. No stored record is rewritten on update, so updating cannot lose data and a
device that stays on 1.1 keeps working next to one on 1.2.

| Change                                                                                          | How it is handled                                                                                                                                                                  |
| ----------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| New prompt fields `workspace`, `sourceUrl`                                                      | Optional. 1.1 reads prompts with `{ ...p }`, so it keeps fields it does not know when it rewrites the library.                                                                     |
| New settings (`contextRanking`, `historyEnabled`, `historyDays`, `statsEnabled`, `defaultSort`) | Defaults applied on read when absent. A 1.1 device that rewrites settings may drop them; a 1.2 device then reads the defaults again. No data is lost, only a preference may reset. |
| Extras record (blocks, profiles, workspaces, workflows, saved searches, site rules)             | New keyspace `pv:x:*`. Absent means empty. 1.1 never touches it.                                                                                                                   |
| Editor draft moved from session to local storage                                                | A draft that existed in session storage at the moment of updating is not carried over (session storage is cleared on browser restart anyway).                                      |
| Backups                                                                                         | A 1.2 backup adds a top-level `extras` key. 1.1 ignores it and restores the prompts. 1.2 restores a 1.1 backup as before.                                                          |
| New template syntax                                                                             | Old syntax parses exactly as before (unit-tested). Prompts that use new syntax show the raw tokens if inserted by a 1.1 device.                                                    |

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
- Not tested: a real two-device setup with one device on 1.1 and one on 1.2.
