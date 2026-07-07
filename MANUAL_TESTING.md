# Manual Regression Checklist — Prompt Vault v1

Automated tests (Vitest) cover pure logic, trigger extraction, strategy routing, event
dispatch, variables, settings rules, and import/export. **Real editor state registration,
caret geometry, `execCommand` fidelity, `selection.modify`, clipboard, focus, and visual
theming require a browser** — this is the v1 acceptance gate.

**Setup:** `npm run build` → `chrome://extensions` → Developer mode → **Load unpacked** →
select `dist/`. Confirm the service worker registers with **no errors** and the toolbar
icon shows the `//` glyph. Open the popup and create a few prompts, including:

- one plain prompt,
- one with tags,
- one multi-line body,
- one with `Hello {{name}}, see {{cursor}} — {{clipboard}}`,
- one with Bangla + emoji (e.g. `নমস্কার 🙏 {{name}}`).

**Recording tiers:** open DevTools console (Verbose) — contenteditable inserts log
`[Prompt Vault] contenteditable insert: tier=N verified=…` (no prompt content).

Legend: ⬜ not run · ✅ pass · ❌ fail (note details). All ⬜ — run on your machine, in order.

---

## 1. Plain fields (regression)

Use any page with a `<textarea>` and a `<input type=text>` (e.g. a `data:text/html` page).

- ⬜ `//` opens the popup at the caret; typing filters; ↑/↓ navigate; Enter & Tab insert; Esc dismisses
- ⬜ Click a suggestion inserts it and keeps field focus; caret ends after inserted text
- ⬜ Popup flips above near the viewport bottom; repositions on scroll
- ⬜ `foo//` and `http://` do NOT trigger; multi-line body inserts intact; usageCount increments
- ⬜ `type=email` / `type=number` inputs do NOT trigger

## 2. AI chat & rich editors — PRIORITY ORDER

For each: **(1)** text visible replacing `//query`, **(2)** app registered it (send button
enables), **(3)** sending transmits the text, **(4)** text survives re-render, **(5)** Ctrl+Z
reasonable. Record the tier.

### 2a. claude.ai — MUST PASS

- ⬜ (1) visible ⬜ (2) registered ⬜ (3) sends ⬜ (4) survives ⬜ (5) undo — tier: `__`

### 2b. chatgpt.com — MUST PASS

- ⬜ (1) visible ⬜ (2) registered ⬜ (3) sends ⬜ (4) survives ⬜ (5) undo — tier: `__`

### 2c. gemini.google.com (document quirks + proposed disposition if any)

- ⬜ (1) ⬜ (2) ⬜ (3) ⬜ (4) ⬜ (5) — tier: `__` — notes: `__________`

### 2d. Gmail compose

- ⬜ (1) ⬜ (2) ⬜ (3) ⬜ (4) ⬜ (5) — tier: `__`

### 2e. LinkedIn post / comment

- ⬜ (1) ⬜ (2) ⬜ (3) ⬜ (4) ⬜ (5) — tier: `__`

### Unsupported (expected graceful no-op — no crash, no popup, no corruption)

- ⬜ Google Docs ⬜ Monaco / CodeMirror (e.g. StackBlitz)

## 2.5 Focus icon & Browse mode (v1.1) — both entry points

> Insertion is the shared pipeline; if the tier chain fails on a target above, the icon
> cannot fix it — verify §2 insertion first.

### Focus icon appearance (claude.ai and chatgpt.com)

- ⬜ Clicking into the chat input shows a small, semi-transparent `//` icon in its corner
- ⬜ Icon is subtle (no pulsing/animation), darkens on hover, never overlaps the caret/text
- ⬜ Icon hides while the suggestion popup or variable form is open
- ⬜ Icon hides on blur, and when the field scrolls out of view; repositions on scroll/resize
- ⬜ Icon does NOT appear on tiny search boxes (small-field suppression)

### Browse mode insert — same five-point criteria as the trigger (claude.ai + chatgpt.com)

- ⬜ Click icon → Browse opens with the full list + a search box; typing filters
- ⬜ ↑/↓ navigate, Enter inserts, Esc closes and returns focus to the field; click-outside closes
- ⬜ (1) visible ⬜ (2) registered ⬜ (3) sends ⬜ (4) survives ⬜ (5) undo — tier: `__`
- ⬜ A prompt with `{{variables}}` opens the fill-in form from Browse and inserts correctly

### Toggle

- ⬜ Options → turn off "Show the floating focus icon" → after reload, no icon appears;
  the typed `//` trigger still works

## 2.6 Power features (v1.2)

### Pin / favorite

- ⬜ Toolbar popup: hover a row → action icons fade in (pin/edit/duplicate/delete); the pin
  reads as a pushpin; click it → row pins, jumps to the top, and shows a small filled pushpin
  indicator next to its title; unpinned rows show no pin
- ⬜ Keyboard only: Tab into a row → the action cluster reveals on focus (not mouse-only)
- ⬜ Row meta reads "category · used N times · <relative time>" (e.g. "2h ago", "never used")
- ⬜ Delete is two-step: the trash icon swaps the cluster for an inline "Delete? / Cancel";
  Esc or a click outside cancels; only the confirm "Delete" removes it
- ⬜ Options: identical row anatomy, actions, and two-step delete; ordering matches

### Copy to clipboard (v1.3.3)

- ⬜ Popup row: hover → click the clipboard icon → it swaps to a check with tooltip "Copied";
  paste into another app → the prompt body appears; the icon reverts after ~1.2s
- ⬜ A prompt containing `{{name}}` and `{{cursor}}`: the pasted text keeps `{{name}}` verbatim
  and has `{{cursor}}` removed
- ⬜ Copy does NOT change the row's "used N times" / last-used time (copying ≠ inserting)
- ⬜ Copy is distinct from Duplicate: the Duplicate icon (layered cards + plus) still clones
  the prompt into the vault; the clipboard icon never creates a new prompt
- ⬜ Options row: same clipboard behaviour and feedback
- ⬜ Browse mode on claude.ai/chatgpt.com: highlight a prompt, press **Alt+C** → the footer
  shows "Copied", the popup stays open and the field keeps focus; paste verifies the body
- ⬜ Failure path (if the browser can simulate a denied clipboard): the icon flashes danger
  with tooltip "Copy failed" — no browser alert
- ⬜ Browse mode (icon or Alt+P): Alt+Enter pins the selected item; it moves to the top; the
  search box keeps focus (the footer shows the `alt+↵ pin` hint)
- ⬜ Typed `//` suggestion list shows pinned items first with a ★ glyph
- ⬜ Export → Import round-trip preserves pinned state

### Save selection as prompt (context menu)

- ⬜ Select text on any page → right-click → "Save selection to Prompt Vault" → the options
  page opens with a new-prompt editor, body prefilled, title empty and focused
- ⬜ Saving creates the prompt; the draft does not reappear on reopen (draft cleared)
- ⬜ A very long selection (> 8000 chars) is truncated with a visible notice in the editor
- ⬜ Selection with HTML-ish text (e.g. `<b>x</b>`) inserts/renders as literal text everywhere

### Global shortcut

- ⬜ Focus a supported field on claude.ai/chatgpt.com → press Alt+P → browse opens anchored to it
- ⬜ With no field focused (click empty page area) → Alt+P does nothing visible
- ⬜ On a blocklisted site → Alt+P does nothing
- ⬜ Remap the shortcut at `chrome://extensions/shortcuts` → the new key works

## 3. Template variables

- ⬜ Insert a prompt with `{{name}}` → fill-in form appears at the caret; typing works
- ⬜ Enter submits the form and inserts; the host page does NOT submit/navigate
- ⬜ Esc cancels the form and returns focus to the field (nothing inserted)
- ⬜ `{{clipboard}}`: copy some text first → inserts clipboard content
- ⬜ `{{clipboard}}` denied (deny the permission) → inserts empty AND the form shows the denial note
- ⬜ `{{cursor}}` single-line → caret lands exactly at the marker after insertion
- ⬜ `{{cursor}}` with emoji/Bangla after it → caret lands correctly (grapheme-aware)
- ⬜ `{{cursor}}` multi-line in a rich editor → best-effort (may be off across line breaks)

## 4. Popup & Options management

- ⬜ Popup: create / edit / duplicate / delete (two-step confirm) / search / sort
- ⬜ Popup search: with text typed, Esc clears the field and restores the full list; pressing
  Esc again (empty field) lets the popup close
- ⬜ Options: same CRUD with larger editor + body preview; changes reflect in the popup
- ⬜ Categories: rename; delete a non-empty category → confirmation states the affected
  count, and its prompts move to General; General cannot be deleted

## 5. Export / Import

- ⬜ Export → downloads `prompt-vault-export-YYYY-MM-DD.json`
- ⬜ Re-import the same file → reports `imported 0, skipped N` (all duplicates)
- ⬜ Import a file with Bangla + emoji into a fresh profile → data reproduced exactly
- ⬜ Import a malformed file → rejected with a precise field error; nothing changes

## 6. Settings & blocklist (end to end)

- ⬜ Change trigger to `;;` → after a page reload, `;;` triggers and `//` does not
- ⬜ Single-char trigger (e.g. `/`) → shows the accidental-fire warning but is accepted
- ⬜ Toggle contenteditable OFF → after reload, rich editors no longer trigger; plain fields still do
- ⬜ Add a site to the blocklist (normalized, e.g. paste a full URL) → after reload, no popup there
- ⬜ Remove it from the blocklist → after reload, the popup works there again

## 7. Accessibility (keyboard-only)

- ⬜ Popup fully operable with keyboard only (Tab/Enter/Esc/arrows)
- ⬜ Options fully operable with keyboard only
- ⬜ Suggestion popup: arrows move selection, Enter inserts, Esc closes — no mouse
- ⬜ Variable form: Tab cycles within the form (focus trap); Esc/submit returns focus to the field

## 8. Dark mode

- ⬜ Toggle OS/browser to dark → popup, options, suggestion popup, and variable form all
  render correctly (no unreadable contrast) in both light and dark

---

## 9. Onboarding (fresh install)

- ⬜ Remove the extension from `chrome://extensions`, then Load unpacked again → the
  onboarding page opens automatically in a new tab (install only)
- ⬜ Reloading/updating the extension does NOT reopen it (update reason)
- ⬜ Options page footer → "View onboarding again" reopens the page
- ⬜ Onboarding renders correctly in light and dark mode; no console errors

## 10. UI / design audit (v1.3) — each surface, light + dark + reduced-motion

Run each surface in **light**, then **dark** (OS/browser theme), then with **prefers-reduced-motion**
enabled (macOS: Reduce Motion; Linux/Win: OS setting or DevTools rendering emulation).

**The AI-generated tells must be GONE — check for each explicitly:**

- ⬜ **No violet/purple** anywhere — the accent is a warm burnt-amber; New buttons, selection,
  focus rings, and the focus icon are all amber, never purple
- ⬜ **No filled category pills** — categories are a small color dot + muted text; no
  saturated-background, white-text, rounded-full badges anywhere
- ⬜ **No unicode/emoji icons** — the pin is a proper stroke pushpin SVG (not ★/☆, not a
  location map-pin), row actions are stroke SVGs (pencil/copy/trash), the "new" glyph is an
  SVG plus (not ➕); nothing renders as a fallback character on any platform
- ⬜ **Row actions are hover/focus-revealed** — hidden at rest, no always-on text buttons; the
  row scans as title → preview → quiet meta
- ⬜ **No bordered-card grid** — list rows have no per-item border; separation is spacing +
  faint hairline dividers, hover is a subtle background shift, not a border-color change
- ⬜ **Numbers are mono/tabular** — usage counts and the browse result count use the mono role

Then per surface:

- ⬜ Suggestion popup — item anatomy (title + muted preview), selected row has accent tint +
  left bar, footer key-hints visible, empty/zero-result states show the `//` mark; no width
  jitter while filtering; open animation smooth (and disabled under reduced-motion)
- ⬜ Browse mode — search field, mono result count in footer, same item/selection styling
- ⬜ Variable form — humanized labels, `{{raw}}` hint when different, clipboard preview,
  accent Insert button, title header; denial note reads as a warning not an error
- ⬜ Focus icon — the `//` signature mark, subtle (~55% opacity), hover opacity+slight scale,
  focus ring; never covers the caret/adjacent UI
- ⬜ Toolbar popup — dense control heights, borderless rows with hover, quiet action buttons,
  a single amber New-prompt button, danger only on the delete-confirm step, `//`-mark empty state
- ⬜ Options — section structure (Prompts/Categories/Settings/Data), sentence-case labels,
  inline category rename, import summary panel, `//`-mark empty state
- ⬜ Onboarding — hero + chip use the `//` SVG mark, privacy card uses the amber tint (no
  purple), dark-mode correct
- ⬜ Contrast: text is readable (AA) on every background in both themes — **especially the muted
  category/metadata text and footer hints**
- ⬜ Keyboard-only: focus-visible rings (amber) on all interactive elements across every surface
- ⬜ Forced-colors / high-contrast mode: selection still distinguishable (outline fallback)

## Sign-off

v1 is accepted when **sections 1, 3–8 pass and section 2a (claude.ai) + 2b (chatgpt.com)
meet all five criteria.** Note any ❌ with the tier it landed on and console output.
