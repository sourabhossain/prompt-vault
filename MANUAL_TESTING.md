# Manual Testing Checklist

Automated tests (Vitest) cover pure logic, trigger extraction, strategy routing, and
event dispatch. Real editor **state registration**, caret rects, and `execCommand`
fidelity require a browser — this checklist is the manual gate.

**Setup:** `npm run build` → `chrome://extensions` → Developer mode → **Load unpacked** →
select `dist/`. Create a few prompts in the popup first (include one multi-line body and
one with tags). Default trigger is `//`.

**Recording the tier:** open DevTools console with **Verbose** level enabled. On each
contenteditable insert the extension logs `[Prompt Vault] contenteditable insert: tier=N
verified=…` (no prompt content). Record `N` in the "Tier" line per target.

Legend: ⬜ not run · ✅ pass · ❌ fail (note details). All items are ⬜ here — they run on
your machine.

## Definition of a passing insertion (all five must hold)

1. **Visible** — text appears at the caret, replacing the `//query` text.
2. **Registered** — the app registered the change (e.g. the send button becomes enabled).
3. **Sends** — actually sending the message transmits the inserted text.
4. **Survives** — the text remains after the editor's next re-render.
5. **Undo** — Ctrl+Z behaves reasonably (undoes the insert, or a documented per-editor limitation).

---

## Phase 3 — AI chat & rich editors (PRIORITY ORDER)

> Acceptance bar: **claude.ai and chatgpt.com must meet all five criteria.** Gemini
> quirks, if any, must be documented with evidence + a proposed disposition — not silently
> failed.

### 1. claude.ai (ProseMirror) — **must pass**

- ⬜ 1 Visible ⬜ 2 Registered ⬜ 3 Sends ⬜ 4 Survives ⬜ 5 Undo
- Tier landed on: `____` Notes: `__________`

### 2. chatgpt.com (ProseMirror) — **must pass**

- ⬜ 1 Visible ⬜ 2 Registered ⬜ 3 Sends ⬜ 4 Survives ⬜ 5 Undo
- Tier landed on: `____` Notes: `__________`

### 3. gemini.google.com (custom editor — hardest)

- ⬜ 1 Visible ⬜ 2 Registered ⬜ 3 Sends ⬜ 4 Survives ⬜ 5 Undo
- Tier landed on: `____` Notes / quirks + proposed disposition: `__________`

### 4. Gmail compose (classic contenteditable)

- ⬜ 1 Visible ⬜ 2 Registered ⬜ 3 Sends ⬜ 4 Survives ⬜ 5 Undo
- Tier landed on: `____` Notes: `__________`

### 5. LinkedIn post / comment box

- ⬜ 1 Visible ⬜ 2 Registered ⬜ 3 Sends ⬜ 4 Survives ⬜ 5 Undo
- Tier landed on: `____` Notes: `__________`

### Cross-cutting (Phase 3)

- ⬜ Trigger + filter + ↑/↓ + Enter/Tab + Esc all work in each editor
- ⬜ Popup anchors near the caret; flips above near the viewport bottom
- ⬜ Trigger spanning re-render'd nodes still detected (type `//`, pause, keep typing)
- ⬜ Settings → disable contenteditable: these editors revert to no-popup (Phase-2 behavior)
- ⬜ Google Docs → **graceful failure** (no crash, no popup, no corruption)
- ⬜ Monaco / CodeMirror (e.g. StackBlitz, CodeSandbox) → graceful failure
- ⬜ No `isTrusted`-rejection dead-ends on claude/chatgpt (if found, capture evidence)

## Phase 2 — plain fields (regression)

### Plain `<textarea>`

- ⬜ Trigger opens popup at caret; typing filters; ↑/↓ navigate; Enter/Tab insert; Esc dismiss
- ⬜ Click a suggestion inserts and keeps focus; caret ends after inserted text
- ⬜ Popup flips above near bottom edge; repositions on scroll
- ⬜ `foo//` and `http://` do NOT trigger; multi-line body inserts intact; usageCount increments

### Plain `<input type="text">`

- ⬜ Trigger, filter, navigate, insert work; `email`/`number` inputs do NOT trigger

### General

- ⬜ No console errors (page + service worker); dark mode follows the OS/browser theme
- ⬜ Host-page CSS does not affect the popup; popup CSS does not leak into the page

## Round-trip / data (Phase 5)

- ⬜ Export → Import preserves all prompts exactly
