# Test Report: Prompt Vault 1.2.0 (with the 1.1.0 audit)

## Pre-upload round (2026-12-07)

On top of commit `0d32962`. Feature freeze: copy corrections, one keyboard fix, one new
browser test. Results on `dist/` built from this working tree:

| Gate                                 | Result                                                                                                                     |
| ------------------------------------ | -------------------------------------------------------------------------------------------------------------------------- |
| Typecheck, lint, formatting, l10n    | Passed                                                                                                                     |
| Unit and integration                 | 533 / 533 in 39 files (+2: End and Ctrl+F finish a long list)                                                              |
| `e2e-features`                       | 58 / 58 (+2: Undo with a failed write offers Try again; retry restores)                                                    |
| `e2e-smoke`, `e2e-audit`, `e2e-a11y` | See RELEASE_READINESS.md (run on this build before the commit request)                                                     |
| UI snapshots, English and Bangla     | 61 each, no overflow or clipping reported; key screens checked by eye                                                      |
| Store images                         | Regenerated; only the promo marquee changed (new tagline), others pixel-identical or invisible noise and left as committed |

Unit test versus runtime for Undo retry: the unit test fails the library write in the fake
storage; the browser test fails it inside the real options page by wrapping that page's
`chrome.storage` `set` once. Both are simulations of a failed write. A real full or broken
Chrome storage was not produced, and the browser test was not run against the code before the
fix.

Package tests for this round run after the owner approves the commit; their results go to
`release/RELEASE_EVIDENCE-1.2.0.md`.

## Final quality gate run (2026-12-07)

Uncommitted work on top of commit `2862f96`. Chrome 158 headless, Linux 6.8, Node 24, vitest 4
with jsdom. Every result comes from a command run on the final code on 2026-12-07. No test was
skipped, disabled or loosened.

| Gate                              | Command                                                          | Result                                                                        |
| --------------------------------- | ---------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| Typecheck                         | `npx tsc --noEmit -p .`                                          | Passed                                                                        |
| Lint and no em dash               | `npm run lint`                                                   | Passed                                                                        |
| Formatting                        | `npx prettier --check .`                                         | Passed                                                                        |
| Unit and integration              | `npx vitest run`                                                 | Passed: 39 files, 531 tests (504 in the previous run)                         |
| Bangla consistency checks         | `node --experimental-strip-types scripts/l10n-review.mjs`        | Passed: 858 strings, placeholders, tokens, templates parse, 21 captions       |
| Real-Chrome smoke on `dist/`      | `node scripts/e2e-smoke.mjs dist`                                | Passed: 39 / 39                                                               |
| Real-Chrome deep audit on `dist/` | `node scripts/e2e-audit.mjs dist`                                | Passed: 30 / 30                                                               |
| Real-Chrome 1.2 features          | `node scripts/e2e-features.mjs dist`                             | Passed: 56 / 56                                                               |
| Real-Chrome accessibility         | `AXE_PATH=... node scripts/e2e-a11y.mjs dist`                    | Passed: 36 / 36 (5 new text-size checks), axe 0 violations, 21 pages x 2      |
| UI snapshots, English and Bangla  | `node scripts/ui-snapshots.mjs <dir> [--lang=bn]`                | 61 images each, no overflow or clipping reported; checked by eye              |
| Performance against 1.1           | `node scripts/perf-bench.mjs --build=1.2:dist --build=1.1:<1.1>` | See PERFORMANCE_REPORT.md                                                     |
| Package from a clean commit       | `npm run package -- --replace`, `verify:package -- --release`    | **Not run yet: needs the owner's approval to commit** (see RELEASE_READINESS) |

### New and changed tests in this round

| File                             | Tests | Covers                                                                                                                                          |
| -------------------------------- | ----: | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| `tests/sync-clash.test.ts` (new) |    11 | Two devices on one simulated sync area: lost edits kept, new prompts kept device-only, no copy kept of what the other device removed on purpose |
| `tests/rows.test.ts` (new)       |     4 | Rows appear in batches; the first view is built at once; a replaced list stops building                                                         |
| `tests/undo.test.ts`             |    +4 | An Undo that fails on the first write goes back on the list, and a retry finishes without false conflicts                                       |
| `tests/cross-version.test.ts`    |    +3 | 1.0.2 and 1.1.0 importing into a 1.2 library (PV-062 characterised); a restore that fails part way (PV-079)                                     |
| `tests/tokens.test.ts`           |    +1 | Page sizes in rem, in-page sizes in px                                                                                                          |
| `tests/popup.test.ts`            |    +1 | AI download progress and Stop aborting the request                                                                                              |
| `tests/v12-features.test.ts`     |    +1 | CSV Pinned column accepts "হ্যাঁ"                                                                                                               |
| `tests/icons.test.ts`            |    +1 | No symbol or emoji glyph used as an icon anywhere in UI source                                                                                  |
| `scripts/e2e-a11y.mjs`           |    +5 | Chrome font size 24 px on four options views and the popup: text grows, nothing cut off or scrolling sideways                                   |
| `scripts/perf-bench.mjs`         |     - | Full-list time, browse open, idle CPU of the page and the service worker; timer polling instead of rAF                                          |

Each fix has a test that failed on the code before it, checked by running the test against the
code before the fix. Exceptions: PV-084 (filter labels, checked in snapshots), PV-083 (the icon
test was written with the fix; the old "×" would fail it), PV-082 (Bangla wording; the review
script checks structure, not word choice) and PV-067 (`appendRows` is new, so its tests could
not run before; the before and after evidence is the benchmark).

### Default-size rendering unchanged by the rem change

A copy of the final code with only the sizing change reverted (px tokens, px sidebar and popup
width, ellipsis labels) was built and photographed with the same script. English: the 22 options
and popup screenshots it produced are pixel-identical to the final build. Bangla: identical
except a 3 px strip at the left of some sidebar labels, where the old `overflow: hidden` clipped
the left edge of vowel signs such as ি; they are now drawn in full. The copy's run stopped at the
in-page step with a harness messaging error, so in-page screenshots were not compared; the
in-page sizes did not change (px, `tests/tokens.test.ts`).

### Not run

Real third-party sites, two real devices on one Chrome Sync account, Windows, macOS, Chrome 116,
screen readers, and the on-device AI model download: blocked by environment or awaiting the
owner. Steps for each are in `docs/HUMAN_VERIFICATION_CHECKLIST.md`.

---

## Final stabilization run (2026-12-07)

Uncommitted work on top of commit `6d3ab8f`. Chrome 158 headless, Linux 6.8, Node 24, vitest 4
with jsdom. Every result below comes from a command run on 2026-12-07 on the final code. No test
was skipped, disabled or loosened to pass. One E2E check was changed and is listed below with the
reason.

| Gate                                       | Command                                                                        | Result                                                                                                                      |
| ------------------------------------------ | ------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------- |
| Typecheck                                  | `npm run typecheck`                                                            | Passed                                                                                                                      |
| Lint and no em dash                        | `npm run lint`                                                                 | Passed (0 em dashes in 209 files)                                                                                           |
| Formatting                                 | `npm run format:check`                                                         | Passed                                                                                                                      |
| Unit and integration                       | `npx vitest run`                                                               | Passed: 37 files, 504 tests (464 in the previous 1.2 run)                                                                   |
| Real-Chrome smoke on `dist/`               | `npm run test:e2e`                                                             | Passed: 39 / 39                                                                                                             |
| Real-Chrome deep audit on `dist/`          | `node scripts/e2e-audit.mjs dist`                                              | Passed: 30 / 30                                                                                                             |
| Real-Chrome 1.2 features on `dist/` (new)  | `npm run test:e2e:features`                                                    | Passed: 56 / 56                                                                                                             |
| Real-Chrome accessibility on `dist/` (new) | `AXE_PATH=... npm run test:e2e:a11y`                                           | Passed: 31 / 31, axe 0 violations on 21 pages x 2 schemes                                                                   |
| Performance comparison with 1.1 (new)      | `node scripts/perf-bench.mjs --build=... --build=...`                          | Run; see PERFORMANCE_REPORT.md                                                                                              |
| Package and verification                   | `npm run package -- --replace`, `npm run verify:package`                       | Passed: 16 / 16 checks; reproducible (same SHA-256 on a second packaging); `--release` fails as expected (uncommitted tree) |
| Real-Chrome on the packaged zip            | smoke, deep audit, features and a11y on the unzipped package in fresh profiles | Passed: smoke 39 / 39, deep audit 30 / 30, features 56 / 56 (see note), a11y 31 / 31                                        |

### New and changed tests in this round

| File                                | Tests | Covers                                                                                                                                                       |
| ----------------------------------- | ----: | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `tests/cross-version.test.ts` (new) |    11 | The real 1.0.2 and 1.1.0 storage code (from git) writing to and reading a 1.2 library; older backups imported into 1.2                                       |
| `tests/undo.test.ts` (new)          |    14 | Compare-and-set Undo, reload survival, time limit, run-once, 20-entry cap, block rename with bodies, honest outcomes                                         |
| `tests/actions.test.ts` (new)       |     4 | Focus returns to an action button after its work (and after a dialog it opened closes)                                                                       |
| `tests/tokens.test.ts`              |    +3 | Field outline 3:1 against every surface, both palettes; the outline is used by page, in-page and search fields                                               |
| `tests/search.test.ts`              |    +3 | Search over the same objects after an in-place edit, Bangla NFC and NFD, names looked up once per search                                                     |
| `tests/popup.test.ts`               |    +2 | Quick Capture prefers the top frame's selection; falls back to all frames                                                                                    |
| `tests/content-integration.test.ts` |    +2 | GET_SELECTION with the page focused and with the popup open                                                                                                  |
| `tests/v12-features.test.ts`        |    +2 | Empty and damaged packs refused                                                                                                                              |
| `scripts/e2e-features.mjs` (new)    |    56 | Backup and restore, failure paths, encryption, Quick Capture, bulk actions, Undo across reload and a second tab, CSV, packs, workflows and a browser restart |
| `scripts/e2e-a11y.mjs` (new)        |    31 | Keyboard walk, focus visibility, skip link, dialog focus, popup arrows, reflow, reduced motion, field contrast, axe                                          |
| `scripts/perf-bench.mjs` (new)      |     - | Median and p95 timings for two builds at several library sizes                                                                                               |

Every defect fixed in this round has a test that failed on the code before the fix (verified by
running the test against the old code), except PV-072 (a document) and PV-075 (covered by the
block Undo tests, which pass either way).

### Features suite on the package: one intermittent failure, traced to the harness

The first features run on the unzipped package failed "workflow: progress survives a browser
restart" (stored progress read as empty) and stopped. The harness closed Chrome and slept 2.5
seconds before relaunching on the same profile without waiting for the old process to exit. It
now waits for the process to exit (`close({ keepProfile: true })` in `scripts/lib/cdp.mjs`).
Afterwards three consecutive runs on the package passed 56 / 56. Real users' browsers close
normally, so this is not counted as a product defect, but it was not reproduced on purpose
either; it stays listed here.

### One existing E2E check changed

`e2e-smoke.mjs` "usage recorded through the service worker" reads the popup's visible text. It
failed after list rows got `content-visibility: auto`, because the popup tab was in the
background, where Chrome renders nothing and off-screen rows have no visible text. The check now
brings the popup tab to the front first, as a user would see it, and still requires "used 3
times" in the visible text. Observed: without the front-tab step the check fails with the new
CSS and passes with the CSS removed; with the step it passes with the CSS.

### Not run

Real third-party sites, two real devices on one Chrome Sync account, Windows, macOS, Chrome 116,
screen readers, and the on-device AI model: blocked by environment (COMPATIBILITY_REPORT.md).

---

## 1.2.0 run (2026-12-06)

Uncommitted 1.2 work on top of commit `ac89939`. Same environment as below (Chrome 158 headless,
Linux 6.8, Node 24, vitest 4 with jsdom). Every result in this section was produced by a command
actually run on 2026-12-06.

| Gate                              | Command                                                                      | Result                                                                                              |
| --------------------------------- | ---------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| Typecheck                         | `npx tsc --noEmit`                                                           | Passed                                                                                              |
| Lint and no em dash               | `npm run lint`                                                               | Passed (eslint clean; 0 em dashes in 194 files)                                                     |
| Formatting                        | `npx prettier --check .`                                                     | Passed                                                                                              |
| Unit and integration              | `npx vitest run`                                                             | Passed: 34 files, 464 tests (378 at the end of the 1.1 audit)                                       |
| Build and package                 | `npm run package`                                                            | Passed: SW DOM-free, content script self-contained, no em dash in `dist/`, `prompt-vault-1.2.0.zip` |
| Real-Chrome smoke on `dist/`      | `npm run test:e2e`                                                           | Passed: 39 / 39 (37 in 1.1; added per-site pause and un-pause; view check now covers all 17 views)  |
| Real-Chrome deep audit on `dist/` | `node scripts/e2e-audit.mjs dist`                                            | Passed: 30 / 30                                                                                     |
| Real-Chrome on the packaged zip   | `e2e-smoke.mjs` and `e2e-audit.mjs` on the unzipped `prompt-vault-1.2.0.zip` | Passed: smoke 39 / 39, deep audit 30 / 30 (run after the final package)                             |
| Accessibility scan                | axe-core, 21 pages x 2 schemes                                               | Passed: 42 runs, 0 violations (see ACCESSIBILITY_REPORT.md for what the data state covered)         |
| Visual review                     | `node scripts/ui-snapshots.mjs`                                              | Reviewed by eye: templates, privacy, popup and other new views render without overflow or clipping  |

### New automated tests in 1.2

| File                          |    Tests | Covers                                                                                                                                                                                                                                                                                                                       |
| ----------------------------- | -------: | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `tests/v12-core.test.ts`      |       39 | compose and blocks, new variable syntax, health, duplicates, diff, CSV, builder, collections, extras normalize and split, device-only never in sync, last-good recovery, quota fallback and return, managed policy                                                                                                           |
| `tests/v12-features.test.ts`  |       17 | packs, extras merge, CSV round trip, capture title, site rules, source URL sanitizing, AI language check, workflow runs, bulk actions with snapshot Undo, undoCreate, updateBodies history, usage history retention, recent searches, router site trigger and pause, reuse last with each privacy switch, row copy expansion |
| `tests/templates.test.ts`     |       13 | template count, categories, ids, tags, syntax validity, no em dash, filtering                                                                                                                                                                                                                                                |
| `tests/variable-form.test.ts` |       +2 | checkbox, number and date fields; required fields block submit                                                                                                                                                                                                                                                               |
| `tests/icons.test.ts`         | extended | 15 new icons                                                                                                                                                                                                                                                                                                                 |

### Not covered by automation in 1.2

Quick Capture window flow, bulk actions in the UI, CSV import and pack import through the Data
page, workflow runner, playground, template "Add to library" in the browser, on-device AI (model
unavailable headless), real third-party sites, a second device, screen readers.

---

# Test Report: Prompt Vault 1.1.0 pre-release audit

Base commit `ab1fd6c` plus the uncommitted audit fixes. Run on 2026-12-06.

**Environment:** Google Chrome 158.0.8127.107 (`--headless=new`, fresh temporary profiles), Linux
6.8 (x86_64), Node 24.14.0, vitest 4 (jsdom). No real account, real site or real user data was
used. All test data is synthetic and generated by the scripts.

Status values: **Passed**, **Failed**, **Blocked** (could not run here), **Not Run**, **N/A**.

## 1. Automated gates (final run, round 5)

| Gate                           | Command                                    | Result                                       |
| ------------------------------ | ------------------------------------------ | -------------------------------------------- |
| Typecheck                      | `npx tsc --noEmit`                         | Passed                                       |
| Production build               | `npm run build` (includes 3 bundle checks) | Passed                                       |
| Unit and integration tests     | `npx vitest run`                           | Passed: 378 / 378 in 31 files                |
| Lint and em dash scan          | `npm run lint`                             | Passed (0 errors; 142 text files, no U+2014) |
| Formatting                     | `npx prettier --check .`                   | Passed                                       |
| Smoke E2E, real Chrome         | `npm run test:e2e`                         | Passed: 37 / 37                              |
| Deep audit E2E, real Chrome    | `node scripts/e2e-audit.mjs dist`          | Passed: 30 / 30, 0 Failed, 0 Blocked         |
| Package                        | `npm run package`                          | Passed: 32 files, 356.0 KB, no source maps   |
| Smoke E2E on unzipped package  | `node scripts/e2e-smoke.mjs <unzipped>`    | Passed: 37 / 37 (clean profile)              |
| Deep audit on unzipped package | `node scripts/e2e-audit.mjs <unzipped>`    | Passed: 30 / 30, 0 Failed, 0 Blocked         |
| Dependency audit               | `npm audit`                                | Passed: 0 vulnerabilities (was 18, PV-028)   |

No test was skipped, disabled or loosened to make it pass. The one audit check that changed its
method, the DOM-node check, gained a control series; the reason and the raw numbers are in
section 4 and in ISSUE_TRACKER.md (PV-034).

## 2. Baseline versus final (real-Chrome deep audit)

The same `scripts/e2e-audit.mjs` ran against the base commit's build (`dist-baseline`) and
against the fixed build.

| Check                                                                 | Baseline  | Final  |
| --------------------------------------------------------------------- | --------- | ------ |
| Extension installs                                                    | Passed    | Passed |
| First run writes nothing to `chrome.storage.sync`                     | Failed    | Passed |
| Empty library exports a valid file                                    | Passed    | Passed |
| Crafted edge-case library imports through the UI (0 -> 18)            | Passed    | Passed |
| Device-only prompt is not in `chrome.storage.sync`                    | Passed    | Passed |
| Quote-heavy library stays in Chrome Sync                              | Failed    | Passed |
| Malformed, empty and wrong-shape files refused, library unchanged (3) | Passed    | Passed |
| Encrypted export contains no plaintext                                | Passed    | Passed |
| Truncated encrypted file refused                                      | Passed    | Passed |
| After the service worker is stopped, `//` lists and inserts           | Passed    | Passed |
| `//` works in a `srcdoc` iframe editor                                | Failed    | Passed |
| Equal-length replacement in a long contenteditable inserts once       | Failed    | Passed |
| Tab before the search caught up inserts the right prompt              | Failed    | Passed |
| A `maxlength` field never receives a truncated prompt                 | Failed    | Passed |
| No DOM-node or listener growth over 120 cycles                        | Failed\*  | Passed |
| A window a blocked site opens (`about:blank`) stays blocked           | N/A (new) | Passed |
| Prompts and settings persist across a browser restart                 | Passed    | Passed |
| Wrong passphrase rejected with a clear message                        | Passed    | Passed |
| Encrypted backup restores into a new profile                          | Passed    | Passed |
| Restored prompts, categories, tags, shortcuts, pins, flags match      | Passed    | Passed |
| Device-only flag survives restore                                     | Passed    | Passed |
| 1,000 extra prompts import                                            | Passed    | Passed |
| 100,000-character body stored intact                                  | Passed    | Passed |
| Over the sync quota the status says so                                | Passed    | Passed |
| Options renders 1,000+ prompts                                        | Passed    | Passed |
| Search updates within 200 ms on 1,000+ prompts                        | Passed    | Passed |
| No-match query shows an empty state                                   | Passed    | Passed |
| No console errors or uncaught exceptions                              | Passed    | Passed |

Baseline 22 Passed / 7 Failed; final 30 Passed / 0 Failed.
\* The baseline failure was the measurement, not the extension (PV-034): the same growth occurs
without the extension.

## 3. Coverage by area

| Area                                                  | How it is tested                                                                                   | Status                |
| ----------------------------------------------------- | -------------------------------------------------------------------------------------------------- | --------------------- |
| Install, onboarding, SW start                         | Smoke E2E, audit                                                                                   | Passed                |
| Popup, side panel, options views                      | Smoke E2E (all views, light/dark, Bangla), UI snapshots                                            | Passed                |
| Create, edit, duplicate, delete, Undo, Trash, restore | Smoke E2E, storage tests, PV-006 tests                                                             | Passed                |
| Search and ranking                                    | `search.test.ts`, `fuzzy.test.ts`, audit latency                                                   | Passed                |
| Typed trigger, Tab/Enter/Escape                       | content-integration tests, smoke E2E, audit                                                        | Passed                |
| IME composition                                       | content-integration tests (synthetic composition events)                                           | Passed (simulated)    |
| Password and sensitive fields                         | unit tests (PV-013, PV-022), smoke E2E password field                                              | Passed                |
| No accidental submit                                  | Enter on empty query passes through; second Enter during refresh consumed                          | Passed                |
| Placeholders and fill-in form                         | `variables.test.ts`, `variable-form.test.ts`, smoke E2E                                            | Passed                |
| Text expander                                         | content-integration tests, smoke E2E                                                               | Passed                |
| Unicode (Bangla, emoji ZWJ, flags, CRLF)              | `templates-unicode.test.ts` (property test), audit edge library                                    | Passed                |
| contenteditable and ProseMirror-like                  | `contenteditable-*.test.ts`, `prosemirror-surface.test.ts`                                         | Passed (jsdom)        |
| Shadow DOM, iframes, `srcdoc`, `about:blank`          | unit tests, audit                                                                                  | Passed                |
| Sync chunking, quota, fallback, return                | `chunking.test.ts`, `storage*.test.ts`, audit                                                      | Passed                |
| Torn writes, LKG recovery, hash                       | storage tests, PV-005                                                                              | Passed                |
| Import / export / encrypted backup                    | `importExport.test.ts`, `data-security.test.ts`, audit (3 profiles)                                | Passed                |
| Blocklist and managed policy                          | `settingsRules.test.ts`, content-integration, smoke E2E, audit                                     | Passed                |
| Message validation, synthetic events                  | `hardening.test.ts`, smoke E2E forged keystrokes                                                   | Passed                |
| SW termination and restart                            | audit                                                                                              | Passed                |
| Browser restart persistence                           | audit (re-load from the same path, same id)                                                        | Passed                |
| i18n completeness                                     | unit test, smoke E2E Bangla UI                                                                     | Passed                |
| On-device AI (Improve, title, tags)                   | PV-039 unit test with a stubbed `LanguageModel`; headless Chrome has no model                      | Partially (simulated) |
| Keyboard shortcut Alt+Shift+P                         | headless Chrome reports the command as "not set"; browse is opened via the command message instead | Blocked               |
| Real third-party sites                                | see COMPATIBILITY_REPORT.md                                                                        | Not Run               |
| macOS, Windows                                        | no machine available                                                                               | Not Run               |
| Real screen reader                                    | no NVDA/VoiceOver here; ARIA reviewed in code and snapshots                                        | Not Run               |
| Real two-device Chrome Sync                           | needs two signed-in profiles                                                                       | Blocked               |
| Chrome Web Store update path                          | needs a published listing; update simulated by reload over open tabs                               | Partially (simulated) |

## 4. The DOM-node check (method change, disclosed)

The audit opens and closes the suggestion list 120 times and reads `Memory.getDOMCounters`
after a forced GC. Nodes grew 179 -> 258 -> 338 -> 418 on both builds. Control runs:

| Run                                            | Nodes at 0 / 40 / 80 / 120 |
| ---------------------------------------------- | -------------------------- |
| No extension, typing `//`, Escape, clear       | 10 / 90 / 170 / 250        |
| Extension, typing `ab` (list never opens)      | 10 / 90 / 170 / 250        |
| Extension, typing `//` (list opens and closes) | 45 / 125 / 205 / 285       |

The extension adds a constant 35 nodes (its host element) and no growth. The check now compares
growth with an 80-cycle control on the same page: final run growth 160, control 160, listeners
flat at 87.

## 5. Regression tests added in this audit

`tests/audit-regressions.test.ts` (22 tests), plus new cases in `tests/chunking.test.ts` and
`tests/content-integration.test.ts`. Each covers an ISSUE_TRACKER id. Evidence that they detect
the defect: PV-021 fails with its guard removed; PV-002, 003, 007, 008, 009 and 011 failed in real
Chrome on the base build (section 2). The remaining unit regressions were written against the
reproduced defect but were not each re-run against the base commit.

## 6. Final production build verification (round 6)

`npm run package` produced `prompt-vault-1.1.0.zip` (364,549 bytes, SHA-256
`f9d03338dff988d4418cc28fc8e07a42be6b25b267e0ac9cf018d3c01f9a2101`). Unzipped into a scratch
folder and loaded into a fresh profile: smoke E2E 37 / 37 Passed. The deep audit on the same
unzipped package: 30 / 30 Passed, 0 Failed, 0 Blocked (`node_modules/.cache/audit/e2e-package/`).

The deep audit ran on the previous package; the final package differs only by the PV-039 change in
`src/shared/ai.ts` (on-device AI, not exercised by the audit) and passed smoke E2E 37 / 37 again.

The package was not uploaded or published.
