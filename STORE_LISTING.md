# Chrome Web Store Submission Sheet: Prompt Vault 1.0.1

Everything the reviewer form asks for. Copy fields verbatim; capture the assets from the real
packaged build (`prompt-vault-1.0.1.zip`).

---

## Product identity

- **Name:** Prompt Vault: Slash Prompts Anywhere
- **Category:** Productivity
- **Language:** English
- **Single purpose (required statement):** Prompt Vault lets you save reusable text prompts and
  insert them into any editable field on any site via a customizable slash trigger.

## Short description (≤132 characters)

> Save reusable prompts and drop them into any text box with a // slash trigger. Works in ChatGPT, Claude, Gmail, and more.

(121 characters.)

## Detailed description

Prompt Vault lets you keep a personal library of reusable text prompts and drop them into any
editable field on any site with a quick slash trigger.

**How it works**

- Type `//` in any text box to open an inline suggestion popup, then keep typing to
  fuzzy-search your prompts by title and tags.
- Arrow keys to navigate, Enter or Tab to insert, Esc to dismiss.
- Works in plain inputs and textareas, and in rich editors like ChatGPT, Claude, Gmail, and
  LinkedIn.

**Features**

- Create, edit, duplicate, delete, and organize prompts into categories.
- Pin the prompts you reach for most so they stay at the top.
- Copy a prompt's text to the clipboard in one click (kept separate from Duplicate).
- Search and sort by recently used, most used, or alphabetical.
- Template variables: `{{name}}` placeholders you fill in a quick form, `{{clipboard}}` to
  paste clipboard contents, and `{{cursor}}` to control where the caret lands.
- Save any selected text as a new prompt from the right-click menu, or open your library on
  the field you're in with a keyboard shortcut (Alt+P, or Option+P on Mac; remappable).
- Settings: customize the trigger sequence (e.g. `;;` or `/p`), disable rich-editor insertion,
  and block specific sites.
- Export and import your whole library as JSON for backup or moving between devices.
- Syncs across your own Chrome profile via Chrome storage.

**Built to stay out of the way**

Prompt Vault is quiet and dense by design, a neutral interface with one warm accent, quick
keyboard-first flows, and no clutter. It works the same in light and dark mode.

**Private by design**

Everything stays on your device / in your own Chrome sync storage. No accounts, no servers, no
analytics, no network requests. Prompt Vault works fully offline.

---

## Permission justifications (paste into the reviewer notes)

**storage.** Prompt Vault stores your prompt library, categories, and settings using Chrome's
extension storage (`storage.sync`, with a `storage.local` fallback if the sync quota is
exceeded). This is the only place your data lives; nothing is transmitted off the device.

**Host access to all sites (`<all_urls>`).** The core feature is a slash trigger that must work
in the text box you are already typing in, on any website: an AI chat, a webmail compose box,
an intranet app. The content script therefore needs to run on all URLs. It only reads the small
amount of text immediately around your caret to detect the trigger, and only writes the prompt
text you explicitly insert. It fetches and executes no remote code and makes no network
requests. `activeTab` is insufficient because insertion is keystroke-triggered and must work
without first clicking the toolbar icon on every page. The content script is a self-contained
script with no web-accessible resources and no remotely loaded code.

**contextMenus.** Adds a single right-click item, “Save selection to Prompt Vault,” shown only
when text is selected. It stores the selected text as a local draft and opens the options editor
pre-filled with it; the text is handled as plain text and is never sent anywhere.

_(The global shortcut uses the `commands` API, which requires no permission. Clipboard copy and
the `{{clipboard}}` variable use `navigator.clipboard` under a user gesture, which requires no
permission.)_

## Privacy practices declarations (dashboard selections)

- **Data collected/used:** None. Select **“This item does not collect or use” for every data
  category** (no personally identifiable info, health, financial, authentication, personal
  communications, location, web history, user activity, or website content is collected).
- **Sold to third parties:** No.
- **Used or transferred for purposes unrelated to the single purpose:** No.
- **Used or transferred to determine creditworthiness / for lending:** No.
- **Remote code:** No. The extension contains no remotely hosted code.
- **Privacy policy URL:** _(host `PRIVACY.md` and paste the public URL here)_
- Certify the three “developer program policies” compliance checkboxes.

---

## Asset requirements

| Asset              | Dimensions                       | Count           | Notes                                          |
| ------------------ | -------------------------------- | --------------- | ---------------------------------------------- |
| Store icon         | 128×128 PNG                      | 1               | Already in the package (`icons/icon-128.png`). |
| Screenshots        | 1280×800 **or** 640×400 PNG/JPEG | 1–5 (capture 5) | Use 1280×800 for crispness.                    |
| Small promo tile   | 440×280 PNG/JPEG                 | 1               | Required for search placement.                 |
| Marquee promo tile | 1400×560                         | optional        | Skip for launch.                               |

### Screenshot shot list (capture from the real build, 5 shots)

1. **Inline suggestion popup on claude.ai**: type `//em` in the chat box; show the popup
   anchored to the caret with 2–3 results, one pinned (pushpin), footer key hints. (Dark mode.)
2. **Browse mode on chatgpt.com**: click the focus icon; show the search field + full list +
   result count in the footer. (Light mode.)
3. **Toolbar popup**: the prompt library with a pinned row at top, a row hover-revealing the
   action cluster (copy/pin/edit/duplicate/delete). (Light mode.)
4. **Variable fill-in form**: a prompt with `{{name}}` and `{{clipboard}}` open, showing the
   humanized label, the `{{raw}}` hint, and the clipboard preview. (Dark mode.)
5. **Options page**: Prompts + Categories + Settings visible, including the trigger field and
   per-site blocklist. (Light mode.)

### Demo GIF storyboard (15–20 s, capture on claude.ai)

1. (0–2 s) Empty claude.ai chat box, cursor blinking.
2. (2–5 s) Type `//` → the suggestion popup appears; keep typing `bug` → the list filters to a
   “Bug report” prompt.
3. (5–8 s) Press ↓ once, then Enter → the prompt text inserts into the chat box.
4. (8–12 s) Insert a prompt containing `{{name}}` → the fill-in form appears; type a value;
   press Enter → resolved text inserts with the caret landing at `{{cursor}}`.
5. (12–16 s) Click the focus icon → browse opens; press Alt+C on a row → footer shows “Copied”.
6. (16–20 s) End on the toolbar popup with a pinned prompt and the hover action row visible.

_Do not fabricate assets. Capture all screenshots and the GIF from the packaged build._
