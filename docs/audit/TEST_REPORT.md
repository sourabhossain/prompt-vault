# Test Report: Prompt Vault 1.2.0 (with the 1.1.0 audit)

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
