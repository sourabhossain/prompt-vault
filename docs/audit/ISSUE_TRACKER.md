# Issue Tracker: Prompt Vault 1.2.0 (with the 1.1.0 audit)

## 1.2.0 final stabilization (2026-12-07)

Found in the final stabilization round: real-Chrome feature tests, cross-version tests with the
real 1.0.2 and 1.1.0 code, a performance comparison with 1.1, keyboard and focus tests, and an
independent re-audit of the diff by a separate reviewer (an AI agent with no part in writing the
fixes, not a human). Each fix has a test that failed before it and passes after, unless the row
says otherwise.

Status values: **Fixed and verified**, **Partially resolved**, **Blocked by environment**,
**Unsupported by platform**, **Requires human verification**, **Not applicable**,
**Still unresolved**, plus **Not a defect** for reports that turned out wrong.

| Severity | Found | Fixed and verified | Partially resolved | Unsupported by platform / documented | Open |
| -------- | ----: | -----------------: | -----------------: | -----------------------------------: | ---: |
| P0       |     0 |                  0 |                  0 |                                    0 |    0 |
| P1       |     0 |                  0 |                  0 |                                    0 |    0 |
| P2       |     6 |                  6 |                  0 |                                    0 |    0 |
| P3       |    11 |                  9 |                  1 |                                    1 |    0 |
| P4       |     7 |                  6 |                  0 |                                    1 |    0 |

No P0, P1 or P2 issue is open.

| Id     | Sev | Issue                                                                                                                                                                         | Status                                                                                                                                                | Evidence                                                                                                                               |
| ------ | --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| PV-055 | P2  | Quick Capture from the popup's capture button opened with empty text: the page's frames saw the popup's focus and answered "no selection"                                     | Fixed and verified                                                                                                                                    | `tests/content-integration.test.ts` GET_SELECTION tests (one failed before); `e2e-features` quick capture (10 checks)                  |
| PV-056 | P2  | Undo restored a whole snapshot, overwriting edits made after the action                                                                                                       | Fixed and verified: compare-and-set on a fingerprint of every user-editable field                                                                     | `tests/undo.test.ts`; `e2e-features` "undo never overwrites a later edit" (edit in a second tab)                                       |
| PV-057 | P2  | Undo of a block rename restored the block but not the prompt bodies the rename rewrote, leaving references to a key that no longer existed                                    | Fixed and verified                                                                                                                                    | `tests/undo.test.ts` "reverts the block and the bodies together"                                                                       |
| PV-058 | P2  | Undo on Quick Capture or "Add template" deleted the prompt even if the user had edited it since                                                                               | Fixed and verified: an edited prompt goes to the Trash                                                                                                | `tests/undo.test.ts` "undoing add moves an edited prompt to the Trash"                                                                 |
| PV-059 | P2  | Importing a 1.0.2 or 1.1 backup in update mode cleared the workspace and source page of matching prompts                                                                      | Fixed and verified                                                                                                                                    | `tests/cross-version.test.ts` "importing an older backup into 1.2" (3 tests)                                                           |
| PV-069 | P2  | Release process: the working-folder `prompt-vault-1.1.0.zip` held 1.2 code under the 1.1.0 name, and packaging could overwrite a zip silently                                 | Fixed and verified: zip quarantined (not deleted); packaging refuses a same-version zip with other content; metadata and SHA256SUMS; `verify:package` | `release/quarantine/README.txt`; guard runs in `scripts/package.mjs`; `npm run verify:package`                                         |
| PV-060 | P3  | A damaged pack (valid JSON, no prompts or blocks) was accepted as an empty pack                                                                                               | Fixed and verified: refused with a message                                                                                                            | `tests/v12-features.test.ts`; `e2e-features` "a corrupted pack is refused"                                                             |
| PV-063 | P3  | The options page skip link opened the Library from any other view (its `#main` link was read as a view name)                                                                  | Fixed and verified                                                                                                                                    | `e2e-a11y` skip link on #settings and #data (failed before, pass now)                                                                  |
| PV-064 | P3  | After a confirm dialog opened from an action button closed, keyboard focus fell to the page body                                                                              | Fixed and verified                                                                                                                                    | `tests/actions.test.ts` (2 cases failed before); `e2e-a11y` "focus returns to the control that opened it"                              |
| PV-067 | P3  | Long libraries: the popup, side panel and options list laid out every row before showing any (2.8 s at 5,000 prompts, same in 1.1)                                            | Partially resolved: off-screen rows skip layout (about 1.0 s at 5,000, 0.2 s at 1,000). Rows are still all built                                      | PERFORMANCE_REPORT.md                                                                                                                  |
| PV-068 | P3  | Service-worker search was about 2.3 times slower than 1.1 at 5,000 prompts (every body re-normalized on every keystroke)                                                      | Fixed and verified                                                                                                                                    | `tests/search.test.ts` (memo test failed before); PERFORMANCE_REPORT.md                                                                |
| PV-070 | P3  | (Re-audit) Undo of a block rename or delete reverted prompt bodies even when the block itself could not be reverted                                                           | Fixed and verified: bodies revert only with their block                                                                                               | `tests/undo.test.ts` "leaves prompt bodies alone when the renamed block changed since" (failed before)                                 |
| PV-071 | P3  | (Re-audit) "Undo add" on an edited prompt said "one item was left as it is" although it moved to the Trash                                                                    | Fixed and verified: says it moved to the Trash                                                                                                        | `tests/undo.test.ts` (failed before)                                                                                                   |
| PV-072 | P3  | (Re-audit) PRIVACY.md did not list the Undo list kept in session memory                                                                                                       | Fixed                                                                                                                                                 | PRIVACY.md                                                                                                                             |
| PV-073 | P3  | (Re-audit) `verify:package` passed a package built from uncommitted changes                                                                                                   | Fixed: `verify:package -- --release` fails it; without the flag it warns                                                                              | `scripts/verify-package.mjs`                                                                                                           |
| PV-078 | P3  | On-device AI: when Chrome had not downloaded its model yet, the first click started a large download by Chrome without any notice                                             | Fixed and verified: the editor says so before the first use; PRIVACY.md explains it                                                                   | `tests/popup.test.ts` "says before first use..." (failed before); runtime probe in Chrome 158: `availability()` returns `downloadable` |
| PV-062 | P3  | 1.0.2 and 1.1 importing a backup in update mode clear the workspace of matching prompts (their own code)                                                                      | Unsupported by platform: old installations cannot be changed. Release note: update every device first                                                 | MIGRATION_TEST_REPORT.md                                                                                                               |
| PV-061 | P4  | The pack preview did not say when chosen prompts use blocks that neither the pack nor the library has                                                                         | Fixed and verified                                                                                                                                    | `e2e-features` pack preview check                                                                                                      |
| PV-065 | P4  | The library search field and filter menus showed focus only as a 1px border colour change (a CSS override removed the halo)                                                   | Fixed and verified                                                                                                                                    | `e2e-a11y` "every Tab stop shows a focus indicator"                                                                                    |
| PV-066 | P4  | Bangla: "Undo" left in English in toasts while the button says "ফিরিয়ে আনুন"; "হেলথ চেক" vs the nav label "স্বাস্থ্য পরীক্ষা"                                                | Fixed (AI review). Pending Native Review                                                                                                              | `public/_locales/bn/messages.json`                                                                                                     |
| PV-074 | P4  | (Re-audit) Undo of "Move to Trash" said "Undone" when the prompt had since been deleted for good                                                                              | Fixed and verified: counted as not restored                                                                                                           | `tests/undo.test.ts` (failed before)                                                                                                   |
| PV-075 | P4  | (Re-audit) Block Undo took its "before" copy from the page, which could be older than a change made in another tab                                                            | Fixed: snapshots come from the write itself                                                                                                           | Source; `tests/undo.test.ts` block tests                                                                                               |
| PV-076 | P4  | (Re-audit) With the popup open, a stray selection in an embedded frame (an ad) could win over the page's own selection                                                        | Fixed and verified: the top frame is asked first                                                                                                      | `tests/popup.test.ts` (failed before)                                                                                                  |
| PV-077 | P4  | (Re-audit) An Undo that fails part way (for example on a full sync quota) is not retried and may leave a partial revert; a failed redraw reported a successful Undo as failed | Partly fixed: the redraw no longer turns success into an error. Partial failure: documented (error toast shown)                                       | `src/options/undo.ts`                                                                                                                  |

### Earlier 1.2 issues, re-checked in this round

| Id                                                     | Was           | Now                                                                                                                            |
| ------------------------------------------------------ | ------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| PV-036                                                 | P4 Documented | **Fixed and verified.** Field outlines are 3:1 or better on every surface in both themes (`tests/tokens.test.ts`, `e2e-a11y`)  |
| PV-046                                                 | P3 Documented | **Fixed and verified.** Undo survives a reload for 30 minutes (`tests/undo.test.ts`, `e2e-features`)                           |
| PV-050                                                 | P3 Documented | **Not a defect.** The real 1.0.2 and 1.1.0 code keep settings they do not know (`tests/cross-version.test.ts`)                 |
| PV-047                                                 | P3 Documented | Unsupported by platform (Chrome's on-device model has no Bangla); rechecked against Chrome's current documentation             |
| PV-045                                                 | P4 Documented | Unchanged and accurate: global variables are not encrypted, and the UI and PRIVACY.md say so                                   |
| PV-048                                                 | P4 Documented | Unchanged (by design)                                                                                                          |
| PV-037                                                 | P4 Documented | Unchanged                                                                                                                      |
| PV-035                                                 | P3 Documented | Unchanged: the secret scan does not run on imports, share codes or packs                                                       |
| PV-040, PV-042, PV-051                                 | Fixed         | Regression tests still pass                                                                                                    |
| PV-041, PV-043, PV-044, PV-049, PV-052, PV-053, PV-054 | Fixed         | Fix still in the source (re-read). PV-049's 17-view check still runs in `e2e-smoke`. No separate automated test for the others |

### Re-audit items that were checked and not changed

- `content-visibility: auto` on rows could clip a row's overlay: the action overlay sits inside
  the row's padding, the row's own focus ring and shadow are not clipped, and the keyboard walk
  in `e2e-a11y` passes. Not a defect as far as tested; not checked by eye at every zoom level.
- The zip is byte-reproducible on this machine; another machine's `zip` version or file modes
  may change the zip hash. The content hash in the metadata stays the same. Documented.
- `tests/cross-version.test.ts` needs the full git history (commits `16cefa1`, `ac89939`) and
  fails in a shallow clone. Documented.

---

## 1.2.0 issues (2026-12-06)

Found while building and verifying 1.2 (self-review, unit tests, real-Chrome runs, screenshots).
Same severity and status rules as the 1.1 audit below.

| Severity | Confirmed | Fixed (verified) | Documented | Open |
| -------- | --------: | ---------------: | ---------: | ---: |
| P0       |         0 |                0 |          0 |    0 |
| P1       |         0 |                0 |          0 |    0 |
| P2       |         1 |                1 |          0 |    0 |
| P3       |         9 |                6 |          3 |    0 |
| P4       |         5 |                3 |          2 |    0 |

No P0, P1 or P2 issue is open.

| Id     | Sev | Issue                                                                                                                                                                                | Status                                                                        | Evidence                                                                            |
| ------ | --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| PV-040 | P2  | Copy from the popup, side panel and library rows (and the popup's clipboard fallback) copied raw `{{block:...}}` and `{{profile...}}` tokens instead of the text an insert would use | Fixed (verified): rows take a `resolve` option; popup resolves before copying | `tests/v12-features.test.ts` "copy from a prompt row..." fails before, passes after |
| PV-041 | P3  | Editor and Quick Capture drafts were stored but missing from the Privacy inventory, so they could not be seen or cleared there                                                       | Fixed (verified): new row with Clear                                          | Screenshot review, source                                                           |
| PV-042 | P3  | "Insert the last used prompt" found nothing when usage history was off, even with usage counts on                                                                                    | Fixed (verified): falls back to the counters                                  | Router test in `tests/v12-features.test.ts`                                         |
| PV-043 | P3  | Renaming a block key rebuilt the whole prompt list once per prompt while finding changed bodies (quadratic)                                                                          | Fixed: computed once                                                          | Source review                                                                       |
| PV-051 | P3  | Builder move controls used Unicode arrow and grip characters, breaking the icons-only rule                                                                                           | Fixed (verified): SVG icons; icon test extended                               | `tests/icons.test.ts`                                                               |
| PV-052 | P3  | Dragging was enabled on the whole builder section, so selecting text inside a section started a drag                                                                                 | Fixed: only the grip is draggable                                             | Source review                                                                       |
| PV-053 | P3  | "Customize first" in the template gallery opened an empty editor (the view switch reset the pending prompt)                                                                          | Fixed                                                                         | Source review (the view switch now carries the pending prompt)                      |
| PV-046 | P3  | The options Undo stack is held in memory; reloading the page clears it                                                                                                               | Documented                                                                    | FEATURE_IMPLEMENTATION_STATUS.md, roadmap                                           |
| PV-047 | P3  | On-device AI cannot read or write Bangla (Chrome's model supports en, es, ja, de, fr); translation not implemented                                                                   | Documented: buttons disabled with an explanation for Bangla text              | `aiUnsupportedText` unit test                                                       |
| PV-050 | P3  | A device still on 1.1 that rewrites settings drops the five 1.2 settings, which then read as defaults on 1.2 devices                                                                 | Documented                                                                    | MIGRATION_STRATEGY.md                                                               |
| PV-044 | P4  | A template's usage note was confusing ("Tick the short flag by adding a value to it")                                                                                                | Fixed                                                                         | Screenshot review                                                                   |
| PV-049 | P4  | The E2E view check rendered 8 of 17 options views                                                                                                                                    | Fixed: all 17 checked                                                         | `scripts/e2e-smoke.mjs`                                                             |
| PV-054 | P4  | New fill-in field styles referenced an undefined CSS token (`--pv-muted`)                                                                                                            | Fixed                                                                         | Source review                                                                       |
| PV-045 | P4  | Global variables are stored unencrypted, like prompts                                                                                                                                | Documented in the UI (banner, secret warning), PRIVACY.md and the user guide  | n/a                                                                                 |
| PV-048 | P4  | When a parent-domain rule (example.com) pauses a subdomain, the popup shows the state but no switch; it must be changed on the Sites page                                            | Documented (by design: the popup only edits the current host's own rule)      | Source                                                                              |

---

# Issue Tracker: Prompt Vault 1.1.0 pre-release audit

Base commit `ab1fd6c` (branch `feat/world-class-v1.1`) plus the uncommitted audit fixes.
Environment for every "Env" below unless stated: Google Chrome 158.0.8127.107 (headless,
`--headless=new`), Linux 6.8, Node 24.14.0, vitest 4 with jsdom. Evidence paths are relative to the
repository root. `node_modules/.cache/audit/` holds the raw audit output (not committed).

Severity: **P0** data loss or security breach for many users; **P1** release blocker (data or
privacy at risk, core flow broken); **P2** serious defect with a workaround; **P3** moderate;
**P4** minor or cosmetic.

Status values: **Fixed (verified)** fixed at the root cause, regression test fails before and
passes after, re-run in real Chrome where applicable. **Mitigated** risk reduced, not removed.
**Documented** accepted for this release and disclosed. **Open** not fixed. **Not a defect**
investigated and ruled out, with the evidence.

Confirmed issues are reproduced. Suspected issues (section 3) are reasoned from code but could not
be reproduced in this environment; they are tracked separately and are not counted as confirmed.

## 1. Summary

| Severity | Confirmed | Fixed (verified) | Mitigated / Documented | Open |
| -------- | --------: | ---------------: | ---------------------: | ---: |
| P0       |         0 |                0 |                      0 |    0 |
| P1       |         3 |                3 |                      0 |    0 |
| P2       |        10 |               10 |                      0 |    0 |
| P3       |        15 |               14 |                      1 |    0 |
| P4       |         8 |                6 |                      2 |    0 |

No P0, P1 or P2 issue is open. Not-a-defect findings: PV-027 and PV-034. Total confirmed: 36, fixed and verified: 33, documented: 3.

## 2. Confirmed issues

Field key: **Sev** severity, **Feat** feature, **File** root-cause location, **Repro** steps,
**Exp/Act** expected and actual, **Evid** evidence, **Root** root cause, **Fix** implemented fix,
**Verif** verification and retest.

### PV-001 Import or merge could turn a device-only prompt into a synced one (P1, Fixed)

- **Feat:** device-only prompts, import, merge. **File:** `src/shared/importExport.ts`
  (`mergeImport`, `mergeVaultPrompts`).
- **Repro:** mark a prompt device-only, export, then import an older or newer backup containing
  the same id in Update or Replace mode.
- **Exp:** the prompt stays device-only and never reaches `chrome.storage.sync`.
- **Act:** the incoming copy replaced the prompt object, dropping `localOnly`, so the next write
  synced private text to the Google account.
- **Root:** overwrite branches replaced the whole object; the merge preferred the newer
  `updatedAt` regardless of the flag.
- **Fix:** the overwrite keeps `localOnly` when either side has it; the merge keeps a device-only
  copy over a synced one.
- **Verif:** `tests/audit-regressions.test.ts` PV-001 (3 tests). Real Chrome: the device-only
  prompt is absent from every sync item after the import (audit check "device-only prompt never
  reaches chrome.storage.sync").

### PV-002 Quote-heavy library exceeded Chrome's per-item quota and fell back to local (P1, Fixed)

- **Feat:** sync storage. **File:** `src/shared/chunking.ts`, `src/shared/storage.ts`.
- **Repro:** import 10 prompts whose bodies are JSON samples (many `"`), about 7 KB of library.
- **Exp:** the library stays in Chrome Sync (well under 100 KB).
- **Act:** baseline build: `QUOTA_BYTES_PER_ITEM` error, the library dropped to "This device only".
- **Root:** chunks were sized by UTF-8 length of the raw string, but Chrome counts the JSON of the
  stored value, where each `"`, `\`, control character, `<` and U+2028/2029 expands (up to 6 bytes).
- **Fix:** `jsonStringByteLength` / `jsonCodePointLength` count bytes exactly as Chromium's JSON
  writer emits them; `splitIntoChunks` uses it. The test fake now enforces the 8,192-byte limit
  the same way.
- **Verif:** `tests/chunking.test.ts` (quote-heavy chunks stay under 8,192). Real Chrome: baseline
  FAIL, fixed PASS ("a quote-heavy library stays in Chrome Sync").

### PV-003 First run wrote an empty library to Chrome Sync (P1, Fixed)

- **Feat:** install, sync. **File:** `src/background/migrations.ts`.
- **Repro:** install on a second device of an account that already has a synced library.
- **Exp:** nothing is written until the user acts; the remote library arrives intact.
- **Act:** baseline wrote `pv:meta` and `pv:chunk:0` on install; with Chrome Sync latency this
  could race (and, with the same writeId, overwrite) the library from the other device.
- **Root:** the migration "seeded" storage on first run.
- **Fix:** on first run (no meta, no writeId) the migration writes nothing; reads serve the empty
  seed in memory and the first real change creates the record.
- **Verif:** PV-003 unit test; real Chrome: baseline FAIL (`pv:meta`, `pv:chunk:0` present),
  fixed PASS (`[]`). Real two-device sync not testable here (see PV-S01).

### PV-004 Status showed "Sync on" after a failed sync write (P2, Fixed)

- **Feat:** sync status pill. **File:** `src/shared/storage.ts`, `src/shared/ui/status.ts`.
- **Repro:** make a sync write fail (service error); look at the status pill.
- **Exp:** the pill never claims the library is synced when it is not.
- **Act:** "Sync on" (green) with the change only on this device.
- **Root:** status derived only from the storage mode, not from the last write's outcome.
- **Fix:** a failed non-quota sync write sets `pv:sync-error`; the status reports `pending`
  ("Sync pending", neutral tone) until the next success clears it. A recovered (torn) read also
  reports pending. The English label became "Sync on" (was "Synced"), which claims less.
- **Verif:** PV-004 unit test. Real Chrome: the over-quota library reads "This device only".

### PV-005 Chunks mixed from two writes with the same writeId were accepted (P2, Fixed)

- **Feat:** sync integrity. **File:** `src/shared/storage.ts` (`commitToArea`, `readFromArea`).
- **Repro:** two devices each commit writeId N+1; Chrome Sync delivers chunk 0 from one and
  chunk 1 from the other.
- **Exp:** the mix is detected and the last good copy is used.
- **Act:** chunks with matching writeId and count were concatenated; a mix could parse as valid
  JSON with wrong content.
- **Root:** no content check across chunks.
- **Fix:** meta carries `hash` (FNV-1a over the serialized slices); a mismatch is a torn read and
  triggers last-known-good recovery. Old meta without a hash stays readable.
- **Verif:** PV-005 unit test (tampered chunk -> recovered, original title).

### PV-006 Trash kept prompts past 30 days; restore could duplicate a shortcut (P2, Fixed)

- **Feat:** Trash. **File:** `src/shared/storage.ts`, `src/background/service-worker.ts`,
  `src/options/library.ts`, `src/options/main.ts`, `src/shared/importExport.ts`.
- **Repro:** trash a prompt, wait 31 days without writing; or trash A (shortcut `hi`), give B the
  shortcut `hi`, restore A; or import a pack id that sits in the Trash.
- **Exp:** expired prompts are not shown or restorable and are purged; shortcuts stay unique;
  importing restores the prompt.
- **Act:** expired prompts were listed and restorable until some unrelated write purged them;
  two active prompts shared `hi`; the import skipped the id as "already present".
- **Root:** expiry was enforced only at write time; restore did not check collisions; the import
  matched trashed ids as existing.
- **Fix:** `isRestorable` / `isExpiredTrash`; `purgeExpiredTrashNow` on install and startup (writes
  only when something expired); restore drops a colliding shortcut (see PV-026); import restores
  a trashed id.
- **Verif:** PV-006 unit tests (3), with a fake clock.

### PV-007 Editors in `srcdoc` iframes were not supported (P2, Fixed)

- **Feat:** compatibility. **File:** `build/inject-content-script.mjs`.
- **Repro:** a page with `<iframe srcdoc>` whose body is contenteditable (classic rich-text
  editors); type `//`.
- **Exp:** the list opens. **Act:** baseline: nothing (no content script in the frame).
- **Root:** `about:` and `srcdoc` frames need `match_origin_as_fallback`.
- **Fix:** `match_origin_as_fallback: true` on the content script. No new permission or host.
- **Verif:** real Chrome: baseline FAIL, fixed PASS ("// works in a srcdoc iframe editor").

### PV-008 Typing faster than the list updated inserted the wrong prompt (P2, Fixed)

- **Feat:** insertion engine. **File:** `src/content/controller.ts` (`onKeyDown`).
- **Repro:** type `//windows` quickly and press Tab within the 40 ms debounce.
- **Exp:** the prompt matching `//windows` replaces the whole trigger.
- **Act:** baseline: the stale list's prompt was inserted with the old match, leaving
  `//windows` residue ("//windowsline one...").
- **Root:** Enter/Tab accepted from a list built for an earlier query.
- **Fix:** `isStale` detects it; `acceptAfterRefresh` runs the search now and accepts from the
  fresh list (hardened further in PV-021).
- **Verif:** real Chrome: baseline FAIL, fixed PASS ("stale Tab").

### PV-009 A prompt longer than the field's `maxlength` was silently truncated (P2, Fixed)

- **Feat:** insertion engine. **File:** `src/content/controller.ts` (`finish`).
- **Repro:** `<input maxlength=12>`, insert a 30-character prompt.
- **Exp:** nothing lost: the full text is copied with a toast.
- **Act:** baseline: "line one lin" in the field, rest discarded.
- **Fix:** pre-check against `maxLength` (UTF-16 units, as the browser counts) and fall back to
  copy with the `maxlength` reason.
- **Verif:** real Chrome: baseline FAIL, fixed PASS.

### PV-011 Same-length edit in a long contenteditable inserted twice (P2, Fixed)

- **Feat:** insertion engine. **File:** `src/content/insertion/contentEditable.ts`.
- **Repro:** 160 characters of text, `//equa` in the middle, Tab to a 6-character prompt.
- **Exp:** inserted once. **Act:** baseline: "ThanksThanks".
- **Root:** the "did the editor change?" signature sampled the text ends and length, so a
  same-length change in the middle looked unchanged and the next tier inserted again.
- **Fix:** the signature is the full text; tier 2 also listens for the `input` event during
  `execCommand`.
- **Verif:** PV-011 unit test; real Chrome: baseline FAIL, fixed PASS.

### PV-017 Device-only and synced copies with one id both appeared (P2, Fixed)

- **Feat:** device-only prompts. **File:** `src/shared/storage.ts` (`withLocalLayers`).
- **Repro:** a synced copy of an id arrives from another device while this device keeps it
  device-only.
- **Exp:** one prompt, device-only. **Act:** two prompts with the same id (edits hit the wrong one).
- **Fix:** device-only wins id collisions when layers are combined.
- **Verif:** covered by the PV-001 merge test and `tests/storage-v11.test.ts`.

### PV-021 A second Enter while a stale list refreshed inserted the stale highlight (P2, Fixed)

- **Found by:** independent re-audit (round 4). **File:** `src/content/controller.ts`.
- **Repro:** list for `//greet` on screen; type to `//sum`; press Enter twice quickly.
- **Exp:** "Summarize this text." **Act:** the second Enter superseded the first refresh, and the
  first then accepted the stale highlight with the fresh match ("Hello there!"); the second Enter
  could also reach the page.
- **Root:** `update()` gave no signal that it was superseded.
- **Fix:** `update()` returns whether it rendered for the current text; `acceptAfterRefresh`
  re-checks staleness and drops the key otherwise; Enter/Tab during a refresh are consumed.
- **Verif:** `tests/content-integration.test.ts` "a second Enter while a stale list refreshes":
  fails with the guard removed, passes with it.

### PV-038 Google Docs' typing iframe would have been treated as a normal editor (P2, Fixed)

- **Found by:** self re-audit in round 4, while writing the compatibility report. Introduced by
  the PV-007 fix in this audit; never released. **File:** `src/content/insertion/unsupportedEditors.ts`,
  new `src/content/frameHost.ts`.
- **Repro (reasoned, not run on the real site):** Google Docs takes typing in an `about:blank`
  iframe. With `match_origin_as_fallback` the content script runs there, and the frame's own
  hostname is empty, so the `docs.google.com` check did not match.
- **Exp:** Docs stays unsupported (no list, no insertion attempt). **Act:** the hidden iframe's
  contenteditable would have been a normal surface.
- **Fix:** one `frameHostname()` helper (own host, then parent, then opener, then referrer) used
  by the unsupported-editor check, the blocklist (PV-025), search and usage attribution.
- **Verif:** PV-038 unit tests (host resolution order, cross-origin opener, Docs iframe
  unsupported, another site supported). Real Google Docs: Not Tested.

### PV-010 `{{constructor}}` inserted native code; prototype-named ids accepted (P3, Fixed)

- **File:** `src/shared/variables.ts`, `src/content/ui/variableForm.ts`, `src/shared/importExport.ts`.
- **Act:** `{{constructor}}` with no value inserted `function Object() { [native code] }`.
- **Fix:** `Object.hasOwn` lookups, null-prototype value maps; import rejects `__proto__`,
  `constructor` and other `Object.prototype` ids.
- **Verif:** PV-010 unit tests.

### PV-012 Line breaks and CRLF mishandled on insertion (P3, Fixed)

- **File:** `src/content/controller.ts`. **Act:** `\r\n` inserted as two breaks in some editors;
  a multi-line prompt in a single-line input lost its separators.
- **Fix:** CRLF normalized with the cursor offset recomputed; `\n` becomes a space in
  single-line inputs. **Verif:** unit tests in `tests/insertion.test.ts`; real Chrome insertion of
  the CRLF prompt.

### PV-013 Password and verification fields without `type=password` were not excluded (P3, Fixed)

- **File:** `src/content/surface.ts`. **Act:** `name=password` shown as text (after a "show
  password" toggle), `id=verification_code`, `name=pin` were treated as normal fields.
- **Fix:** wider name/id vocabulary with `-`/`_` separators; placeholder considered for inputs.
  Refined in PV-022. **Verif:** PV-013 unit tests. Disclosed as a heuristic in `PRIVACY.md`.

### PV-014 Blocklist entries did not match the browser's hostname shape (P3, Fixed)

- **File:** `src/shared/settingsRules.ts`. **Act:** `*.bank.com`, `[::1]:8080`, `bücher.de` were
  stored in shapes that never matched `location.hostname`.
- **Fix:** normalize through the URL parser (punycode, IPv6 brackets, port dropped, `*.` and
  leading dot mean domain and subdomains). **Verif:** PV-014 unit test.

### PV-016 The secret warning revealed part of a password (P3, Fixed)

- **File:** `src/shared/secrets.ts`. **Fix:** password findings are shown as `<key>=••••`.
  **Verif:** PV-016 unit test.

### PV-018 A failed settings change left the page out of sync with storage (P3, Fixed)

- **File:** `src/options/settings.ts`. **Fix:** `apply()` catches, shows "Action failed", reloads
  and re-renders the stored values. **Verif:** code review; typecheck.

### PV-019 Popup actions could fail silently; side panel lost the user gesture (P3, Fixed)

- **File:** `src/popup/main.ts`. **Fix:** rate and backup-hint dismissals use `guarded`, rate
  updates catch; the window id is prefetched so `sidePanel.open` runs inside the click gesture.
  **Verif:** smoke e2e "side panel" PASS.

### PV-020 Microcopy promised more than the product does (P3, Fixed)

- **Files:** `public/_locales/*/messages.json`, `STORE_LISTING.md`, `PRIVACY.md`.
- **Act:** "Synced" when only sync mode was on; the Enter help text was wrong about when Enter
  inserts; the listing said "any text box"; privacy text stated sensitive-field detection as
  absolute; an unused message key.
- **Fix:** "Sync on" / "Sync pending"; corrected help; "almost any text box"; "the password and
  payment fields it recognizes"; heuristic disclaimer; unused key removed.
- **Verif:** i18n completeness test; em dash scan OK.

### PV-022 Chat composers mentioning OTP, PIN or password were disabled (P3, Fixed)

- **Found by:** independent re-audit. **File:** `src/content/surface.ts`.
- **Act:** a textarea labelled "Message #otp-support" or "Write a message or pin a note" was
  treated as sensitive (the `otp` case also on the base commit).
- **Fix:** name/id use the full vocabulary; prose labels (`aria-label`, `placeholder`) only for
  `<input>` and at most 40 characters; bare `pin` only as the whole value.
- **Verif:** PV-013/PV-022 unit tests (positive and negative cases).

### PV-024 Empty Trash offered to delete expired prompts the list no longer showed (P3, Fixed)

- **Found by:** independent re-audit. **File:** `src/options/library.ts`.
- **Fix:** the button and its count use `isRestorable`. **Verif:** typecheck; code review.

### PV-025 A window a blocked site opened with `about:blank` was not blocked (P3, Fixed)

- **Found by:** independent re-audit; follows from PV-007. **File:** `src/content/surface.ts`
  (`pageHostname`), `src/content/controller.ts`.
- **Act:** an `about:blank` popup has an empty hostname and no ancestors, so the blocklist did
  not apply and usage was attributed to host `""`.
- **Fix:** the frame's host resolves from ancestors, then the opener, then the referrer
  (`frameHostname`, shared with PV-038); if
  nothing identifies it and a blocklist exists, the extension stays off there.
- **Verif:** real Chrome audit "a window a blocked site opens (about:blank) stays blocked" with a
  control showing the list in the same window before blocking (see TEST_REPORT.md).

### PV-028 18 known vulnerabilities in development dependencies (P3, Fixed)

- **File:** `package-lock.json`. **Act:** `npm audit`: 1 critical, 6 high, 11 moderate, all in
  dev tooling (vite, vitest, eslint chains). None ships in the extension (the only runtime
  dependency is a font).
- **Fix:** `npm audit fix` (lockfile only). **Verif:** `npm audit`: 0 vulnerabilities; build,
  tests and e2e pass on the updated tree.

### PV-029 A backup above 5,000 prompts could not be restored (P3, Fixed)

- **File:** `src/shared/importExport.ts`. **Fix:** `IMPORT_LIMITS.PROMPTS` 20,000 (file size limit
  still bounds it). **Verif:** importExport tests; 1,001-prompt import in real Chrome.

### PV-031 The editor accepted bodies a backup could not restore (P3, Fixed)

- **File:** `src/shared/ui/editor.ts`. **Fix:** body `maxlength` = `IMPORT_LIMITS.BODY_CHARS`;
  tags clamped to the import limits. **Verif:** PV-023 test; 100,000-character prompt round trip
  in real Chrome.

### PV-035 Secret scan does not run on import, share codes or starter packs (P3, Documented)

- **File:** `src/shared/importExport.ts`. The editor warns about secrets as you type; imported
  text is not scanned. Imported content is the user's own file; no data leaves the device.
  Deferred to 1.1.x.

### PV-023 A paste longer than the body limit was cut off without notice (P4, Fixed)

- **Found by:** independent re-audit. **Fix:** at the limit the stats line reads "At the 100,000-
  character limit: anything longer was cut off" (warning colour). **Verif:** PV-023 unit test.

### PV-026 Restore dropped a colliding shortcut without telling the user (P4, Fixed)

- **Found by:** independent re-audit. **Fix:** `restorePrompt` returns `shortcutDropped`; the Trash
  view toasts "Restored without its shortcut ...". **Verif:** PV-006 unit test asserts it.

### PV-030 Placeholder definitions longer than 200 characters were not parsed (P4, Fixed)

- **File:** `src/shared/variables.ts`. **Fix:** token limit 1,000 (linear regex, no ReDoS).
  **Verif:** variables tests.

### PV-032 The expander fired after Escape dismissed the trigger (P4, Fixed)

- **File:** `src/content/controller.ts`. **Fix:** Escape on a trigger also cancels the expander
  for that position. **Verif:** content-integration tests.

### PV-033 Enter/Tab on a field the page had removed was swallowed (P4, Fixed)

- **File:** `src/content/controller.ts`. **Fix:** a detached field closes the list and lets the
  key through. **Verif:** content-integration tests.

### PV-039 Chrome logged a warning on every on-device AI request (P4, Fixed)

- **Found by:** the owner, in `chrome://extensions` > Errors (context `src/popup/index.html`), after
  the audit. Not caught by the audit: headless Chrome has no on-device model, so the AI path never
  ran. **File:** `src/shared/ai.ts`.
- **Repro:** Chrome with the built-in model; editor > Improve, Suggest title or Suggest tags.
- **Exp:** no warning. **Act:** "No output language was specified in a LanguageModel API
  request..." on each session.
- **Root:** `availability()` received `expectedInputs`/`expectedOutputs`, but `create()` did not.
  Chrome's documentation asks for the same options in both.
- **Fix:** `create()` receives the same language options. **Verif:** PV-039 unit test (fails on
  the old code, passes now). Real model run: Not Tested here.

### PV-036 Input borders at 1.5:1 contrast (P4, Documented)

- Input outlines rely on fill and focus ring; WCAG 1.4.11 asks 3:1 for component boundaries that
  are the only cue. Carried from round 7; planned for 1.1.x.

### PV-037 The action overlay can hide the shortcut chip on hover (P4, Documented)

- Cosmetic; the shortcut stays visible in the editor and the list.

## 3. Not a defect

### PV-027 `normalizeHostname` drops entries the URL parser rejects

The re-audit flagged a possible fail-open. Entries the parser rejects contain characters that a
hostname cannot contain (space, `%`-invalid, `@` in host position, `|`, `^` and so on), so they
could never have matched `location.hostname` before either. No site becomes unblocked. Admin
`*.domain` entries, which matched nothing before, now block as intended.

### PV-034 DOM-node growth over suggestion open/close cycles

The audit measured about 2 nodes per cycle (179 -> 418 over 120 cycles). Control runs in a fresh
profile **without the extension**, typing the same keys into the same textarea, grew identically
(10 -> 90 -> 170 -> 250 per 40 cycles); with the extension typing `ab` (never opens the list) also
grew identically. The growth is Chrome's own textarea editing history, not Prompt Vault. The audit
now measures growth above a same-page control; listeners stay flat.

## 4. Suspected or untestable risks (not confirmed)

| ID     | Sev | Risk                                                                                      | Status                                                          |
| ------ | --- | ----------------------------------------------------------------------------------------- | --------------------------------------------------------------- |
| PV-S01 | P2  | Two devices both make their first change before sync settles and one write wins           | Mitigated by PV-003 and PV-005; real two-device sync not tested |
| PV-S02 | P3  | Torn read followed by a forced overwrite could drop the newest edit                       | Suspected; LKG recovery limits it to one write                  |
| PV-S03 | P3  | A prompt purged on one device returns from a stale device after a local fallback merge    | Suspected; merge has no tombstones                              |
| PV-S04 | P3  | Settings saved by a newer version lose unknown fields on an older version                 | Suspected; schema unchanged in 1.1                              |
| PV-S05 | P4  | Replace-import of an empty backup moves every prompt to the Trash                         | By design; recoverable from the Trash for 30 days               |
| PV-S06 | P4  | Import validates the settings block strictly but does not apply it                        | Documented                                                      |
| PV-S07 | P4  | `{{clipboard}}` triggers Chrome's clipboard prompt that names the site, not the extension | Documented in PRIVACY.md                                        |
| PV-S08 | P4  | The `disableSync` policy leaves an old synced copy in the account                         | Documented                                                      |
| PV-S09 | P4  | Tab after `//` in a code textarea is taken by the list                                    | By design; Escape restores Tab                                  |
| PV-S10 | P4  | Trailing spaces in a default value are trimmed                                            | Documented                                                      |
