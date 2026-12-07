# Accessibility Report: Prompt Vault 1.2.0

## Final quality gate (2026-12-07)

Still not a WCAG conformance claim. What changed in the last round:

**Text size (WCAG 1.4.4), PV-086, fixed.** The extension pages set every font size in px, so
Chrome's font size setting (Settings > Appearance > Font size) had no effect on them; only page
zoom did. The page type scale, control heights and row heights are now in rem, so at Chrome's
default size they are exactly the old px values, and at "Very large" (24 px) body text goes from
14 px to 21 px. The options sidebar and the popup width are in rem too, so they grow with the
text instead of cutting labels, and sidebar labels wrap rather than end in "...". The in-page
suggestion list on websites keeps px on purpose: it must not change size with each website's
own root font size.

Evidence:

- `tests/tokens.test.ts` "extension pages follow the browser's text size" failed before.
- `e2e-a11y` sets Chrome's font size to 24 px through the DevTools protocol (`Page.setFontSizes`)
  and checks Library, Settings, Data, Privacy and the popup. Body text must be at least 20 px,
  there must be no horizontal scroll at 1280 px, and no navigation label or title may be cut off.
- On the 1.1 build the check fails, with body text fixed at 14 px. On the first 1.2 rem build
  it found cut-off sidebar labels ("Categories and workspaces", "কখনো ব্যবহৃত হয়নি") and the
  popup title, which led to the width fix.
- Screenshots in English and Bangla at 24 px were checked by eye.

**Toast close button (PV-083).** It now uses a Lucide icon with the accessible name "Dismiss"
instead of a "×" character that a screen reader would read as "times".

**AI download (PV-085).** The progress is plain text next to the buttons, and the Stop button is
a normal button reachable by keyboard. It is not announced as a live region. A screen reader
user hears it only when moving to it; NVDA and VoiceOver steps are in
`docs/HUMAN_VERIFICATION_CHECKLIST.md` (HV-09, HV-10).

**Re-run.** `e2e-a11y` on the final build: see the count in TEST_REPORT.md (axe A and AA tags,
0 violations on 21 pages in light and dark). Screen readers, Windows High Contrast and real
keyboard use by a person remain untested here.

## Final stabilization (2026-12-07)

This is not a WCAG conformance claim. An automated scan and scripted keyboard checks find a
subset of problems; full WCAG 2.2 AA needs a manual review with assistive technology, which was
not possible here.

### What was checked, and how

`scripts/e2e-a11y.mjs` (`npm run test:e2e:a11y`) drives the built extension in real Chrome 158
(headless) with a seeded library: **31 / 31 passed** on the final build.

| Area                       | Check                                                                                                                                          | Result                                          |
| -------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------- |
| Keyboard reachability      | 60 Tab presses through the options library: skip link first, then navigation, filters, rows, row actions; 32 distinct controls, no trap        | Pass                                            |
| Visible focus              | Every one of the 60 stops shows an outline, a halo or an accent border                                                                         | Pass after PV-065                               |
| Skip link                  | On Library, Settings and Data: focus moves to the main region and the view stays                                                               | Pass after PV-063 (failed on Settings and Data) |
| Modal dialog               | Opens with focus on Cancel; Tab stays inside; has an accessible name; Escape closes without acting; focus returns to the button that opened it | Pass after PV-064 (focus fell to the page body) |
| Popup keyboard             | Opens with focus in search; ArrowDown reaches the first row then the next; ArrowUp returns to search                                           | Pass                                            |
| Reflow (WCAG 1.4.10)       | No horizontal scrolling at 640 and 320 CSS px (200% and 400% of a 1280 px window) on 5 options views                                           | Pass                                            |
| Reduced motion             | With `prefers-reduced-motion: reduce`, transition tokens are 0 ms                                                                              | Pass                                            |
| Non-text contrast (1.4.11) | Field outlines measured in the page against their background: 3.44:1 light, 3.25:1 dark (lowest)                                               | Pass after PV-036 (was 1.5:1)                   |
| axe-core (A and AA tags)   | 21 pages (popup, side panel, Quick Capture, onboarding, 17 options views) in light and dark                                                    | 0 violations                                    |

Unit tests added: `tests/tokens.test.ts` (field outline 3:1 on every surface in both palettes),
`tests/actions.test.ts` (focus restored after an action).

Long lists now use `content-visibility: auto` for rows outside the visible area (performance,
PV-067). Those rows stay in the accessibility tree and are reachable by keyboard; the keyboard
walk and popup arrow checks pass with it.

### Not done (status)

| Item                                                                   | Status                                                                                                               |
| ---------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| Screen reader (NVDA, JAWS, VoiceOver, ChromeVox)                       | Blocked by environment (headless Linux, no screen reader). Requires human verification: MANUAL_TESTING.md section 11 |
| Real browser zoom (Ctrl +) as opposed to narrow viewports              | Requires human verification (viewport widths stand in for zoom)                                                      |
| Forced colors (Windows high contrast)                                  | Blocked by environment; CSS has forced-colors rules, not verified                                                    |
| Text spacing (1.4.12), orientation, target size by measurement         | Not tested                                                                                                           |
| In-page list and fill-in form with a screen reader                     | Blocked by environment                                                                                               |
| Workflow runner, CSV mapping table, pack preview, export dialog in axe | Not scanned in a filled state                                                                                        |

---

## Automated scan

- **Tool:** axe-core in real Chrome 158 (headless), rule tags `wcag2a`, `wcag2aa`, `wcag21a`,
  `wcag21aa`, `wcag22aa`.
- **Pages:** popup, side panel, onboarding, all 17 options views, and the library with the
  editor open; each in light and dark color schemes: **42 runs, 0 violations**.
- **Data state:** the profile was seeded with the starter packs (prompts and categories). Blocks,
  variables, workflows, site rules and insights were empty, so those views were scanned with their
  empty states and "add" forms, not with filled lists or open editors. The workflow runner, the
  CSV mapping table, the pack preview and the export dialog were not scanned.

## Built-in practices in the 1.2 views (source review)

| Practice                                                                                                                                                                | Where                                                                       |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| Every input, select and checkbox has a visible label or an `aria-label` that names its row (for example "Pause suggestions on example.com", "Value of company in Work") | Sites, Variables, Workflows, bulk bar, pack preview                         |
| Tables use `<th scope="col">` and `<th scope="row">`                                                                                                                    | Variables, Sites, shortcuts, Privacy inventory, CSV mapping                 |
| Status changes are announced (`role="status"` or `aria-live="polite"`)                                                                                                  | Template count, health summary, playground output, AI result, duplicate box |
| Current workflow step marked `aria-current="step"`; progress also shown as text                                                                                         | Workflow runner                                                             |
| Preview toggles expose `aria-expanded`                                                                                                                                  | Template cards                                                              |
| Bulk toolbar is a `role="toolbar"` with a label                                                                                                                         | Library                                                                     |
| Builder reordering works with buttons (Move up and Move down), not only drag; focus follows the moved section                                                           | Visual Builder                                                              |
| Undo is offered in toasts and by Ctrl/Cmd+Z, never only by a mouse gesture                                                                                              | Options page                                                                |
| Focus ring on every control, including the new export choice buttons                                                                                                    | `--pv-focus-ring`                                                           |
| Motion: the only new transition is turned off under `prefers-reduced-motion`                                                                                            | `.choice`                                                                   |
| Insight bars are decorative (`aria-hidden`); the number is in text beside each bar                                                                                      | Insights                                                                    |
| Icons-only glyphs carry `aria-label` and `title` on their buttons                                                                                                       | Popup footer (reuse last, capture)                                          |

## Known gaps

| Gap                                                                                                             | Severity       |
| --------------------------------------------------------------------------------------------------------------- | -------------- |
| No screen-reader pass (NVDA, JAWS, VoiceOver, ChromeVox) on any surface                                         | Not Tested     |
| Input borders at about 1.5:1 contrast against the page (carried over, PV-036)                                   | P4, documented |
| The Undo stack is announced only through the toast; there is no list of undoable actions                        | P4             |
| Drag reordering in the builder has no keyboard equivalent for the drag itself (the Move buttons cover the need) | By design      |
| 200 % zoom and Windows high-contrast mode not checked for the new views                                         | Not Tested     |
