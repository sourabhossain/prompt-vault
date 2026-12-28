# Release Readiness: Prompt Vault 1.3.0 (with the 1.2.1, 1.2.0 and 1.1.0 assessments)

## 1.3.0 release candidate (2026-12-24; UI polish and final package 2026-12-27)

**Verdict: CODE CHANGED AFTER THE FINAL PACKAGE; REPACKAGE AFTER COMMIT; HUMAN CHECKS PENDING.
Not approved for upload.** The package below (`868540bc...`, from `1075d62`) no longer matches
the source: a second polish pass changed the options page after it was built (see "Second
polish pass" below). It needs a new package and strict verification from the commit that
contains those changes.
1.3.0 follows 1.2.1 with the changes listed under 1.3.0 in
`CHANGELOG.md`: fill-in fields for workflow steps and for Copy in the popup and side panel, a
wider secret warning, the Library filter panel, one Health and insights page, readable exports,
Bangla digits, the updated "On AI chat sites" list with a one-time upgrade of stored lists, and
the UI polish of 2026-12-27. The manifest is unchanged since 1.2.1: no permission, CSP or
network change.

**Final package:** `release/prompt-vault-1.3.0.zip`, 39 files, 499,742 bytes, SHA-256
`868540bc3721e480249c78b18421d718e6176ce3e2c70f7f07a30dff0453c3eb`, built on 2026-12-27 from
commit `1075d62` (clean tree). Evidence: `release/RELEASE_EVIDENCE-1.3.0.md`.

**Second polish pass (2026-12-27, uncommitted when written).** The Library reopens the prompt
last open in it (its id in `chrome.storage.session` only), the settings sidebar is tighter,
"More actions" has a chevron, and the workflow runner has a stepper, a "[Topic]" mark on a tint
band for an empty required field (Copy still refuses until it is filled) and a quieter caption.
Details in `CHANGELOG.md` 1.3.0 and `docs/audit/ISSUE_TRACKER.md`. No manifest, permission,
CSP, network or message-string change. The Chrome Web Store screenshots, promo tile and marquee
in `store-assets/` were regenerated from this build (the old ones, from the 1.2 interface, are
in `release/superseded/store-assets-2026-12-07/`). Checks on the working tree (headless Chrome,
throwaway profiles, local fixture pages only; none is a real-site test): format, lint,
typecheck and build exit 0; unit 808/808 (53 files); smoke 48/48, features 68/68, audit 30/30,
a11y 36/36 (automated axe only, not a full WCAG audit), site 62/62. The package, the update
test, the NetLog probe and strict release verification were not rerun: they need the new
commit.

**UI polish (2026-12-27).** A UI audit of every page (headless screenshots in English and
Bangla, light and dark, popup and side panel; an AI review, not a usability study or a native
Bangla review) found two bugs, PV-143 (Insights bars drawn 0 px wide) and PV-144 (Quick Capture
logo invisible), and 23 polish items. All are fixed in commit `1075d62` and listed under 1.3.0
in `CHANGELOG.md`. Measured after the fix in headless Chrome: Insights bar tracks 316 px with
fills of 316, 212 and 106 px; the Quick Capture mark is white on its green tile.

Checks on the final package (unzipped, headless Chrome 159, throwaway profiles, local fixture
pages only; none is a real-site test) and on the source at `1075d62`:

| Gate                                     | Status                                                                                                                                                                                                                            |
| ---------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Known release-blocking defects           | None. SEC-02 and SEC-03 (Low) still open, not blocking                                                                                                                                                                            |
| Strict `verify:package -- --release`     | Met: 18/18 at commit `1075d62`                                                                                                                                                                                                    |
| Format, lint, typecheck, build verifiers | Met at `1075d62`                                                                                                                                                                                                                  |
| Unit tests                               | Met: 799/799 (52 files), exit 0, at `1075d62`                                                                                                                                                                                     |
| E2E on the unzipped package              | Met: smoke 48/48, features 68/68, a11y 36/36 (automated axe only, light and dark; not a full WCAG audit), audit 30/30                                                                                                             |
| Update from 1.2.1 on the package         | Met: 14/14, each case from a fresh unzip of the released 1.2.1 zip                                                                                                                                                                |
| Network probe on the package (NetLog)    | Met: the same 15 hosts as a run without any extension (Chrome's own services), and nothing else; every outbound event carrying a synthetic canary went to the local fixture page, as in the baseline. Not every feature is driven |
| Reproducible zip                         | Met: zipping a copy of the same `dist/` in a scratch folder gave the same SHA-256                                                                                                                                                 |
| Landing site                             | `npm run test:site` 62/62 locally (the demo's Bangla category now reads "AI সহকারী"). Goes live only when the branch is merged into `main`                                                                                        |
| Dependencies                             | Runtime: 0 advisories. Build and test tools: 3 high, 3 moderate, none in the package (see ISSUE_TRACKER)                                                                                                                          |
| Human checks (HV-01 to HV-13)            | **Not verified**. HV-13 includes the update from 1.2.1 (steps 6 and 7)                                                                                                                                                            |
| Bangla                                   | **No native review**. The new text is AI-written; `docs/l10n/BANGLA_REVIEW.md` is current (888 strings)                                                                                                                           |

Owner steps, in order: run HV-13 on this zip, checking its SHA-256 first; upload that exact file
without rebuilding it; merge into `main` so the site and the privacy policy URL show 1.3.0.

The build metadata records commit `1075d62`. After a later commit that changes only docs,
`verify:package -- --release` reports a commit mismatch for this zip, although the zip is
unchanged; `npm run package` at the new commit gives the same SHA-256 and updated metadata.

**Superseded package (built before the UI polish):** `prompt-vault-1.3.0.zip`, 39 files, 496,102
bytes, SHA-256 `30a5289eb8f650767f54065e58dc51397ff67a58a255a0cff1e41401c3ad8427`, built on
2026-12-27 from commit `c90b84f`. It does not have the polish fixes. It was moved, with its
evidence, to `release/superseded/1.3.0-c90b84f-before-ui-polish/`; do not upload it.

A full review of the changes since 1.2.1 (2026-12-24, AI-assisted code review with probes, not
an external audit) found no Critical or High issue and nine smaller ones, PV-134 to PV-142 in
`docs/audit/ISSUE_TRACKER.md`. All are fixed in commit `c90b84f`, each with a unit test that
fails on the old code.

The package built earlier from `c27133b` (SHA-256 `990f026d...`) does not have these fixes. It
was moved to `release/superseded/1.3.0-c27133b-before-review-fixes/` with a note; do not upload
it.

Checks on that superseded package (unzipped, headless Chrome 159, throwaway profiles, local
fixture pages only; none is a real-site test) and on the source at `c90b84f`:

| Gate                                     | Status                                                                                                                                                                                                                                               |
| ---------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Known release-blocking defects           | None. SEC-02 and SEC-03 (Low) still open, not blocking                                                                                                                                                                                               |
| Strict `verify:package -- --release`     | Met: 18/18 at commit `c90b84f`                                                                                                                                                                                                                       |
| Format, lint, typecheck, build verifiers | Met at `c90b84f`                                                                                                                                                                                                                                     |
| Unit tests                               | Met: 788/788 (51 files), exit 0, at `c90b84f`                                                                                                                                                                                                        |
| E2E on the unzipped package              | Met: smoke 48/48, features 68/68, a11y 36/36 (automated axe only, light and dark; not a full WCAG audit), audit 30/30                                                                                                                                |
| Update from 1.2.1 on the package         | Met: 14/14, each case from a fresh unzip of the released 1.2.1 zip                                                                                                                                                                                   |
| Network probe on the package (NetLog)    | Met: 15 hosts, all also reached by a run without any extension (16 hosts, Chrome's own services), and nothing else; every outbound event carrying a synthetic canary went to the local fixture page, as in the baseline. Not every feature is driven |
| Landing site                             | `npm run test:site` 62/62 locally. Goes live only when the branch is merged into `main`                                                                                                                                                              |
| Dependencies                             | Runtime: 0 advisories. Build and test tools: 3 high, 3 moderate, none in the package (see ISSUE_TRACKER)                                                                                                                                             |
| Human checks (HV-01 to HV-13)            | **Not verified**. HV-13 includes the update from 1.2.1 (steps 6 and 7)                                                                                                                                                                               |
| Bangla                                   | **No native review**. The new text is AI-written; `docs/l10n/BANGLA_REVIEW.md` is current (887 strings; the review fixes changed no text)                                                                                                            |

Superseded: checks on the package built from `c27133b`, before the review fixes (unzipped,
headless Chrome 159, throwaway profiles, local fixture pages only). Evidence:
`release/superseded/1.3.0-c27133b-before-review-fixes/RELEASE_EVIDENCE-1.3.0.md`.

| Gate                                  | Status                                                                                                                                                                                                                                                                                                                                                 |
| ------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Strict `verify:package -- --release`  | Met: 18/18 at commit `c27133b`                                                                                                                                                                                                                                                                                                                         |
| E2E on the unzipped package           | Met: smoke 48/48, features 68/68, a11y 36/36 (automated axe only, light and dark), audit 30/30                                                                                                                                                                                                                                                         |
| Update from 1.2.1 on the package      | Met: 14/14, same checks as below, each case starting from a fresh unzip of the 1.2.1 zip                                                                                                                                                                                                                                                               |
| Network probe on the package (NetLog) | Met: the same 16 hosts as a run without any extension (Chrome's own services) and nothing else; every outbound event carrying a synthetic canary went to the local fixture page, as in the baseline. Covers the trigger, popup and options pages, not every feature                                                                                    |
| Unit tests at `c27133b`               | 759/759 passed in 4 runs; 1 run exited 1 with 2 unhandled "document is not defined" errors from a popup refresh finishing after jsdom teardown. Test harness only; addressed in `tests/popup.test.ts` after the build, then 8/8 clean full runs (the error was intermittent, so this supports the fix without proving it). The package does not change |
| Human checks (HV-01 to HV-13)         | **Not verified**. HV-13 now includes the update from 1.2.1 (steps 6 and 7)                                                                                                                                                                                                                                                                             |
| Bangla                                | **No native review**. The new text is AI-written; `docs/l10n/BANGLA_REVIEW.md` regenerated (887 strings)                                                                                                                                                                                                                                               |

Earlier checks on the working tree at version 1.3.0, before the owner's commit (`dist/` build):

| Gate                                     | Status                                                                                                                                                                                                                                                                                                                                                                 |
| ---------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Zero known release-blocking defects      | Met. SEC-02 and SEC-03 (Low) still open, not blocking                                                                                                                                                                                                                                                                                                                  |
| Unit tests                               | Met: 759/759                                                                                                                                                                                                                                                                                                                                                           |
| Lint, format, typecheck, build verifiers | Met                                                                                                                                                                                                                                                                                                                                                                    |
| E2E on `dist/`                           | Met: smoke 48/48, features 68/68, a11y 36/36 (automated axe only, light and dark), audit 30/30                                                                                                                                                                                                                                                                         |
| Update from 1.2.1 (headless Chrome)      | Met: 14/14. The released 1.2.1 zip, changed through its own Settings page, then installed over with the 1.3.0 build: Chrome treats it as an update (NEW badge, no onboarding tab); an untouched list becomes the 23-host default; an edited list keeps its changes and only gains the three Copilot addresses. Throwaway local profiles; the script is not in the repo |
| Landing site                             | `npm run test:site` 62/62 locally. Goes live only when the branch is merged into `main`                                                                                                                                                                                                                                                                                |
| Network probe (NetLog)                   | Not run on `dist/`; run on the final package (above)                                                                                                                                                                                                                                                                                                                   |

---

## 1.2.1 release candidate (2026-12-17)

**Verdict: CODE READY; FINAL PACKAGE AND HUMAN CHECKS PENDING. Not approved for upload.**
1.2.1 replaces the published 1.2.0 (PV-131) and carries the round 3 fixes (PV-100 to PV-126)
and the security fixes SEC-01 (Medium) and SEC-04 (`docs/audit/SECURITY_AUDIT_2026-12-17.md`).
No permission, CSP or network change. Store 1.2.0 users are exposed to SEC-01 until 1.2.1 is
live.

Checks on a scratch package built from the uncommitted working tree (not in `release/`;
verified with the plain package check, because the strict check needs a committed tree):

| Gate                                     | Status                                                                                        |
| ---------------------------------------- | --------------------------------------------------------------------------------------------- |
| Zero known release-blocking defects      | Met. SEC-02 and SEC-03 (Low) open, not blocking                                               |
| Unit tests                               | Met: 613/613                                                                                  |
| Lint, format, typecheck, build verifiers | Met                                                                                           |
| E2E on the unzipped package              | Met: smoke 42/42 (with the SEC-01 check), features 58/58, a11y 34/34 (automated), audit 30/30 |
| SEC-01 exploit on the package            | Met: a page script read nothing; the same smoke check fails on the 1.2.0 code                 |
| Network probe on the package (NetLog)    | Met: no destination beyond the no-extension baseline; a synthetic canary never left the page  |
| Package check                            | Met: 17/17 (only warning: not built from a clean commit)                                      |
| Strict `verify:package -- --release`     | **Pending**: needs the owner's commit, then the final package                                 |
| Human checks (HV-01 to HV-13)            | **Not verified**. HV-13 now includes the typing-method check (IME, voice, on-screen keyboard) |
| Landing site                             | `npm run test:site` 24/24 locally. Goes live only when the branch is merged into `main`       |

Owner steps, in order: commit; ask for the final package (`npm run package`, then
`npm run verify:package -- --release`); record its SHA-256 here; run HV-13 on that zip; upload
that exact file; merge into `main` so the site and the privacy policy URL show 1.2.1.

---

## Pre-upload verification (2026-12-07)

**Verdict: RELEASE CANDIDATE AWAITING HUMAN VERIFICATION. Not approved for upload.** Final
package: `release/prompt-vault-1.2.0.zip`, commit `54ad320`, SHA-256
`d7f2900c31da9110a3d3916e138b4f99858b1183ec5077bdb5720c06a25ff88e`, content hash
`741b4339c37a6d267481ee11946b6d72a3994821d38309cdfffc40570a1ed20b`. Network probe on the package:
0 outside requests. Evidence: `release/RELEASE_EVIDENCE-1.2.0.md`. No
known release-blocking defect. The acceptance gates that need a person (real sites, real
two-device sync, manual test of the final package) are open.

Changes in this round (feature freeze; committed by the owner in `34c1dfc`):

- Copy (PV-088):
  - Every "any text box", "everywhere" and "most sites" claim, and every site named as
    working, is replaced with neutral wording.
  - Short description: "Save, organize and reuse your prompts in supported text fields and
    editors. Insert with // or a keyboard shortcut."
  - Site names may return only for sites that pass HV-01 to HV-04.
  - The promo marquee tagline is now "Your best prompts, right where you write".
- End and Ctrl+F (Cmd+F) finish building a long list at once. Find opened from Chrome's menu
  still sees only built rows for about a second at 5,000 prompts (documented).
- Undo retry now has a browser-level test (simulated write failure in the real page).

### Release acceptance gates

| Gate                                                            | Status                                                                                              |
| --------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| Zero known release-blocking defects                             | Met                                                                                                 |
| Core prompt insertion verified                                  | Automated on local pages (smoke, audit); **manual on real sites: not verified**                     |
| ChatGPT, Claude, Gemini, Gmail verified (if named in marketing) | Not verified; **marketing no longer names them**, so this gate does not block the release           |
| Real two-device sync verified                                   | **Not verified** (HV-05); simulated with 11 tests                                                   |
| Final package manual testing                                    | **Not verified** (HV-13)                                                                            |
| Backup and recovery                                             | Automated in real Chrome (encrypted and plain, new profile); manual part of HV-13 pending           |
| Privacy and security disclosures accurate                       | Met (PRIVACY.md lists all local data; no network requests, checked at runtime on the package)       |
| Marketing claims accurate                                       | Met for compatibility; the Chrome Sync claim ("Syncs across computers") stands only if HV-05 passes |
| Automated regression                                            | Met on the final package: smoke 39/39, audit 30/30, features 58/58, a11y 36/36; 533 unit tests      |
| Strict package verification and correct checksum                | Met: `verify:package -- --release` 17/17, reproducible, SHA-256 `d7f2900c...` (commit `54ad320`)    |
| Remaining limitations documented                                | Met (below and ISSUE_TRACKER.md)                                                                    |

### Support status

| Platform or capability           | Status                                                                                     |
| -------------------------------- | ------------------------------------------------------------------------------------------ |
| Chrome 158 on Linux              | Tested (automated, headless)                                                               |
| Windows, macOS                   | Not verified (HV-06, HV-07)                                                                |
| Chrome 116 (declared minimum)    | Not verified (HV-08)                                                                       |
| Screen readers (NVDA, VoiceOver) | Not verified (HV-09, HV-10)                                                                |
| Real sites (any)                 | Not verified (HV-01 to HV-04)                                                              |
| On-device AI                     | Optional. Availability checked in Chrome (bn unavailable); generation not verified (HV-12) |
| Bangla interface                 | Complete and consistency-checked; native review pending (HV-11)                            |

Scores are unchanged from the section below (overall 8.6): no new human evidence yet.

---

## 1.2.0 final quality gate (2026-12-07)

**Verdict: RELEASE CANDIDATE, NOT YET READY TO UPLOAD.** The code is ready on every gate that
can be checked on this machine. The rest must happen in this order:

1. The owner approves and commits.
2. The package is rebuilt from that clean commit, passes `verify:package -- --release`, gets a
   new SHA-256, and passes the E2E suites from the unzipped package.
3. A person completes the release-blocking items of `docs/HUMAN_VERIFICATION_CHECKLIST.md`
   (HV-01 to HV-05 and HV-13 at least).

No issue of any severity is open. Nothing was committed, uploaded, published or deleted.

### Release gates

| Gate                                                                      | Result                                                                     |
| ------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| No open P0, P1 or P2                                                      | Met (no open issue at all)                                                 |
| Typecheck, lint, no em dash, formatting                                   | Met                                                                        |
| Unit and integration tests                                                | Met: 531 / 531 in 39 files                                                 |
| Real-Chrome smoke, deep audit, features, accessibility on `dist/`         | Met (counts in TEST_REPORT.md)                                             |
| No user-visible performance regression against 1.1                        | Met: first rows 2.4 to 4.4 times sooner at 1,000 and 5,000; nothing slower |
| No new permission, network call, remote code, `eval`, telemetry           | Met                                                                        |
| Device-only data never synced; no silent cloud AI                         | Met (tests; the sync clash guard never writes to sync)                     |
| Package built from a clean commit, `verify:package -- --release`, new SHA | **Not met: waiting for the owner's approval to commit**                    |
| E2E from the packaged zip                                                 | **Not met: follows the package**                                           |
| Real ChatGPT, Claude, Gemini, Gmail (HV-01 to HV-04)                      | **Not met: no test accounts (requires human verification)**                |
| Two real devices on one Chrome Sync account (HV-05)                       | **Not met: requires human verification**                                   |
| Windows, macOS, Chrome 116, NVDA, VoiceOver (HV-06 to HV-10)              | **Not met: blocked by environment**                                        |
| Native Bangla review (HV-11)                                              | **Not met: Pending Native Review** (review document ready)                 |
| On-device AI model download (HV-12)                                       | **Not met: needs the owner's approval to download**                        |

The store listing names ChatGPT, Claude, Gemini, Gmail and Notion. Those claims stand only after
HV-01 to HV-04 pass; if the owner cannot run them, the listing should say "works in most text
fields" instead of naming sites.

_Superseded by the pre-upload round: the listing no longer names any site._

### Scores (out of 10)

"Prev" is the final stabilization report below; "Now" is this round. Confidence says how much
of the score rests on direct evidence from this environment.

| Category                         | Prev | Now | Evidence for the change                                                                               | Confidence                    |
| -------------------------------- | ---: | --: | ----------------------------------------------------------------------------------------------------- | ----------------------------- |
| Feature completeness             |  8.0 | 8.0 | Unchanged (no new features)                                                                           | High                          |
| Core functionality               |  8.5 | 8.5 | Unchanged; all suites pass                                                                            | Medium: local pages only      |
| Insertion engine                 |  8.0 | 8.0 | Unchanged; real editors still untested                                                                | Medium                        |
| Template engine                  |  8.0 | 8.0 | Unchanged                                                                                             | Medium                        |
| Data integrity and sync          |  8.5 | 9.0 | Sync clash guard (silent loss closed), Undo retry, restore order; real two-device sync still untested | Medium: simulated sync        |
| Backup and recovery              |  9.0 | 9.0 | Restore order fixed; was already strong                                                               | High                          |
| Security                         |  8.5 | 8.5 | No new surface; no external pen test                                                                  | Medium                        |
| Privacy                          |  9.0 | 9.0 | A privacy flaw in the new guard was found and fixed before release; PRIVACY.md version corrected      | High                          |
| Performance                      |  8.5 | 9.0 | PV-067 fixed: first rows 4x sooner at 5,000; clean interleaved run                                    | Medium: headless, one machine |
| Accessibility (not a WCAG claim) |  7.5 | 8.0 | Text follows Chrome's font size, labels wrap, icon close button; 36 scripted checks; no screen reader | Low to medium                 |
| UI and microcopy                 |  8.0 | 8.5 | Filter labels, AI progress and Stop, clearer Undo failure with Try again                              | Medium                        |
| Bangla                           |  7.0 | 7.5 | One term per idea, 74 strings fixed, generated review document with checks; Pending Native Review     | Low                           |
| Compatibility                    |  6.0 | 6.0 | Unchanged: real sites and other OSes untested                                                         | Low                           |
| Code quality and tests           |  9.0 | 9.0 | 27 more unit tests, 5 more browser checks, failing test before each fix                               | High                          |
| Store and docs accuracy          |  9.0 | 9.0 | Docs corrected (PV-062, PRIVACY version); listing claims still depend on HV-01 to HV-04               | High                          |
| **Overall**                      |  8.3 | 8.6 | Capped by untested real sites, real sync, other OSes, screen readers and native Bangla review         | Medium                        |

No category is 10. Each one still has a part that could not be tested here, listed above.

### Package

The previous package (`c7b7db04...`, built from an uncommitted tree) is **not** the release: it
predates this round and was moved to `release/superseded/` by the packaging script.

The release package is built from the commit that contains this file, after the owner's
approval. Its SHA-256, content hash, reproducibility check, `verify:package -- --release` result
and the E2E results from the unzipped package are recorded in `release/RELEASE_EVIDENCE-1.2.0.md`
next to the zip. That file is not tracked by git (`release/` is ignored), so writing it does not
change the committed source and the strict verification keeps passing. It names the exact source
commit.

### Store listing claims (checked in this round)

- The short description said "works everywhere"; it now says "works on most sites". This is the
  one packaged text change made after review.
- The detailed description named ChatGPT, Claude, Gemini, Gmail, Notion and LinkedIn as working.
  That is not verified in this release, so the listing now says "plain text fields and most
  rich editors" and mentions the copy fallback. An owner note says when names may come back:
  after HV-01 to HV-04 pass.
- On-device AI is described as available where Chrome provides its model, and not for Bangla.
- Two in-app help texts still use site names as examples ("editors like Gmail, Notion and
  ChatGPT"), as in earlier releases. They describe what a setting is for, not tested
  compatibility, and were left unchanged.

_Superseded by the pre-upload round: "works on most sites", "most rich editors" and the in-app
site names were all replaced with neutral wording (PV-088)._

### Human verification

The full checklist is `docs/HUMAN_VERIFICATION_CHECKLIST.md`. A short Bangla step-by-step guide
for the owner is in `docs/MANUAL_TEST_GUIDE_BN.md`. The Bangla review document is
`docs/l10n/BANGLA_REVIEW.md`.

---

## 1.2.0 final stabilization (2026-12-07)

**Verdict: READY WITH DOCUMENTED LIMITATIONS. Upload only after the owner commits, repackages
with `--release` verification, and runs the manual real-site checks.**

No P0, P1 or P2 issue is open (24 found in this round, 21 fixed and verified). Every automated
gate passes on `dist/` and on the packaged zip in clean profiles. Permissions are unchanged and
nothing makes a network request. The 1.2 flows that were unit-tested only in the previous report
are now driven in real Chrome.

Nothing was committed, uploaded or published. Nothing was permanently deleted: the invalid 1.1.0
zip is in `release/quarantine/`, and earlier builds are in `release/superseded/`.

### Release gates

| Gate                                                                  | Result                                                                                              |
| --------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| No open P0, P1 or P2                                                  | Met                                                                                                 |
| Typecheck, lint, no em dash, formatting                               | Met                                                                                                 |
| Unit and integration tests                                            | Met: 504 / 504 in 37 files                                                                          |
| Real-Chrome smoke, deep audit, 1.2 features, accessibility on `dist/` | Met: 39 / 39, 30 / 30, 56 / 56, 31 / 31                                                             |
| The same four on the packaged zip, fresh profiles                     | Met: 39 / 39, 30 / 30, 56 / 56 (three consecutive runs after a harness fix), 31 / 31                |
| Package verification (`verify:package`)                               | Met: 16 / 16; zip reproducible                                                                      |
| Package traceable to a commit (`verify:package -- --release`)         | **Not met: the release candidate is uncommitted** (owner action)                                    |
| No new permission, network call, remote code, `eval`, telemetry       | Met (manifest unchanged; source scan; CSP checked in the package)                                   |
| Device-only data never in sync                                        | Met (raw sync scans in real Chrome; old versions writing, unit)                                     |
| Quick Capture, bulk, CSV, packs, workflows, Undo in a real browser    | Met (`e2e-features`, local pages)                                                                   |
| No user-visible performance regression against 1.1                    | Met: page loads faster from 100 prompts up; search round trip within 0.5 ms (PERFORMANCE_REPORT.md) |
| Mixed versions on one Chrome Sync account                             | Met with the real old code, simulated sync; real two-device: **Not met**                            |
| Real third-party sites, Windows, macOS, screen reader, Chrome 116     | **Not met: blocked by environment**                                                                 |
| Native-speaker review of Bangla                                       | **Not met: Pending Native Review**                                                                  |

### Scores (out of 10)

"1.1" is the 1.1.0 assessment, "1.2 (prev)" the 2026-12-06 report, "Now" this round. Confidence
says how much of the score rests on direct evidence from this environment.

| Category                                       | 1.1 | 1.2 (prev) | Now | Evidence for "Now"                                                                                                        | Confidence                    |
| ---------------------------------------------- | --: | ---------: | --: | ------------------------------------------------------------------------------------------------------------------------- | ----------------------------- |
| Feature completeness                           | n/a |        8.0 | 8.0 | Unchanged by design (feature freeze); Undo gap closed, Markdown import still absent                                       | High                          |
| Core functionality                             | 8.5 |        8.0 | 8.5 | New flows driven in real Chrome (56 checks); 6 P2 defects found by doing so and fixed                                     | Medium: local pages only      |
| Insertion engine                               | 8.0 |        8.0 | 8.0 | Unchanged; smoke and deep audit pass; real editors not tested                                                             | Medium                        |
| Template engine (fields, blocks, conditionals) | 8.5 |        8.0 | 8.0 | Unchanged; block Undo fixed                                                                                               | Medium                        |
| Data integrity and sync                        | 8.0 |        7.5 | 8.5 | Compare-and-set Undo; old code run against 1.2 data; older-backup import fixed; real two-device sync not tested           | Medium                        |
| Backup and recovery                            | 9.0 |        8.5 | 9.0 | Restore into fresh profiles with semantic equality, wrong passphrase, corrupt and future files, all in real Chrome        | High                          |
| Security                                       | 8.5 |        8.5 | 8.5 | No new surface; independent review found no security defect; no external pen test                                         | Medium                        |
| Privacy                                        | 9.0 |        9.0 | 9.0 | Undo list in session memory, disclosed; device-only scans pass; PRIVACY.md completed                                      | High                          |
| Performance                                    | 8.5 |        8.0 | 8.5 | Median and p95 against 1.1 at 4 sizes: page loads about 2x faster from 1,000 prompts; long lists still about 1 s at 5,000 | Medium: headless, one machine |
| Accessibility (WCAG 2.2 AA)                    | 7.0 |        7.0 | 7.5 | 31 scripted checks incl. keyboard, dialogs, reflow, contrast; 3 defects fixed; no screen reader; not a WCAG claim         | Low to medium                 |
| UI and microcopy                               | 8.0 |        7.5 | 8.0 | Undo messages now say exactly what happened; focus and outline fixes; no user testing                                     | Medium                        |
| Bangla                                         | n/a |        7.0 | 7.0 | Terminology aligned (AI review); Pending Native Review                                                                    | Low                           |
| Compatibility                                  | 6.0 |        6.0 | 6.0 | Local fixtures only; every real site and other OS blocked                                                                 | Low                           |
| Code quality and tests                         | 9.0 |        8.5 | 9.0 | 40 more unit tests, 87 new real-browser checks, failing test before each fix, independent review                          | High                          |
| Store and docs accuracy                        | 8.5 |        8.5 | 9.0 | Docs corrected (PV-050, Undo, privacy); artifact metadata and hashes; listing re-checked                                  | High                          |
| **Overall**                                    | 8.2 |        7.9 | 8.3 | Weighted by user risk; capped by untested real sites, other OSes and screen readers                                       | Medium                        |

No category is 10: each has an untested dimension above.

### Limitations and their status

| Limitation                                                | Status                                              |
| --------------------------------------------------------- | --------------------------------------------------- |
| Real sites (ChatGPT, Claude, Gemini, Gmail and others)    | Blocked by environment; Requires human verification |
| Two real devices on one Chrome Sync account               | Requires human verification                         |
| Windows, macOS, ChromeOS, Chrome 116                      | Blocked by environment                              |
| Screen readers                                            | Blocked by environment                              |
| On-device AI run                                          | Blocked by environment                              |
| On-device AI cannot handle Bangla (PV-047)                | Unsupported by platform                             |
| Old versions importing a backup clear workspaces (PV-062) | Unsupported by platform                             |
| Long lists build every row (PV-067)                       | Partially resolved                                  |
| Partial failure of an Undo is not retried (PV-077)        | Partially resolved                                  |
| Secret scan not run on imports and packs (PV-035)         | Still unresolved (documented, P3)                   |
| Variables not encrypted (PV-045)                          | Not applicable as a defect: disclosed design        |
| Bangla text                                               | Requires human verification (Pending Native Review) |
| Undo lost on reload (PV-046), field contrast (PV-036)     | Fixed and verified                                  |
| Old device resets new settings (PV-050)                   | Not a defect                                        |

### Before uploading (owner)

1. Review and commit the working tree, then `npm run package -- --replace` and
   `npm run verify:package -- --release`. The zip hash will change only if the content changes;
   the content hash below identifies this build.
2. MANUAL_TESTING.md sections 4, 13 and 14 on the packaged zip (never press Send with real
   content).
3. Update every device on the account to 1.2 before importing backups on any of them.
4. Native Bangla review of the strings and templates.
5. Upload `release/prompt-vault-1.2.0.zip` and `store-assets/`.

Package (built from the uncommitted tree on top of `6d3ab8f`): `release/prompt-vault-1.2.0.zip`,
462,690 bytes, 39 files, SHA-256 `c7b7db0418fc110b1c0a353e1215759bfd36796f3b427cd1935b2ac5144c09cb`, content hash `fb1e3d79c04e9c7526a9f7096840e3edb480588bc9de28381786cebd8a5d9514`.
This is a new hash; the 1.2.0 hash in the previous section belongs to an earlier build, now in
`release/superseded/`.

---

## 1.2.0 (2026-12-06)

**Verdict: READY WITH DOCUMENTED LIMITATIONS**

No P0, P1 or P2 issue is open (15 found in 1.2: 10 fixed, 5 documented). Every automated gate
passes on `dist/` and on the packaged zip. Permissions are unchanged and nothing makes a network
request. The limits are coverage limits: several new flows are unit-tested only, and no real
third-party site, second device, other OS or screen reader was tested.

The extension was **not** published, uploaded or committed. Publishing needs the owner's approval.

### Release gates

| Gate                                                                          | Result                                                                                |
| ----------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| No open P0, P1 or P2                                                          | Met (1 P2 found, fixed and verified: PV-040)                                          |
| Typecheck, lint, no em dash, formatting                                       | Met                                                                                   |
| Unit and integration tests                                                    | Met: 464 / 464 in 34 files                                                            |
| Real-Chrome smoke E2E on `dist/` and on the package                           | Met: 39 / 39 each                                                                     |
| Real-Chrome deep audit on `dist/` and on the package                          | Met: 30 / 30 each                                                                     |
| Accessibility scan (axe, WCAG 2.2 AA tags)                                    | Met: 42 runs, 0 violations (some views scanned empty)                                 |
| No new permission, network call, `eval`, telemetry or external service        | Met (manifest diff; source scan; CSP `connect-src 'self'`)                            |
| Device-only blocks and variable values never in sync or packs                 | Met (unit tests)                                                                      |
| Store listing, privacy policy and screenshots match 1.2                       | Met (STORE_LISTING.md and PRIVACY.md updated; screenshots regenerated from the build) |
| Quick Capture, bulk actions, CSV and pack import, workflows in a real browser | **Not met: unit tests only**                                                          |
| Mixed 1.1 and 1.2 devices on one Chrome Sync account                          | **Not met: Not Tested** (PV-050 documented)                                           |
| Real third-party sites, second device, Windows and macOS, screen reader       | **Not met: Not Tested**                                                               |
| Native-speaker review of the Bangla templates and strings                     | **Not met: Not Tested**                                                               |

### Scores (out of 10, with evidence)

| Category                                       |     1.1 |     1.2 | Basis                                                                                                                               |
| ---------------------------------------------- | ------: | ------: | ----------------------------------------------------------------------------------------------------------------------------------- |
| Feature completeness                           |     n/a |     8.0 | Every requested area built; Undo, on-device AI and the dashboard are partial; no Markdown import (FEATURE_IMPLEMENTATION_STATUS.md) |
| Core functionality                             |     8.5 |     8.0 | Core flows pass in real Chrome; the new flows listed above are unit-tested only                                                     |
| Insertion engine                               |     8.0 |     8.0 | Unchanged except the per-site trigger and pause, both E2E-tested                                                                    |
| Template engine (fields, blocks, conditionals) |     8.5 |     8.0 | Broad unit coverage and a health check; more syntax means more edge cases                                                           |
| Data integrity and sync                        |     8.0 |     7.5 | Second chunked record with hash and last-known-good copy; mixed-version sync not tested (PV-050)                                    |
| Backup and recovery                            |     9.0 |     8.5 | Backups include the workspace data; CSV and packs unit-tested, not driven in a browser                                              |
| Security                                       |     8.5 |     8.5 | No new permission or network code; CSV formula protection; validated messages; no external pen test                                 |
| Privacy                                        |     9.0 |     9.0 | Privacy page with Clear for every item; source URL stripped; packs exclude personal data; drafts gap fixed (PV-041)                 |
| Performance                                    |     8.5 |     8.0 | Runtime unchanged within noise; content script +7.5 %, zip +26 %                                                                    |
| Accessibility (WCAG 2.2 AA)                    |     7.0 |     7.0 | axe clean on 42 runs; no screen reader; input border contrast (PV-036)                                                              |
| UI and microcopy                               |     8.0 |     7.5 | 11 new views reviewed by screenshot; no user testing                                                                                |
| Bangla                                         |     n/a |     7.0 | Every string translated (E2E check); 25 Bangla templates; no native review; AI does not support Bangla                              |
| Compatibility                                  |     6.0 |     6.0 | Local pages only; 0 real sites tested                                                                                               |
| Code quality and tests                         |     9.0 |     8.5 | 86 new tests, regression test per fixed defect; new flows lack E2E                                                                  |
| Store and docs accuracy                        |     8.5 |     8.5 | Listing, privacy policy, user guide and docs checked against the UI strings                                                         |
| **Overall**                                    | **8.2** | **7.9** | Weighted by user risk; capped by untested real sites and unit-only coverage of new flows                                            |

No category is 10: each has an untested dimension listed above. The overall score is lower than
1.1 because the product is much larger while real-browser coverage grew less.

### Known limitations shipped (disclosed)

1. The 1.1 limitations below still apply (real sites, PV-035 to PV-037, PV-S01 to PV-S04).
2. The options Undo stack is cleared when the page reloads (PV-046).
3. On-device AI cannot read or write Bangla; translation is not implemented (PV-047).
4. A device still on 1.1 that rewrites settings resets the five new settings (PV-050).
5. Global variables are not encrypted (PV-045); the UI and PRIVACY.md say so.
6. A subdomain paused by a parent-domain rule can only be changed on the Sites page (PV-048).

### Before uploading

1. Run MANUAL_TESTING.md sections 1 to 4 on the packaged zip in a normal Chrome on ChatGPT,
   Claude, Gemini and Gmail.
2. By hand, once: Quick Capture from the right-click menu, a bulk move with Undo, a CSV import
   with mapping, a pack import, and one workflow run.
3. If any device on the account still runs 1.1, update it, or recheck the five new settings
   afterwards.
4. Ask a native Bangla editor to review the Bangla templates and the new strings.
5. Upload `prompt-vault-1.2.0.zip` (below) and the regenerated `store-assets/`.
6. Do not upload `prompt-vault-1.1.0.zip` from the working folder: it was overwritten by an
   interim 1.2 build before the version bump, so it is not the audited 1.1.0 package and its
   hash does not match the one in the 1.1.0 section.

Package: `prompt-vault-1.2.0.zip`, 458,075 bytes, 39 files, SHA-256
`6888ba0856c89a36202cd504de6660252b9f71263c61e9e4355f16229b57203a`.

---

# Release Readiness: Prompt Vault 1.1.0

**Verdict: READY WITH DOCUMENTED LIMITATIONS**

The build is ready to upload once a person has run the real-site checks in MANUAL_TESTING.md
(section 4, "AI chats and rich editors"), which this audit could not do. No confirmed P0, P1 or P2 defect is open.
Every automated gate passes, on `dist/` and on the packaged zip. The limits are coverage limits:
no real third-party site, second device, OS or screen reader was tested here.

The extension was **not** published or uploaded. Publishing needs the owner's approval.

## Release gates

| Gate                                                         | Result                                                                                               |
| ------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------- |
| No open P0 or P1                                             | Met (3 P1 found, 3 fixed and verified)                                                               |
| No open P2                                                   | Met (10 found, 10 fixed and verified)                                                                |
| Typecheck, build, lint, formatting                           | Met                                                                                                  |
| Unit and integration tests                                   | Met: 378 / 378                                                                                       |
| Real-Chrome smoke E2E on `dist/` and on the package          | Met: 37 / 37 each                                                                                    |
| Real-Chrome deep audit on `dist/` and on the package         | Met: 30 / 30 each, 0 Failed, 0 Blocked                                                               |
| No console errors or uncaught exceptions                     | Met                                                                                                  |
| Device-only data never in sync; no network requests          | Met (raw storage scan; no network APIs; CSP `connect-src 'self'`)                                    |
| Backup, encrypted backup, restore into a new profile         | Met (field-by-field match)                                                                           |
| No new permission, telemetry, tracking or external API       | Met (permissions unchanged; `match_origin_as_fallback` is a content-script option, not a permission) |
| Dependency audit                                             | Met: 0 vulnerabilities                                                                               |
| No em dash in UI, code or docs                               | Met (programmatic scan)                                                                              |
| Store listing and screenshots match the product              | Met (copy corrected; screenshots regenerated from the build)                                         |
| Real third-party sites (ChatGPT, Claude, Gemini, Gmail, ...) | **Not met: Not Tested**                                                                              |
| Real two-device Chrome Sync                                  | **Not met: Not Tested** (mitigated by PV-003, PV-005)                                                |
| Windows, macOS, Chrome 116                                   | **Not met: Not Tested**                                                                              |
| Screen reader                                                | **Not met: Not Tested**                                                                              |

## Scores (out of 10, with evidence)

| Category                    |   Score | Basis                                                                                                               |
| --------------------------- | ------: | ------------------------------------------------------------------------------------------------------------------- |
| Core functionality          |     8.5 | All flows pass in real Chrome on local pages; real sites not tested                                                 |
| Insertion engine            |     8.0 | 4 real defects fixed and re-verified; real editors (ProseMirror, Lexical, Draft) only simulated. Partially Verified |
| Placeholder engine          |     8.5 | Unit and E2E coverage; prototype bug fixed                                                                          |
| Data integrity and sync     |     8.0 | Quota, first-run, hash and status fixed; two-device sync not tested. Partially Verified                             |
| Backup and recovery         |     9.0 | Plain and encrypted round trip into a new profile, field-by-field equal                                             |
| Security                    |     8.5 | No network, no remote code, strict CSP, validated messages; no external pen test                                    |
| Privacy                     |     9.0 | Device-only leak fixed and verified; honest disclosures                                                             |
| Performance                 |     8.5 | Fast on 1,001 prompts; headless only, single runs                                                                   |
| Accessibility (WCAG 2.2 AA) |     7.0 | Keyboard flows and ARIA reviewed; input borders 1.5:1 (PV-036); no screen reader. Partially Verified                |
| UI and microcopy            |     8.0 | Copy corrected, two languages complete; no user testing                                                             |
| Compatibility               |     6.0 | Editor types pass locally; 0 real sites tested. Not Verified on real sites                                          |
| Code quality and tests      |     9.0 | 378 tests, regression test per fix, independent review, clean lint                                                  |
| Store and docs accuracy     |     8.5 | Claims narrowed to what is verified; assets regenerated                                                             |
| **Overall**                 | **8.2** | Weighted by user risk; capped by untested real sites                                                                |

No category is 10: each has an untested dimension listed above.

## Known limitations shipped (disclosed)

1. Real-site behaviour not verified in this audit (section 2 of COMPATIBILITY_REPORT.md).
2. Secret scan does not run on imports, share codes or packs (PV-035).
3. Input border contrast 1.5:1 (PV-036); action overlay can cover the shortcut chip (PV-037).
4. Sensitive-field detection is a heuristic; PRIVACY.md says so.
5. Suspected multi-device edge cases PV-S01 to PV-S04 (ISSUE_TRACKER.md section 4).

## Before uploading

1. Run MANUAL_TESTING.md (at least sections 1 to 4) on the packaged zip in a normal (non-headless) Chrome on at least
   ChatGPT, Claude, Gemini, Gmail and one `about:blank`-based editor; confirm Google Docs shows no
   list (PV-038).
2. Confirm Alt+Shift+P in `chrome://extensions/shortcuts`.
3. Two signed-in profiles: create on one, confirm it arrives on the other with "Sync on".
4. Upload `prompt-vault-1.1.0.zip` (SHA-256 below) and the regenerated `store-assets/`.

Package: `prompt-vault-1.1.0.zip`, 364,549 bytes, SHA-256
`f9d03338dff988d4418cc28fc8e07a42be6b25b267e0ac9cf018d3c01f9a2101`.
