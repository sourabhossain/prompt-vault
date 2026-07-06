# Manual Testing Checklist

Automated tests (Vitest) cover pure logic and DOM value manipulation, but caret pixel
positioning, Shadow DOM rendering, keyboard interception, and real framework editors
require a browser. This checklist is the manual gate.

**Setup:** `npm run build` → `chrome://extensions` → Developer mode → **Load unpacked** →
select `dist/`. Create a few prompts in the popup first (include one with a multi-line
body and one with tags). Default trigger is `//`.

Legend: ⬜ not run · ✅ pass · ❌ fail (note details)

> These items cannot be executed in the headless build environment — they are for a
> human running Chrome. All are currently ⬜.

## Phase 2 — plain fields (input + textarea)

### Plain `<textarea>` (e.g. a `data:text/html` page or any site with a textarea)

- ⬜ Typing `//` opens the suggestion popup anchored at the caret
- ⬜ Continuing to type filters the list (fuzzy on title + tags)
- ⬜ ↑/↓ move the selection; the page does not scroll while navigating
- ⬜ Enter (and Tab) insert the selected prompt, replacing the `//query` text
- ⬜ Esc dismisses the popup; page keyboard shortcuts work normally when it is closed
- ⬜ Clicking a suggestion inserts it and keeps focus in the field
- ⬜ Caret ends immediately after the inserted text
- ⬜ Popup flips above the caret when near the bottom edge; clamps at the right edge
- ⬜ Popup repositions when the page scrolls
- ⬜ `//` after non-space (e.g. `foo//`) and inside `http://` do NOT trigger
- ⬜ Multi-line prompt body inserts with its line breaks intact
- ⬜ usageCount increments (verify in the popup after inserting)

### Plain `<input type="text">`

- ⬜ Trigger, filter, navigate, insert all work as above
- ⬜ Horizontal scroll: with a long value, the popup still anchors at the caret
- ⬜ `type="email"` / `type="number"` inputs do NOT trigger (selection API unsupported)

### General

- ⬜ No console errors on any page (page context + service worker)
- ⬜ Host-page CSS does not affect the popup; popup CSS does not affect the page
- ⬜ Dark mode: popup follows the OS/browser color scheme

## Phase 3 — contenteditable & framework editors (NOT YET IMPLEMENTED)

- ⬜ ChatGPT input (contenteditable / ProseMirror)
- ⬜ Claude input
- ⬜ Gmail compose (contenteditable)
- ⬜ LinkedIn post box
- ⬜ Google Docs → expected **graceful failure** (no crash; unsupported-field hint)
- ⬜ Monaco / CodeMirror → expected graceful failure

## Round-trip / data (Phase 5)

- ⬜ Export → Import preserves all prompts exactly
