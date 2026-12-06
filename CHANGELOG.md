# Changelog

All notable changes to Prompt Vault. Versions follow [Semantic Versioning](https://semver.org).

## 1.1.0 (2026-12-06)

A major quality release: safer typing in every language, a faster and more private core, and a
redesigned popup, side panel and options page. English and Bangla UI.

### Fixed

- **Bangla and emoji:** inserting after a query typed in Bangla or with emoji could delete
  text that came before the trigger. Replacement is now exact for every script, including
  conjuncts, ZWJ emoji and flags.
- **IME:** pressing Enter to confirm a Bangla, Japanese or Chinese IME candidate no longer
  inserts a prompt.
- **`//` + Enter:** with an empty query nothing is preselected, so Enter keeps its normal
  behaviour (new line or send). New **Accept with: Tab only** setting.
- **Data safety:** concurrent writes from the popup, options and service worker are serialized,
  so no edit can be lost to a race.
- **Sync:** rate limits are no longer mistaken for a full quota. Falling back to local storage
  is reversible (**Try sync again**), and changes made on both sides are merged.
- Settings and blocklist changes apply immediately in open tabs. Blocking a site also covers
  its subdomains and its embedded frames.
- Pressing Enter on **Cancel** in the fill-in form cancels instead of inserting.
- A new selection draft no longer overwrites unsaved editor changes. The popup editor
  autosaves, so closing the popup never loses typing.
- Keys typed into the in-page search or the fill-in form no longer reach the page. On chat
  sites with "type anywhere to focus the composer" (such as ChatGPT), what you typed into the
  form used to land in the chat box. The in-page UI now keeps its keyboard, input and focus
  events away from page scripts, and takes focus back if a page script pulls it away.
- The in-page UI renders above modal dialogs and works in editors inside them.
- Variable names may use Bangla and other scripts (`{{নাম}}`).
- Search ranks precise matches first and ignores loose noise. Multi-word queries work.
- **Ctrl+Z** now undoes an insertion in text fields.
- When a page refuses inserted text, it is copied to the clipboard with a toast. Nothing is
  silently lost.
- Inputs inside a page's own (open) Shadow DOM are supported.
- After **Esc** closed the suggestions, a page that cleared the field itself (as chat apps do
  after sending) could leave the trigger silent: typing `//` at the same spot never reopened
  the list. A fresh trigger now always reopens it.
- A page script writing into the field while the in-page search or the fill-in form was open
  could close it mid-typing. Only typing the trigger can close the list now.
- The in-page timers are cleared when the content script stops, so a stale update can no
  longer close a freshly opened search.
- **Security:** keystrokes and input events that a web page fabricates in script are ignored.
  Only real typing can open the list, insert a prompt or read anything back.
- **Security:** the service worker checks every request's shape and size before acting on it,
  and remembers fill-in values only for prompts that exist.
- **Import and share codes:** category lists, names and ids are size-checked, an oversized share
  code is refused before it is decoded, and an imported shortcut that collides with one of
  yours is dropped (yours is kept).
- **Bangla shortcuts:** shortcuts with vowel signs or hasanta (`উত্তর`, `ধন্যবাদ`) were rejected.
  They now work, and `য়` matches whether it was typed as one character or two.
- **After an update:** tabs that were already open get the in-page UI right away (no reload),
  and the copy left from the old version removes itself instead of running twice.
- A failed save, import, restore or delete now says so in a toast instead of failing silently,
  and the editor keeps your text when a save fails. Double-clicking Import, Add from code or a
  starter pack runs it once.
- Renaming a category to a name another category already uses is refused.
- The options page no longer re-renders under you while you type, and keeps focus in place
  when a change arrives from another window.
- Leaving the editor with unsaved changes asks with the in-page dialog instead of the
  browser's plain `confirm` box.
- Screen readers hear an error toast once (it was announced twice). Each category name field
  and the import mode picker have their own label. Dialog ids are unique.
- A duplicated prompt's title says "(copy)" in the interface language.
- **Sync quota:** a library with many quotes, backslashes or `<` characters could exceed
  Chrome's per-item limit and drop to local storage. Chunks are now measured exactly as Chrome
  counts them.
- **First run:** installing writes nothing to Chrome Sync until you change something, so a new
  device can no longer race the library arriving from your other devices.
- **Sync status:** after a failed sync write the status reads **Sync pending** instead of
  **Sync on**, until the next write succeeds.
- **Sync integrity:** each synced write carries a content check, so chunks mixed from two
  writes are detected and the last good copy is used.
- **Device-only prompts:** importing a backup or merging an edit from another device can no
  longer turn a device-only prompt into a synced one.
- **Trash:** prompts older than 30 days are no longer listed or restorable and are purged on
  startup. Restoring a prompt whose shortcut another prompt now uses keeps the other prompt's
  shortcut and says so. Importing a prompt that is in the Trash restores it.
- **Insertion:** typing faster than the list updates (`//a`, then `b` + Enter or Tab) inserts
  the prompt for what you typed, never the stale highlight, and a second Enter while the list
  refreshes is not sent to the page.
- **Insertion:** a same-length edit in a long rich-text field could insert twice. Text longer
  than a field's `maxlength` is copied to the clipboard instead of being cut off. Line breaks
  become spaces in single-line inputs, and Windows line endings are normalized.
- **Compatibility:** editors inside `srcdoc` and `about:blank` frames are supported. A window a
  blocked site opens with `about:blank` stays blocked.
- **Sensitive fields:** more password, PIN and verification-code fields are recognized, while
  chat composers whose label merely mentions such words keep working.
- **Variables:** placeholders named like built-in object properties (`{{constructor}}`) insert
  what you typed. Imports refuse such ids.
- **Blocked sites:** entries are stored exactly as the browser reports hostnames (`*.` prefix,
  IPv6, Unicode domains).
- The editor refuses a body longer than a backup can restore, and says so when a paste hits
  the limit.
- The secret warning for a password shows none of its characters.
- On-device AI (Improve, Suggest title, Suggest tags) no longer makes Chrome log a missing
  output-language warning.

### Added

- **Keyboard shortcut** `Alt+Shift+P`: search and insert on any page, or copy when no field is
  focused. Plus an optional command to save the selected text.
- **Side panel** library, and **quick insert** from the popup or panel into the focused field.
- **Text expander:** give a prompt a shortcut, then type `//shortcut` and a space.
- **Richer templates:** defaults `{{name=…}}`, multi-line `{{notes:long}}`, choices
  `{{tone:a|b}}`, `{{@date:FORMAT}}`, `{{@time}}`, `{{@url}}`, `{{@title}}`, and remembered
  values per prompt (on this device).
- **Trash and Undo:** deleting is reversible for 30 days.
- **Version history:** restore an earlier version of a prompt.
- **Editor:** syntax highlighting, a live preview, a character and token count, an
  insert-variable menu and shortcut validation.
- **Options redesign:** sidebar navigation, a two-pane library, tag chips, and Pinned, Unused
  and Trash views.
- **In-page polish:** match highlighting, a preview pane, a **Create prompt** row, theme that
  follows the page, an insert pulse, and screen-reader announcements.
- **Secret warning** before saving card numbers, API keys or passwords, and **Keep on this
  device only** for any prompt.
- **Encrypted backups** (AES-256-GCM with a passphrase), an **import preview**, and import modes
  Merge, Update if newer, and Replace (Replace moves prompts to the Trash, never deletes).
- **Share codes** to hand a prompt to someone with no server.
- **Starter packs** in English and Bangla. **Onboarding** with a live playground and a
  checklist.
- **Bangla localization** of every surface, with Bangla fonts and line height.
- **Site-aware ranking:** prompts you use on a site rank higher there.
- **Weekly insights**, a **What's new** badge for feature releases, and a one-time rating
  prompt.
- Optional **on-device AI** (Chrome's built-in model): improve a prompt, or suggest a title and
  tags.
- **Enterprise policy** through managed storage: turn off sync, force blocked sites, turn off
  remembered values or the clipboard variable.
- Settings for theme (auto, light, dark) and density (compact, comfortable).

### Design

- A new visual identity: a deep green accent on cool, quiet neutrals, in light and dark.
  Buttons, inputs, switches, chips and keycaps share one set of tokens for spacing, radius,
  elevation and motion.
- **Anek Bangla** is bundled as the interface typeface for extension pages, so English and
  Bangla share one voice and Bangla never falls back to a mismatched system font. The in-page
  UI keeps the system font so it stays light on every site.
- Shortcuts show as keycaps everywhere (`//reply`, `Tab`, `Esc`), with the trigger in green.
  The trigger field in Settings shows it the same way.
- Rows are calmer: usage and recency appear only once a prompt has been used, actions fade in
  on hover or focus, and the selected prompt is clear without heavy borders.
- Options pages use a label-and-control layout with one heading and description per section.
  Onboarding opens with a live composer you can try straight away, and checks off each step.
- Motion answers what you do (opening, pinning, copying, completing a step) and is turned off
  with reduced motion. Forced-colors mode is supported.
- A redrawn toolbar and store icon: the `//` trigger as two bold strokes on the green tile.
  The 16 and 32 px icons are drawn heavier and taller so the two strokes stay distinct in the
  toolbar. The 128 px store icon keeps the 16 px transparent margin the Chrome Web Store asks
  for.
- Browse (Alt+Shift+P) shows shortcuts as `//reply`, like the suggestion list and the popup, and
  its key hints fit on one line.
- **Library workspace:** the options library fills the window. The list and the editor scroll on
  their own (no second page scrollbar), the list is wider, tag chips stay on one scrollable line,
  the editor gives the text field most of the height, and **Save** and **Cancel** stay pinned at
  the bottom. Below 900 px the panes stack.
- **Side panel:** Chrome already shows the extension name above the panel, so the panel drops its
  own brand row (still announced to screen readers) and puts search on the first line.
- **Popup:** a lighter focus halo on search (the green border remains the indicator), and the
  backup reminder is a quiet one-line note instead of a tinted block.
- Secondary text is darker (at least 5.3:1 on every light surface, up from 4.7:1), and the light
  neutrals carry a little more green.
- On touch screens, the selected row always shows its actions instead of relying on hover.

### Changed

- Usage counts, history and remembered values are stored on the device, so inserting no longer
  rewrites the synced library.
- Content scripts receive lightweight summaries, and a prompt's full text is fetched only when
  you pick it.
- The extension is now inactive in password, one-time-code and payment fields.
- Stricter Content Security Policy for extension pages (no network connections, frames or form
  submissions). The minimum Chrome version is 116.
- New `scripting` permission, used only to add the in-page UI to tabs that were already open
  when the extension is installed or updated. No `tabs` or `activeTab` permission is requested.

### Developer

- A typed message router with an in-memory cache in the service worker.
- 378 unit and integration tests through the real router and storage, including regression
  tests for every defect fixed in the pre-release audit (`tests/audit-regressions.test.ts`).
- A zero-dependency real-Chrome E2E test (`npm run test:e2e`, 37 checks, English and Bangla
  UI) that drives full user flows: browse, fill-in forms, pin, delete and Undo, Trash restore,
  duplicate shortcuts, a 20,000-character prompt, a custom trigger, the blocklist and themes.
- `scripts/e2e-audit.mjs`: a deeper real-Chrome audit of the built extension across three
  profiles: edge-case import, plain and encrypted export, restore into a new profile, browser
  restart, service worker termination, a 1,000-prompt library, timings and a DOM-node check.
- `scripts/ui-snapshots.mjs` captures every surface in light and dark for visual review.
- A house-style check (`scripts/check-no-em-dash.mjs`) keeps em dashes out of the UI text, code
  and docs. It runs with `npm run lint` and audits `dist/` after every build.
- `scripts/store-assets.mjs` rebuilds every store screenshot, promo tile and the store icon
  from the real extension, in English or Bangla. `scripts/store-review.py` renders review
  sheets at several sizes and checks each upload file's real format, size and transparency.

## 1.0.2

- Focus icon modes (AI sites, all sites, custom list, off) and onboarding notes.

## 1.0.1

- Documented the `contextMenus` permission. Version and documentation updates.
