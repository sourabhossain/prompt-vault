# Security and Privacy Audit: Prompt Vault 1.2.0 (with the 1.1.0 baseline)

(Renamed from PRIVACY_SECURITY_AUDIT.md in the final stabilization round.)

## 1.2.0 final quality gate (2026-12-07)

What changed in the last round, and what each change means for security and privacy:

| Change                                                    | New data or surface                                                                                                                                                                                                        | Finding                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| --------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Sync clash guard (PV-080)                                 | Local keys `pv:lkg:h` (content hash), `pv:lkg:d` (prompt ids), `pv:writing` (timestamp), `pv:sync-recovery` (prompts kept after a clash, counts); in sync, `baseHash` (hash of the previous write) in the library metadata | All in `chrome.storage.local`, never synced. Recovered prompts are added as device-only, so a clash can never push one device's private prompt to the other. A prompt another device made device-only is neither synced nor kept as a copy here (tests; the first version kept a copy, found in self-review and fixed). `baseHash` is a 32-bit FNV-1a hash of the chunk text, the same kind already stored as `hash`, and carries no readable content |
| Undo retry (PV-077)                                       | None: the entry goes back into the existing `chrome.storage.session` list                                                                                                                                                  | Same retention (20 entries, 30 minutes, memory only)                                                                                                                                                                                                                                                                                                                                                                                                  |
| Restore order (PV-079)                                    | None                                                                                                                                                                                                                       | Same validation as before; only the order of the two writes changed                                                                                                                                                                                                                                                                                                                                                                                   |
| On-device AI progress and Stop (PV-085)                   | `monitor` callback on Chrome's own `LanguageModel.create()`; an `AbortSignal`                                                                                                                                              | No new request by the extension. A network probe in real Chrome during `availability()` saw no request from the extension. The model download itself is Chrome's, started only by a click, and was not triggered in this audit                                                                                                                                                                                                                        |
| rem sizing, wrapped labels, popup width (PV-086)          | None                                                                                                                                                                                                                       | CSS only                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| CSV "হ্যাঁ" (PV-081), toast icon (PV-083), Bangla strings | None                                                                                                                                                                                                                       | No change to parsing limits or escaping                                                                                                                                                                                                                                                                                                                                                                                                               |

Re-checked on the final code: no new permission (`manifest.config.ts` unchanged), no `fetch`,
`XMLHttpRequest`, `WebSocket`, `sendBeacon`, `eval`, `new Function` or `innerHTML` in `src/`, no
telemetry, and the AI code never calls an online service. PRIVACY.md lists the new local data and
now says it applies to 1.2.0 (it still said 1.1.0).

Data privacy note: the sync clash recovery keeps copies of prompt text on the device that lost
the clash. That is the user's own text on the user's own device, listed in PRIVACY.md, and it
is removed with the rest of the local data when the extension is uninstalled.

## 1.2.0 final stabilization re-audit (2026-12-07)

Method: source scan of the whole `src/` tree, a read of every changed file, an independent
review of the diff by a separate AI reviewer, unit tests, and real-Chrome runs on local pages
with synthetic data. No external penetration test was done. No real account or user data was
used.

### Checks

| Check                               | Result                                                                                                                                                                                                                                                                                                                     |
| ----------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| New permissions or host permissions | None. `manifest.config.ts` unchanged; `verify:package` pins `contextMenus`, `scripting`, `sidePanel`, `storage` and `<all_urls>`, and fails on anything else                                                                                                                                                               |
| Network calls                       | None in `src/` (`fetch`, `XMLHttpRequest`, `WebSocket`, `sendBeacon`, `EventSource`, `importScripts`). CSP `connect-src 'self'` checked in the package. The test scripts talk only to a local Chrome and a local page server, and are not in the package                                                                   |
| Remote code, `eval`, `new Function` | None. CSP has no remote or `unsafe-eval` script source (checked in the package)                                                                                                                                                                                                                                            |
| HTML injection                      | No `innerHTML`, `outerHTML`, `insertAdjacentHTML` or `document.write` in `src/`                                                                                                                                                                                                                                            |
| Telemetry                           | None                                                                                                                                                                                                                                                                                                                       |
| Message handling                    | The service worker accepts messages only from its own extension (`sender.id`), validates every field's type and size, and never returns error text that contains prompt content                                                                                                                                            |
| Clipboard                           | Read only when the prompt being inserted contains `{{clipboard}}`, at insert time. Written only on a user's Copy                                                                                                                                                                                                           |
| Page reading                        | Only the text before the caret while typing, the selection when the user saves it or inserts a `{{@selection}}` prompt. No page monitoring, no reading of AI responses                                                                                                                                                     |
| Block references                    | Circular references are detected and stopped (`tests/v12-core.test.ts`)                                                                                                                                                                                                                                                    |
| CSV formula injection               | Export neutralizes `= + - @`, tab and CR at a cell start; import removes exactly that mark (real-Chrome round trip)                                                                                                                                                                                                        |
| Undo list (new)                     | `chrome.storage.session`: memory only, not written to disk, cleared when the browser restarts or the extension is reloaded or updated, and not readable by content scripts (Chrome's default; the code never calls `setAccessLevel`). Listed on the Privacy page with Clear and in PRIVACY.md                              |
| Device-only data                    | Never written to `chrome.storage.sync`: raw sync scans after restore and Quick Capture (real Chrome) and with a 1.0.2 or 1.1 device writing (real old code, unit)                                                                                                                                                          |
| On-device AI                        | Uses only Chrome's built-in `LanguageModel` (Gemini Nano), with the same language options in `availability()` and `create()` as Chrome's documentation asks. No server model and no fallback to one: when the API is missing or unavailable, the AI buttons are hidden. Bangla text is refused locally with an explanation |

### Claims checked for accuracy

- "Device-only" is a sync boundary. No string in the UI (English or Bangla), PRIVACY.md or the
  store listing calls it encrypted. Only encrypted backup files are encrypted (AES-GCM, key from
  the passphrase); real-Chrome test: the file contains no prompt text.
- Global variables are described as not encrypted and not a password manager, in the UI and in
  PRIVACY.md.
- Local storage is not encrypted by Prompt Vault; data on the device is protected only as well as
  the user's operating-system account and Chrome profile.

### Findings in this round

| Id     | Severity | Finding                                                         | Status                       |
| ------ | -------- | --------------------------------------------------------------- | ---------------------------- |
| PV-072 | P3       | PRIVACY.md did not list the new Undo list in session memory     | Fixed                        |
| PV-073 | P3       | `verify:package` accepted a package built from uncommitted code | Fixed (`--release` fails it) |
| PV-069 | P2       | A mislabelled 1.1.0 zip with 1.2 code sat in the working folder | Fixed: quarantined, guarded  |

No new P0 or P1. PV-035 (no secret scan on imports, share codes and packs) and PV-045
(variables not encrypted) remain documented.

---

## 1.2.0 update (2026-12-06)

Scope: the 1.2 changes (Quick Capture, workspace extras, packs, CSV, usage history, per-site
rules, new template syntax, popup changes). Same method as the 1.1 audit below: source review,
unit tests against a fake `chrome.storage` that enforces Chrome's quotas, and real-Chrome runs
on local pages with synthetic data only. No real site, account or user data was used.

### Permissions, network and code execution

| Check          | Result                                                                                                                                                                                    |
| -------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Permissions    | Unchanged: `storage`, `contextMenus`, `sidePanel`, `scripting`, `<all_urls>`. Two new keyboard commands need no permission. Quick Capture uses `chrome.windows.create`, which needs none. |
| Network        | No `fetch`, `XMLHttpRequest`, `WebSocket` or `sendBeacon` in `src/` (source scan). Extension-page CSP still `connect-src 'self'`.                                                         |
| Code execution | No `eval` or `new Function`. Templates are filled by a parser; conditionals and filters are a fixed list, not expressions.                                                                |
| HTML injection | All new views build DOM with `h()` and `textContent`. Insight bar widths are set through CSSOM, not markup.                                                                               |
| Telemetry      | None. Usage history and counts are local and each has an off switch.                                                                                                                      |

### New data and how it is protected

| Data                               | Control                                                                                                                                                        | Evidence                                                             |
| ---------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------- |
| Quick Capture source page          | Off by default; when on, only `origin + path` of an http(s) URL, max 500 characters, no credentials, query or fragment                                         | `sanitizeSourceUrl` unit test (token in the query string is dropped) |
| `{{@selection}}`                   | Read from the page only when the prompt being inserted contains it, at insert time, max 20,000 characters                                                      | `src/content/controller.ts` (`SELECTION_MAX`)                        |
| Usage history                      | Prompt id and time only; 7 to 365 days, at most 300 entries; off switch; Clear                                                                                 | Unit tests for retention and clearing                                |
| Global variables                   | Device-only keys never reach sync; secret-looking values trigger a warning; the UI states plainly that values are not encrypted and are not a password manager | Unit test reads raw fake sync storage                                |
| Device-only blocks                 | Never synced, never put in a pack                                                                                                                              | Unit tests for extras split and `buildPack`                          |
| Prompt packs                       | Leave out device-only prompts and blocks, usage, history and variable values (names only)                                                                      | `buildPack` unit test checks the serialized pack                     |
| CSV export                         | Formula-injection neutralized with a leading apostrophe for cells starting `= + - @`, tab, CR                                                                  | Unit test, round trip                                                |
| Imports (CSV, pack, backup extras) | Size limit 5 MB, row cap 20,001, strict per-field validation, prototype-named ids rejected, merges never overwrite existing ids or block keys                  | Unit tests for `parsePack` and `mergeExtras`                         |
| Drafts                             | Editor and capture drafts now in local storage (survive a restart); listed on the Privacy page with Clear                                                      | Privacy page inventory                                               |

### Findings

| Id     | Severity | Finding                                                                                            | Status                                              |
| ------ | -------- | -------------------------------------------------------------------------------------------------- | --------------------------------------------------- |
| PV-041 | P3       | Drafts (editor, Quick Capture) were stored but not listed on the new Privacy page                  | Fixed: inventory row with Clear                     |
| PV-045 | P4       | Variables can hold secrets if a user ignores the warning; they are stored unencrypted like prompts | Documented in the UI, PRIVACY.md and the user guide |

Org guidance check (SSL Wireless): no real card numbers, tokens or credentials appear in code,
templates, tests or documents; the support templates tell the model never to ask for passwords
or full card details. Nothing here collects or transmits payment data.

### Not tested in 1.2

Fuzzing of the CSV parser and pack parser beyond the unit cases; real hostile pages beyond the
synthetic-event checks in the smoke test.

---

# Security and Privacy Audit: Prompt Vault 1.1.0

Scope: the built extension (`dist/`, the packaged zip), its source, and its documentation. All
testing used local pages served from `127.0.0.1` and synthetic data in temporary Chrome profiles.
No third-party site, account or production system was touched. This report contains no prompt
content, passphrase or key material from any real user.

## 1. Attack surface

| Surface                  | Exposure                                                                                                                                                   |
| ------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Permissions              | `storage`, `contextMenus`, `sidePanel`, `scripting`. No `tabs`, `activeTab`, `clipboardRead`, `downloads`, `identity`, `webRequest`, `cookies`, `history`. |
| Host access              | `<all_urls>` for the content script (it must work in any text box). Disclosed in the store listing and PRIVACY.md.                                         |
| Content script           | Runs at `document_start` in all frames, including `about:blank`/`srcdoc` frames (`match_origin_as_fallback`, PV-007). Isolated world.                      |
| External messaging       | None: no `externally_connectable`, no `onMessageExternal`/`onConnectExternal`.                                                                             |
| Web-accessible resources | None. Pages cannot load or fingerprint extension files.                                                                                                    |
| Network                  | None. No `fetch`, XHR, WebSocket, `sendBeacon` or `EventSource` anywhere in `src/`. Extension-page CSP `connect-src 'self'` enforces it.                   |
| Remote code              | None. CSP `script-src 'self'`; no `eval`, `new Function` or `innerHTML` in `src/`.                                                                         |
| Telemetry or analytics   | None. `UNINSTALL_SURVEY_URL` is empty.                                                                                                                     |
| On-device AI             | Chrome's built-in Prompt API (`LanguageModel`), local only, disclosed in PRIVACY.md.                                                                       |

Extension-page CSP (final):
`script-src 'self'; object-src 'none'; base-uri 'none'; connect-src 'self'; frame-src 'none'; form-action 'none'`.
`connect-src`, `frame-src` and `form-action` were added in this audit (defence in depth; no
feature uses them). The CSP does not govern the content script, which runs under the page's CSP
and makes no requests.

URLs found in the bundle: the SVG namespace, the project homepage, a Chrome Web Store link opened
by the user from the rate card, a documentation URL inside a comment string, and `example.com`
as the preview value of `{{@url}}`. None is fetched.

## 2. Findings

| ID     | Area                    | Severity | Status           | Summary                                                                  |
| ------ | ----------------------- | -------- | ---------------- | ------------------------------------------------------------------------ |
| PV-001 | Privacy, sync           | P1       | Fixed (verified) | Import or merge could send a device-only prompt to the Google account.   |
| PV-003 | Data integrity          | P1       | Fixed (verified) | First run wrote an empty library to sync.                                |
| PV-005 | Integrity               | P2       | Fixed (verified) | Mixed chunks from two writes were accepted; now hash-checked.            |
| PV-017 | Privacy                 | P2       | Fixed (verified) | Device-only and synced copies of one id coexisted.                       |
| PV-010 | Injection, prototype    | P3       | Fixed (verified) | `{{constructor}}` read `Object.prototype`; prototype-named ids imported. |
| PV-013 | Sensitive fields        | P3       | Fixed (verified) | Password, PIN, verification fields without `type=password` were active.  |
| PV-022 | Sensitive fields        | P3       | Fixed (verified) | Over-broad matching disabled chat composers (usability, not a leak).     |
| PV-025 | Blocklist bypass        | P3       | Fixed (verified) | A blocked site's `about:blank` popup was not blocked.                    |
| PV-016 | Secret display          | P3       | Fixed (verified) | The secret warning showed part of a password.                            |
| PV-028 | Supply chain (dev only) | P3       | Fixed (verified) | 18 advisories in dev dependencies; `npm audit` now 0.                    |
| PV-035 | Secret hygiene          | P3       | Documented       | Imported, shared or pack content is not scanned for secrets.             |
| PV-S07 | Clipboard               | P4       | Documented       | `{{clipboard}}` triggers Chrome's prompt naming the page's site.         |
| PV-S08 | Enterprise policy       | P4       | Documented       | `disableSync` leaves an earlier synced copy in the account.              |

Details, repro steps and verification for each are in ISSUE_TRACKER.md.

## 3. Verified controls

| Control                                                           | Evidence                                                                | Result |
| ----------------------------------------------------------------- | ----------------------------------------------------------------------- | ------ |
| Device-only prompts never in `chrome.storage.sync`                | audit: raw sync items scanned after import and after restore            | Passed |
| Encrypted backup holds no plaintext                               | audit: titles and bodies searched in the file                           | Passed |
| Encrypted backup format                                           | PBKDF2-SHA-256, 600,000 iterations, random salt, AES-256-GCM, random IV | Passed |
| Wrong passphrase and truncated file refused, library unchanged    | audit                                                                   | Passed |
| Malformed, empty, wrong-shape and oversized imports refused       | audit, `importExport.test.ts`, `data-security.test.ts`                  | Passed |
| Page-fabricated keystrokes ignored (`isTrusted`)                  | smoke E2E "forged keystrokes", content-integration tests                | Passed |
| Message router validates shape and size of every request          | `hardening.test.ts`                                                     | Passed |
| Content scripts never receive full bodies in bulk                 | content-integration test (no `GET_PROMPT` until pick)                   | Passed |
| In-page UI in a closed shadow root; events kept from page scripts | content-integration "isolation" tests                                   | Passed |
| Password fields and recognized sensitive fields ignored           | smoke E2E, unit tests                                                   | Passed |
| Blocklist covers subdomains, embedded frames and opened windows   | unit tests, smoke E2E, audit                                            | Passed |
| Sync status never claims "Sync on" falsely                        | PV-004 test, audit over-quota pill                                      | Passed |
| Diagnostics hold no prompt content                                | code review of the session ring buffer                                  | Passed |
| No console errors on extension pages and the service worker       | audit                                                                   | Passed |

## 4. Data inventory (matches PRIVACY.md)

| Data                                              | Where                    | Leaves the device?                                                             |
| ------------------------------------------------- | ------------------------ | ------------------------------------------------------------------------------ |
| Prompts, categories, settings                     | `chrome.storage.sync`    | Yes, through the user's own Chrome Sync (Google account). Not to Prompt Vault. |
| Device-only prompts                               | `chrome.storage.local`   | No                                                                             |
| Last-known-good copy, selection draft             | `chrome.storage.local`   | No                                                                             |
| Usage stats, history, remembered values, insights | `chrome.storage.local`   | No                                                                             |
| Editor draft, diagnostics                         | `chrome.storage.session` | No; cleared when the browser closes                                            |
| Backups                                           | a file the user saves    | Only where the user puts it                                                    |

Privacy notes for the release:

- Prompt text in sync is protected by Google's account security, not by Prompt Vault's own
  encryption. Users with sensitive prompts should use **This device only**; the UI says so.
- Sensitive-field detection is a heuristic (PV-013, PV-022); PRIVACY.md now says so instead of
  promising it.
- Users in regulated environments (for example payment or banking staff) should not store card
  data, credentials or customer personal data in prompts at all; the editor's secret warning
  helps but is not a data-loss-prevention control. Administrators can block sites and disable
  sync through the managed policy (`managed_schema.json`).

## 5. Not tested

- Real Chrome Sync across two signed-in devices (needs accounts).
- Behaviour under a hostile extension sharing the page (out of scope for MV3 isolation).
- Fuzzing of the importer beyond the crafted cases and property tests.
- A third-party penetration test.
