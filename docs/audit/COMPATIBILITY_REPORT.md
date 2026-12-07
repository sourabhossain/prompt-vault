# Compatibility Report: Prompt Vault 1.2.0 (with the 1.1.0 baseline)

## 1.2.0 final stabilization (2026-12-07)

Two kinds of evidence are kept apart on purpose. **Real site** means the real website, signed
in, in a real browser. **Local fixture** means a page served from this machine that imitates an
editor type. Local fixture results are never reported as real-site results.

Environment: Google Chrome 158 (headless, `--headless=new`) on Linux 6.8. No test accounts were
provided for any site, so no real site was opened. No message, email or AI prompt was submitted
anywhere.

### Real-site matrix

| Site                               | Trigger list | Insert | Fill-in form | Quick Capture | Status                                                                                 |
| ---------------------------------- | ------------ | ------ | ------------ | ------------- | -------------------------------------------------------------------------------------- |
| ChatGPT                            | -            | -      | -            | -             | Blocked by environment (no approved test account)                                      |
| Claude                             | -            | -      | -            | -             | Blocked by environment (no approved test account)                                      |
| Gemini                             | -            | -      | -            | -             | Blocked by environment (no approved test account)                                      |
| Gmail compose                      | -            | -      | -            | -             | Blocked by environment (no approved test account)                                      |
| Perplexity, Copilot                | -            | -      | -            | -             | Blocked by environment                                                                 |
| Outlook web, GitHub, Notion, Slack | -            | -      | -            | -             | Blocked by environment                                                                 |
| Google Docs                        | n/a          | n/a    | n/a          | -             | Requires human verification that the extension stays out (PV-038 logic is unit-tested) |

Every row: Requires human verification. Steps: MANUAL_TESTING.md section 4. Do not press Send in
any of these tests.

### Local fixture matrix (this machine, real Chrome, built extension)

| Editor type or flow                                                         | Evidence                   | Result                                 |
| --------------------------------------------------------------------------- | -------------------------- | -------------------------------------- |
| `<textarea>`, `<input>` with `maxlength`, password excluded                 | `e2e-smoke`, `e2e-audit`   | Passed                                 |
| Plain `contenteditable`, after Bangla text                                  | `e2e-smoke`, `e2e-audit`   | Passed                                 |
| `srcdoc` iframe editor, `about:blank` window                                | `e2e-audit`                | Passed                                 |
| Page that steals typing ("type anywhere")                                   | `e2e-smoke` fill-in form   | Passed                                 |
| Per-site pause and trigger                                                  | `e2e-smoke`                | Passed                                 |
| Quick Capture from the popup button (Bangla, 99,000 chars, restricted page) | `e2e-features`             | Passed                                 |
| Bulk actions, CSV, packs, workflows, backup and restore                     | `e2e-features` (56 checks) | Passed                                 |
| Workflow progress across a browser restart                                  | `e2e-features`             | Passed                                 |
| Keyboard, focus, dialogs, reflow at 320 and 640 px, Chrome font size 24 px  | `e2e-a11y` (36 checks)     | Passed                                 |
| Two devices saving on top of the same version (sync clash)                  | `tests/sync-clash.test.ts` | Passed (simulated sync, not a browser) |
| ProseMirror-like editor, open shadow DOM, top-layer dialogs                 | jsdom tests                | Passed (simulated, not a browser)      |

The context-menu entry and the Quick Capture keyboard shortcut were not driven: headless Chrome
has no context menu and reports commands as unassigned. Both call the same capture code the
popup button uses, which was driven. Status: Requires human verification.

### Platforms

| Platform                      | Status                                                                                  |
| ----------------------------- | --------------------------------------------------------------------------------------- |
| Linux, Chrome 158             | Passed (everything above)                                                               |
| Windows 10 and 11             | Blocked by environment (no Windows machine). Manual steps: MANUAL_TESTING.md section 14 |
| macOS                         | Blocked by environment (no Mac). Manual steps: MANUAL_TESTING.md section 14             |
| ChromeOS, Edge, Brave         | Blocked by environment                                                                  |
| Chrome 116 (declared minimum) | Blocked by environment (only Chrome 158 installed)                                      |
| On-device AI (Gemini Nano)    | Blocked by environment: see below                                                       |

No claim is made about any platform marked Blocked.

On-device AI probe (headless Chrome 158, extension page, final quality gate): `availability()`
with the same options the extension uses reports `downloadable` for English, Spanish, Japanese,
German and French, and `unavailable` for Bangla, so Chrome itself confirms the Bangla limit
(PV-047). The probe made no network request from the extension. No model download was started
(it needs the owner's approval and can be large), so generation, download progress and Stop
were tested with a stand-in `LanguageModel` in unit tests, not with Chrome's model (HV-12). Without the API the
AI buttons are hidden; while the model is not downloaded the editor says the first use downloads
it (PV-078).

CSS added in this round (`rem`, `min()`, `overflow-wrap: anywhere`) works in Chrome 80 and
later, inside the declared minimum of Chrome 116. The AI `monitor` option is used only where
Chrome provides the Prompt API; elsewhere the AI buttons stay hidden as before.

### Versions on one Chrome Sync account

Simulated with the real 1.0.2 and 1.1.0 storage code (MIGRATION_TEST_REPORT.md): passed.
Real two-device sync: Requires human verification.

## 1.2.0 update (2026-12-06)

Nothing below is claimed beyond what was run. Environment unchanged: Chrome 158 headless, Linux.

| Item                                                                    | Status                                                                                               |
| ----------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| Per-site pause on a local page (trigger silenced, then restored)        | Passed (E2E)                                                                                         |
| All 17 options views render without errors                              | Passed (E2E)                                                                                         |
| Popup, side panel, onboarding with 1.2 changes                          | Passed (E2E smoke 39 / 39)                                                                           |
| Restart, backup and restore, 1,001-prompt scale, service-worker restart | Passed (audit 30 / 30)                                                                               |
| Quick Capture window (context menu, command, popup button)              | Not Tested in a real browser (unit tests only)                                                       |
| New fill-in field kinds (checkbox, number, date, required)              | Passed (jsdom tests); not driven on a real page                                                      |
| On-device AI (Gemini Nano) variation                                    | Not Tested: the model is not available in headless Chrome                                            |
| Chrome 116 (minimum): APIs used by 1.2                                  | Not Tested. `chrome.sidePanel.open` needs 116, `chrome.windows.create` and `Object.hasOwn` are older |
| A 1.1 device and a 1.2 device on the same Chrome Sync                   | Not Tested (design in MIGRATION_STRATEGY.md)                                                         |
| Real sites (ChatGPT, Claude, Gemini, Gmail, Docs, Notion, Slack, ...)   | Not Tested, same as 1.1                                                                              |
| Windows, macOS, ChromeOS, Edge, Brave                                   | Not Tested                                                                                           |

---

# Compatibility Report: Prompt Vault 1.1.0

Status values: **Passed** (tested here, works), **Passed (simulated)** (a local page that imitates
the editor type), **Not Tested** (could not be tested in this environment), **N/A**.

Environment: Google Chrome 158.0.8127.107 headless on Linux 6.8. Minimum supported Chrome: 116
(declared; not run on 116).

## 1. Editor types (local test pages and jsdom)

| Editor type                                              | Evidence                                                             | Status             |
| -------------------------------------------------------- | -------------------------------------------------------------------- | ------------------ |
| `<textarea>`                                             | smoke E2E, audit                                                     | Passed             |
| `<input type=text>` incl. `maxlength`                    | smoke E2E, audit (PV-009)                                            | Passed             |
| `<input type=password>` and sensitive fields             | smoke E2E (ignored), unit tests                                      | Passed             |
| Plain `contenteditable`                                  | smoke E2E (after Bangla text), audit (PV-011)                        | Passed             |
| `srcdoc` iframe editor (classic rich text)               | audit (PV-007)                                                       | Passed             |
| `about:blank` window opened by a page                    | audit (control run)                                                  | Passed             |
| Open Shadow DOM inputs                                   | unit tests                                                           | Passed (jsdom)     |
| ProseMirror-like editor (ChatGPT, Claude style)          | `prosemirror-surface.test.ts`                                        | Passed (simulated) |
| Page that steals typing ("type anywhere")                | smoke E2E fill-in form                                               | Passed (simulated) |
| Modal dialogs (top layer)                                | unit tests                                                           | Passed (jsdom)     |
| Google Docs (canvas editor, `about:blank` typing iframe) | detected as unsupported, the extension stays out (PV-038 unit tests) | Passed (simulated) |

## 2. Real sites

None of these were tested: no accounts are available here and the browser is headless. Each needs
the manual pass in MANUAL_TESTING.md before or right after release.

| Site                         | Status     |
| ---------------------------- | ---------- |
| ChatGPT (chatgpt.com)        | Not Tested |
| Claude (claude.ai)           | Not Tested |
| Gemini (gemini.google.com)   | Not Tested |
| Perplexity, Copilot, Grok    | Not Tested |
| Gmail compose                | Not Tested |
| Google Docs                  | Not Tested |
| Outlook web                  | Not Tested |
| GitHub (issues, PR comments) | Not Tested |
| Notion                       | Not Tested |
| Slack web                    | Not Tested |

## 3. Platforms and languages

| Item                                       | Status                                         |
| ------------------------------------------ | ---------------------------------------------- |
| Linux, Chrome 158                          | Passed                                         |
| Windows, macOS                             | Not Tested                                     |
| ChromeOS                                   | Not Tested                                     |
| Chrome 116 (minimum)                       | Not Tested                                     |
| Edge, Brave and other Chromium browsers    | Not Tested                                     |
| English UI                                 | Passed                                         |
| Bangla UI (no untranslated keys)           | Passed                                         |
| Bangla, emoji ZWJ, flags in prompts        | Passed (unit property test, audit)             |
| Bangla IME composition                     | Passed (simulated events), real IME Not Tested |
| Keyboard shortcut Alt+Shift+P              | Blocked (headless reports it "not set")        |
| Screen reader (NVDA, VoiceOver, ChromeVox) | Not Tested                                     |

## 4. Lifecycle

| Scenario                                     | Status                                                                 |
| -------------------------------------------- | ---------------------------------------------------------------------- |
| Fresh install                                | Passed                                                                 |
| Install or update reaching already-open tabs | Passed (smoke E2E)                                                     |
| Service worker terminated, then used         | Passed (audit)                                                         |
| Browser restart                              | Passed (audit; unpacked re-load, same id)                              |
| Multiple tabs, settings applied live         | Passed (smoke E2E custom trigger, blocklist)                           |
| Update from 1.0.x through the Web Store      | Not Tested (no published build to update from); migrations unit-tested |
