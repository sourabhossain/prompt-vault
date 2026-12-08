# Migration and Cross-Version Test Report: Prompt Vault 1.2.0

Date: 2026-12-07. Versions involved:

| Version | Source                       | Status                                         |
| ------- | ---------------------------- | ---------------------------------------------- |
| 1.0.2   | commit `16cefa1`             | Last version published on the Chrome Web Store |
| 1.1.0   | commit `ac89939`             | Built and audited, never published             |
| 1.2.0   | working tree after `6d3ab8f` | This release                                   |

Users who update from the store go from 1.0.2 to 1.2.0. A user with several computers on one
Chrome Sync account can run 1.0.2 on one and 1.2.0 on another for a while, so both directions
matter.

## 1. What was tested, and how

**Simulated cross-version sync (unit, real old code).** `tests/cross-version.test.ts` extracts
the real storage code of 1.0.2 and 1.1.0 from git (`git archive` of each commit into
`node_modules/.cache/pv-src-<commit>`, helper `tests/helpers/oldSource.mjs`) and runs it against
the same fake `chrome.storage.sync` as the 1.2 code. Device A runs 1.2; device B runs the old
version with its own `chrome.storage.local`. This is the old code itself, not a reimplementation,
but the sync service is simulated: no data went through Google's servers.

**Real Chrome Sync between two signed-in devices: Not Verified.** No test Google account or
second device was available. Requires human verification (steps in section 5).

## 2. Results

| Scenario (each for 1.0.2 and 1.1.0)                                                          | Result                                                                                                       |
| -------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| Old device edits a prompt, renames a category, changes a setting in a library 1.2 created    | Pass: workspace, source URL, tags, shortcut, trashed state, the 1.2 settings and every extras record survive |
| Old device writes; are device-only prompts, blocks or variable values ever copied into sync? | Pass: never                                                                                                  |
| Old device purges a prompt that a 1.2 workflow step uses                                     | Pass: the step and its `promptId` stay; 1.2 flags the step as missing                                        |
| 1.2 reads a library only the old version wrote                                               | Pass: every prompt, category and setting read; defaults applied for new settings                             |
| Old device reads a library 1.2 wrote                                                         | Pass                                                                                                         |
| 1.2 imports an old backup in update mode                                                     | Pass after fix PV-059 (workspace and source URL kept)                                                        |
| 1.2 imports a 1.2 backup that clears or changes a workspace                                  | Pass: applied                                                                                                |
| Old device imports a backup into a library 1.2 created (update mode)                         | 1.0.2: Pass, workspace kept. 1.1.0: workspace dropped (never published; PV-062 Not applicable)               |
| 1.2 restore interrupted after the first write, then retried                                  | Pass after fix PV-079                                                                                        |

14 tests, all passing (11 before the final quality gate). The schema migration tests from earlier rounds (`tests/migrations.test.ts`,
`tests/storage-v11.test.ts`) also pass.

## 3. Corrections to the previous report

- **PV-050 is not a defect.** The 1.2 report said a 1.1 device rewriting settings would drop the
  five 1.2 settings. Running the real 1.0.2 and 1.1.0 code shows both normalize settings and
  prompts with object spread, so they keep fields they do not know. The new settings survive.
  Reclassified as Not a defect; MIGRATION_STRATEGY.md corrected.
- **PV-062 corrected in the final quality gate: Not applicable.** The earlier text said 1.0.2
  and 1.1.0 both lose the workspace when they import a backup in update mode. Running each
  version's own code on a library that 1.2 created showed otherwise. 1.0.2 skips prompts that
  already exist (`imported 0, skipped 2`) and the workspace stays. Only 1.1.0 replaces the
  matching prompts and drops the field, and 1.1.0 was never published, so no installed
  version is affected. Test: `tests/cross-version.test.ts` "an older device importing a backup
  into a library that 1.2 created" (two tests, one per version). The advice to update every
  device first stays in the release notes, because it costs nothing.
- **New, PV-079: restore order.** A 1.2 restore that failed after writing the library but before
  writing workspaces, blocks and variables could leave dangling references. The restore now
  writes that data first (`applyBackup` in `src/options/data.ts`). Test: "restoring a 1.2
  backup that fails part way" (failed before).
- **New, PV-080: two devices saving at once.** See DATA_INTEGRITY_REPORT.md section 0. This
  applies to two 1.2 devices. A 1.0.2 device has no guard, so its own edits can still be lost
  in a clash, as they could before 1.2.

## 4. Storage schema

The 1.2 additions are additive: new optional prompt fields (`workspace`, `sourceUrl`), new
settings with defaults, and a second chunked record (`pv:x:*`) for workspaces, blocks, variables,
workflows, saved searches and site rules. The prompt record keeps `schemaVersion: 1`, so 1.0.2
and 1.1 keep reading it. Device-local state (`pv:local`, `pv:x:local`, usage statistics, Quick
Capture's pending text, workflow progress, the editor draft) lives in `chrome.storage.local`;
the Undo list lives in `chrome.storage.session`.

## 5. Manual check before release (requires a person)

1. Two Chrome profiles signed into the same test Google account with sync on.
2. Profile A: install 1.0.2 from the store, create three prompts.
3. Profile B: load the 1.2.0 zip unpacked. Confirm the three prompts arrive.
4. B: put one prompt in a workspace, mark one device-only, add a block.
5. A: edit the workspace prompt's text and change a setting.
6. B: the edited text arrives, the workspace is still set, the device-only prompt never appears
   on A, and the block still exists.
7. Update A to 1.2.0; confirm nothing changes on either side.
