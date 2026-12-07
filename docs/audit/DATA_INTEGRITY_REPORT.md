# Data Integrity Report: Prompt Vault 1.2.0 (final stabilization)

Date: 2026-12-07. Build: working tree on `feat/world-class-v1.1` after commit `6d3ab8f`.
Environment: Google Chrome 158 (headless, `--headless=new`) on Linux 6.8, Node 24, vitest 4
with jsdom. "Real Chrome" below means the built extension loaded unpacked into a fresh
throwaway profile and driven through its own pages over the DevTools protocol.

This report covers what can lose, duplicate, corrupt or leak a user's prompts: backup and
restore, import (JSON, CSV, packs), bulk actions, Undo, and the device-only boundary. Cross-version
sync is in MIGRATION_TEST_REPORT.md.

## 0. Final quality gate additions (2026-12-07)

Three ways to lose data were found and closed in the last round. All three were reproduced by a
test before the fix; the evidence below is unit and integration tests with the fake
`chrome.storage` areas (`tests/helpers/fakeChrome.ts`), not real Chrome Sync.

| Risk                                                                                            | Before                                                                      | After                                                                                                                                 | Test                                                                       |
| ----------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| Two devices save on top of the same version; Chrome Sync keeps the other device's copy (PV-080) | This device's edits and new prompts disappeared with no trace               | Edits kept in Earlier versions on this device; new prompts kept as device-only; a notice with counts. Nothing is written back to sync | `tests/sync-clash.test.ts` (11)                                            |
| A restore fails half way (PV-079)                                                               | Prompts could reference workspaces, blocks or variables that were not saved | Workspace data first, then the library; a retry finishes cleanly                                                                      | `tests/cross-version.test.ts` "restoring a 1.2 backup that fails part way" |
| An Undo fails half way (PV-077)                                                                 | The Undo entry was gone and some fields stayed reverted                     | The entry goes back with Try again; every step is safe to run twice (already-reverted parts are skipped, not counted as conflicts)    | `tests/undo.test.ts` (4 new)                                               |

How the sync clash guard decides (`guardSyncClash` in `src/shared/storage.ts`):

1. It skips while this device is in the middle of its own write (`pv:writing`, under 60 s), so
   another page of the same device never mistakes the write for a clash.
2. It skips the copy this device already knows (write id and content hash in `pv:lkg:w`,
   `pv:lkg:h`), and a copy written on top of it (`baseHash` in the sync metadata equals this
   device's hash): the other device saw everything this one had.
3. It skips when this device changed nothing itself since it last read a newer library
   (`pv:lkg:d`, the ids each sync write changed, cleared when a newer library is read).
4. Otherwise it compares only those prompts with the incoming copy. A prompt counts as lost if it
   was edited here more recently and its title or body differs, or if it is missing from the
   incoming copy. Trashed and device-only prompts are ignored.
5. Lost edits go into Earlier versions (local history); missing prompts go into a local
   recovery list (`pv:sync-recovery`) and are added back as device-only, under the library
   lock, with a taken shortcut dropped and an unknown category reset.

What it never does: write to sync, overwrite a newer prompt, or keep a copy of something another
device changed or removed on purpose (for example a prompt it made device-only). The first
version of the guard did keep such a copy; three tests reproduced it and now pass.

Not verified: real Chrome Sync between two signed-in devices (no account available). Chrome does
not document how it resolves a conflict, so the simulation assumes the worst case, one device's
keys replacing the other's. HV-05 in `docs/HUMAN_VERIFICATION_CHECKLIST.md` gives the steps.

## 1. Results at a glance

| Area                                     | How verified                                                  | Result                                    |
| ---------------------------------------- | ------------------------------------------------------------- | ----------------------------------------- |
| Plain backup and restore                 | Real Chrome, fresh profile, semantic comparison               | Pass                                      |
| Encrypted backup and restore             | Real Chrome, second profile, semantic comparison              | Pass                                      |
| Wrong passphrase                         | Real Chrome                                                   | Pass: refused, nothing written            |
| Corrupted file, future schema, bad shape | Real Chrome                                                   | Pass: clear error, library unchanged      |
| Interrupted restore                      | Unit (`storage.test.ts`, chunk hash and last-known-good copy) | Pass                                      |
| CSV import and export                    | Real Chrome (10 checks) and unit                              | Pass                                      |
| Pack import                              | Real Chrome (3 checks) and unit                               | Pass after fixes PV-060, PV-061           |
| Bulk actions                             | Real Chrome (12 checks)                                       | Pass                                      |
| Undo                                     | Real Chrome (reload, concurrent edit) and unit                | Pass after fixes PV-056 to PV-058, PV-046 |
| Old backup into 1.2                      | Unit with real 1.2 code                                       | Pass after fix PV-059                     |
| Device-only boundary                     | Real Chrome raw storage scan and unit                         | Pass                                      |

Raw output: `node_modules/.cache/e2e-features.json` (56 / 56), unit run in TEST_REPORT.md.

## 2. Backup and recovery

Driven by `scripts/e2e-features.mjs`, sections 1 to 3.

- **Restore into a fresh profile.** A library with 7 prompts (Bangla, code, line breaks, fill-in
  fields, a device-only prompt), categories and every extras record (workspaces, blocks,
  variables, workflows, saved searches, site rules) is exported, then imported into a new
  profile. Every prompt, category and extras record arrives; the device-only prompt stays out of
  `chrome.storage.sync` (raw scan of the sync area); Bangla and code survive byte for byte.
- **Encrypted export.** The file is an AES-GCM envelope; a scan of the file finds none of the
  prompt titles or bodies. The wrong passphrase is refused and nothing is written. The right one
  restores into a second profile with semantic equality (prompts, categories, extras compared
  field by field, ignoring only timestamps the import sets).
- **Failure paths.** A file that is not JSON, a backup with `schemaVersion: 99`, and a backup
  whose first prompt has a numeric id each show a specific error, and the library is byte-for-byte
  unchanged afterwards.
- **Interrupted restore.** Not reproducible by killing Chrome mid-write in a script without
  flakiness, so it is covered at the storage layer: each write is chunked with a write id and a
  content hash, and a read that finds mixed or partial chunks falls back to the last-known-good
  copy (`tests/storage.test.ts`, `tests/chunking.test.ts`). Status: Fixed and verified at unit
  level; a real power-loss test was not run.

## 3. Import

### CSV (`e2e-features.mjs` section 6)

Cancel at the preview changes nothing. Multi-line cells, doubled quotes, Bangla, tags and
shortcuts import exactly. Unknown categories are created by name and an existing workspace name
is matched. A row that duplicates an existing prompt is skipped by default. A cell that looks
like a spreadsheet formula imports as plain text; export prefixes such cells with an apostrophe
and re-import removes exactly that apostrophe, so a round trip adds nothing and changes no text.
An empty file and a binary file are refused. 2,000 rows import completely (about 285 ms).

### Packs (section 7)

Only the chosen prompts import, with the blocks they use. Two defects were found and fixed here:

- **PV-060** A damaged pack (valid JSON, no prompts or blocks) was accepted as an empty pack and
  "imported" nothing without saying so. It is now refused with "This pack has no prompts or
  blocks that can be imported. The file may be damaged." Unit test fails before, passes after.
- **PV-061** The preview did not say when a chosen prompt used a block that was neither in the
  pack nor in the library. It now lists those blocks and says they will show as missing in the
  Health check.

### Older backups (PV-059, fixed)

A 1.0.2 or 1.1 backup has no `workspace` or `sourceUrl` field on its prompts. Importing one into
1.2 in update mode replaced each matching prompt wholesale, which silently cleared the
workspace and source page the user had set in 1.2. Import now keeps those two fields when the
file does not carry them. A 1.2 backup (which records workspaces) can still clear or change
them. Tests: `tests/cross-version.test.ts`, "importing an older backup into 1.2" (3 tests; the
first fails on the old code).

## 4. Bulk actions (section 5)

Selection is counted; pin changes only the selected prompts and reports the already pinned ones
as skipped; move to category, add tag, move to workspace and export each touch exactly the
selection; select all selects every visible prompt; delete asks first and moves to the Trash
(nothing is purged); Undo brings both back. A final integrity check compares the whole library
with the expected state: no prompt lost or duplicated across all bulk steps.

## 5. Undo

Undo was rebuilt in this round. Each entry is data (not a closure) kept in
`chrome.storage.session` (memory only, cleared when the browser closes, never synced) for 30
minutes, at most 20 entries. Every operation is compare-and-set: it reverts a prompt, block or
value only while that item is still exactly as the action left it.

Defects found and fixed (each with a failing test first, `tests/undo.test.ts`):

- **PV-056** Undoing an older action restored its whole snapshot, overwriting edits the user made
  afterwards. Now an item changed since the action is left alone and the toast says how many.
- **PV-057** Undoing a block rename restored the block but not the prompt bodies the rename had
  rewritten, so those prompts referenced a block that no longer existed. Undo now restores both,
  each compare-and-set.
- **PV-058** Undo on Quick Capture deleted the new prompt even if the user had edited it since.
  An edited prompt now goes to the Trash instead.
- **PV-046** (was Documented) The Undo stack was lost on reload. It now survives a reload for 30
  minutes.

Real Chrome (section 5): a bulk pin is undone after reloading the options page; a prompt edited
in a second tab between the action and the Undo keeps its new text and pin, and the toast reads
"Undone: ... One item you changed afterwards was left as it is."

Permanent deletion is never offered for Undo (no toast with Undo follows it). Its confirmations
say so: "Delete forever" reads "... will be permanently deleted. This can't be undone." and
"Empty the trash?" reads "N prompts will be permanently deleted."

## 6. Device-only boundary

Device-only prompts, device-only blocks and every variable value marked device-only are kept in
`chrome.storage.local` and never written to `chrome.storage.sync`. Verified by raw scans of the
sync area after restore (real Chrome), after Quick Capture with "Only this device" (real Chrome),
and with an old 1.0.2 or 1.1 device writing to the same sync data (unit, real old code).

Device-only is a sync boundary, not encryption. Data on the device is stored as Chrome stores
any extension data. Only an encrypted backup file is encrypted.

## 7. Residual risks

| Risk                                                                 | Status                                                        |
| -------------------------------------------------------------------- | ------------------------------------------------------------- |
| Power loss in the middle of a write                                  | Unit-verified fallback; not physically tested                 |
| Two real devices on one Chrome Sync account                          | Requires human verification (no second signed-in device here) |
| 1.0.2 or 1.1 importing a 1.2 backup in update mode clears workspaces | Unsupported by platform: old code cannot be changed (PV-062)  |
| Undo entries larger than the session quota stay in page memory only  | By design; lost on reload, said in code comments              |
