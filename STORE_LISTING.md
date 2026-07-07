# Chrome Web Store Listing — Prompt Vault (draft)

## Name

Prompt Vault — Slash Prompts Anywhere

## Short description (≤132 chars)

Save reusable prompts and insert them into any text box with a `//` slash trigger — works in ChatGPT, Claude, Gmail, and more.

## Detailed description

Prompt Vault lets you keep a personal library of reusable text prompts and drop them
into any editable field on any site with a quick slash trigger.

**How it works**

- Type `//` in any text box to open an inline suggestion popup, then keep typing to
  fuzzy-search your prompts by title and tags.
- Arrow keys to navigate, Enter or Tab to insert, Esc to dismiss.
- Works in plain inputs and textareas, and in rich editors like ChatGPT, Claude, Gmail,
  and LinkedIn.

**Features**

- Create, edit, duplicate, delete, and organize prompts into categories.
- Pin the prompts you reach for most so they stay at the top.
- Search and sort by recently used, most used, or alphabetical.
- Template variables: `{{name}}` placeholders you fill in a quick form, `{{clipboard}}`
  to paste clipboard contents, and `{{cursor}}` to control where the caret lands.
- Save any selected text as a new prompt from the right-click menu, or open your library
  on the field you're in with a keyboard shortcut.
- Settings: customize the trigger sequence (e.g. `;;` or `/p`), disable rich-editor
  insertion, and block specific sites.
- Export and import your whole library as JSON for backup or moving between devices.
- Syncs across your Chrome profile via Chrome storage.

**Built to stay out of the way**

Prompt Vault is quiet and dense by design — a neutral interface with one warm accent, quick
keyboard-first flows, and no clutter. It works the same in light and dark mode.

**Private by design**

Everything stays on your device / in your own Chrome sync storage. No accounts, no
servers, no analytics, no network requests. Prompt Vault works fully offline.

## Permission justifications (for review)

- **storage** — stores your prompt library, categories, and settings in Chrome's
  `storage.sync` (with a `storage.local` fallback if the sync quota is exceeded). This is
  the only place your data lives; nothing is transmitted off the device.
- **contextMenus** — adds a single right-click item, "Save selection to Prompt Vault," shown
  only when text is selected. It stores the selected text as a local draft and opens the
  options editor prefilled with it; the text is handled as plain text and never sent anywhere.
- **host permissions `<all_urls>`** — the slash trigger must work in the text box you are
  already typing in, on any website (an AI chat, a webmail compose box, an intranet app).
  The content script only reads the text immediately around your caret to detect the
  trigger and only writes the prompt text you explicitly insert. It fetches and executes
  no remote code, and makes no network requests. `activeTab` is insufficient because
  insertion is keystroke-triggered and must work without first clicking the toolbar icon.

## Privacy disclosure

- Prompt Vault does **not** collect, transmit, or sell any user data.
- No analytics, telemetry, or tracking of any kind.
- No remote code execution; the extension is fully self-contained and works offline.
- Clipboard is read **only** when a prompt you insert contains `{{clipboard}}`, at the
  moment you trigger the insertion, and the contents are used solely for that insertion.
- All prompt data is stored in Chrome's extension storage under your own profile.

## Category / metadata suggestions

- Category: Productivity
- Language: English (UI)
- Screenshots to capture: popup library, inline `//` suggestion in an AI chat, variable
  fill-in form, options page (management + import/export + settings).
