# Full System Audit: Prompt Vault 1.2.0 (with the 1.1.0 audit)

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
Companion reports in this folder: ISSUE_TRACKER.md, TEST_REPORT.md, PRIVACY_SECURITY_AUDIT.md,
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
