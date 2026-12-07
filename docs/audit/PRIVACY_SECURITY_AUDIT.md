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
