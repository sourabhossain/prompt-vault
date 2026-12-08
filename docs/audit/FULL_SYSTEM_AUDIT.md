# Full System Audit: Prompt Vault 1.2.0 (with the 1.1.0 audit)

## 1.2.0 final quality gate (2026-12-07)

No new feature. Scope: the three issues left partial or documented, a fresh review of the whole
diff (races, stale state, Undo and sync conflicts, partial failures, storage, lifecycle,
privacy), Bangla consistency, on-device AI behaviour in real Chrome, text scaling, and a full
re-run of every test and the benchmark.

**Re-opened issues.** PV-067 (long lists slow to show) is fixed: the first rows appear at once
and the rest are added in batches. PV-077 (failed Undo lost) is fixed: Undo can be retried and
every step is safe to repeat. PV-062 is Not applicable: running each old version's own code
showed 1.0.2 keeps workspaces; only the unpublished 1.1.0 drops them.

**New issues found and fixed.** Nine (PV-079 to PV-087), one P2:

- **PV-080 (P2): sync clash.** Two devices saving on top of the same version lost one device's
  edits and new prompts silently. A guard now keeps them on that device: edits in Earlier
  versions, new prompts as device-only, nothing written to sync.
- **The guard, reviewed again before release.** The first version kept a device-only copy of a
  prompt that another device had made device-only on purpose, which is a privacy problem. Three
  new tests reproduced it. It is fixed with a base-version check and a list of the prompts this
  device changed itself.
- **The rest:**
  - restore order (PV-079);
  - Bangla terminology (PV-082);
  - truncated filter labels (PV-084);
  - AI download progress and Stop (PV-085);
  - Chrome's font size ignored (PV-086);
  - CSV "হ্যাঁ" (PV-081);
  - toast icon glyph (PV-083);
  - benchmark polling (PV-087, tooling).

**Evidence.**

- 531 unit and integration tests in 39 files.
- Real Chrome on `dist/`: smoke 39 / 39, deep audit 30 / 30, features 56 / 56, accessibility
  36 / 36 (including Chrome's font size at 24 px).
- UI snapshots in English and Bangla; a pixel comparison shows the rem change renders
  identically at the default size.
- The Bangla review document is generated with structural checks.
- Interleaved benchmark against 1.1 (PERFORMANCE_REPORT.md).
- Every fix has a test that failed before, with the exceptions listed in TEST_REPORT.md.

**On-device AI.** Checked in real Chrome 158:

- `availability()` reports `downloadable` for en, es, ja, de and fr and `unavailable` for bn,
  which confirms the Bangla limit from Chrome itself.
- The extension made no network request.
- No model download was started, because it needs the owner's approval. Progress and Stop are
  tested with a stand-in model.
- There is no cloud fallback anywhere.

**Not verified here.** Real ChatGPT, Claude, Gemini, Gmail; two real devices on one Chrome Sync
account; Windows, macOS, Chrome 116; NVDA and VoiceOver; a native Bangla reader; the real AI
model download. Each has steps, expected results and failure signs in
`docs/HUMAN_VERIFICATION_CHECKLIST.md`.

**Release package.** Not built in this round: `verify:package -- --release` needs a clean commit,
and nothing is committed without the owner's approval.

---

## 1.2.0 final stabilization and independent re-audit (2026-12-07)

Feature freeze: no new user feature was added. Work in this round: re-verifying every earlier
claim, real-browser tests of the 1.2 flows, cross-version tests, performance against 1.1,
keyboard and focus tests, artifact cleanup, and an independent review of the diff.

**Artifacts.** The working-folder `prompt-vault-1.1.0.zip` contained 1.2 code under the 1.1.0
name (SHA-256 `4dc4b874...`). It was moved, not deleted, to
`release/quarantine/INVALID-prompt-vault-1.1.0-contains-1.2-code.zip` with a README. Packages now
go to `release/` with a `.build.json` (version, SHA-256, content hash, permissions, git commit
and dirty flag, per-file hashes) and `SHA256SUMS`. Packaging refuses to overwrite a
same-version zip that has different content, and `npm run verify:package` re-checks a zip (16
checks plus provenance). 1.0.2 (commit `16cefa1`) is the last published version; 1.1.0 was
never published, so 1.2.0 keeps its number.

**How it was checked.**

- Unit and integration: 504 tests in 37 files, including the real 1.0.2 and 1.1.0 storage code
  run against 1.2 data.
- Real Chrome on the built extension:
  - smoke 39 / 39 and deep audit 30 / 30;
  - new 1.2 feature suite 56 / 56: Quick Capture, bulk actions, Undo across a reload and a
    second tab, CSV, packs, workflows across a browser restart, backup and restore with
    semantic comparison;
  - new accessibility suite 31 / 31: keyboard, focus, dialogs, reflow, reduced motion,
    contrast, and axe on 21 pages in two schemes.
- Median and p95 timings for 1.1 and 1.2 at 10, 100, 1,000 and 5,000 prompts.
- An independent review of the whole diff by a separate AI reviewer. It found no P0 or P1, and
  its 11 findings were triaged: 8 fixed, 1 partly fixed, 2 documented.

**Findings.**

- 24 issues: 6 P2, 11 P3, 7 P4. 21 fixed and verified; PV-067 partially resolved; PV-077
  partly fixed; PV-062 unsupported by platform. None open at P0 to P2.
- The P2s were Undo overwriting later edits, block-rename Undo, Undo deleting an edited prompt,
  popup Quick Capture losing the selection, older backups clearing workspaces, and the
  mislabelled zip.
- Earlier reports corrected:
  - PV-050 is not a defect.
  - PV-036 (field contrast) and PV-046 (Undo lost on reload) are now fixed.
  - The 1.2 performance comparison missed a 2.3x search slowdown at 5,000 prompts (PV-068, now
    fixed).
- Details: ISSUE_TRACKER.md, DATA_INTEGRITY_REPORT.md, MIGRATION_TEST_REPORT.md.

**On-device AI.**

- The code matches Chrome's current Prompt API documentation: the same language options go to
  `availability()` and `create()`, and supported languages are en, ja, es, de and fr.
- There is no server fallback. Bangla is refused locally.
- Runtime probe on an extension page in headless Chrome 158: `LanguageModel` exists and
  `availability()` returns `downloadable` (the model is not on this machine). No download was
  started, so no generation was run. The first use would make Chrome download its model, which
  the editor did not say: fixed (PV-078).

**Bangla.** New and changed Bangla strings were reviewed by an AI for consistency with the
existing UI terms (PV-066). This is not a native-speaker review: all Bangla text is **Pending
Native Review**.

**Residual risk.**

- Real third-party sites, real two-device sync, Windows, macOS, Chrome 116 and screen readers
  were blocked by the environment, and none of them is claimed.
- Long libraries still build every row (about 1 s at 5,000 prompts).
- The release candidate is uncommitted, so `verify:package -- --release` fails until the owner
  commits and repackages.

---

## 1.2.0 addendum (2026-12-06)

1.2 turns Prompt Vault into a full local prompt workspace (see
../FEATURE_IMPLEMENTATION_STATUS.md). The 1.1 audit below still describes the core (insertion,
sync, storage, backups); this section covers what 1.2 changed.

**What changed:** a second chunked storage record for workspace extras (`pv:x:*`), a resolve
step (blocks and profile variables) shared by every surface, new template syntax, 11 new options
views, a Quick Capture window, per-site rules, usage history, packs and CSV.

**How it was checked:** typecheck, lint, formatting; 464 unit and integration tests (86 more than 1.1);
real-Chrome smoke 39 / 39 and deep audit 30 / 30 on the built extension; axe 42 runs with no
violations; before and after performance on the same machine; screenshot review of the new
views; source scan for network calls, `eval` and new permissions.

**Findings:** 15 confirmed issues (1 P2, 9 P3, 5 P4), 10 fixed, 5 documented, none open at P0 to
P2. The P2 (PV-040) was copy producing raw block and variable tokens. Details in
ISSUE_TRACKER.md.

**Residual risk:** the new flows that only unit tests cover (Quick Capture window, bulk actions,
CSV and pack import, workflows) have not been driven in a real browser; real sites and a mixed
1.1 and 1.2 sync setup were not tested; the Bangla templates and strings were not reviewed by a
native editor; on-device AI could not be exercised headless.

---

# Full System Audit: Prompt Vault 1.1.0

Date: 2026-12-06. Base: commit `ab1fd6c` on `feat/world-class-v1.1`, plus uncommitted fixes.
Companion reports in this folder: ISSUE_TRACKER.md, TEST_REPORT.md, SECURITY_PRIVACY_AUDIT.md,
PERFORMANCE_REPORT.md, COMPATIBILITY_REPORT.md, RELEASE_READINESS.md.

## 1. Executive summary

Prompt Vault is a Manifest V3 Chrome extension that inserts saved prompts into text fields by
typing a trigger (`//`). The audit ran six rounds: baseline, deep testing, root-cause fixing, an
independent re-audit, full regression, and final verification of the packaged build in a clean
profile.

- **36 confirmed defects:** 3 P1, 10 P2, 15 P3, 8 P4. 33 are fixed and verified. 3 low-severity
  items are documented for 1.1.x. None is open at P0, P1 or P2.
- **The P1s** were privacy and data-integrity defects in sync and import: a device-only prompt
  could reach the Google account; a quote-heavy library broke Chrome's per-item quota; a first
  install wrote an empty library to sync.
- **Real-Chrome deep audit:** 22 / 29 passed on the base build. The final build passes 30 / 30, on
  `dist/` and on the packaged zip.
- **Not tested:** real third-party sites, a second signed-in device, other OSes and screen
  readers. Hence the verdict **READY WITH DOCUMENTED LIMITATIONS**.

## 2. Architecture reviewed

| Part              | Role                                                                                                                                                                     |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Service worker    | Typed message router with shape and size validation, in-memory cache, migrations, context menu, Trash purge                                                              |
| Storage layer     | Chunked `chrome.storage.sync` (`pv:meta` + `pv:chunk:N`), Web Locks, optimistic `writeId`, content hash, last-known-good copy, local fallback when the quota is exceeded |
| Device layer      | `chrome.storage.local` for device-only prompts, stats, history, remembered values                                                                                        |
| Content script    | Self-contained IIFE in all frames; lazy init; trigger detection; insertion tiers for text fields and contenteditable; closed shadow-root UI                              |
| Extension pages   | Popup, side panel, options (library, settings, data and sync, about), strict CSP                                                                                         |
| Import and export | Validated JSON, encrypted envelope (PBKDF2-SHA-256 600k, AES-256-GCM), share codes, packs                                                                                |

Trust boundaries: page to content script (only trusted events), content script to service worker
(validated messages), extension to Google (Chrome Sync only). No network code exists.

## 3. Method

1. **Baseline:** typecheck, build, lint, 353 tests, smoke E2E 37 / 37, `npm audit` (18 dev
   advisories), and a new real-Chrome deep audit (`scripts/e2e-audit.mjs`) run on the base build.
2. **Deep testing:** feature by feature in real Chrome and jsdom: insertion, placeholders,
   storage, import and export, Trash, blocklist, lifecycle, scale, Unicode.
3. **Root-cause fixing:** a regression test for each defect, then the fix at its source.
4. **Independent re-audit:** a separate reviewer read the full diff without my conclusions. It
   raised 7 findings: 5 confirmed and fixed (PV-021 to PV-026), 1 ruled out (PV-027), and 1 UX
   gap fixed (PV-023). Writing the reports surfaced one more (PV-038).
5. **Full regression:** every gate re-run after the last code change.
6. **Final build:** `npm run package`, unzipped into a scratch folder, loaded into fresh profiles,
   smoke and deep audit re-run.

## 4. Key findings by area

| Area                  | Outcome                                                                                                                                                 |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Sync and integrity    | Chunk sizing now matches Chrome's byte count (PV-002). Hash-checked chunks (PV-005). No first-run write (PV-003). Honest "Sync pending" status (PV-004) |
| Privacy               | Device-only can no longer leak through import or merge (PV-001, PV-017)                                                                                 |
| Insertion engine      | Stale list (PV-008, PV-021), double insert (PV-011), `maxlength` truncation (PV-009), line breaks (PV-012)                                              |
| Compatibility         | `srcdoc` and `about:blank` frames (PV-007), with their per-site rules (PV-025, PV-038)                                                                  |
| Sensitive fields      | Broader detection without disabling chat composers (PV-013, PV-022)                                                                                     |
| Trash                 | Expiry enforced, purge on startup, shortcut collisions handled and announced (PV-006, PV-024, PV-026)                                                   |
| Placeholders          | `Object.prototype` names (PV-010); long definitions (PV-030)                                                                                            |
| Microcopy and listing | Claims narrowed to what the product does (PV-020); em dash scan clean                                                                                   |
| Supply chain          | 18 dev advisories resolved (PV-028)                                                                                                                     |
| Memory                | Suspected leak ruled out with controls (PV-034)                                                                                                         |

## 5. Visual verification

- UI snapshots of every surface in light and dark at several widths:
  `node_modules/.cache/ui-after/` (from `scripts/ui-snapshots.mjs`, with a layout JSON: no
  horizontal overflow or clipping).
- Store screenshots and promo tiles regenerated from the final build in English and Bangla
  (`store-assets/`). Screenshot 5 now shows the real status label "Sync on" (it showed the
  retired "Synced"). Review sheets in `store-assets/review/`; every upload file checks out as an
  sRGB PNG of the required size.

## 6. Residual risk

The main risk is that real editors behave differently from the simulations. ProseMirror and
Lexical composers, Gmail and Docs are examples. Each defect class found here was caught by local
pages first, so a short manual pass on the top five sites before upload is the cheapest way to
reduce that risk. Multi-device sync edge cases (PV-S01 to PV-S04) remain suspected and unmeasured.

## 7. Files changed by the audit

Source: `src/shared/{chunking,storage,importExport,constants,types,variables,settingsRules,secrets}.ts`,
`src/shared/ui/{editor,status}.ts`, `src/shared/ui/app.css`, `src/background/{migrations,service-worker}.ts`,
`src/content/{controller,surface,frameHost}.ts`, `src/content/insertion/{contentEditable,unsupportedEditors}.ts`,
`src/content/ui/variableForm.ts`, `src/options/{library,main,settings}.ts`, `src/popup/main.ts`,
`manifest.config.ts`, `build/inject-content-script.mjs`, `public/_locales/{en,bn}/messages.json`.

Tests and tools: `tests/audit-regressions.test.ts` (new), `tests/chunking.test.ts`,
`tests/content-integration.test.ts`, `tests/helpers/fakeChrome.ts`, `scripts/e2e-audit.mjs` (new),
`scripts/ui-snapshots.mjs`.

Docs and assets: `CHANGELOG.md`, `PRIVACY.md`, `STORE_LISTING.md`, `MANUAL_TESTING.md`,
`store-assets/`, `package-lock.json`, this folder.

Nothing was committed, pushed or published.
