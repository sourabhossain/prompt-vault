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

## Sign-off

v1 is accepted when **sections 1, 3–8 pass and section 2a (claude.ai) + 2b (chatgpt.com)
meet all five criteria.** Note any ❌ with the tier it landed on and console output.
