# Human Verification Checklist: Prompt Vault 1.3.0

These checks need a person, real accounts or another operating system, so the automated
audit could not run them. Each one says what you need, what to do, what should happen, what
counts as a failure, what to save as evidence, and how serious a failure is.

**Before you start**

- Use the release package: `release/prompt-vault-1.3.0.zip`, built from a committed tree, with
  `npm run verify:package -- --release` passing. Note its SHA-256 at the top of your results.
  Never use a zip from `release/quarantine/` or `release/superseded/`.
- Current release candidate: version 1.3.0. Its commit and SHA-256 are recorded in
  `docs/audit/RELEASE_READINESS.md` and `release/SHA256SUMS` once the package is built from the
  committed tree. Check it with `sha256sum release/prompt-vault-1.3.0.zip` before you start. If
  the SHA-256 differs, the package was rebuilt: use the value in `release/SHA256SUMS` and redo
  any check already run on the old package.
- Use a test Chrome profile and test accounts, not your everyday profile.
- **Never press Send, Post or Submit with real content.** Every check below stops before sending.
  The only exception is HV-01 to HV-04 step S13, which is optional and uses a harmless test
  message in a test conversation.
- When something fails: Options, then About, then **Copy diagnostics**, and paste the result
  into the notes. It lists event names only, never prompt text.

**Severity if failed**

| Level | Meaning                                                                        |
| ----- | ------------------------------------------------------------------------------ |
| P0    | Data loss or a privacy leak. Do not release.                                   |
| P1    | A core action (insert, save, sync) fails on a main site or OS. Do not release. |
| P2    | A feature fails but the text is never lost (for example it is copied instead). |
| P3    | Cosmetic or rare.                                                              |

**Results summary** (fill in as you go)

| Test                               | Result                        | Tester and date | Evidence file |
| ---------------------------------- | ----------------------------- | --------------- | ------------- |
| HV-01 ChatGPT                      | ☐ Pass ☐ Fail                 |                 |               |
| HV-02 Claude                       | ☐ Pass ☐ Fail                 |                 |               |
| HV-03 Gemini                       | ☐ Pass ☐ Fail                 |                 |               |
| HV-04 Gmail                        | ☐ Pass ☐ Fail                 |                 |               |
| HV-05 Two-device Chrome Sync       | ☐ Pass ☐ Fail                 |                 |               |
| HV-06 Windows                      | ☐ Pass ☐ Fail                 |                 |               |
| HV-07 macOS                        | ☐ Pass ☐ Fail                 |                 |               |
| HV-08 Minimum Chrome version (116) | ☐ Pass ☐ Fail                 |                 |               |
| HV-09 NVDA (Windows)               | ☐ Pass ☐ Fail                 |                 |               |
| HV-10 VoiceOver (macOS)            | ☐ Pass ☐ Fail                 |                 |               |
| HV-11 Native Bangla review         | ☐ Pass ☐ Fail                 |                 |               |
| HV-12 On-device AI                 | ☐ Pass ☐ Fail ☐ Not available |                 |               |
| HV-13 Final packaged extension     | ☐ Pass ☐ Fail                 |                 |               |
| HV-14 Site on a real phone         | ☐ Pass ☐ Fail                 |                 |               |
| HV-15 Site in Safari and Firefox   | ☐ Pass ☐ Fail                 |                 |               |
| HV-16 Site with a screen reader    | ☐ Pass ☐ Fail                 |                 |               |
| HV-17 Site after deploy            | ☐ Pass ☐ Fail                 |                 |               |
| HV-18 Native review of bn/ page    | ☐ Pass ☐ Fail                 |                 |               |

---

## Test prompts (create these once)

Open the toolbar popup, choose **New prompt**, and save these three:

1. Title `PV multi`, shortcut `pvm`, body:

   ```text
   First line
   Second line
   {{cursor}}
   ```

2. Title `PV vars`, shortcut `pvv`, body: `Hello {{name}}, please reply in a {{tone:formal|casual}} tone.`
3. Title `PV বাংলা`, shortcut `pvb`, body: `নমস্কার {{নাম}}, আপনার বার্তাটি পেয়েছি। 🙂👍🏽`

## Real-site procedure (used by HV-01 to HV-04)

Run each step in the site's main message box. Write ✅ or ❌ next to each step number in the
site's result line.

| Step | Do this                                                                                      | Expected result                                                                                      |
| ---- | -------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| S1   | Click the message box and type `//`                                                          | The Prompt Vault list opens next to the caret                                                        |
| S2   | Type `multi`, use the arrow keys, press Tab                                                  | The highlight moves with the arrows; `//multi` is replaced by the two lines, caret on the third line |
| S3   | Type `//pvm` and a space                                                                     | The prompt appears at once (shortcut expansion)                                                      |
| S4   | Type `//vars`, press Tab, fill `name` and pick `casual`, press Enter                         | A small form opens; the finished sentence is inserted with your values                               |
| S5   | Type some words first, then `//multi` and Tab                                                | Your words stay; only `//multi` is replaced                                                          |
| S6   | Put the caret in the middle of existing text and insert                                      | Text before and after the caret is unchanged; caret ends after the inserted text                     |
| S7   | Switch to a Bangla keyboard (Avro or Google Input Tools), type a Bangla word, then `//বাংলা` | Composition is not interrupted; the Bangla prompt inserts with the emoji intact                      |
| S8   | Press Ctrl+Z (Cmd+Z on Mac) after an insertion                                               | The insertion is undone, or the site's own undo behaves sensibly; nothing else is lost               |
| S9   | Press Alt+Shift+P                                                                            | The browse list opens; search, preview and insert work                                               |
| S10  | Options, Settings: change the trigger to `;;`, back on the site type `;;`                    | The list opens with the new trigger (change it back afterwards)                                      |
| S11  | Select a sentence on the page, right-click, **Save selection to Prompt Vault**               | Quick Capture opens with exactly that sentence; saving adds it to the library                        |
| S12  | After an insertion, check that the site's Send button became active                          | The site has registered the text (Send enabled), but **do not press it**                             |
| S13  | Optional, test conversation only: send a harmless test message such as `test`                | The sent message contains exactly the inserted text                                                  |
| S14  | Reload the page with a draft in the box; also resize the window                              | The site keeps or drops its draft as it normally does; no Prompt Vault errors; layout not broken     |

**Failure signs:** text inserted twice or in the wrong place; the site does not register the text
(Send stays disabled, or the text disappears when you click elsewhere); the list does not open;
existing text is changed; Bangla letters broken apart; the page layout breaks; a red error from
Prompt Vault on `chrome://extensions`.

**Evidence:** a screen recording of S1 to S9 (no personal content visible), the diagnostics JSON
for any failure, and the Chrome version (`chrome://version`).

## HV-01 Real ChatGPT

- **Environment:** a test ChatGPT account at chatgpt.com, Chrome stable, the release package.
- **Steps:** the real-site procedure S1 to S14 in a new chat.
- **Expected:** every step as in the table.
- **Severity if failed:** S1 to S6 or S12: P1 (core insertion on a main site; the listing may
  name a site only after it passes). S7 to S11: P2. S13 and S14: P2.
- Result: S1 ☐ S2 ☐ S3 ☐ S4 ☐ S5 ☐ S6 ☐ S7 ☐ S8 ☐ S9 ☐ S10 ☐ S11 ☐ S12 ☐ S13 ☐ S14 ☐

## HV-02 Real Claude

- **Environment:** a test Claude account at claude.ai, Chrome stable, the release package.
- **Steps:** S1 to S14 in a new chat.
- **Severity if failed:** as HV-01.
- Result: S1 ☐ S2 ☐ S3 ☐ S4 ☐ S5 ☐ S6 ☐ S7 ☐ S8 ☐ S9 ☐ S10 ☐ S11 ☐ S12 ☐ S13 ☐ S14 ☐

## HV-03 Real Gemini

- **Environment:** a test Google account at gemini.google.com.
- **Steps:** S1 to S14 in a new chat.
- **Severity if failed:** as HV-01.
- Result: S1 ☐ S2 ☐ S3 ☐ S4 ☐ S5 ☐ S6 ☐ S7 ☐ S8 ☐ S9 ☐ S10 ☐ S11 ☐ S12 ☐ S13 ☐ S14 ☐

## HV-04 Real Gmail

- **Environment:** a test Google account; Gmail, **Compose**, addressed to yourself.
- **Steps:** S1 to S14 in the message body, plus: insert into the **Subject** field (plain field).
  For S13, only send to your own test address.
- **Expected extra:** line breaks from `PV multi` become separate lines in the email body.
- **Severity if failed:** as HV-01.
- Result: S1 ☐ S2 ☐ S3 ☐ S4 ☐ S5 ☐ S6 ☐ S7 ☐ S8 ☐ S9 ☐ S10 ☐ S11 ☐ S12 ☐ S13 ☐ S14 ☐ Subject ☐

**If any of HV-01 to HV-04 fails at P1:** fix it before upload. The listing and store images do
not name any site in 1.3.0; do not add a site's name unless its check passes.

## HV-05 Two-device Chrome Sync

- **Environment:** two computers, or two Chrome profiles on one computer, signed into the
  **same test Google account** with sync on (Settings, You and Google, Sync: Extensions on).
- **Steps:**
  1. Device A: install the release package. Create prompts `Sync 1`, `Sync 2`, `Sync 3`.
  2. Device B: install the release package. Wait up to 5 minutes. All three prompts arrive.
  3. B: edit `Sync 1`'s text; put `Sync 2` in a new workspace; mark `Sync 3` **device-only**.
  4. A: the edit and the workspace arrive; `Sync 3` disappears from A's list (it now lives on B
     only), and A shows **no** "changes were kept" notice and no device-only copy of `Sync 3`.
  5. A: delete `Sync 1`. B: it moves to B's Trash, and Restore on B brings it back on both.
  6. Concurrent: disconnect B from the network. Edit `Sync 2` on A and differently on B. Reconnect B.
  7. Offline: with B offline, create `Offline 1` on B. Reconnect. It arrives on A.
  8. Mixed version: on A, remove the extension and install **1.0.2 from the Chrome Web Store**.
     On A edit `Sync 2`. On B (1.2) the edit arrives and `Sync 2` **keeps its workspace**. Then
     let A update to 1.2 (or load the release package) and confirm nothing changes.
  9. Backup: on B, Data, Export a backup. On A (1.2), Import it in **Update** mode. Nothing is
     duplicated, workspaces stay.
- **Expected:** steps 2 to 9 as written. In step 6, Chrome Sync keeps one device's version. On
  the device whose edit did not win, a notice says changes were kept, and that prompt's
  **Earlier versions** list holds its text (Restore brings it back). A prompt created offline
  in step 7 that a clash removed stays on that device as a device-only prompt.
- **Failure signs:** a prompt missing on one device after 10 minutes; a device-only prompt
  appearing on the other device (**P0**); in step 4, A keeping a copy of `Sync 3` (**P1**); workspace lost in step 8; duplicates in step 9; the
  Data page saying "Sync pending" for more than 10 minutes while online.
- **Evidence:** screenshots of both libraries after steps 4, 6, 8 and 9; the Data page sync
  status on both devices; diagnostics JSON.
- **Severity if failed:** device-only leak P0; lost prompt or workspace P1; slow sync P3.

## HV-06 Windows compatibility

- **Environment:** Windows 10 or 11, Chrome stable, the release package.
- **Steps:** load the package; run S1 to S6 and S9 on any site's textarea (for example a GitHub
  comment box, without posting); type Bangla with Avro or the Windows Bangla keyboard, then
  insert; open the popup, side panel and options; turn on Windows **high contrast** (Settings,
  Accessibility, Contrast themes) and check that the selected row and focus ring stay visible;
  set Chrome zoom to 200 % and open the popup, side panel and options.
- **Expected:** everything as on Linux; no horizontal scrolling at 200 %; focus visible in high
  contrast; Bangla composition not interrupted.
- **Failure signs:** Alt+Shift+P does nothing or types a character; text inserted in the wrong
  place; invisible focus in high contrast; fonts with boxes instead of Bangla letters.
- **Evidence:** screenshots of the popup and options in normal and high-contrast mode; Windows
  and Chrome versions.
- **Severity if failed:** insertion failure P1; high-contrast focus P2; layout P3.

## HV-07 macOS compatibility

- **Environment:** macOS 13 or later, Chrome stable, the release package.
- **Steps:** as HV-06, plus: in the options page press Cmd+Z after a bulk action (Undo runs); in
  the browse list press the Option-key shortcuts (Option+Enter) and check that no special
  character is typed into the page; System Settings, Accessibility, Display: **Reduce motion**
  on, open the popup (no sliding animation).
- **Expected:** everything as on Linux; Cmd shortcuts instead of Ctrl; no stray characters.
- **Failure signs:** `å` or `ø` typed into the page; Cmd+Z ignored; animations with Reduce motion on.
- **Evidence:** screenshots; macOS and Chrome versions.
- **Severity if failed:** insertion failure P1; shortcut problems P2; motion P3.

## HV-08 Minimum supported Chrome version (116)

- **Environment:** Chrome 116 (for example a portable or archived build in a throwaway profile,
  with updates off). The manifest declares `minimum_chrome_version: 116`.
- **Steps:** load the release package; confirm the service worker starts without errors; run
  S1, S2, S4 and S9 on a plain textarea; open the side panel (Chrome 116 has the side panel
  API); open every options view; export and import a backup.
- **Expected:** all work. Features that need a newer Chrome (on-device AI) are simply hidden.
- **Failure signs:** errors on `chrome://extensions`; a blank options view; the side panel missing.
- **Evidence:** `chrome://version` screenshot, errors copied from `chrome://extensions`.
- **Severity if failed:** P1 if the core fails (then raise `minimum_chrome_version` to the
  oldest version that passes); P2 for a single view.

## HV-09 NVDA screen reader (Windows)

- **Environment:** Windows, NVDA (latest), Chrome stable.
- **Steps:**
  1. Open the toolbar popup (on the New Tab page, where extensions cannot run, Alt+Shift+P
     opens it; on other pages Alt+Shift+P opens the in-page browse list instead, test both).
     Tab to the search box: NVDA reads its label. Arrow down into the list: each row is read
     with its title and position.
  2. In a text field, type `//`: NVDA announces the suggestion list and the selected item as you
     move with the arrows. Press Tab: the insertion is announced.
  3. Insert `PV vars`: the form's fields are read with their labels; Enter submits.
  4. Options: use the skip link (first Tab); move through the library list; open **Empty trash**:
     the dialog is announced with its title, focus is on Cancel, Escape closes it and focus returns.
  5. Delete a prompt: the "moved to Trash" toast is read once, and its Undo button is reachable.
  6. Options, Library: turn on selection, tick two prompts: the count and the bulk toolbar are read.
  7. Workflows: start a workflow; the current step is announced.
- **Expected:** every control has a spoken name; status changes are spoken exactly once.
- **Failure signs:** "button" or "clickable" with no name; silent list; focus lost after a dialog;
  messages read twice.
- **Evidence:** NVDA speech viewer log (Tools, Speech viewer) saved as text.
- **Severity if failed:** an unreachable or unnamed core control P2; double announcements P3.

## HV-10 VoiceOver screen reader (macOS)

- **Environment:** macOS, VoiceOver (Cmd+F5), Chrome stable.
- **Steps:** HV-09 steps 1 to 7 with VoiceOver keys (VO = Control+Option).
- **Expected and failure signs:** as HV-09.
- **Evidence:** a screen recording with VoiceOver captions visible.
- **Severity if failed:** as HV-09.

## HV-11 Native Bangla review

- **Environment:** a native Bangla speaker who knows how software is written in Bangladesh.
- **Steps:** read `docs/l10n/BANGLA_REVIEW.md` (generated by
  `node --experimental-strip-types scripts/l10n-review.mjs`), which has every Bangla text next
  to its English source: UI strings, templates, the starter pack, store listing and screenshot
  captions. Write notes in its "Reviewer note" columns. Then switch Chrome to Bangla (or start
  Chrome with `--lang=bn`) and look at the popup, side panel, options views and the in-page
  list for clipped or overflowing text.
- **Expected:** natural, consistent wording; no clipped Bangla text.
- **Failure signs:** wrong meaning, unnatural phrasing, inconsistent terms, broken conjuncts,
  text cut off.
- **Evidence:** the review file with notes and the sign-off line filled in.
- **Severity if failed:** wrong meaning P2; style P3.
- Until this passes, describe the Bangla text as **Pending Native Review**, never as reviewed.

## HV-12 On-device AI model

- **Environment:** a computer that meets Chrome's requirements for its built-in model (Chrome
  shows them at `chrome://on-device-internals`); enough free disk space; you agree that Chrome
  downloads the model (it can be several gigabytes).
- **Steps:**
  1. Open a prompt in the editor. Before clicking, the editor says the first use starts a
     one-time download done by Chrome.
  2. Click **Improve** on an English prompt. Watch `chrome://on-device-internals` for the download.
  3. While it downloads, the editor shows the percentage and a **Stop** button; Stop ends the
     request. Click Improve again and let it finish; then Improve, Variation, Title and Tags
     each give a result.
  4. Put Bangla text in the body: the AI buttons explain that Bangla is not supported.
  5. Turn the network off and run Improve again: it still works (on-device).
  6. On a computer that does not meet the requirements: the AI row is hidden; everything else works.
- **Expected:** as written; no request to any server other than Chrome's own model download.
- **Failure signs:** results while offline fail; a network request from the extension (check the
  service worker's Network tab); the AI row shown where AI cannot run.
- **Evidence:** screenshots of the download note, a result, and the offline run.
- **Severity if failed:** any network request from Prompt Vault P0; wrong availability P2.

## HV-13 Final packaged extension

- **Environment:** a fresh Chrome profile; the release zip. For steps 6 and 7, a second fresh
  profile and `release/prompt-vault-1.2.1.zip`.
- **Steps:**
  1. `sha256sum release/prompt-vault-1.3.0.zip` matches the hash in RELEASE_READINESS.md and
     `release/SHA256SUMS`.
  2. Unzip, Load unpacked, confirm no errors. Onboarding opens.
  3. Run MANUAL_TESTING.md sections 1 to 3 and 5 to 13.
  4. Check `chrome://extensions`, Details: permissions are only "Read and change all your data
     on all websites" (needed to insert text), with no others requested.
  5. Typing methods (since 1.2.1 the trigger reacts only to real typing, composition, paste or
     drop): in a plain text box, insert `//pvv` + Space with (a) a Bangla IME (Avro or Google
     Input Tools), (b) Windows voice typing (Win+H) or macOS dictation, and (c) the Windows
     on-screen keyboard.
     Also paste `//pvv ` with Ctrl+V. Note for each whether the list or the expansion appears.
  6. Update from 1.2.1: in the second profile, unzip the 1.2.1 zip into a new folder, Load
     unpacked, and save one test prompt without opening Settings. Replace the folder's contents
     with the 1.3.0 zip's contents and click Reload on `chrome://extensions` (Chrome treats this
     as an update). In Settings, the "On AI chat sites" list of the floating icon now has
     `arena.ai`, `copilot.com`, `copilot.cloud.microsoft`, `m365.cloud.microsoft`, `duck.ai`,
     `character.ai`, `aistudio.google.com` and `notebooklm.google.com`, and no longer
     `lmarena.ai` or `copilot.microsoft.com`. The test prompt is still there, and the toolbar
     icon shows the New badge.
  7. Repeat step 6 with a list edited in 1.2.1 (remove `lmarena.ai`, add `example.com`). After
     the update `example.com` stays, neither `lmarena.ai` nor `arena.ai` is listed, the three
     Copilot addresses follow `copilot.microsoft.com`, and the four new sites are not added.
  8. Upload this exact file (same hash) to the Chrome Web Store, never a rebuilt one.
- **Expected:** hash matches; all sections pass; the trigger works with the IME, the on-screen
  keyboard and paste. Voice typing may not open the trigger; record the result either way. The
  update keeps the library and changes the list as steps 6 and 7 describe.
- **Failure signs:** different hash; any error on load; an extra permission warning.
- **Evidence:** terminal output of step 1; screenshot of the extension details page.
- **Severity if failed:** hash mismatch or extra permission P0 (do not upload); a failing section
  per its own severity.

## Landing site checks (HV-14 to HV-18)

These cover the landing site in `site/` (English at `/`, Bangla at `/bn/`), which is published
to GitHub Pages and is not part of the extension package. Automated checks run it in headless
Chrome (`npm run test:site`) and once in headless Firefox; nothing has been run on a real phone,
in Safari or with a screen reader. Run HV-14 to HV-16 on the deployed site, or on a local copy
served with any static server.

## HV-14 Site on a real phone

- **Environment:** one Android phone with Chrome and one iPhone with Safari, each in portrait.
- **Steps:**
  1. Open `/` and `/bn/`. The page never scrolls sideways; the nav shows the logo, the install
     button and the menu button on one row (on `/bn/` the button reads "যোগ করুন").
  2. Open the menu: every link, the language link (বাংলা or English) and the theme row are
     reachable; a link closes the menu and lands on its section just under the nav.
  3. Tap **Try it yourself** (নিজে চালিয়ে দেখুন), type `//` with the on-screen keyboard, pick a
     prompt, fill the name (on `/bn/` with a Bangla keyboard such as Gboard Bangla or Ridmik) and
     insert it.
  4. The note under the buttons says the extension installs in Chrome on a computer; **Send
     yourself the link** opens the share sheet (or copies the link) with the page's own address.
- **Expected:** as written; Bangla conjuncts look right; no text is cut off.
- **Failure signs:** sideways scroll, a second nav row, the keyboard covering the demo with no
  way to reach it, a share link to the wrong page.
- **Evidence:** screenshots of each page's top, the open menu and the inserted demo prompt.
- **Severity if failed:** sideways scroll or an unreachable link P2; cosmetic P3.

## HV-15 Site in Safari and Firefox

- **Environment:** Safari on macOS (current), Firefox on Windows or Linux (current).
- **Steps:** repeat HV-14 steps 1 to 3 at a full-width window and at about 800 px wide, with the
  keyboard only (Tab, the arrow keys, Enter, Escape). Switch the theme in the footer.
- **Expected:** the Anek Bangla fonts load (the headline is not in a system font), the demo
  works by keyboard, the theme changes and is kept after a reload.
- **Failure signs:** a system font in the headline, overlapping text, a key that does nothing.
- **Evidence:** screenshots; the browser version.
- **Severity if failed:** the demo not working P2; cosmetic P3.

## HV-16 Site with a screen reader

- **Environment:** at least one of NVDA with Firefox or Chrome (Windows), VoiceOver with Safari
  (macOS or iPhone), TalkBack with Chrome (Android), or Orca with Firefox (Linux).
- **Steps:**
  1. The first Tab reaches **Skip to content** (মূল অংশে যান) and it works.
  2. Move through the nav: each link is read; the language link is read in its own language.
  3. In the demo, type `//`: the number of prompts is read once (on `/bn/` in Bangla, for
     example "৩টি প্রম্পট"). Narrow it, then type something with no match: "No matching
     prompts" (কোনো প্রম্পট মেলেনি) is read.
  4. Press Enter twice with the name empty: the error "Enter a name." (নাম লিখুন।) is read. Fill
     it and insert: "Prompt inserted" (প্রম্পট বসানো হয়েছে) is read.
  5. Open each FAQ question; switch the preview language in the Bangla section.
- **Expected:** every control has a spoken name; Bangla is read with a Bangla voice where one is
  installed; each status is read once.
- **Failure signs:** silence after typing, messages read twice, Bangla read letter by letter by
  an English voice where a Bangla voice is installed.
- **Evidence:** the screen reader's speech log or a recording.
- **Severity if failed:** an unnamed control or a silent demo P2; double reading P3.

## HV-17 Site after deploy

- **Environment:** the live site after the owner merges `site/` changes to `main` and the
  **Site** workflow finishes.
- **Steps:**
  1. `https://sourabhossain.github.io/prompt-vault/` and `.../bn/` both load; the language
     links go between them.
  2. Paste each address into a social preview checker (for example the Facebook Sharing
     Debugger or the LinkedIn Post Inspector) and into a private chat to yourself: the English
     page shows `img/og.png`, the Bangla page `img/og-bn.png`, each with its own title and
     description.
  3. Chrome Web Store developer dashboard, Store listing: the **Homepage URL** field is
     `https://sourabhossain.github.io/prompt-vault/`.
  4. `https://sourabhossain.github.io/prompt-vault/sitemap.xml` lists both pages.
- **Expected:** as written.
- **Failure signs:** a 404, a missing or old preview image (checkers cache images; use their
  refresh or re-scrape button), a different homepage URL in the dashboard.
- **Evidence:** screenshots of both previews and of the dashboard field.
- **Severity if failed:** a 404 or wrong homepage URL P2; an old preview image P3.

## HV-18 Native review of the bn/ page

- **Environment:** a native Bangla speaker (as HV-11).
- **Steps:** read `site/bn/index.html` in a browser from top to bottom, including the demo
  (let it play, then try it), the FAQ answers, the footer and the browser tab title; look at
  `release/social/v8/out/og-bn.png`. Compare the wording with the extension's Bangla interface.
- **Expected:** natural, consistent wording that matches the extension's own terms.
- **Failure signs:** wrong meaning, unnatural phrasing, a term that differs from the extension.
- **Evidence:** a list of changes, or "no changes", with the reviewer's name and date.
- **Severity if failed:** wrong meaning P2; style P3.
- Until this passes, describe the Bangla page as **Pending Native Review**.
