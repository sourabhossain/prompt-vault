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
