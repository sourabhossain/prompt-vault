# Audit report: Prompt Vault 1.2.0, round 3 (2026-12-17)

Scope: the whole extension (content script, service worker, popup, side panel, options, Quick
Capture, onboarding, storage, import/export, templates, managed policy, on-device AI) on branch
`feat/world-class-v1.1`, starting from commit `5ac69e9` with a clean tree. The landing page was
reviewed in the previous round and was not changed here.

Evidence rules used throughout: every fix has a regression test that fails on the old code and
passes on the new code (checked by running the new test against a copy of the files at `HEAD`),
unless the row says otherwise. Real-browser checks run on the production build in a throwaway
Chromium profile against local fixture pages. None of this is a real-site test, a native Bangla
review or a screen-reader test.

## 1. Baseline (commit 5ac69e9, before any change)

| Check                                     | Result                      |
| ----------------------------------------- | --------------------------- |
| `format:check`, `lint`, `typecheck`       | Pass                        |
| Unit and integration tests (vitest)       | 579 / 579 in 42 files       |
| `build`, `verify:sw`, `verify:content`    | Pass                        |
| E2E smoke / features / a11y (axe) / audit | 39/39, 58/58, 36/36, 30/30  |
| `npm audit`                               | 4 moderate, build-time only |

No check failed at baseline.

## 2. Issue ledger

Severity: P0 data loss, privacy or critical security; P1 core feature broken; P2 non-core
feature broken; P3 minor or hardening.

| ID     | Sev | Problem                                                                                                                   | Fix                                                                                                                        | Status         |
| ------ | --- | ------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- | -------------- |
| PV-100 | P1  | Saving an edit to a prompt deleted elsewhere said "Saved" and dropped the edit; a trashed prompt could be edited          | `updatePrompt` ignores trashed prompts; popup and options save the edit as a new prompt and say so; Replace keeps the text | Fixed          |
| PV-101 | P1  | A device-only prompt was lost if the device-only write failed after the synced write                                      | Device-only layer is written before the synced commit (library and extras)                                                 | Fixed          |
| PV-102 | P1  | Managed `disableSync` left the old library in Chrome Sync forever and started local with an empty library                 | First read uses the synced copy; first write moves it to local and removes it from sync                                    | Fixed          |
| PV-103 | P2  | Returning from the local quota fallback resurrected prompts purged elsewhere and dropped new categories                   | Return merge skips ids deleted while local and unions categories                                                           | Fixed          |
| PV-104 | P2  | Quick Capture stored the raw page URL (with tokens) and never expired                                                     | URL reduced to origin and path; captures expire after 7 days                                                               | Fixed          |
| PV-105 | P2  | A prompt whose only variable was `{{clipboard}}` inserted the clipboard without showing it; an empty clipboard was silent | Such prompts always stop at the masked form; an empty clipboard is announced. Behaviour change, docs updated               | Fixed          |
| PV-106 | P2  | Editor preview and workflow runner treated yes/no fields differently from insertion                                       | Shared `previewFieldValue`                                                                                                 | Fixed          |
| PV-107 | P2  | A required field inside a switched-off `{{#if}}` section blocked the form                                                 | Fields record their section conditions; validation skips inactive ones                                                     | Fixed          |
| PV-108 | P2  | Escape stopped working with more than 256 characters before the caret                                                     | Dismissal anchored on the field start or the text before the trigger                                                       | Fixed, E2E too |
| PV-109 | P2  | When the Clipboard API was refused, the copy fallback failed and the text was lost                                        | Second path: hidden textarea in a closed shadow root, focus restored                                                       | Fixed          |
| PV-110 | P2  | An encrypted backup of a full library exceeded the 5 MB import limit                                                      | Backup limit raised to 16 MB; share codes keep their own 5 MB bound                                                        | Fixed          |
| PV-111 | P3  | `{{@Selection}}` in another letter case was not filled                                                                    | Uses the parser's result                                                                                                   | Fixed          |
| PV-112 | P3  | Selected text could be read from a password or one-time-code field                                                        | Sensitive fields never give their selection                                                                                | Fixed          |
| PV-113 | P3  | A filled value containing `{{cursor}}` lost it when copied                                                                | Only raw templates are cleaned before copying                                                                              | Fixed          |
| PV-114 | P3  | After the caret left the trigger, the stale list swallowed Enter/Tab                                                      | The key goes back to the page and the list closes                                                                          | Fixed          |
| PV-115 | P3  | `example.com.` (trailing dot) bypassed the blocklist                                                                      | Trailing dots ignored in matching and normalization                                                                        | Fixed          |
| PV-116 | P3  | Sensitive-field detection missed camelCase names (`oneTimeCode`)                                                          | Names split on case changes                                                                                                | Fixed          |
| PV-117 | P3  | Content script accepted messages without a sender check                                                                   | Only this extension's id is accepted                                                                                       | Fixed          |
| PV-118 | P3  | A damaged or newer encrypted backup kept asking for the passphrase                                                        | Only a failed authentication check asks again; other failures say the file is damaged or newer                             | Fixed          |
| PV-119 | P3  | Admin-forced blocklist did not stop Quick Capture or the context menu                                                     | Capture opens empty and takes nothing from those sites                                                                     | Fixed          |
| PV-120 | P3  | A failed managed-policy read switched every admin rule off                                                                | Last good policy kept in memory                                                                                            | Fixed          |
| PV-121 | P3  | "Remember values" stored password-like fields and card-like values                                                        | Such values are never remembered                                                                                           | Fixed          |
| PV-122 | P3  | Accepting an AI suggestion replaced edits made while it was generated; Suggest title overwrote a typed title              | Changed fields need a second, explained confirm; a typed title is never overwritten                                        | Fixed          |
| PV-123 | P3  | Extension CSP had no `img-src` / `font-src`                                                                               | `img-src 'self' data:; font-src 'self' data:; media-src 'none'`; package verifier checks it                                | Fixed, E2E     |
| PV-124 | P3  | CSV export lost the device-only flag, so re-importing started syncing a private prompt                                    | New "device only" CSV column, read on import                                                                               | Fixed          |
| PV-125 | P3  | Import edge cases                                                                                                         | Fixed: leading apostrophe round trip, same-name categories merged. Open: tags containing `;`, pack import order            | Partly fixed   |
| PV-126 | P3  | `{{@url}}` inserted the full address including query and fragment                                                         | Origin and path by default; `{{@url:full}}` keeps the old output. Behaviour change, docs updated                           | Fixed          |
| PV-127 | P3  | Global variable values that contain `{{...}}` are expanded as template syntax                                             | Owner decision: literal or template                                                                                        | Open           |
| PV-128 | P3  | Suspected: last-known-good cache may go stale after a writeId regression                                                  | Not reproduced                                                                                                             | Open           |
| PV-129 | P3  | Suspected: Trash purge uses this device's clock                                                                           | Not reproduced                                                                                                             | Open           |
| PV-130 | P3  | Suspected: the caret probe span briefly changes the editor DOM                                                            | Not reproduced                                                                                                             | Open           |
| PV-131 | P1  | Local build is 1.2.0 but differs from the published 1.2.0                                                                 | Version bump before upload (owner decision)                                                                                | Open           |
| PV-132 | P3  | FEATURE_INVENTORY said "Any text box", against the PV-088 wording rule                                                    | "Supported text fields"                                                                                                    | Fixed          |
| PV-133 | P3  | `npm audit`: 4 moderate in build-time dependencies (crxjs, node-html-parser, css-select, css-what)                        | The offered fix downgrades crxjs; not applied. Nothing ships in the package                                                | Documented     |

Totals: 34 found. P1: 4 (3 fixed, PV-131 open for the owner). P2: 8 fixed. P3: 22 (16 fixed, 1
partly fixed, 4 open, 1 documented). No P0 found.

## 3. Other changes

- Comment cleanup: 38 decorative `// --- Title ---` separators removed from 13 files; 20 that
  carry meaning kept as plain comments. The comment-stripped TypeScript output of every changed
  file is byte-identical before and after. No commented-out code or TODO markers were found.
  CSS section headers in the long stylesheets were kept as navigation landmarks.
- New strings (en and bn): `toastSavedAsNew`, `toastReplaceGone`, `noteClipboardEmpty`,
  `aiStale`, `aiAcceptAnyway`, `csvColDeviceOnly`; `importTooLarge` now says 16 MB. The Bangla
  strings are AI-written and need native review.
- Docs: README, USER_GUIDE, PRIVACY, FEATURE_INVENTORY, `managed_schema.json`.

## 4. Test matrix (after the changes)

| Level                    | Suite                                     | Result                     |
| ------------------------ | ----------------------------------------- | -------------------------- |
| Static                   | `format:check`, `lint`, `typecheck`       | Passed                     |
| Unit and integration     | vitest                                    | Passed, 611 / 611 (+32)    |
| Build                    | `build`, `verify:sw`, `verify:content`    | Passed                     |
| Real browser, fixture    | E2E smoke (production build)              | Passed, 41 / 41 (+2 new)   |
| Real browser, fixture    | E2E smoke (unzipped package)              | Passed, 41 / 41            |
| Real browser, fixture    | E2E features                              | Passed, 58 / 58            |
| Real browser, automated  | E2E a11y (axe, light and dark, 21 pages)  | Passed, 36 / 36            |
| Real browser, fixture    | E2E audit (scale, search, console errors) | Passed, 30 / 30            |
| Package                  | `verify:package` (non-release)            | Passed, 17 / 17, 1 warning |
| Package                  | `verify:package -- --release`             | Not run: tree uncommitted  |
| Real sites               | ChatGPT, Claude, Gemini, Gmail (HV-01-04) | Not run: needs a human     |
| Two signed-in devices    | Sync clash, fallback return               | Not run: needs a human     |
| Screen reader, native bn | HV checklist                              | Not run: needs a human     |

The two new smoke checks: Escape holds with 300 characters before the caret (PV-108), and a
clipboard-only prompt opens the form first, then inserts (PV-105).

Package built in a scratch folder (the repository's `release/` was not touched, because
`release/prompt-vault-1.2.0.zip` is the published build): 39 files, 468.7 KB, SHA-256
`9c878e87922c70e2a5a38fd4c72a491edcaf6bca4a25e1fff4df01fa67433d07`, built from uncommitted
changes. It is a verification build, not a release candidate.

## 5. Performance (ms, p50/p95, same machine, `npm run bench`)

| Library size | Popup warm, before | Popup warm, after | Trigger to list, before |   After | Insert, before | After |
| -----------: | -----------------: | ----------------: | ----------------------: | ------: | -------------: | ----: |
|          100 |              66/75 |             63/68 |                   52/71 |   46/68 |           5/10 |   2/9 |
|        1,000 |            255/387 |           207/261 |                   58/70 |   63/75 |            3/6 |   3/9 |
|        5,000 |            640/754 |           565/650 |                 101/122 | 103/118 |            5/7 |   5/6 |

The differences are within run-to-run noise; no change in this round targeted performance.

## 6. Remaining risks

- PV-131: the version must be bumped before any upload, then the package rebuilt from a clean,
  committed tree and checked with `npm run verify:package -- --release`.
- PV-127 to PV-130 and part of PV-125 are open (see the ledger).
- The managed-policy cache (PV-120) lives in memory: a policy read that fails right after the
  service worker starts still behaves as "no policy".
- The second clipboard path (PV-109) uses `document.execCommand('copy')`, which Chrome still
  supports but has deprecated.
- Error details for damaged backups (PV-118) are English inside the localized message, like the
  existing validation errors.
- Human verification HV-01 to HV-13 is still unchecked: real sites, two real devices, native
  Bangla, screen readers, Chrome's on-device model on real hardware.

## 7. Release recommendation

Needs human verification. The code changes are tested at unit, integration and fixture
browser level, but the version bump (PV-131) and the human checks are required before upload.

## 8. Maintenance note

- Storage writes: the device-only layer is staged before the synced commit; keep that order in
  `commitVault` and `commitExtras`.
- Anything that copies text from the content script goes through `copyText` in
  `src/content/controller.ts`; pass `template = true` only for raw prompt bodies.
- New capture entry points must call `openCaptureWindow`, which applies the admin blocklist.
- To prove a fix fails on old code without touching git state, copy the repository, write the
  old file with `git show HEAD:<path> > <copy>/<path>`, and run the new test there.
