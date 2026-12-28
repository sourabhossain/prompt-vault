# Issue Tracker: Prompt Vault 1.3.0 (with the 1.2.1, 1.2.0 and 1.1.0 audits)

## 1.3.0 (2026-12-24)

A full review of the changes since 1.2.1 ran on 2026-12-24: correctness review of the options
page, the popup and shared code, a security and privacy review, a text, docs and site review,
and a second review of the fixes. It was AI-assisted code review with probes, not an external
audit or pen test. It found no Critical or High issue. What it found, all fixed in the working
tree after commit `942b00a`, each with a unit test that fails on the old code:

| ID     | Pri | Problem                                                                                                                                                    | Status | Evidence                                          |
| ------ | --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ | ------------------------------------------------- |
| PV-134 | P2  | Secret warning skipped real passwords that start with `$`, `%` or `<` (`password=$uper$ecret99`), in key/value pairs, auth headers and database URLs       | Fixed  | `tests/data-security.test.ts`                     |
| PV-135 | P2  | Library bulk actions (Delete, Move, Add tag, Export...) also changed selected prompts that a filter or search hid                                          | Fixed  | `tests/options-layout.test.ts` (mutation-checked) |
| PV-136 | P3  | The secret warning's key label could repeat part of a token written straight before the key word (`ghp_…_token=`)                                          | Fixed  | `tests/data-security.test.ts`                     |
| PV-137 | P3  | Secret warning missed `SECRET_KEY=`, `aws_secret_access_key=` and `Authorization: Token`; `process.env.X\|\|value` and `<Hunter2>` counted as placeholders | Fixed  | `tests/data-security.test.ts`                     |
| PV-138 | P3  | Workflow: a value carried to a later step's choice or yes/no field of the same name showed one thing in the field and copied another                       | Fixed  | `tests/workflow-fill.test.ts`                     |
| PV-139 | P3  | In Bangla, a second category could be named "সাধারণ", the name the built-in category shows                                                                 | Fixed  | `tests/ui-polish.test.ts`                         |
| PV-140 | P3  | Insights stayed on "Loading" for good when the statistics read failed (since 1.2)                                                                          | Fixed  | `tests/insights-load.test.ts`                     |
| PV-141 | P4  | Markdown export kept line breaks in category, tag and workspace names, so an imported name could start a heading or list item                              | Fixed  | `tests/export-formats.test.ts`                    |
| PV-142 | P4  | `npm test` exited 1 about 1 run in 4 (popup refresh after jsdom teardown), although every test passed                                                      | Fixed  | Commit `942b00a`; 8 of 8 full runs clean after it |

Reviewed and left as they are, with the reason:

- `{{@title}}` copies the page's own title, which the page controls. Nothing is stored or sent;
  `{{@url}}` already drops everything after `?` and `#`.
- Insights reads its numbers again after each render of its page (one extra render, then it
  settles). By design, so the numbers stay current.
- `SECRET_KEY_BASE=…` and `secret key: …` (with a space) are still not flagged. Catching them
  needs a looser key rule that would also flag `token_limit=100000`. Not a regression.
- `npm audit`: 3 high and 3 moderate advisories, all in build and test tools
  (`@crxjs/vite-plugin` via `node-html-parser`, and `jsdom` via `parse5`). None of them is in
  the package; the one runtime dependency (the Bangla font) has none.
- The landing site keeps a visitor's Light or Dark choice in that site's localStorage (Auto
  stores nothing). It is not tracking, and the site says nothing to the contrary.

SEC-02 and SEC-03 (Low, below) are still open and not release blockers. The 1.3.0 fixes are
listed under Fixed and Security in `CHANGELOG.md`. Open limitations for 1.3.0:

- The new Bangla text is AI-written and has no native review yet.
- The one-time "On AI chat sites" upgrade runs only on the update event. If the vault is being
  served from the local backup copy at that moment (a torn or cleared sync record), it skips,
  and that user keeps the 1.2.1 list.
- A device that updates later can add `arena.ai` back if, between the two updates, the user
  removed `arena.ai` on another device but kept `lmarena.ai` (no stored marker, by design).

### 1.3.0 UI audit and polish (2026-12-27)

A UI audit of every page on 2026-12-27 (about 300 headless screenshots in English and Bangla,
light and dark, popup, side panel at 320 and 560 px, plus a computed-style inventory) found two
bugs and 23 polish items. It was an AI review of screenshots and styles, not a usability study
or a native Bangla review. All are fixed in commit `1075d62`:

| ID     | Pri | Problem                                                                                      | Status | Evidence                                                     |
| ------ | --- | -------------------------------------------------------------------------------------------- | ------ | ------------------------------------------------------------ |
| PV-143 | P2  | Insights bars (Most used, Sites, Categories) were 0 px wide: labels and numbers with no bars | Fixed  | Measured `.bar-track` width in headless Chrome, before/after |
| PV-144 | P3  | Quick Capture's logo was drawn in its tile's own green, so it showed as an empty square      | Fixed  | Screenshot before/after; `src/capture/capture.css`           |

The polish items (bulk bar, Filter badge, fill-in labels, workflow runner and card, template
and onboarding buttons, editor fill-in marks, line length, keyboard shortcut section, popup sync
status, On-device AI section, Health and Insights empty states, export dialog spacing, narrow
side panel, sidebar, dark mode, radius and weight tokens, Bangla wording) are listed under
Changed in `CHANGELOG.md` 1.3.0. New unit tests: `tests/workflow-cards.test.ts`, and additions
to `tests/options-layout.test.ts`, `tests/workflow-fill.test.ts`, `tests/popup.test.ts`,
`tests/first-run.test.ts` and `tests/tokens.test.ts`.

Found and fixed during the polish: the wider "new name" fields first made Settings scroll
sideways at 320 px (caught by `scripts/e2e-a11y.mjs`); they now shrink with the window.

### 1.3.0 second polish pass and store screenshots (2026-12-27)

Six further items from the same screenshot review, in commit `a458386`. No defects; these are
design changes, listed under Changed in `CHANGELOG.md` 1.3.0. The final 1.3.0 package was
rebuilt from `a458386` (SHA-256 `4ff8b886...`, see `docs/audit/RELEASE_READINESS.md`):

- The Library reopens the prompt last open in it (id kept in `chrome.storage.session` only).
- The settings sidebar is tighter (measured in headless Chrome at 1280 px wide: no scrolling
  at 860 px tall without workspaces, 900 px with the workspace switcher).
- "More actions" has a chevron that turns when open.
- The workflow runner shows a stepper, marks an empty required field as "[Topic]" on a tint
  band in the step text (Copy still refuses until it is filled), and has a quieter "Fill in
  this step" caption.

Tried and dropped: hiding the sidebar scrollbar until hover left the sidebar's "more links"
shadow showing in the empty scrollbar gutter (seen in a zoomed screenshot), so the scrollbar
stays as it was.

New tests: `tests/library-reopen.test.ts` (six tests; five fail with the feature switched off),
and additions to `tests/workflow-fill.test.ts`, `tests/options-layout.test.ts` and
`scripts/e2e-features.mjs` (the tint band shares the text box's font, padding and size in
Chrome). Two older assertions that expected an empty gap for a missing required field were
changed to the new "[Topic]" text, as asked for.

The Chrome Web Store screenshots in `store-assets/` dated from 2026-12-07 and showed the 1.2
interface (raw `{{name}}` in list rows, category on its own line, a sync dot in the popup
header). They were regenerated from the current build with `scripts/store-assets.mjs`; the
old files are kept in `release/superseded/store-assets-2026-12-07/`.

### Landing site review (2026-12-28)

An outside review of the live site (no defects that break the page) asked for clearer
messaging and some polish. Changes in `site/`, plus the manifest's `homepage_url`:

- The hero says "AI prompts" and "Chrome on desktop", and "Open source". No AI product names
  and no user or rating counts.
- The FAQ explains Chrome's "read and change data on all websites" warning. The "Do I need an
  account?" question is gone; the privacy section still says it.
- Two new feature panels: the 68 templates (43 English, 25 Bangla, counted from
  `src/shared/templates.ts`) and the secret warning, using the extension's own warning text.
- The nav link to the Bangla section reads "Bangla support". A separate `/bn/` page was not
  part of this pass; it followed the same day (below).
- Phones and tablets (touch only) see "On a phone? Prompt Vault installs in Chrome on a
  computer" and a button that opens the share sheet, or copies the site address.
- In-page links stopped 11 px early and showed a strip of the hero under the nav. The offset now
  follows the nav height.
- Bold text from 13 to 16 px drew the dot of i onto the stem at 1x on Linux ("Pollte"). The site
  now uses `text-rendering: geometricPrecision` instead of `optimizeLegibility`; checked in
  zoomed headless screenshots at 13, 14 and 15 px.
- The demo: a validation error made the workspace 17 px taller and moved the headline 8 to 9 px.
  The error now sits on the label's row. The sample prompt is longer and the preview is one line,
  so the finished result leaves about 187 px of the box empty instead of about 245 px. While
  making this change the one-line preview widened the page by 235 px; fixed (the box's grid
  column is `minmax(0, 1fr)`) and covered by a check. The longer prompt also showed that the
  marks drawn behind the text box could wrap one line later than the box (at 390 px after a long
  draft, so "Prompt inserted" was hidden): kerning across the marks' edges changed the width by
  a fraction of a pixel. Kerning and ligatures are now off in both; 24 width and text
  combinations measured the same, and the long-draft check now compares their heights.
- Screen readers now hear the new count when the list is filtered ("1 prompt.", "No matching
  prompts.").
- `site/img/og.png` no longer shows "1.2"; the chip was painted out of the same image (old file
  in `release/superseded/site-og-2026-12-17/`).
- `homepage_url` now points at the site. It reaches users only with the next store release.

Checks: `npm run test:site` (new checks for each item above), and axe (WCAG A/AA tags) on the
site in light and dark, desktop and touch phone, at load and with the form error and FAQ answers
open: no violations. Automated axe only, not a full WCAG audit. Not checked: real phones,
Firefox, Safari, real screen readers.

### Landing site follow-up (2026-12-28)

The items the review pass left open:

- **Bangla page.** `site/bn/index.html` is the whole page in Bangla, with its own title,
  description, canonical address, `og:image` (`img/og-bn.png`) and `og:locale`. Both pages carry
  `hreflang` links for en, bn and x-default, `sitemap.xml` lists both, and each nav has a link to
  the other language (marked with `lang` and `hreflang`). The demo plays the Bangla starter
  prompt (`//uttor`) and speaks Bangla: counts in Bangla digits, "কোনো প্রম্পট মেলেনি।",
  "নাম লিখুন।", "প্রম্পট বসানো হয়েছে". `js/demo.js` and `js/page.js` pick their text by the
  page's `lang`; there is one copy of each script. Wording follows the extension's Bangla
  strings and the Bangla store description. AI-written, not reviewed by a native speaker
  (HV-18).
- **Bangla headings.** The Bangla heading rule now covers `h1` and the closing `h2` too (natural
  width and letter spacing, taller lines), in the same single rule.
- **Nav squeeze (found while testing the Bangla page, also present before on the English
  page).** Between 761 and about 900 px the links did not fit: "Prompt Vault" and "Bangla
  support" wrapped onto two lines. With the language link and the longer Bangla labels it got
  worse, and at 375 to 415 px the Bangla install button pushed the menu button onto a second
  row. The links now fold into the menu below 1061 px (the narrowest width where the Bangla nav
  fits on one row, about 1010 px, plus margin), in one media query; `js/page.js` uses the same
  width. On phones the Bangla nav button shows "যোগ করুন" and keeps "Chrome-এ যোগ করুন" as its
  accessible name.
- **Social images rebuilt.** `release/social/v8/` renders both images from HTML instead of
  painting over the old one: `img/og.png` (English, no version chip) and the new `img/og-bn.png`
  (Bangla, with a real capture of the extension's Bangla form from `dist/`). The patched image
  is in `release/superseded/site-og-2026-12-28-patched/`. How they look in real social previews
  can only be checked after deploy (HV-17).
- **`homepage_url`.** Unchanged: it is in the manifest and reaches users with the next store
  release; the store listing's own Homepage URL field is set in the developer dashboard (HV-17).

Checks: `npm run test:site` 78 of 78 with the new section 12 (Bangla page head and links,
assets and fonts, guided and manual demo in Bangla, no untranslated English, nav at 12 widths on
both pages, reloads, theme label and share link); a headless Firefox 161 run over WebDriver BiDi
with a temporary profile, 9 of 9 (both pages at 5 widths, demo by keyboard, CSP, console); axe
4.11 (WCAG A and AA tags) on both pages in light and dark, desktop and touch phone, at load and
with the form error and FAQ answers open: 0 violations in 16 scans, with "incomplete" colour
contrast items (the demo text box and key caps over layered backgrounds) that need a person to
judge. Automated axe only, not a full WCAG audit. vitest 808 of 808, lint, Prettier, typecheck
and build pass. Not checked: real phones, Safari, real screen readers, live social previews
(HV-14 to HV-17).

### Full site audit (2026-12-28, after deploy)

The deployed site (`https://sourabhossain.github.io/prompt-vault/` and `/bn/`) was byte-identical
to `site/` (seven files compared by SHA-256), so the audit ran on the live pages and then on the
fixed local copy, in headless Chrome with a temporary profile. Outgoing links (store, GitHub
repository, privacy policy, changelog, issues) answered 200.

Found and fixed:

- **The page jumped 34 px when the demo walkthrough ended** (Bangla page at every two-column
  width, 961 to 1366 px; both pages on phones, 481 px and below; on the English phone layout this
  was there before). Try it yourself and Replay appear at the end and, with the caption, no
  longer fit on one row, so the buttons wrapped and the bar under the demo grew from 44 to 78 px.
  On the Bangla page at 1366 px the headline moved 17 px and the next section 34 px (layout shift
  0.113 on this run). The bar is now a grid: the caption takes the room the buttons leave and
  wraps inside it (two lines at line height 1.5 fit the buttons' 44 px), and on phones the caption
  always has its own row. The bar's height is now the same before and after the walkthrough at 16
  widths from 320 to 1366 px on both pages; layout shift on this run 0.006 (Bangla, 1366 px).
- **The open list moved 5 px down when the script started**: the CSS fallback for the list's top
  (44 px) differed from the value `js/demo.js` measures for the first line (49 px). The fallback
  is now 49 px (3.0625rem).
- **Steps changed height on phones** as the current step moved (22 and 28 px, only the current
  step shows its label there). Each step now keeps the label line's height (1.75rem).

What remains moving is inside the demo by design: the list shrinking as the query is typed and
the step marks sliding sideways as the current label changes (layout shift 0.004 to 0.03 on this
run, all within the demo).

Audit checks (26 on the fixed copy, both pages): requests all from the site itself and none
failing, no CSP violations, all seven sections on the one page with a heading each and nothing
left invisible after scrolling, nav links landing under the sticky nav with Back working, the skip
link, a visible focus ring on every one of the 44 tabbed controls, hover on the nav link and
buttons, the header theme button and the footer Auto, Light and Dark (kept after reload), the
preview language switch, all four FAQ answers, the walkthrough with Pause, Resume and Replay
(Keep my text, Clear and replay), Try it yourself, arrow keys, Escape, a mouse pick, Cancel, the
phone menu (links, language link, theme row, closing by link, Escape and an outside tap) and the
language links. `npm run test:site` has a new check that the headline, the next section and the
bar under the demo stay put from the first frame to the end of the walkthrough on both pages at
1366, 1024 and 390 px.

After the fixes: audit 26 of 26 on the local copy; `npm run test:site` 79 of 79; headless
Firefox 161, 9 of 9; axe 0 violations in 16 scans (the same "incomplete" colour contrast items as
before); vitest 808 of 808; lint and Prettier pass. The fixes are in `site/styles.css` and reach
the live site only when the owner merges them to `main`. Not checked: real phones, Safari, real
screen readers (HV-14 to HV-16).

## Security audit (2026-12-17)

Details, evidence and the test matrix: `docs/audit/SECURITY_AUDIT_2026-12-17.md`.

| ID     | Severity | Problem                                                                                   | Status                                                                                                                 |
| ------ | -------- | ----------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| SEC-01 | Medium   | A page script could type `//<shortcut> ` with `execCommand` and read the expanded prompt  | Fixed in 1.2.1. Regression: `scripts/e2e-smoke.mjs` (fails on the old build). Manual typing-method check: HV-13 step 5 |
| SEC-02 | Low      | A failed managed-policy read let extras (blocks, profiles, site rules) be written to sync | Open, not a release blocker                                                                                            |
| SEC-03 | Low      | Malformed synced prompt or settings data stops the extension (fails closed)               | Open, not a release blocker                                                                                            |
| SEC-04 | Low      | A field repeated thousands of times made parsing quadratic (seconds of freeze)            | Fixed in 1.2.1. Regression: `tests/variables.test.ts`                                                                  |

PV-131 (version bump before upload) is resolved: the version is 1.2.1.

## Round 3 audit (2026-12-17)

PV-100 to PV-133 are listed in `docs/AUDIT_REPORT.md` with problem, fix and status. Summary: 34
found, no P0; P1 3 fixed and 1 open for the owner (PV-131, version bump before upload); P2 8
fixed; P3 16 fixed, 1 partly fixed, 4 open, 1 documented. Each fix has a regression test that
fails on the old code and passes on the new code.

## 1.2.0 final quality gate (2026-12-07)

The last round before release: the three issues left partial or documented (PV-062, PV-067,
PV-077), a fresh review of the whole diff for races, stale state, Undo and sync conflicts, a
two-device sync-clash simulation, Bangla consistency, on-device AI checks in real Chrome, text
scaling, and a re-run of every test. Each fix below has a test that failed before the fix and
passes after it, unless the row says otherwise. Nothing here was tested on a real ChatGPT,
Claude, Gemini or Gmail account or between two real signed-in devices: those steps are in
`docs/HUMAN_VERIFICATION_CHECKLIST.md`.

| Severity | Found | Fixed and verified | Not applicable | Open |
| -------- | ----: | -----------------: | -------------: | ---: |
| P0       |     0 |                  0 |              0 |    0 |
| P1       |     3 |                  3 |              0 |    0 |
| P2       |     3 |                  3 |              0 |    0 |
| P3       |    13 |                 12 |              1 |    0 |
| P4       |     5 |                  5 |              0 |    0 |

Counts cover the new issues (PV-079 to PV-099; PV-088 was found in the pre-upload round, PV-089 to PV-099 in real-site and fixture testing) and the three re-opened ones. No issue of any
severity is open. PV-080 and PV-082 still need a human check (real two-device sync; a native
Bangla reader); that is listed under Status.

### The three re-opened issues

**PV-067 (P3) Long libraries were slow to show.** Problem: at 5,000 prompts the popup, side panel
and options list showed nothing for about 2.5 s (1.1 behaves the same). Root cause: every row was
built and inserted in one synchronous task before the first paint; the previous round's
`content-visibility` only skipped layout, not the build. Impact: a blank popup on large
libraries; no data or security effect. Fix: `appendRows()` (`src/shared/ui/promptRow.ts`)
builds the first 60 rows (or up to the selected row) at once, then the rest in growing batches
on a `MessageChannel`, stopping if the list was replaced. Measured in real Chrome (interleaved with 1.1, median of 15): popup first rows 585 ms against
2,353 ms in 1.1 at 5,000 prompts, and 203 ms against 492 ms at 1,000. The full list finishes in
about 1.1 s at 5,000 (1.1: 2.2 s).
Follow-up in the pre-upload round: the End key and Ctrl+F (Cmd+F) now finish building the list
at once, so End reaches the real last row and the browser's find bar searches every row
(`tests/rows.test.ts`, both failed before). Remaining limitation: Find opened from Chrome's
menu sends no key to the page, so until the list finishes (about 1.1 s at 5,000 prompts) it sees
only the rows already built. "Select all" and bulk actions use the data and are not affected.
Not virtualised;
a fixed-height virtual list would change keyboard and screen-reader behaviour and was not worth
the risk for this release. Status: **Fixed and verified** for time to first rows. Not release
blocking. Tests: `tests/rows.test.ts` (6), `scripts/perf-bench.mjs` `allRows`.

**PV-077 (P4, raised to a fix) An Undo that failed part way was lost.** Problem: if a write
failed during Undo (full sync quota, storage error), the entry was already removed from the
Undo list, and a partial revert could stay. Root cause: the entry was taken off the list before
the revert ran, and the revert steps were not safe to run twice. Impact: the user could not try
again; some fields reverted, others not. No security effect. Fix (`src/options/undo.ts`,
`src/shared/storage.ts`): on failure the entry goes back on the list and the toast offers Try
again; every step skips work that is already done (a prompt whose fingerprint already matches
the snapshot, a block, workflow, saved search, profile, variable or site rule already equal to
the snapshot), so a retry completes the rest without counting conflicts. Status: **Fixed and
verified**. Tests: `tests/undo.test.ts` (failure on the first library write, then a retry that
finishes; failed before). Browser-level test added in the pre-upload round: `e2e-features` makes the first library write
fail inside the real options page (the page's `chrome.storage` `set` is wrapped to reject
once), then checks through the service worker that the prompt is still in the Trash, that the
toast offers Try again, and that Try again restores it with nothing duplicated (2 checks). The
failure itself is simulated; a real full or broken storage was not produced.

**PV-062 (P3) Old versions importing a backup.** The claim that 1.0.2 is affected was wrong.
Running the real 1.0.2 code (commit `16cefa1`) on a 1.2 library: its import keeps the workspace
fields (`imported 0, skipped 2`). Only 1.1.0 (commit `ac89939`) drops them in update mode, and
1.1.0 was never published. Status: **Not applicable** to any installed version. Test:
`tests/cross-version.test.ts` "an older device importing a backup into a library that 1.2
created" (characterises both old versions with their own code).

### New issues

| Id     | Sev | Issue                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | Status                                                                                                                                                                                                                                                                                                                                                                      | Evidence                                                                                                                                                                                                                                                                                                                                                       |
| ------ | --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| PV-080 | P2  | Sync clash: when two devices saved on top of the same version (one offline, or both within seconds), Chrome Sync kept one device's copy and the other device's edits and new prompts vanished silently                                                                                                                                                                                                                                                                                                                                                                                                            | Fixed and verified in simulation. Requires human verification on two real devices (HV-05)                                                                                                                                                                                                                                                                                   | `tests/sync-clash.test.ts` (11 tests; the protection tests and the three no-false-copy tests failed before)                                                                                                                                                                                                                                                    |
| PV-079 | P3  | Restoring a backup that failed part way could leave prompts pointing at workspaces, blocks or variables that were not written yet                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | Fixed and verified: workspace data is written first, then the library                                                                                                                                                                                                                                                                                                       | `tests/cross-version.test.ts` "restoring a 1.2 backup that fails part way" (failed before)                                                                                                                                                                                                                                                                     |
| PV-082 | P3  | Bangla: one idea had several words (for example Quick Capture, variables, health check), and some strings left English words in                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | Fixed (AI review, 74 strings). Requires native review (HV-11)                                                                                                                                                                                                                                                                                                               | `docs/l10n/BANGLA_REVIEW.md` (generated, every check passes); `scripts/l10n-review.mjs`                                                                                                                                                                                                                                                                        |
| PV-084 | P3  | Library filters at 1280 px: the category, tag and sort labels were cut off                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | Fixed and verified: the controls wrap                                                                                                                                                                                                                                                                                                                                       | UI snapshots en and bn                                                                                                                                                                                                                                                                                                                                         |
| PV-085 | P3  | On-device AI: while Chrome downloaded its model there was no progress and no way to stop                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | Fixed and verified: download percentage, a "getting ready" step and a Stop button that aborts the request                                                                                                                                                                                                                                                                   | `tests/popup.test.ts` "shows the model download progress and a Cancel that stops the request" (failed before)                                                                                                                                                                                                                                                  |
| PV-086 | P3  | Extension pages ignored Chrome's font size setting (all sizes in px), so "Large" or "Very large" text in Chrome had no effect                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | Fixed and verified: page sizes are in rem (identical at the default size); the in-page suggestion UI keeps px so it does not follow the host page                                                                                                                                                                                                                           | `tests/tokens.test.ts` (failed before); `e2e-a11y` "text size Very large" on 4 views                                                                                                                                                                                                                                                                           |
| PV-081 | P4  | CSV import read the Pinned column only in English; "হ্যাঁ" was ignored                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | Fixed and verified                                                                                                                                                                                                                                                                                                                                                          | `tests/v12-features.test.ts` (failed before)                                                                                                                                                                                                                                                                                                                   |
| PV-083 | P4  | The toast close button used the "×" character as its icon                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | Fixed and verified: Lucide icon, labelled button; a test now rejects symbol glyphs anywhere in UI source                                                                                                                                                                                                                                                                    | `tests/icons.test.ts`                                                                                                                                                                                                                                                                                                                                          |
| PV-087 | P4  | Tooling: the benchmark polled with `requestAnimationFrame`, which Chrome throttles in background targets (a 119 ms reading at 10 prompts)                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | Fixed: polls with a timer. Not a product defect                                                                                                                                                                                                                                                                                                                             | `scripts/perf-bench.mjs`                                                                                                                                                                                                                                                                                                                                       |
| PV-088 | P3  | Copy: the short description, onboarding, settings help and listing said "any text box", "everywhere" or "most sites", or named Gmail, Notion, ChatGPT and LinkedIn, without real-site evidence                                                                                                                                                                                                                                                                                                                                                                                                                    | Fixed: neutral wording ("supported text fields and editors", "a text box", "web pages"); site names only after HV-01 to HV-04 pass                                                                                                                                                                                                                                          | `public/_locales`, `STORE_LISTING.md`, README, promo marquee                                                                                                                                                                                                                                                                                                   |
| PV-089 | P1  | Draft.js editors: inserting a multi-line prompt deleted the user's existing text in that paragraph and the first line of the prompt (Chrome split the DOM behind Draft's model). Found on draftjs.org with the release package                                                                                                                                                                                                                                                                                                                                                                                    | Fixed and verified on draftjs.org: multi-line text goes to Draft as a plain-text paste after a synchronous selectionchange; other editors unchanged (re-checked on 9 real sites and editor demos)                                                                                                                                                                           | `tests/contenteditable-insertion.test.ts` "Draft.js multi-line insertion" (3 tests; 2 failed before)                                                                                                                                                                                                                                                           |
| PV-090 | P1  | Lexical editors: a multi-line prompt inserted in the middle of a paragraph lost the text before the caret and the first line and doubled the last line (browse), or ran the lines together (typed trigger). Found on playground.lexical.dev; reproduced without the extension                                                                                                                                                                                                                                                                                                                                     | Fixed and verified on playground.lexical.dev: Lexical gets the same plain-text paste as Draft.js (PV-089); typed trigger and browse, English and Bangla, start and middle of a paragraph                                                                                                                                                                                    | `tests/contenteditable-insertion.test.ts` "hands multi-line text to Lexical as a paste too" (failed before)                                                                                                                                                                                                                                                    |
| PV-091 | P2  | Browse (Alt+Shift+P) with text selected in a rich editor inserted the prompt at the start of the editor, because only a collapsed caret was saved before the search box took focus. Nothing was deleted. Found on ProseMirror, Lexical, Quill and Draft.js demos                                                                                                                                                                                                                                                                                                                                                  | Fixed and verified on 6 real editors: the end of the selection is saved, so the prompt goes right after the selected text and the selection stays, as in a text field                                                                                                                                                                                                       | `tests/browse-anchor.test.ts` (3 tests; 1 failed before)                                                                                                                                                                                                                                                                                                       |
| PV-092 | P1  | CKEditor 5: the typed trigger (`//query`) stayed in the text in front of every inserted prompt, and browsing with text selected replaced the selected text with the prompt. CKEditor ignores a synthetic beforeinput and applies an execCommand change at its own selection, which lags the DOM selection. Found on the ckeditor.com classic editor demo (also in package `d7f2900c`); reproduced without the extension                                                                                                                                                                                           | Fixed and verified on the ckeditor.com demo: CKEditor 5 gets the plain-text paste after a synchronous selectionchange (as PV-089) for one-line and multi-line text; if it does not take the paste, the normal chain runs                                                                                                                                                    | `tests/contenteditable-insertion.test.ts` "hands one-line and multi-line text to CKEditor 5 as a paste", "falls back to the normal chain when CKEditor 5 does not take the paste" (both failed before)                                                                                                                                                         |
| PV-093 | P3  | `{{cursor}}` in Lexical and Slate: the caret ended at the end of the inserted prompt instead of at `{{cursor}}`. Both editors re-render after the insert and set their own caret a frame later, which undid the caret move made right after inserting. The text itself was correct. Found on playground.lexical.dev and slatejs.org (also in package `d7f2900c`)                                                                                                                                                                                                                                                  | Fixed and verified on both demos: in a rich editor the caret moves to `{{cursor}}` once the editor has settled (two frames), and only while the caret is still in that editor; text fields unchanged                                                                                                                                                                        | `tests/content-integration.test.ts` "moves the caret to {{cursor}} after an editor that took the input sets its own caret", "also waits for an editor that reacts to the DOM change..." (both failed before)                                                                                                                                                   |
| PV-094 | P4  | Test suite: `npx vitest run` exited with code 1 although every test passed, because one test's key handler called `scrollIntoView`, which jsdom lacks (an unhandled error). Earlier reports of "all unit tests passed" missed the non-zero exit. Product code is not affected: every browser has `scrollIntoView`                                                                                                                                                                                                                                                                                                 | Fixed: that test stubs `scrollIntoView` while it runs; `npx vitest run` now exits 0                                                                                                                                                                                                                                                                                         | `tests/rows.test.ts` "End moves to the real last row..."                                                                                                                                                                                                                                                                                                       |
| PV-095 | P3  | Duplicate insert: an editor that inserted the paste (Draft.js, Lexical, CKEditor 5 path) or a synthetic beforeinput without canceling it, at once or a frame later, got a second copy of the prompt from the next tier. Reproduced on a local fixture only; real Draft.js, Lexical and CKEditor 5 cancel what they handle, and no real page ever showed a duplicate. No user text was lost                                                                                                                                                                                                                        | Fixed and verified (fixture, 17 cases; real pages, 130 scenarios): once a paste reached such an editor, or an editor changed the content on an uncanceled beforeinput, no other path inserts; the outcome is read from the content once the editor settles                                                                                                                  | `tests/contenteditable-insertion.test.ts` "never inserts a second copy...", "never inserts twice when an editor inserts the paste a frame later...", "never inserts again after an editor changed the content on a beforeinput..."; `tests/content-integration.test.ts` "an editor that inserts without canceling gets the prompt once..." (all failed before) |
| PV-096 | P3  | Misleading result: a canceled insert that showed up more than two frames later was reported as "didn't accept the text, copied" although it was inserted, and a partial insert by the editor was reported as inserted. Reproduced on a local fixture                                                                                                                                                                                                                                                                                                                                                              | Fixed and verified: a canceled insert is checked again at 500 ms before "not inserted" is reported; when the editor inserted it, success is reported only if one more whole copy of the prompt is in the editor (spacing and invisible characters ignored), otherwise the whole prompt goes to the clipboard with the existing message. Nothing is undone or inserted again | `tests/content-integration.test.ts` "a partial insert by the editor is not reported as inserted...", "a canceled insert that shows up late is reported as inserted..." (both failed before); `tests/contenteditable-insertion.test.ts` "insertedWhole" (2 tests)                                                                                               |
| PV-097 | P2  | Delayed `{{cursor}}` move (from the PV-093 fix, committed in `3b11bd0`, never in a package) overrode the user: a key typed or a caret move within the two-frame settle window was followed by the stale move, which split the user's typing into the prompt ("Hello wQorld C9Q") or moved the caret into a word of the user's existing text, where the next keys landed ("chZZance"). Seen on TinyMCE, TipTap, Lexical, ProseMirror, Slate and Quill demos with a build of `3b11bd0`                                                                                                                              | Fixed and verified on 10 real editors (20 scenarios, keys sent 3 to 43 ms after the prompt appeared): a delayed move runs only if it belongs to the latest insert, no key, click or composition happened since, the editor is still on the page and the caret is still in it                                                                                                | `tests/content-integration.test.ts` "a key pressed before the editor settles cancels the delayed {{cursor}} move" (failed before), "an editor removed before it settles...", "a caret moved to another editor before it settles..."                                                                                                                            |
| PV-098 | P3  | Slate: the list opened only at the first letter after `//`, because Slate cancels beforeinput and renders the character itself, so Chrome sends no input event (slatejs.org, measured without the extension). Earlier recorded as a known compatibility difference                                                                                                                                                                                                                                                                                                                                                | Fixed and verified on slatejs.org: for Slate editors only (`[data-slate-editor="true"]`), a real insert beforeinput that Slate canceled counts as input; every other site keeps the input-event path                                                                                                                                                                        | `tests/content-integration.test.ts` "opens the list right after the trigger in a Slate editor" (failed before), "keeps every other editor on the input-event path"                                                                                                                                                                                             |
| PV-099 | P3  | Keys during the prompt fetch: a key typed or a caret move (Home) that landed between picking a prompt from the list and the prompt arriving (2 to 6 ms after the pick in the CDP harness; the fetch took 2 to 25 ms, up to 43 ms with 4x CPU throttling and 15 to 25 ms with a stopped service worker) made the prompt go to wherever the caret was then: it split the user's typing ("//pvcurQHello world C9Q") or landed where the user had moved to, and the typed trigger stayed. No text was lost and nothing was inserted twice. Seen on 10 real editors (the 10 "now" failures of the 130-scenario matrix) | Fixed and verified on 10 real editors plus Trix: picked straight from the list (no form), the prompt replaces the trigger only if the trigger is still right before the caret, the rule shortcut expansion already followed; otherwise nothing is inserted, the prompt is copied and the toast says "Copied. Paste it anywhere." The form path is unchanged                 | `tests/content-integration.test.ts` "typing past the trigger before the prompt arrives...", "moving the caret before the prompt arrives..." (both failed before), "keys after the prompt arrived still get the normal replace", "after the form, the trigger is still replaced..." (guards)                                                                    |

**PV-080 in detail.** Root cause: Chrome Sync resolves a conflict per key and does not document
how; when another device's chunks replace this device's, nothing tells the extension that its
own write lost. Fix (`src/shared/storage.ts`, additive, nothing is written to sync):

- Each device keeps its last good library locally (already there) plus its content hash, the
  ids of the prompts it changed itself since it last read a newer library, and a short
  "writing" mark while it commits. Each library write also records the hash of the version it
  replaced (`baseHash`, a new optional field in the sync metadata; no prompt content).
- When a library arrives from sync, the guard does nothing if it was written on top of the copy
  this device knows (the other device saw everything) or if this device changed nothing itself.
  Otherwise it compares, but only the prompts this device changed: ones it edited more recently,
  and ones it had that are missing from the incoming copy.
- Edited text goes into that prompt's Earlier versions on this device (one click to Restore).
  Missing prompts are added back on this device as **device-only**, never pushed to sync, so
  the guard can never overwrite another device's newer data or reverse its choices.
- The options page shows a notice with the counts. The service worker applies the recovery on
  start and when the sync library changes.

Found by self-review before release: the first version of the guard compared every prompt, so a
prompt another device had made device-only (on purpose, often because it holds something
private) stayed on this device as a device-only copy. Three tests reproduced it (they failed);
the `baseHash` check and the own-changes list fixed it.

Limitations: real Chrome Sync between two signed-in browsers was not available, so the clash was
simulated by restoring the shared sync area to the version both devices started from (the state
Chrome Sync leaves when the other device wins). A prompt moved to the Trash on one device while
it was edited on the other stays in the Trash; the edit is kept in its Earlier versions on the
editing device. Recovered data stays on the device that made it. Each sync write now reads the
local repair copy once more to work out what this device changed (a few milliseconds at 5,000
prompts; reads are unaffected).

---

## 1.2.0 final stabilization (2026-12-07)

Found in the final stabilization round: real-Chrome feature tests, cross-version tests with the
real 1.0.2 and 1.1.0 code, a performance comparison with 1.1, keyboard and focus tests, and an
independent re-audit of the diff by a separate reviewer (an AI agent with no part in writing the
fixes, not a human). Each fix has a test that failed before it and passes after, unless the row
says otherwise.

Status values: **Fixed and verified**, **Partially resolved**, **Blocked by environment**,
**Unsupported by platform**, **Requires human verification**, **Not applicable**,
**Still unresolved**, plus **Not a defect** for reports that turned out wrong.

| Severity | Found | Fixed and verified | Partially resolved | Unsupported by platform / documented | Open |
| -------- | ----: | -----------------: | -----------------: | -----------------------------------: | ---: |
| P0       |     0 |                  0 |                  0 |                                    0 |    0 |
| P1       |     0 |                  0 |                  0 |                                    0 |    0 |
| P2       |     6 |                  6 |                  0 |                                    0 |    0 |
| P3       |    11 |                  9 |                  1 |                                    1 |    0 |
| P4       |     7 |                  6 |                  0 |                                    1 |    0 |

No P0, P1 or P2 issue is open.

| Id     | Sev | Issue                                                                                                                                                                         | Status                                                                                                                                                | Evidence                                                                                                                               |
| ------ | --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| PV-055 | P2  | Quick Capture from the popup's capture button opened with empty text: the page's frames saw the popup's focus and answered "no selection"                                     | Fixed and verified                                                                                                                                    | `tests/content-integration.test.ts` GET_SELECTION tests (one failed before); `e2e-features` quick capture (10 checks)                  |
| PV-056 | P2  | Undo restored a whole snapshot, overwriting edits made after the action                                                                                                       | Fixed and verified: compare-and-set on a fingerprint of every user-editable field                                                                     | `tests/undo.test.ts`; `e2e-features` "undo never overwrites a later edit" (edit in a second tab)                                       |
| PV-057 | P2  | Undo of a block rename restored the block but not the prompt bodies the rename rewrote, leaving references to a key that no longer existed                                    | Fixed and verified                                                                                                                                    | `tests/undo.test.ts` "reverts the block and the bodies together"                                                                       |
| PV-058 | P2  | Undo on Quick Capture or "Add template" deleted the prompt even if the user had edited it since                                                                               | Fixed and verified: an edited prompt goes to the Trash                                                                                                | `tests/undo.test.ts` "undoing add moves an edited prompt to the Trash"                                                                 |
| PV-059 | P2  | Importing a 1.0.2 or 1.1 backup in update mode cleared the workspace and source page of matching prompts                                                                      | Fixed and verified                                                                                                                                    | `tests/cross-version.test.ts` "importing an older backup into 1.2" (3 tests)                                                           |
| PV-069 | P2  | Release process: the working-folder `prompt-vault-1.1.0.zip` held 1.2 code under the 1.1.0 name, and packaging could overwrite a zip silently                                 | Fixed and verified: zip quarantined (not deleted); packaging refuses a same-version zip with other content; metadata and SHA256SUMS; `verify:package` | `release/quarantine/README.txt`; guard runs in `scripts/package.mjs`; `npm run verify:package`                                         |
| PV-060 | P3  | A damaged pack (valid JSON, no prompts or blocks) was accepted as an empty pack                                                                                               | Fixed and verified: refused with a message                                                                                                            | `tests/v12-features.test.ts`; `e2e-features` "a corrupted pack is refused"                                                             |
| PV-063 | P3  | The options page skip link opened the Library from any other view (its `#main` link was read as a view name)                                                                  | Fixed and verified                                                                                                                                    | `e2e-a11y` skip link on #settings and #data (failed before, pass now)                                                                  |
| PV-064 | P3  | After a confirm dialog opened from an action button closed, keyboard focus fell to the page body                                                                              | Fixed and verified                                                                                                                                    | `tests/actions.test.ts` (2 cases failed before); `e2e-a11y` "focus returns to the control that opened it"                              |
| PV-067 | P3  | Long libraries: the popup, side panel and options list laid out every row before showing any (2.8 s at 5,000 prompts, same in 1.1)                                            | Superseded: Fixed and verified in the final quality gate (above)                                                                                      | PERFORMANCE_REPORT.md                                                                                                                  |
| PV-068 | P3  | Service-worker search was about 2.3 times slower than 1.1 at 5,000 prompts (every body re-normalized on every keystroke)                                                      | Fixed and verified                                                                                                                                    | `tests/search.test.ts` (memo test failed before); PERFORMANCE_REPORT.md                                                                |
| PV-070 | P3  | (Re-audit) Undo of a block rename or delete reverted prompt bodies even when the block itself could not be reverted                                                           | Fixed and verified: bodies revert only with their block                                                                                               | `tests/undo.test.ts` "leaves prompt bodies alone when the renamed block changed since" (failed before)                                 |
| PV-071 | P3  | (Re-audit) "Undo add" on an edited prompt said "one item was left as it is" although it moved to the Trash                                                                    | Fixed and verified: says it moved to the Trash                                                                                                        | `tests/undo.test.ts` (failed before)                                                                                                   |
| PV-072 | P3  | (Re-audit) PRIVACY.md did not list the Undo list kept in session memory                                                                                                       | Fixed                                                                                                                                                 | PRIVACY.md                                                                                                                             |
| PV-073 | P3  | (Re-audit) `verify:package` passed a package built from uncommitted changes                                                                                                   | Fixed: `verify:package -- --release` fails it; without the flag it warns                                                                              | `scripts/verify-package.mjs`                                                                                                           |
| PV-078 | P3  | On-device AI: when Chrome had not downloaded its model yet, the first click started a large download by Chrome without any notice                                             | Fixed and verified: the editor says so before the first use; PRIVACY.md explains it                                                                   | `tests/popup.test.ts` "says before first use..." (failed before); runtime probe in Chrome 158: `availability()` returns `downloadable` |
| PV-062 | P3  | 1.0.2 and 1.1 importing a backup in update mode clear the workspace of matching prompts (their own code)                                                                      | Superseded: Not applicable (only the unpublished 1.1.0 is affected; see above)                                                                        | MIGRATION_TEST_REPORT.md                                                                                                               |
| PV-061 | P4  | The pack preview did not say when chosen prompts use blocks that neither the pack nor the library has                                                                         | Fixed and verified                                                                                                                                    | `e2e-features` pack preview check                                                                                                      |
| PV-065 | P4  | The library search field and filter menus showed focus only as a 1px border colour change (a CSS override removed the halo)                                                   | Fixed and verified                                                                                                                                    | `e2e-a11y` "every Tab stop shows a focus indicator"                                                                                    |
| PV-066 | P4  | Bangla: "Undo" left in English in toasts while the button says "ফিরিয়ে আনুন"; "হেলথ চেক" vs the nav label "স্বাস্থ্য পরীক্ষা"                                                | Fixed (AI review). Pending Native Review                                                                                                              | `public/_locales/bn/messages.json`                                                                                                     |
| PV-074 | P4  | (Re-audit) Undo of "Move to Trash" said "Undone" when the prompt had since been deleted for good                                                                              | Fixed and verified: counted as not restored                                                                                                           | `tests/undo.test.ts` (failed before)                                                                                                   |
| PV-075 | P4  | (Re-audit) Block Undo took its "before" copy from the page, which could be older than a change made in another tab                                                            | Fixed: snapshots come from the write itself                                                                                                           | Source; `tests/undo.test.ts` block tests                                                                                               |
| PV-076 | P4  | (Re-audit) With the popup open, a stray selection in an embedded frame (an ad) could win over the page's own selection                                                        | Fixed and verified: the top frame is asked first                                                                                                      | `tests/popup.test.ts` (failed before)                                                                                                  |
| PV-077 | P4  | (Re-audit) An Undo that fails part way (for example on a full sync quota) is not retried and may leave a partial revert; a failed redraw reported a successful Undo as failed | Superseded: Fixed and verified in the final quality gate (above)                                                                                      | `src/options/undo.ts`                                                                                                                  |

### Earlier 1.2 issues, re-checked in this round

| Id                                                     | Was           | Now                                                                                                                            |
| ------------------------------------------------------ | ------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| PV-036                                                 | P4 Documented | **Fixed and verified.** Field outlines are 3:1 or better on every surface in both themes (`tests/tokens.test.ts`, `e2e-a11y`)  |
| PV-046                                                 | P3 Documented | **Fixed and verified.** Undo survives a reload for 30 minutes (`tests/undo.test.ts`, `e2e-features`)                           |
| PV-050                                                 | P3 Documented | **Not a defect.** The real 1.0.2 and 1.1.0 code keep settings they do not know (`tests/cross-version.test.ts`)                 |
| PV-047                                                 | P3 Documented | Unsupported by platform (Chrome's on-device model has no Bangla); rechecked against Chrome's current documentation             |
| PV-045                                                 | P4 Documented | Unchanged and accurate: global variables are not encrypted, and the UI and PRIVACY.md say so                                   |
| PV-048                                                 | P4 Documented | Unchanged (by design)                                                                                                          |
| PV-037                                                 | P4 Documented | Unchanged                                                                                                                      |
| PV-035                                                 | P3 Documented | Unchanged: the secret scan does not run on imports, share codes or packs                                                       |
| PV-040, PV-042, PV-051                                 | Fixed         | Regression tests still pass                                                                                                    |
| PV-041, PV-043, PV-044, PV-049, PV-052, PV-053, PV-054 | Fixed         | Fix still in the source (re-read). PV-049's 17-view check still runs in `e2e-smoke`. No separate automated test for the others |

### Re-audit items that were checked and not changed

- `content-visibility: auto` on rows could clip a row's overlay: the action overlay sits inside
  the row's padding, the row's own focus ring and shadow are not clipped, and the keyboard walk
  in `e2e-a11y` passes. Not a defect as far as tested; not checked by eye at every zoom level.
- The zip is byte-reproducible on this machine; another machine's `zip` version or file modes
  may change the zip hash. The content hash in the metadata stays the same. Documented.
- `tests/cross-version.test.ts` needs the full git history (commits `16cefa1`, `ac89939`) and
  fails in a shallow clone. Documented.

---

## 1.2.0 issues (2026-12-06)

Found while building and verifying 1.2 (self-review, unit tests, real-Chrome runs, screenshots).
Same severity and status rules as the 1.1 audit below.

| Severity | Confirmed | Fixed (verified) | Documented | Open |
| -------- | --------: | ---------------: | ---------: | ---: |
| P0       |         0 |                0 |          0 |    0 |
| P1       |         0 |                0 |          0 |    0 |
| P2       |         1 |                1 |          0 |    0 |
| P3       |         9 |                6 |          3 |    0 |
| P4       |         5 |                3 |          2 |    0 |

No P0, P1 or P2 issue is open.

| Id     | Sev | Issue                                                                                                                                                                                | Status                                                                        | Evidence                                                                            |
| ------ | --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| PV-040 | P2  | Copy from the popup, side panel and library rows (and the popup's clipboard fallback) copied raw `{{block:...}}` and `{{profile...}}` tokens instead of the text an insert would use | Fixed (verified): rows take a `resolve` option; popup resolves before copying | `tests/v12-features.test.ts` "copy from a prompt row..." fails before, passes after |
| PV-041 | P3  | Editor and Quick Capture drafts were stored but missing from the Privacy inventory, so they could not be seen or cleared there                                                       | Fixed (verified): new row with Clear                                          | Screenshot review, source                                                           |
| PV-042 | P3  | "Insert the last used prompt" found nothing when usage history was off, even with usage counts on                                                                                    | Fixed (verified): falls back to the counters                                  | Router test in `tests/v12-features.test.ts`                                         |
| PV-043 | P3  | Renaming a block key rebuilt the whole prompt list once per prompt while finding changed bodies (quadratic)                                                                          | Fixed: computed once                                                          | Source review                                                                       |
| PV-051 | P3  | Builder move controls used Unicode arrow and grip characters, breaking the icons-only rule                                                                                           | Fixed (verified): SVG icons; icon test extended                               | `tests/icons.test.ts`                                                               |
| PV-052 | P3  | Dragging was enabled on the whole builder section, so selecting text inside a section started a drag                                                                                 | Fixed: only the grip is draggable                                             | Source review                                                                       |
| PV-053 | P3  | "Customize first" in the template gallery opened an empty editor (the view switch reset the pending prompt)                                                                          | Fixed                                                                         | Source review (the view switch now carries the pending prompt)                      |
| PV-046 | P3  | The options Undo stack is held in memory; reloading the page clears it                                                                                                               | Documented                                                                    | FEATURE_IMPLEMENTATION_STATUS.md, roadmap                                           |
| PV-047 | P3  | On-device AI cannot read or write Bangla (Chrome's model supports en, es, ja, de, fr); translation not implemented                                                                   | Documented: buttons disabled with an explanation for Bangla text              | `aiUnsupportedText` unit test                                                       |
| PV-050 | P3  | A device still on 1.1 that rewrites settings drops the five 1.2 settings, which then read as defaults on 1.2 devices                                                                 | Documented                                                                    | MIGRATION_STRATEGY.md                                                               |
| PV-044 | P4  | A template's usage note was confusing ("Tick the short flag by adding a value to it")                                                                                                | Fixed                                                                         | Screenshot review                                                                   |
| PV-049 | P4  | The E2E view check rendered 8 of 17 options views                                                                                                                                    | Fixed: all 17 checked                                                         | `scripts/e2e-smoke.mjs`                                                             |
| PV-054 | P4  | New fill-in field styles referenced an undefined CSS token (`--pv-muted`)                                                                                                            | Fixed                                                                         | Source review                                                                       |
| PV-045 | P4  | Global variables are stored unencrypted, like prompts                                                                                                                                | Documented in the UI (banner, secret warning), PRIVACY.md and the user guide  | n/a                                                                                 |
| PV-048 | P4  | When a parent-domain rule (example.com) pauses a subdomain, the popup shows the state but no switch; it must be changed on the Sites page                                            | Documented (by design: the popup only edits the current host's own rule)      | Source                                                                              |

---

# Issue Tracker: Prompt Vault 1.1.0 pre-release audit

Base commit `ab1fd6c` (branch `feat/world-class-v1.1`) plus the uncommitted audit fixes.
Environment for every "Env" below unless stated: Google Chrome 158.0.8127.107 (headless,
`--headless=new`), Linux 6.8, Node 24.14.0, vitest 4 with jsdom. Evidence paths are relative to the
repository root. `node_modules/.cache/audit/` holds the raw audit output (not committed).

Severity: **P0** data loss or security breach for many users; **P1** release blocker (data or
privacy at risk, core flow broken); **P2** serious defect with a workaround; **P3** moderate;
**P4** minor or cosmetic.

Status values: **Fixed (verified)** fixed at the root cause, regression test fails before and
passes after, re-run in real Chrome where applicable. **Mitigated** risk reduced, not removed.
**Documented** accepted for this release and disclosed. **Open** not fixed. **Not a defect**
investigated and ruled out, with the evidence.

Confirmed issues are reproduced. Suspected issues (section 3) are reasoned from code but could not
be reproduced in this environment; they are tracked separately and are not counted as confirmed.

## 1. Summary

| Severity | Confirmed | Fixed (verified) | Mitigated / Documented | Open |
| -------- | --------: | ---------------: | ---------------------: | ---: |
| P0       |         0 |                0 |                      0 |    0 |
| P1       |         3 |                3 |                      0 |    0 |
| P2       |        10 |               10 |                      0 |    0 |
| P3       |        15 |               14 |                      1 |    0 |
| P4       |         8 |                6 |                      2 |    0 |

No P0, P1 or P2 issue is open. Not-a-defect findings: PV-027 and PV-034. Total confirmed: 36, fixed and verified: 33, documented: 3.

## 2. Confirmed issues

Field key: **Sev** severity, **Feat** feature, **File** root-cause location, **Repro** steps,
**Exp/Act** expected and actual, **Evid** evidence, **Root** root cause, **Fix** implemented fix,
**Verif** verification and retest.

### PV-001 Import or merge could turn a device-only prompt into a synced one (P1, Fixed)

- **Feat:** device-only prompts, import, merge. **File:** `src/shared/importExport.ts`
  (`mergeImport`, `mergeVaultPrompts`).
- **Repro:** mark a prompt device-only, export, then import an older or newer backup containing
  the same id in Update or Replace mode.
- **Exp:** the prompt stays device-only and never reaches `chrome.storage.sync`.
- **Act:** the incoming copy replaced the prompt object, dropping `localOnly`, so the next write
  synced private text to the Google account.
- **Root:** overwrite branches replaced the whole object; the merge preferred the newer
  `updatedAt` regardless of the flag.
- **Fix:** the overwrite keeps `localOnly` when either side has it; the merge keeps a device-only
  copy over a synced one.
- **Verif:** `tests/audit-regressions.test.ts` PV-001 (3 tests). Real Chrome: the device-only
  prompt is absent from every sync item after the import (audit check "device-only prompt never
  reaches chrome.storage.sync").

### PV-002 Quote-heavy library exceeded Chrome's per-item quota and fell back to local (P1, Fixed)

- **Feat:** sync storage. **File:** `src/shared/chunking.ts`, `src/shared/storage.ts`.
- **Repro:** import 10 prompts whose bodies are JSON samples (many `"`), about 7 KB of library.
- **Exp:** the library stays in Chrome Sync (well under 100 KB).
- **Act:** baseline build: `QUOTA_BYTES_PER_ITEM` error, the library dropped to "This device only".
- **Root:** chunks were sized by UTF-8 length of the raw string, but Chrome counts the JSON of the
  stored value, where each `"`, `\`, control character, `<` and U+2028/2029 expands (up to 6 bytes).
- **Fix:** `jsonStringByteLength` / `jsonCodePointLength` count bytes exactly as Chromium's JSON
  writer emits them; `splitIntoChunks` uses it. The test fake now enforces the 8,192-byte limit
  the same way.
- **Verif:** `tests/chunking.test.ts` (quote-heavy chunks stay under 8,192). Real Chrome: baseline
  FAIL, fixed PASS ("a quote-heavy library stays in Chrome Sync").

### PV-003 First run wrote an empty library to Chrome Sync (P1, Fixed)

- **Feat:** install, sync. **File:** `src/background/migrations.ts`.
- **Repro:** install on a second device of an account that already has a synced library.
- **Exp:** nothing is written until the user acts; the remote library arrives intact.
- **Act:** baseline wrote `pv:meta` and `pv:chunk:0` on install; with Chrome Sync latency this
  could race (and, with the same writeId, overwrite) the library from the other device.
- **Root:** the migration "seeded" storage on first run.
- **Fix:** on first run (no meta, no writeId) the migration writes nothing; reads serve the empty
  seed in memory and the first real change creates the record.
- **Verif:** PV-003 unit test; real Chrome: baseline FAIL (`pv:meta`, `pv:chunk:0` present),
  fixed PASS (`[]`). Real two-device sync not testable here (see PV-S01).

### PV-004 Status showed "Sync on" after a failed sync write (P2, Fixed)

- **Feat:** sync status pill. **File:** `src/shared/storage.ts`, `src/shared/ui/status.ts`.
- **Repro:** make a sync write fail (service error); look at the status pill.
- **Exp:** the pill never claims the library is synced when it is not.
- **Act:** "Sync on" (green) with the change only on this device.
- **Root:** status derived only from the storage mode, not from the last write's outcome.
- **Fix:** a failed non-quota sync write sets `pv:sync-error`; the status reports `pending`
  ("Sync pending", neutral tone) until the next success clears it. A recovered (torn) read also
  reports pending. The English label became "Sync on" (was "Synced"), which claims less.
- **Verif:** PV-004 unit test. Real Chrome: the over-quota library reads "This device only".

### PV-005 Chunks mixed from two writes with the same writeId were accepted (P2, Fixed)

- **Feat:** sync integrity. **File:** `src/shared/storage.ts` (`commitToArea`, `readFromArea`).
- **Repro:** two devices each commit writeId N+1; Chrome Sync delivers chunk 0 from one and
  chunk 1 from the other.
- **Exp:** the mix is detected and the last good copy is used.
- **Act:** chunks with matching writeId and count were concatenated; a mix could parse as valid
  JSON with wrong content.
- **Root:** no content check across chunks.
- **Fix:** meta carries `hash` (FNV-1a over the serialized slices); a mismatch is a torn read and
  triggers last-known-good recovery. Old meta without a hash stays readable.
- **Verif:** PV-005 unit test (tampered chunk -> recovered, original title).

### PV-006 Trash kept prompts past 30 days; restore could duplicate a shortcut (P2, Fixed)

- **Feat:** Trash. **File:** `src/shared/storage.ts`, `src/background/service-worker.ts`,
  `src/options/library.ts`, `src/options/main.ts`, `src/shared/importExport.ts`.
- **Repro:** trash a prompt, wait 31 days without writing; or trash A (shortcut `hi`), give B the
  shortcut `hi`, restore A; or import a pack id that sits in the Trash.
- **Exp:** expired prompts are not shown or restorable and are purged; shortcuts stay unique;
  importing restores the prompt.
- **Act:** expired prompts were listed and restorable until some unrelated write purged them;
  two active prompts shared `hi`; the import skipped the id as "already present".
- **Root:** expiry was enforced only at write time; restore did not check collisions; the import
  matched trashed ids as existing.
- **Fix:** `isRestorable` / `isExpiredTrash`; `purgeExpiredTrashNow` on install and startup (writes
  only when something expired); restore drops a colliding shortcut (see PV-026); import restores
  a trashed id.
- **Verif:** PV-006 unit tests (3), with a fake clock.

### PV-007 Editors in `srcdoc` iframes were not supported (P2, Fixed)

- **Feat:** compatibility. **File:** `build/inject-content-script.mjs`.
- **Repro:** a page with `<iframe srcdoc>` whose body is contenteditable (classic rich-text
  editors); type `//`.
- **Exp:** the list opens. **Act:** baseline: nothing (no content script in the frame).
- **Root:** `about:` and `srcdoc` frames need `match_origin_as_fallback`.
- **Fix:** `match_origin_as_fallback: true` on the content script. No new permission or host.
- **Verif:** real Chrome: baseline FAIL, fixed PASS ("// works in a srcdoc iframe editor").

### PV-008 Typing faster than the list updated inserted the wrong prompt (P2, Fixed)

- **Feat:** insertion engine. **File:** `src/content/controller.ts` (`onKeyDown`).
- **Repro:** type `//windows` quickly and press Tab within the 40 ms debounce.
- **Exp:** the prompt matching `//windows` replaces the whole trigger.
- **Act:** baseline: the stale list's prompt was inserted with the old match, leaving
  `//windows` residue ("//windowsline one...").
- **Root:** Enter/Tab accepted from a list built for an earlier query.
- **Fix:** `isStale` detects it; `acceptAfterRefresh` runs the search now and accepts from the
  fresh list (hardened further in PV-021).
- **Verif:** real Chrome: baseline FAIL, fixed PASS ("stale Tab").

### PV-009 A prompt longer than the field's `maxlength` was silently truncated (P2, Fixed)

- **Feat:** insertion engine. **File:** `src/content/controller.ts` (`finish`).
- **Repro:** `<input maxlength=12>`, insert a 30-character prompt.
- **Exp:** nothing lost: the full text is copied with a toast.
- **Act:** baseline: "line one lin" in the field, rest discarded.
- **Fix:** pre-check against `maxLength` (UTF-16 units, as the browser counts) and fall back to
  copy with the `maxlength` reason.
- **Verif:** real Chrome: baseline FAIL, fixed PASS.

### PV-011 Same-length edit in a long contenteditable inserted twice (P2, Fixed)

- **Feat:** insertion engine. **File:** `src/content/insertion/contentEditable.ts`.
- **Repro:** 160 characters of text, `//equa` in the middle, Tab to a 6-character prompt.
- **Exp:** inserted once. **Act:** baseline: "ThanksThanks".
- **Root:** the "did the editor change?" signature sampled the text ends and length, so a
  same-length change in the middle looked unchanged and the next tier inserted again.
- **Fix:** the signature is the full text; tier 2 also listens for the `input` event during
  `execCommand`.
- **Verif:** PV-011 unit test; real Chrome: baseline FAIL, fixed PASS.

### PV-017 Device-only and synced copies with one id both appeared (P2, Fixed)

- **Feat:** device-only prompts. **File:** `src/shared/storage.ts` (`withLocalLayers`).
- **Repro:** a synced copy of an id arrives from another device while this device keeps it
  device-only.
- **Exp:** one prompt, device-only. **Act:** two prompts with the same id (edits hit the wrong one).
- **Fix:** device-only wins id collisions when layers are combined.
- **Verif:** covered by the PV-001 merge test and `tests/storage-v11.test.ts`.

### PV-021 A second Enter while a stale list refreshed inserted the stale highlight (P2, Fixed)

- **Found by:** independent re-audit (round 4). **File:** `src/content/controller.ts`.
- **Repro:** list for `//greet` on screen; type to `//sum`; press Enter twice quickly.
- **Exp:** "Summarize this text." **Act:** the second Enter superseded the first refresh, and the
  first then accepted the stale highlight with the fresh match ("Hello there!"); the second Enter
  could also reach the page.
- **Root:** `update()` gave no signal that it was superseded.
- **Fix:** `update()` returns whether it rendered for the current text; `acceptAfterRefresh`
  re-checks staleness and drops the key otherwise; Enter/Tab during a refresh are consumed.
- **Verif:** `tests/content-integration.test.ts` "a second Enter while a stale list refreshes":
  fails with the guard removed, passes with it.

### PV-038 Google Docs' typing iframe would have been treated as a normal editor (P2, Fixed)

- **Found by:** self re-audit in round 4, while writing the compatibility report. Introduced by
  the PV-007 fix in this audit; never released. **File:** `src/content/insertion/unsupportedEditors.ts`,
  new `src/content/frameHost.ts`.
- **Repro (reasoned, not run on the real site):** Google Docs takes typing in an `about:blank`
  iframe. With `match_origin_as_fallback` the content script runs there, and the frame's own
  hostname is empty, so the `docs.google.com` check did not match.
- **Exp:** Docs stays unsupported (no list, no insertion attempt). **Act:** the hidden iframe's
  contenteditable would have been a normal surface.
- **Fix:** one `frameHostname()` helper (own host, then parent, then opener, then referrer) used
  by the unsupported-editor check, the blocklist (PV-025), search and usage attribution.
- **Verif:** PV-038 unit tests (host resolution order, cross-origin opener, Docs iframe
  unsupported, another site supported). Real Google Docs: Not Tested.

### PV-010 `{{constructor}}` inserted native code; prototype-named ids accepted (P3, Fixed)

- **File:** `src/shared/variables.ts`, `src/content/ui/variableForm.ts`, `src/shared/importExport.ts`.
- **Act:** `{{constructor}}` with no value inserted `function Object() { [native code] }`.
- **Fix:** `Object.hasOwn` lookups, null-prototype value maps; import rejects `__proto__`,
  `constructor` and other `Object.prototype` ids.
- **Verif:** PV-010 unit tests.

### PV-012 Line breaks and CRLF mishandled on insertion (P3, Fixed)

- **File:** `src/content/controller.ts`. **Act:** `\r\n` inserted as two breaks in some editors;
  a multi-line prompt in a single-line input lost its separators.
- **Fix:** CRLF normalized with the cursor offset recomputed; `\n` becomes a space in
  single-line inputs. **Verif:** unit tests in `tests/insertion.test.ts`; real Chrome insertion of
  the CRLF prompt.

### PV-013 Password and verification fields without `type=password` were not excluded (P3, Fixed)

- **File:** `src/content/surface.ts`. **Act:** `name=password` shown as text (after a "show
  password" toggle), `id=verification_code`, `name=pin` were treated as normal fields.
- **Fix:** wider name/id vocabulary with `-`/`_` separators; placeholder considered for inputs.
  Refined in PV-022. **Verif:** PV-013 unit tests. Disclosed as a heuristic in `PRIVACY.md`.

### PV-014 Blocklist entries did not match the browser's hostname shape (P3, Fixed)

- **File:** `src/shared/settingsRules.ts`. **Act:** `*.bank.com`, `[::1]:8080`, `bücher.de` were
  stored in shapes that never matched `location.hostname`.
- **Fix:** normalize through the URL parser (punycode, IPv6 brackets, port dropped, `*.` and
  leading dot mean domain and subdomains). **Verif:** PV-014 unit test.

### PV-016 The secret warning revealed part of a password (P3, Fixed)

- **File:** `src/shared/secrets.ts`. **Fix:** password findings are shown as `<key>=••••`.
  **Verif:** PV-016 unit test.

### PV-018 A failed settings change left the page out of sync with storage (P3, Fixed)

- **File:** `src/options/settings.ts`. **Fix:** `apply()` catches, shows "Action failed", reloads
  and re-renders the stored values. **Verif:** code review; typecheck.

### PV-019 Popup actions could fail silently; side panel lost the user gesture (P3, Fixed)

- **File:** `src/popup/main.ts`. **Fix:** rate and backup-hint dismissals use `guarded`, rate
  updates catch; the window id is prefetched so `sidePanel.open` runs inside the click gesture.
  **Verif:** smoke e2e "side panel" PASS.

### PV-020 Microcopy promised more than the product does (P3, Fixed)

- **Files:** `public/_locales/*/messages.json`, `STORE_LISTING.md`, `PRIVACY.md`.
- **Act:** "Synced" when only sync mode was on; the Enter help text was wrong about when Enter
  inserts; the listing said "any text box"; privacy text stated sensitive-field detection as
  absolute; an unused message key.
- **Fix:** "Sync on" / "Sync pending"; corrected help; "almost any text box"; "the password and
  payment fields it recognizes"; heuristic disclaimer; unused key removed.
- **Verif:** i18n completeness test; em dash scan OK.

### PV-022 Chat composers mentioning OTP, PIN or password were disabled (P3, Fixed)

- **Found by:** independent re-audit. **File:** `src/content/surface.ts`.
- **Act:** a textarea labelled "Message #otp-support" or "Write a message or pin a note" was
  treated as sensitive (the `otp` case also on the base commit).
- **Fix:** name/id use the full vocabulary; prose labels (`aria-label`, `placeholder`) only for
  `<input>` and at most 40 characters; bare `pin` only as the whole value.
- **Verif:** PV-013/PV-022 unit tests (positive and negative cases).

### PV-024 Empty Trash offered to delete expired prompts the list no longer showed (P3, Fixed)

- **Found by:** independent re-audit. **File:** `src/options/library.ts`.
- **Fix:** the button and its count use `isRestorable`. **Verif:** typecheck; code review.

### PV-025 A window a blocked site opened with `about:blank` was not blocked (P3, Fixed)

- **Found by:** independent re-audit; follows from PV-007. **File:** `src/content/surface.ts`
  (`pageHostname`), `src/content/controller.ts`.
- **Act:** an `about:blank` popup has an empty hostname and no ancestors, so the blocklist did
  not apply and usage was attributed to host `""`.
- **Fix:** the frame's host resolves from ancestors, then the opener, then the referrer
  (`frameHostname`, shared with PV-038); if
  nothing identifies it and a blocklist exists, the extension stays off there.
- **Verif:** real Chrome audit "a window a blocked site opens (about:blank) stays blocked" with a
  control showing the list in the same window before blocking (see TEST_REPORT.md).

### PV-028 18 known vulnerabilities in development dependencies (P3, Fixed)

- **File:** `package-lock.json`. **Act:** `npm audit`: 1 critical, 6 high, 11 moderate, all in
  dev tooling (vite, vitest, eslint chains). None ships in the extension (the only runtime
  dependency is a font).
- **Fix:** `npm audit fix` (lockfile only). **Verif:** `npm audit`: 0 vulnerabilities; build,
  tests and e2e pass on the updated tree.

### PV-029 A backup above 5,000 prompts could not be restored (P3, Fixed)

- **File:** `src/shared/importExport.ts`. **Fix:** `IMPORT_LIMITS.PROMPTS` 20,000 (file size limit
  still bounds it). **Verif:** importExport tests; 1,001-prompt import in real Chrome.

### PV-031 The editor accepted bodies a backup could not restore (P3, Fixed)

- **File:** `src/shared/ui/editor.ts`. **Fix:** body `maxlength` = `IMPORT_LIMITS.BODY_CHARS`;
  tags clamped to the import limits. **Verif:** PV-023 test; 100,000-character prompt round trip
  in real Chrome.

### PV-035 Secret scan does not run on import, share codes or starter packs (P3, Documented)

- **File:** `src/shared/importExport.ts`. The editor warns about secrets as you type; imported
  text is not scanned. Imported content is the user's own file; no data leaves the device.
  Deferred to 1.1.x.

### PV-023 A paste longer than the body limit was cut off without notice (P4, Fixed)

- **Found by:** independent re-audit. **Fix:** at the limit the stats line reads "At the 100,000-
  character limit: anything longer was cut off" (warning colour). **Verif:** PV-023 unit test.

### PV-026 Restore dropped a colliding shortcut without telling the user (P4, Fixed)

- **Found by:** independent re-audit. **Fix:** `restorePrompt` returns `shortcutDropped`; the Trash
  view toasts "Restored without its shortcut ...". **Verif:** PV-006 unit test asserts it.

### PV-030 Placeholder definitions longer than 200 characters were not parsed (P4, Fixed)

- **File:** `src/shared/variables.ts`. **Fix:** token limit 1,000 (linear regex, no ReDoS).
  **Verif:** variables tests.

### PV-032 The expander fired after Escape dismissed the trigger (P4, Fixed)

- **File:** `src/content/controller.ts`. **Fix:** Escape on a trigger also cancels the expander
  for that position. **Verif:** content-integration tests.

### PV-033 Enter/Tab on a field the page had removed was swallowed (P4, Fixed)

- **File:** `src/content/controller.ts`. **Fix:** a detached field closes the list and lets the
  key through. **Verif:** content-integration tests.

### PV-039 Chrome logged a warning on every on-device AI request (P4, Fixed)

- **Found by:** the owner, in `chrome://extensions` > Errors (context `src/popup/index.html`), after
  the audit. Not caught by the audit: headless Chrome has no on-device model, so the AI path never
  ran. **File:** `src/shared/ai.ts`.
- **Repro:** Chrome with the built-in model; editor > Improve, Suggest title or Suggest tags.
- **Exp:** no warning. **Act:** "No output language was specified in a LanguageModel API
  request..." on each session.
- **Root:** `availability()` received `expectedInputs`/`expectedOutputs`, but `create()` did not.
  Chrome's documentation asks for the same options in both.
- **Fix:** `create()` receives the same language options. **Verif:** PV-039 unit test (fails on
  the old code, passes now). Real model run: Not Tested here.

### PV-036 Input borders at 1.5:1 contrast (P4, Documented)

- Input outlines rely on fill and focus ring; WCAG 1.4.11 asks 3:1 for component boundaries that
  are the only cue. Carried from round 7; planned for 1.1.x.

### PV-037 The action overlay can hide the shortcut chip on hover (P4, Documented)

- Cosmetic; the shortcut stays visible in the editor and the list.

## 3. Not a defect

### PV-027 `normalizeHostname` drops entries the URL parser rejects

The re-audit flagged a possible fail-open. Entries the parser rejects contain characters that a
hostname cannot contain (space, `%`-invalid, `@` in host position, `|`, `^` and so on), so they
could never have matched `location.hostname` before either. No site becomes unblocked. Admin
`*.domain` entries, which matched nothing before, now block as intended.

### PV-034 DOM-node growth over suggestion open/close cycles

The audit measured about 2 nodes per cycle (179 -> 418 over 120 cycles). Control runs in a fresh
profile **without the extension**, typing the same keys into the same textarea, grew identically
(10 -> 90 -> 170 -> 250 per 40 cycles); with the extension typing `ab` (never opens the list) also
grew identically. The growth is Chrome's own textarea editing history, not Prompt Vault. The audit
now measures growth above a same-page control; listeners stay flat.

## 4. Suspected or untestable risks (not confirmed)

| ID     | Sev | Risk                                                                                      | Status                                                          |
| ------ | --- | ----------------------------------------------------------------------------------------- | --------------------------------------------------------------- |
| PV-S01 | P2  | Two devices both make their first change before sync settles and one write wins           | Mitigated by PV-003 and PV-005; real two-device sync not tested |
| PV-S02 | P3  | Torn read followed by a forced overwrite could drop the newest edit                       | Suspected; LKG recovery limits it to one write                  |
| PV-S03 | P3  | A prompt purged on one device returns from a stale device after a local fallback merge    | Suspected; merge has no tombstones                              |
| PV-S04 | P3  | Settings saved by a newer version lose unknown fields on an older version                 | Suspected; schema unchanged in 1.1                              |
| PV-S05 | P4  | Replace-import of an empty backup moves every prompt to the Trash                         | By design; recoverable from the Trash for 30 days               |
| PV-S06 | P4  | Import validates the settings block strictly but does not apply it                        | Documented                                                      |
| PV-S07 | P4  | `{{clipboard}}` triggers Chrome's clipboard prompt that names the site, not the extension | Documented in PRIVACY.md                                        |
| PV-S08 | P4  | The `disableSync` policy leaves an old synced copy in the account                         | Documented                                                      |
| PV-S09 | P4  | Tab after `//` in a code textarea is taken by the list                                    | By design; Escape restores Tab                                  |
| PV-S10 | P4  | Trailing spaces in a default value are trimmed                                            | Documented                                                      |
