# Manual Regression: Prompt Vault 1.2.0

**What is already automated** (runs in CI on every push):

- 1.2 automation added in the final stabilization round (real Chrome, built extension):
  `npm run test:e2e:features` (56 checks: Quick Capture, bulk actions, CSV and packs,
  workflows with a browser restart, backup and restore, Undo across a reload) and
  `npm run test:e2e:a11y` (36 checks: keyboard walk, focus, dialogs, reflow, Chrome's
  "Very large" font size, reduced motion, field contrast, and an axe scan when `AXE_PATH` points at axe-core). `npm run bench`
  measures load and search timings.
- `npm test`: 531 unit and integration tests (the 1.1 list below, a simulated two-device sync clash, plus 1.2 features and the
  real 1.0.2 and 1.1.0 storage code run against 1.2 data) through the real message router and storage
  layer: trigger and keys, expander, variable forms, the focus-icon modes, blocklist and
  managed policy, sensitive fields, Unicode-exact replacement (Bangla, emoji ZWJ, with a
  property test), the Trash, history, device-only prompts, the quota fallback, crypto, share
  codes, import modes, and i18n completeness.
- `npm run test:e2e`: real Chrome, built extension. Loads unpacked, onboarding opens, a prompt
  is created through the popup UI, then: `//` + Tab in a textarea, **Ctrl+Z undo**, a
  contenteditable after Bangla text, a password field ignored, the expander, a fill-in form
  on a page that steals typing (ChatGPT-style), usage recorded, the side panel, all options
  views, the trigger reopening after Esc and a page-cleared field, the keyboard shortcut and
  browse (search, fill-in, Esc, Alt+Enter pin), delete with Undo, Trash restore, a duplicate
  shortcut blocked in the editor, a 20,000-character prompt, a custom trigger applied to an
  open tab, the blocklist on and off, the dark theme, the Bangla UI, keystrokes forged by a page script being ignored, and an
  install or update reaching tabs that were already open (39 checks).
- `node scripts/e2e-audit.mjs dist`: a deeper real-Chrome audit across three profiles (edge-case
  import, plain and encrypted export, restore into a new profile, browser restart, service
  worker termination, a 1,000-prompt library, `srcdoc` and `about:blank` frames, timings and a
  DOM-node check against a control). Results land in `node_modules/.cache/audit/`.

**Release sign-off checklist:** `docs/HUMAN_VERIFICATION_CHECKLIST.md` (HV-01 to HV-13: real
sites, two-device sync, Windows, macOS, the oldest supported Chrome, NVDA, VoiceOver, native
Bangla review, the AI model download and the final package). This file is the detailed
regression list behind it.

**What still needs a human:** real third-party editors (state registration, re-render, send),
caret geometry and visual polish, clipboard permission prompts, OS-level behaviour (macOS
Option-key shortcuts, reduced motion, forced colors) and the store assets. Run this list on
the **packaged** build.

**Setup**

1. `npm run package` and confirm it prints `[package] OK: release/prompt-vault-1.2.0.zip …`,
   then `npm run verify:package` (add `-- --release` for the upload build: it must come from a
   clean, committed tree). Never use any zip under `release/quarantine/` or
   `release/superseded/`.
2. Unzip it (or use `dist/`), open `chrome://extensions`, enable Developer mode and choose
   **Load unpacked**.
3. Confirm the service worker registers with **no errors**.
4. Diagnostics: **Options → About → Copy diagnostics** copies a JSON log of event names only
   (for example `insert-manual-tier` or `insert-fallback-copy`). Paste it into the row notes
   when something fails.

**Five-point editor criteria** (§4): **(1)** the text replaces `//query` visibly, **(2)** the
app registered it (the send button enables), **(3)** sending transmits the text, **(4)** the
text survives a re-render, **(5)** Ctrl+Z behaves reasonably.

Legend: ⬜ not run · ✅ pass · ❌ fail (add details and the diagnostics). Run top to bottom.

---

## 1. First run and update

- ⬜ A fresh install opens onboarding (and only on install). The playground accepts `//` +
  Tab. The checklist ticks: try it, pin to toolbar, starter pack, shortcut
- ⬜ Installing the starter pack twice adds nothing the second time
- ⬜ Updating from 1.0.x shows the **What's new** card in the popup and a badge on the icon.
  Dismissing it clears both. A patch update (1.1.0 → 1.1.1) shows nothing
- ⬜ An empty library: popup empty state with **Create your first prompt**; `//` on a page
  shows "No prompts yet…" without crashing

## 2. Plain fields

- ⬜ `//` opens at the caret. Typing filters with match highlighting, and arrows move the
  highlight
- ⬜ With an **empty query nothing is highlighted**: Enter goes to the page (new line or send),
  and Tab inserts the first prompt
- ⬜ With a query the first match is highlighted, and Enter inserts it. With **Settings →
  Accept with: Tab only**, Enter always goes to the page
- ⬜ Esc closes. Continuing to type the same token (for example a URL path) does not reopen
  the list, but a new `//` elsewhere does
- ⬜ `see https://site/path`: the list closes once multi-word text has no match
- ⬜ **Ctrl+Z** after inserting restores `//query`
- ⬜ Password, one-time-code and card-number fields: nothing happens

## 3. Expander and command

- ⬜ A prompt with shortcut `hi`: `//hi` + space expands instantly. `//hint` does not
- ⬜ `Alt+Shift+P` in a field opens browse and inserts into that field. With no field focused,
  it opens browse in **copy mode**, and picking a prompt copies it with a toast
- ⬜ The shortcut can be rebound at `chrome://extensions/shortcuts`, and the popup footer shows
  the current binding

## 4. AI chats and rich editors (five-point)

- ⬜ **claude.ai (MUST PASS)**: (1)⬜ (2)⬜ (3)⬜ (4)⬜ (5)⬜
- ⬜ **chatgpt.com (MUST PASS)**: (1)⬜ (2)⬜ (3)⬜ (4)⬜ (5)⬜
- ⬜ **gemini.google.com**: (1)⬜ (2)⬜ (3)⬜ (4)⬜ (5)⬜
- ⬜ **Gmail compose**: (1)⬜ (2)⬜ (3)⬜ (4)⬜ (5)⬜
- ⬜ **LinkedIn post or comment**: (1)⬜ (2)⬜ (3)⬜ (4)⬜ (5)⬜
- ⬜ **A modal dialog editor** (any site with a `<dialog>` composer): the popup appears above
  the dialog and is clickable
- ⬜ **Unsupported** (Google Docs, Monaco or CodeMirror): no corruption. If insertion is
  refused, the text is **copied with a toast** and is never lost

## 5. Popup and side panel

- ⬜ Clicking a prompt inserts it into the page's focused field and the popup closes
- ⬜ With no focused field, on `chrome://` pages or in the Web Store, it **copies with an
  explanatory toast** instead
- ⬜ The side-panel button opens the panel. Clicking a prompt there inserts it into the page
  and keeps the panel open
- ⬜ `/` focuses search and `n` opens a new prompt. Search filters live
- ⬜ Delete moves the prompt to the Trash with an **Undo** toast, and Undo restores it
- ⬜ Editor autosave: start a prompt, click outside so the popup closes, reopen it, and the
  **Resume draft** card restores the text
- ⬜ The sync pill shows Synced, or Local with a reason. Clicking it opens Data & sync

## 6. Templates and the fill-in form

- ⬜ `{{name=friend}}` is prefilled. `{{notes:long}}` is a textarea (Enter adds a new line,
  Ctrl/⌘+Enter inserts). `{{tone:formal|casual}}` is a dropdown
- ⬜ Remembered values prefill the next time. **Settings → Remember values** off, and its
  **Clear**, both work
- ⬜ `{{clipboard}}`: the preview is **masked** until you click Show. If permission is denied,
  a note appears and an empty value is inserted
- ⬜ `{{cursor}}` places the caret exactly, including after Bangla or emoji text
- ⬜ `{{@date:DD MMM YYYY}}`, `{{@time}}`, `{{@url}}` and `{{@title}}` resolve, and the
  editor's preview shows them
- ⬜ Enter on **Cancel** cancels. Esc returns focus to the field. The host page never submits

## 7. Options: library and editor

- ⬜ The two-pane library: list, editor, tag chips, and the Pinned, Unused and Trash views with
  counts
- ⬜ Editor: syntax highlighting stays aligned while typing and scrolling. Insert-variable menu,
  character and token count, and live preview all work
- ⬜ A duplicate or invalid shortcut is flagged inline. A new category can be created from the
  editor
- ⬜ The secret warning appears for a test card number such as `[PLACEHOLDER]` (use a
  Luhn-valid **test** number, never a real card) and offers **Keep on this device only**
- ⬜ History: edit the body twice, open History, restore an earlier version
- ⬜ Unsaved changes: navigating away asks before discarding
- ⬜ On-device AI (only where Chrome offers the built-in model): Improve, Suggest title and
  Suggest tags. They are hidden where unavailable

## 8. Data and sync

- ⬜ Export (plain) and **Export (encrypted)**: the passphrase needs at least 8 characters and
  must be entered twice
- ⬜ Import the encrypted file: a wrong passphrase gives an inline error and you can retry. The
  right one shows the preview
- ⬜ The import preview shows the add, update and skip counts and, for **Replace**, the number
  moved to the Trash. Cancel changes nothing
- ⬜ A share code copied from the editor and pasted under **Add from code** adds the prompt. A
  colliding shortcut is dropped
- ⬜ Quota: importing a very large library falls back to Local with a warning. Delete some
  prompts, choose **Try sync again** and it returns to Synced with nothing lost

## 9. Settings, blocklist, policy

- ⬜ Trigger `;;`: works immediately on open pages (no reload). Single `/` shows the localized
  warning. Empty, space or 4+ characters show localized errors
- ⬜ Blocklist: pasting a full URL normalizes it, and the site plus its iframes go quiet
  immediately
- ⬜ Focus icon modes all, allowlist and off. Theme light, dark, auto; density compact,
  comfortable
- ⬜ **Managed policy** (set via `chrome://policy` test policies or the
  `3rdparty.extensions.<id>` registry or JSON): `forcedBlocklist` sites are locked in the list,
  and `disableClipboardVariable` and `disableRememberValues` take effect

## 10. Localization

- ⬜ Start Chrome with `--lang=bn`: every surface is in Bangla with no English leftovers or raw
  keys, and Bangla line-height looks right
- ⬜ Plurals read naturally in both languages (1 prompt / 2 prompts)
- ⬜ The store listing strings fit (a unit test enforces 132 characters)

## 11. Accessibility

- ⬜ Every surface is fully keyboard-operable, with visible focus rings
- ⬜ A screen reader (NVDA or VoiceOver) announces the result count, the position while
  arrowing, "Inserted", and toasts
- ⬜ Reduced motion: no animations. Forced colors: the selection is still visible
- ⬜ Contrast AA in light and dark, especially muted meta text and footer hints

## 12. Visual audit (light and dark, every surface)

- ⬜ In-page popup (list, browse with preview pane ≥ 820 px, form, toast, insert pulse) follows
  the page theme
- ⬜ Popup, side panel, options, onboarding and dialogs: one primary action per view, danger
  colour only for destructive actions, no layout shift, no horizontal scroll
- ⬜ macOS: Option+C in browse copies and does not type "ç"

## 13. 1.2 features by hand (things headless Chrome cannot drive)

- ⬜ Select text on a normal page, right-click **Save selection to Prompt Vault**: the capture
  window opens with exactly the selected text (try Bangla and a long article)
- ⬜ The Quick Capture keyboard shortcut (see `chrome://extensions/shortcuts`) does the same
- ⬜ Select text inside an iframe editor and capture from the toolbar button: the iframe's text
  arrives, not text selected earlier in the top page
- ⬜ Options: bulk-move 3 prompts, reload the page, press Ctrl+Z: they move back; a prompt you
  edited in between keeps your edit and the toast says so
- ⬜ Start a workflow, close Chrome completely, reopen: **Continue** is offered at the same step
- ⬜ On-device AI (only where Chrome offers Gemini Nano): Improve on an English prompt works;
  Bangla text shows the "not supported" note; with the model unavailable the AI row is hidden

## 14. Windows and macOS

Not run by the automated audit (Linux only). Run §1 to §5 and §13 on each, then:

- ⬜ Windows 10 or 11, Chrome stable: `//` list and insert in Notepad-like textareas on a
  site; IME (Bangla Avro or Windows Bangla keyboard) composition is not interrupted
- ⬜ Windows: high-contrast (forced colors) mode keeps the selected row and focus visible
- ⬜ macOS: Cmd+Z in the options page runs Undo; Option-key shortcuts in browse do not type
  characters; VoiceOver reads the list (§11)
- ⬜ Both: popup, side panel and options at 200% browser zoom have no horizontal scrolling

## Sign-off

**1.2.0 is accepted when** CI is green, §1 to §3, §5 to §11 and §13 pass, and **§4 claude.ai
and chatgpt.com** meet all five criteria (never press Send with real content). Record any ❌ with the diagnostics JSON. Recapture store
screenshots (STORE_LISTING.md) from this build, including one with the Bangla UI.
