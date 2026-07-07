# Manual Regression — Prompt Vault 1.0.0

Automated tests (Vitest, 185) cover pure logic, trigger extraction, insertion routing, event
dispatch, variables, settings rules, import/export, relative time, and the clipboard/icon
rules. **Real editor state registration, caret geometry, `execCommand` fidelity,
`selection.modify`, clipboard, focus, and visual theming require a browser** — this ordered
run on the packaged build is the **1.0.0 acceptance gate**.

**Setup**

1. `npm run package` → confirm it prints `[package] OK: prompt-vault-1.0.0.zip …`.
2. Unzip it (or use `dist/`) → `chrome://extensions` → Developer mode → **Load unpacked**.
3. Confirm the service worker registers with **no errors** and the toolbar icon shows the
   amber `//` mark.

**Recording tiers:** open DevTools console (**Verbose** level) — contenteditable inserts log
`[Prompt Vault] contenteditable insert: tier=N verified=…` (no prompt content). Record the
tier `N` in each AI-editor row.

**Five-point AI-editor criteria** (used in §4 and §5): **(1)** text visible replacing
`//query`, **(2)** the app registered it (send button enables), **(3)** sending transmits the
text, **(4)** text survives re-render, **(5)** Ctrl+Z is reasonable.

Legend: ⬜ not run · ✅ pass · ❌ fail (note details + tier + console). Run top to bottom.

---

## 1. First run — empty vault

- ⬜ Fresh install opens the **onboarding** page automatically in a new tab (install only);
  it renders correctly in light and dark with no console errors
- ⬜ Toolbar popup on an empty vault shows the `//`-mark empty state ("No prompts yet — create
  your first one.") and a single amber **New prompt** button
- ⬜ On a supported field, click the focus icon (or Alt+P) with **zero prompts** → browse opens
  and shows the empty state, no crash
- ⬜ Reloading/updating the extension does **not** reopen onboarding; Options footer → "View
  onboarding again" reopens it

## 2. Seed prompts

Create, via the popup, at least: one plain prompt; one with tags; one multi-line body; one
`Hello {{name}}, see {{cursor}} — {{clipboard}}`; one Bangla + emoji (`নমস্কার 🙏 {{name}}`);
one whose only variable is `{{clipboard}}`; one with a very long title and a very long body.

- ⬜ Each saves; the **Save prompt** button and **New prompt** button read as named
- ⬜ Long title ellipsizes in the list; long body preview is a single truncated line

## 3. Plain fields (input / textarea)

Use a `data:text/html` page with a `<textarea>` and `<input type=text>`.

- ⬜ `//` opens the popup at the caret; typing filters; ↑/↓ navigate; Enter & Tab insert; Esc dismisses
- ⬜ Click a suggestion inserts it and keeps field focus; caret ends after inserted text
- ⬜ Popup flips above near the viewport bottom; repositions on scroll
- ⬜ `foo//` and `http://` do NOT trigger; multi-line body inserts intact; usageCount increments
- ⬜ `type=email` / `type=number` inputs do NOT trigger

## 4. AI chat & rich editors — priority order (five-point + tier)

> Insertion is the shared pipeline for the trigger, browse, and the shortcut — verify it here first.

- ⬜ **claude.ai (MUST PASS)** — (1)⬜ (2)⬜ (3)⬜ (4)⬜ (5)⬜ — tier `__`
- ⬜ **chatgpt.com (MUST PASS)** — (1)⬜ (2)⬜ (3)⬜ (4)⬜ (5)⬜ — tier `__`
- ⬜ **gemini.google.com** — (1)⬜ (2)⬜ (3)⬜ (4)⬜ (5)⬜ — tier `__` — notes `______`
- ⬜ **Gmail compose** — (1)⬜ (2)⬜ (3)⬜ (4)⬜ (5)⬜ — tier `__`
- ⬜ **LinkedIn post/comment** — (1)⬜ (2)⬜ (3)⬜ (4)⬜ (5)⬜ — tier `__`
- ⬜ **Unsupported (graceful no-op, no crash/corruption):** Google Docs · Monaco / CodeMirror (StackBlitz)

## 5. Focus icon & browse mode

- ⬜ Clicking into a chat input shows a small, subtle amber `//` icon in its corner (no
  pulsing); opacity rises + slight scale on hover; never overlaps the caret/text
- ⬜ Icon hides while a popup/form is open, on blur, and when the field scrolls out of view;
  repositions on scroll/resize; does NOT appear on tiny search boxes
- ⬜ Click icon → browse opens with a flush search field + full list; typing filters; footer
  shows a mono result count
- ⬜ ↑/↓ navigate, Enter inserts, Esc closes and returns focus; click-outside closes
- ⬜ Browse insert meets the five points on claude.ai + chatgpt.com — tier `__`
- ⬜ A prompt with `{{variables}}` opens the fill-in form from browse and inserts correctly
- ⬜ Options → turn off "Show the floating focus icon" → after reload no icon appears; the
  typed `//` trigger still works

## 6. Template variables

- ⬜ `{{name}}` → fill-in form appears at the caret; typing works; humanized label + `{{raw}}` hint
- ⬜ Enter submits and inserts; the host page does NOT submit/navigate
- ⬜ Esc cancels and returns focus to the field (nothing inserted)
- ⬜ `{{clipboard}}`: copy text first → inserts clipboard content, with a preview in the form
- ⬜ Prompt whose ONLY variable is `{{clipboard}}` → the form still appears (preview / denial note), inserts correctly
- ⬜ `{{clipboard}}` denied → inserts empty AND the form shows the denial note (reads as a warning)
- ⬜ `{{cursor}}` single-line → caret lands exactly at the marker
- ⬜ `{{cursor}}` with emoji/Bangla after it → caret lands correctly (grapheme-aware)
- ⬜ `{{cursor}}` multi-line in a rich editor → best-effort (may be off across line breaks)

## 7. Row actions — toolbar popup AND options (identical anatomy)

- ⬜ Actions are hidden at rest; hover a row → copy · pin · edit · duplicate · delete fade in;
  **Tab** into a row also reveals them (keyboard, not mouse-only)
- ⬜ Row scans as **title → one-line preview → meta**; meta reads "category · used N times ·
  <relative time>" (e.g. "2h ago", "never used"), numbers in mono
- ⬜ **Pin**: the toggle reads as a **pushpin**; clicking pins → row jumps to top and shows a
  small filled pushpin indicator by the title; unpinned rows show no pin
- ⬜ **Copy to clipboard**: click the clipboard icon → swaps to a check, tooltip "Copied";
  paste elsewhere shows the body; icon reverts after ~1.2s; `{{name}}` stays verbatim,
  `{{cursor}}` is removed; usage/last-used **unchanged**
- ⬜ **Copy ≠ Duplicate**: Duplicate (layered-cards + plus) clones the prompt in the vault; the
  clipboard icon never creates a prompt
- ⬜ **Edit** opens the editor (Save prompt / Cancel); **Delete** is two-step — the trash icon
  swaps the cluster for an inline "Delete? / Delete / Cancel"; **Esc or click-outside cancels**;
  only the confirm "Delete" removes it (never a browser dialog)
- ⬜ Same behaviour and ordering on the options page

## 8. Browse-mode keyboard actions (claude.ai / chatgpt.com)

- ⬜ **Alt+Enter** pins the highlighted item; it moves to the top; the search box keeps focus
- ⬜ **Alt+C** copies the highlighted prompt → footer shows "Copied"; the popup stays open and
  the field keeps focus; paste verifies the body (also confirm on **macOS**: Option+C works and
  does not type "ç" into the search box)
- ⬜ Footer hints show `alt+↵ pin · alt+c copy`

## 9. Save selection (context menu)

- ⬜ Select text on any page → right-click → "Save selection to Prompt Vault" → options opens
  with a new-prompt editor, body prefilled, **title empty and focused**
- ⬜ Saving creates the prompt; the draft does not reappear on reopen
- ⬜ A very long selection (> 8000 chars) is truncated with a visible notice in the editor
- ⬜ HTML-ish text (e.g. `<b>x</b>`) is stored/rendered as literal text everywhere

## 10. Global shortcut

- ⬜ Focus a supported field → **Alt+P** opens browse anchored to it
- ⬜ No field focused → Alt+P does nothing; on a blocklisted site → Alt+P does nothing
- ⬜ Remap at `chrome://extensions/shortcuts` → the new key works

## 11. Management, search, categories

- ⬜ Popup & options: create / edit / duplicate / delete / search / sort all work; changes in
  one surface reflect in the other
- ⬜ Popup search: with text typed, **Esc clears** the field and restores the full list;
  pressing Esc again (empty) lets the popup close
- ⬜ Categories: rename; delete a non-empty category → confirmation states the affected count,
  prompts move to General; General cannot be deleted

## 12. Export / import

- ⬜ Export → downloads `prompt-vault-export-YYYY-MM-DD.json`
- ⬜ Re-import the same file → reports `imported 0, skipped N` (all duplicates)
- ⬜ Import Bangla + emoji into a fresh profile → data reproduced exactly (pinned state preserved)
- ⬜ Import an **empty-but-valid** export (no prompts) → accepted, imports 0, nothing breaks
- ⬜ Import a malformed file → rejected with a precise field error; nothing changes

## 13. Settings & blocklist (end to end)

- ⬜ Change trigger to `;;` → after reload, `;;` triggers and `//` does not
- ⬜ Single-char trigger (`/`) → shows the accidental-fire warning but is accepted
- ⬜ Toggle contenteditable OFF → after reload, rich editors no longer trigger; plain fields still do
- ⬜ Add a site to the blocklist (paste a full URL — it normalizes) → after reload, no popup there
- ⬜ Remove it → after reload, the popup works there again

## 14. Long content & storage edges

- ⬜ A prompt near the sync chunk-boundary size saves, reloads, and inserts intact (no corruption)
- ⬜ Very long title/body: list truncates cleanly; the copy still copies the full body
- ⬜ Tooltips/preview truncate without breaking layout or horizontal-scrolling any surface

## 15. Error surfaces (each states what happened + what to do, in the interface voice)

- ⬜ **Quota fallback:** exceed the sync quota (import a large library) → a non-blocking
  `quota-fallback` warning appears; data still saves (to local); app keeps working
- ⬜ **Torn-write recovery:** if a recovery ever triggers, the notice is non-blocking and data
  falls back to the last-known-good snapshot (best-effort to reproduce)
- ⬜ **Import rejection:** malformed import → precise field error, no data change (see §12)
- ⬜ **Clipboard failure:** if the browser can simulate a denied clipboard, Copy flashes danger
  with tooltip "Copy failed" (and browse footer shows "Copy failed") — no browser alert

## 16. Accessibility

- ⬜ Popup, options, suggestion popup, and variable form are fully keyboard-operable
- ⬜ Suggestion list: arrows move selection, Enter inserts, Esc closes — no mouse
- ⬜ Variable form: Tab cycles within the form (focus trap); Esc/submit returns focus to the field
- ⬜ **Focus-visible rings** (amber) on every interactive element across every surface
- ⬜ **Reduced-motion** (OS setting / DevTools emulation): popup open animation and the row
  action-reveal are instant; no motion
- ⬜ **Forced-colors / high-contrast:** selection stays distinguishable (outline fallback);
  icons and text remain visible

## 17. Visual / design audit — every surface in light AND dark

**The AI-generated tells must be GONE:**

- ⬜ No violet/purple anywhere — the accent is warm burnt-amber (buttons, selection, focus, icon)
- ⬜ No filled category pills — categories are a 6px dot + muted text
- ⬜ No unicode/emoji icons — pushpin/pencil/duplicate/trash/clipboard/plus are stroke SVGs;
  nothing renders as a fallback glyph on any platform
- ⬜ No bordered-card grid — borderless rows, hairline dividers, subtle hover fill
- ⬜ Numbers are mono/tabular (usage counts, browse result count)

**Per surface (light, then dark):**

- ⬜ Suggestion popup — title + recessed preview, selected row = neutral fill + single accent
  bar (no amber block), flush search in browse, `//`-mark empty state, smooth open animation
- ⬜ Variable form — humanized labels, `{{raw}}` hint, clipboard preview, accent Insert, title header
- ⬜ Focus icon — `//` mark, ~55% opacity, hover opacity+slight scale, focus ring
- ⬜ Toolbar popup & options — dense controls, borderless rows, one amber primary per view,
  danger only on delete-confirm, `//`-mark empty state, sentence-case labels
- ⬜ Onboarding — `//` SVG hero/chip, amber privacy tint (no purple)
- ⬜ Contrast (AA) on every background in both themes — **especially muted meta text + footer hints**

## Sign-off

**1.0.0 is accepted when** §1–§3 and §6–§17 pass, and **§4 claude.ai + chatgpt.com** meet all
five criteria. Note any ❌ with the tier it landed on and console output.
