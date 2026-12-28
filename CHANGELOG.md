# Changelog

All notable changes to Prompt Vault. Versions follow [Semantic Versioning](https://semver.org).

## Unreleased

### Changed

- The store page's website link (the manifest's `homepage_url`) now opens the product site,
  https://sourabhossain.github.io/prompt-vault/, instead of the GitHub repository. The About
  page still links to the repository for the privacy policy and issues.

## 1.3.0 (2026-12-24)

A feature update: fill-in fields for workflow steps and for Copy in the toolbar popup and side
panel, a wider secret warning, a tidier Library and options pages, and more AI chat sites for
the floating icon. No new permissions, no change to the security policy, and still no network
requests.

### Added

- Workflow steps with fill-in fields (`{{topic}}`, `{{notes:long}}`, choices, yes/no, numbers,
  dates) now show those fields above the step text, with defaults and the required mark, and
  the text updates as you type. A required field that is still empty stops Copy, says why next
  to the field and moves focus there; a required field inside a switched-off `{{#if}}` section
  does not. A later step with a field of the same name starts with the value you typed.
- If you change the step text by hand, the fields no longer rewrite it; "Rebuild from the
  fields" brings the generated text back.
- The values stay in memory only. They are never saved, and Close, Reset and Restart forget
  them. Steps without fields work as before.
- Copy in the toolbar popup and the side panel: a prompt with fill-ins (`{{name}}`,
  `{{clipboard}}`, `{{@date}}` and so on) now opens a small form with "Fill in and copy" and
  "Copy template". "Copy template" copies the prompt with its `{{placeholders}}`, as Copy did
  before. A prompt with nothing to fill in still copies in one click.
- In that form, blocks and global variables are filled in as they are on insert, required
  fields follow the same rules as everywhere else, and `{{cursor}}` is dropped.
  `{{clipboard}}` and `{{@selection}}` get a box to type in; Prompt Vault does not read the
  clipboard or the page for them. When the administrator has turned `{{clipboard}}` off, the
  form says so and leaves it empty. `{{@title}}` and `{{@url}}` come from the active tab
  (`{{@url}}` without anything after `?` or `#`, and only for web pages). Escape closes the
  form and returns to Copy. The values are not saved, and copying does not count as a use.
  Copy in the options library and the clipboard fallback of Insert are unchanged.

### Changed

- CSV export: the header row now has readable column titles in the interface language
  (Title, Prompt, Category, Tags, Shortcut, Pinned, Workspace, Device only, or the same in
  Bangla), and the Pinned and Device only columns say Yes or No instead of `yes` or an empty
  cell. CSV import reads these titles in either language, and files exported by earlier
  versions import as before.
- Markdown export starts with a title and a line with the number of prompts and the date, and
  lists each prompt's category, tags, shortcut, workspace and pinned or device-only state as
  labelled lines above its text. Plain-text export leaves a blank line under each title and
  sizes the underline to the title, Bangla included. A prompt with no title is shown as
  "(untitled)" in both.
- The Library button that starts bulk selection is now called "Select prompts".
- Prompt lists (toolbar popup, side panel, options library and the in-page list) show the line
  that tells a prompt apart. A short opening line such as "Hi {{name}}," or "প্রিয় {{নাম}},"
  is skipped for the next one; when every line is short, the first is shown. Fill-ins read by
  their name on a light tint (`{{length:short|long}}` reads "length"), and `{{cursor}}` and
  the `{{#if}}` marks are left out. All lists use the same rule.
- In those rows the category now sits on the title line, on the right. On hover or keyboard
  focus the row buttons take its place, so they no longer cover the title. Usage and the last
  used time get their own line only once a prompt has been used, so at Chrome's default font
  size the 580 px popup shows at least five unused prompts with the backup reminder open.
- The first-run checklist follows the order things happen: add prompts, insert one, pin the
  extension, learn the shortcut. While the library is empty, "Try it right here" offers the
  ready-made prompts too; once they are added, that button goes and focus moves to the
  practice box. Without a keyboard shortcut, the last step asks you to set one instead of
  reading "with not set".
- An empty toolbar popup leads with "Add ready-made prompts", with "Create your first prompt"
  beside it. Adding runs once however often the button is clicked, says so if it fails, and
  says so when the prompts are already in the library or its Trash.
- Template cards have two buttons on one line, "Add to library" and "Preview", in Bangla too.
  "Customize first" now appears under the template text once Preview is open.
- The Library shows the search box, the sort menu, "Filter" and "Select prompts" at the top.
  Category, collection, workspace (when you have workspaces) and tag filters, and Save search
  or Delete saved search, are in the Filter panel. The Filter button shows how many filters
  are on, and each one shows as a chip above the list that one click removes, with "Clear
  all" beside them. Escape closes the panel and returns focus to Filter. With the panel open
  on a short window or at a large font, the top of the list scrolls on its own so the list
  stays in view.
- Health check and Insights are one page, "Health and insights", with the Health check first
  and Insights below it, and one link in the sidebar. Links to `#health` and `#insights` still
  work; `#insights` opens the page at Insights. Insights keeps its numbers on screen while
  they refresh, so changing the Health check filter does not make the page jump.
- The sidebar keeps its scroll position when the page updates, keeps the current page's link
  in view, and on a short window shows a soft band at the edge where more links are out of
  sight.
- The floating icon's default "On AI chat sites" list follows chats that moved: `arena.ai`
  (formerly `lmarena.ai`), and `copilot.com`, `copilot.cloud.microsoft` and
  `m365.cloud.microsoft` (formerly `copilot.microsoft.com`). It also adds `duck.ai`,
  `character.ai`, `aistudio.google.com` and `notebooklm.google.com`.
- When you update from 1.2.1 or earlier, an "On AI chat sites" list you never changed becomes
  the new list. A list you changed keeps your sites; where it still has `lmarena.ai` or
  `copilot.microsoft.com`, the new address is added next to it. Sites you removed stay
  removed, and the four new sites are not added to a list you changed.
- The Library's bulk bar is two rows: the count, "Select all" and Delete (set apart at the
  end), then Pin, Move to category, Export and "More actions". Add or remove a tag, Unpin,
  Move to workspace, Keep on this device and Sync again are behind "More actions", which stays
  open while you work through a selection.
- The Filter button's count is a small badge on its corner, so turning a filter on no longer
  moves the buttons beside it, and the Filter panel's menus share its width in columns.
- Fill-in fields in workflow steps, the popup's "Fill in and copy" form and Quick Capture are
  labelled with the name in words (`{{customer_name}}` reads "Customer Name"). The Playground,
  where you test the template itself, still shows the names as typed.
- A workflow step names the fields that are still empty under the form ("Not filled in yet:
  Topic"). Reset and Close sit apart at the end of the step's buttons, the same size as them.
- A workflow card has two buttons, Start and Edit. Delete moved into the workflow's editor,
  after Cancel and Save, still with a confirm and Undo.
- Template cards: "Add to library" is a normal button, so the green on that page marks what
  you have selected rather than every card.
- In the editor, fill-ins are marked with a light band behind the text instead of a boxed
  outline, so neighbouring fill-ins no longer run into each other.
- Help text and notes on options pages stop at about 75 characters a line.
- First run: the in-box "Add ready-made prompts" is the one green button; the checklist's copy
  is a normal button, and once the prompts are added it is replaced by "Added" instead of a
  faded button. In Bangla the checklist is numbered in Bangla digits.
- "Keyboard shortcuts" is one section, under the same name, in Settings and in Sites and
  shortcuts. A command without a key reads "Not set" in plain text rather than in a box that
  looked like a field. On Sites and shortcuts the prompt shortcut table shows its Status
  column only when two prompts share a shortcut.
- The popup and side panel show the sync status in their header only when there is something
  to know (waiting to sync, this device only, managed); while everything is synced nothing is
  shown there. Settings and the Library's sidebar still say "Synced".
- On-device AI in the editor is a section you open ("On-device AI"): closed at first in the
  popup and Quick Capture, open in the Library, and it stays as you left it during a visit. A
  soft fade above the pinned Save and Cancel buttons shows there is more of the form below.
- Health check: when nothing needs attention it says so in one green line instead of a large
  empty state. Insights: before anything has been inserted on this device it explains how the
  numbers start instead of showing four zeros.
- The "new name" fields above the category, workspace, profile and site lists are as wide as
  the names below them, so their placeholders are not cut, and they shrink in a narrow window.
- In a narrow side panel, a notice's buttons move under its text instead of squeezing it, the
  footer hint can take two lines instead of ending in "...", and "Library & settings" shows as
  its icon (its name stays for screen readers).
- The sidebar's sync status stays at the bottom of the sidebar when the links scroll.
- Dark mode: the Delete confirm button is a dark red wash with red text instead of a bright
  solid fill; the halo around a focused field is clearer; the in-page list and dialogs have a
  slightly stronger edge. A primary button that cannot be used yet is grey rather than faded
  green, in both themes.
- Corner radii and font weights come from a small set of design tokens, so similar things
  look the same across pages.
- Bangla: "AI" is written the same way everywhere (the ready-made category is "AI সহকারী"),
  the on-device AI label reads "অন-ডিভাইস AI", and "Prompt Vault" no longer breaks across two
  lines inside a sentence.
- The Library reopens the prompt you had open when you come back to it from another page of
  the settings, or reload the page, instead of an empty "Select a prompt" pane. Cancel closes
  it for good. Only the prompt's id is kept, in memory for this browser session (never synced
  or written to disk). Pinned, Never used and Trash start empty as before.
- The settings sidebar is tighter, so all its links fit without scrolling in a window about
  860 px tall, or about 900 px with the workspace switcher shown.
- "More actions" in the bulk bar has a chevron that turns when the extra actions are open.
- Running a workflow: the steps show as a stepper, with a numbered dot per step, a tick once a
  step is done and a line to the next step. A required field that is still empty shows its
  name in brackets on a light band in the step's text ("[Topic]"), where the answer will go,
  instead of leaving a gap; Copy still waits until it is filled, so the bracketed name is
  never copied. "Fill in this step" is a quieter caption above the field names.

### Fixed

- Insights' bars were drawn 0 px wide, so Most used prompts, Sites and Categories showed
  labels and numbers with no bars. They now fill the column.
- Quick Capture's logo was drawn in the same green as its tile, so it showed as an empty
  square. The mark is visible again.
- The export dialog's "1 prompt" line touched the first format; it now has the same spacing as
  other dialogs.

- Bulk "Add tag" kept a typed `#`: a tag entered as `#urgent` was saved as `#urgent`, shown as
  `##urgent`, and "Remove tag" could not remove it. Both buttons now ignore leading `#` signs.
- The editor's highlights drifted a little further from the text on every line (about 25 px by
  line 40), because the text box used a line height of 1.55 and the highlight layer 1.6. Both
  now use the same line height; other text boxes are unchanged.
- In Bangla, the sidebar counts, workflow step numbers, the result count in the in-page list,
  the on-device model download percentage and the sync notice now use Bangla digits. Exported
  files and stored data keep their numbers as they were.
- In Bangla, the built-in category shows as "সাধারণ" instead of "General" in the editor, the
  library, the popup, Insights, Sites and Organize. Only the shown name changes: the stored
  name stays, and a name you gave it yourself is shown as you wrote it.
- Options pages have the same space under every page title. Insights has room between its
  tiles and the divider below them. The Templates search and cards line up with the title.
  The dividers on Sites and shortcuts are all full width, and the site box is wide enough for
  its placeholder. The Library's "Select prompts" button is as tall as the menus beside it, at
  any density and font size.
- A tag filter left on in the Library also narrowed the Trash, with nothing there to show it
  or turn it off. It now shows in the Trash as a chip that removes it.
- An empty Workflows page now offers "New workflow" in the empty state and no longer shows
  "Workflows" twice; with workflows, the list is titled "Your workflows". After "New
  workflow", focus moves to the new workflow's name.
- Bulk actions in the Library (Delete, Move, Add tag, Export and the rest) also changed
  selected prompts that a filter or the search had since hidden. They now apply only to the
  selected prompts still on screen, and the count says how many that is. Clearing the filter
  shows the rest still selected.
- In a workflow, a choice made in one step's menu was carried into a later step's menu of the
  same name even when that menu did not have the option: the menu showed its first option
  while the step text used the old one. A carried value is now used only when it fits the
  field; otherwise the field starts from its own default.
- In Bangla, a new or renamed category could be called "সাধারণ", the name the built-in category
  shows, leaving two categories that look the same. That name now means the built-in category,
  as "General" already did.
- Insights stayed on "Loading" for good if this device's statistics could not be read. It now
  says that it did not work, and tries again the next time the page updates.
- Markdown export kept line breaks in category, tag and workspace names (possible in an
  imported file), so a name could start a heading or a list item of its own. Each name now
  stays on its own labelled line.

### Security

- The warning about secrets in a prompt now also catches passwords written as JSON or Python
  (`"password": "…"`), keys with a prefix (`DB_PASSWORD=…`, `store_passwd=…`,
  `client_secret=…`, `clientSecret: …`), `Authorization: Bearer …` and `Authorization: Basic …`
  headers, and database URLs with a password in them (`mysql://`, `postgres://`, `mongodb://`,
  `redis://` and similar), and also `SECRET_KEY=…`, `aws_secret_access_key=…` and
  `Authorization: Token …`. The warning names the key, with at most a short word-like prefix,
  and shows none of the value: a token written straight before the key word
  (`ghp_…_token=…`) is not repeated in it.
- References that name a secret instead of holding one, such as `{{password}}`,
  `${DB_PASSWORD}`, `$DB_PASSWORD`, `%DB_PASSWORD%`, `process.env.DB_PASSWORD`,
  `<YOUR_PASSWORD>` and `********`, are not flagged. Only the whole value counts: a real
  password that merely starts with `$`, `%` or `<` (`$uper$ecret99`) is flagged. The same
  check keeps these values out of "Remember values" and warns when one is saved in a variable
  profile that syncs.

### Known limitations

- The new Bangla text was written with AI help and has not had a native speaker's review yet.
- Real-site editors, two-device Chrome Sync and the update from 1.2.1 on a real Chrome install
  still need manual verification (`docs/HUMAN_VERIFICATION_CHECKLIST.md`, HV-13).

## 1.2.1 (2026-12-17)

A security and reliability update. No new permissions, no new features, and still no network
requests.

### Security

- A web page could type a shortcut into its own text field with a script and read back the
  prompt Prompt Vault expanded there, without any click or key press from you. The trigger and
  the shortcut expander now react only to your own typing, composition, paste or drop in that
  field.
- Selected text is never taken from password or one-time-code fields, and "Remember values"
  never stores password-like or card-like values.
- Prompt Vault's in-page script accepts messages only from Prompt Vault itself, and the
  extension pages' security policy also locks down images, fonts and media.
- Quick Capture keeps only the page's origin and path (never anything after `?` or `#`), and an
  unsaved capture expires after 7 days.
- `{{@url}}` now inserts the origin and path only. Use `{{@url:full}}` for the full address.
- A site written with a trailing dot (`example.com.`) no longer slips past the blocklist.

### Fixed

- Saving an edit to a prompt that was deleted on another device now saves it as a new prompt
  and says so, instead of reporting "Saved" and dropping the edit.
- A device-only prompt is no longer lost when the device-only write fails.
- With the "keep data on this device" admin policy, the existing library moves to this device
  instead of starting empty, and a failed policy read no longer switches the admin's rules off.
  The admin blocklist now also covers Quick Capture and the right-click menu.
- Returning from the storage-full fallback no longer brings back prompts deleted elsewhere.
- A prompt whose only variable is `{{clipboard}}` always shows the form first; an empty
  clipboard is announced.
- Required fields inside a switched-off `{{#if}}` section no longer block the form, and the
  preview treats yes/no fields the same way insertion does.
- Escape works with long text before the trigger, and a stale list no longer swallows Enter or
  Tab.
- Copy works when the browser refuses the Clipboard API.
- Encrypted backups of a large library (up to 16 MB) can be restored, and a damaged or newer
  backup says so instead of asking for the passphrase again.
- CSV export keeps the device-only flag, and a leading apostrophe survives a round trip.
- Accepting an AI suggestion asks before replacing edits made while it was generated, and
  Suggest title never overwrites a title you typed.
- A prompt that repeats one field thousands of times no longer freezes the page.

### Known limitations

- Detecting sensitive fields is a heuristic. Fields named only like a national ID, account
  number or API key are not recognized yet.
- Real two-device Chrome Sync and real-site editors still need manual verification
  (`docs/HUMAN_VERIFICATION_CHECKLIST.md`).

## 1.2.0 (2026-12-07)

Prompt Vault becomes a full local prompt workspace. Everything still stays in your browser: no
account, no server, no analytics, and no new permissions.

### Added

- **Quick Capture:** save selected text from a page (right-click, shortcut or the popup's capture
  button) in a small window with a suggested title and a duplicate check: keep both, save as a
  variation, or open the existing prompt. The page address is kept only if you choose, and never
  with anything after `?` or `#`.
- **Blocks:** write a signature, tone guide or disclaimer once and use it anywhere as
  `{{block:key}}`. Renaming a block updates the prompts that use it.
- **Global variables and profiles:** `{{profile.company}}` with sets such as Work and Personal.
  Values are not encrypted, and the page says so.
- **Richer fill-in fields:** required fields (`{{topic!}}`), checkbox, number and date fields,
  conditionals (`{{#if urgent}}...{{else}}...{{/if}}`), filters (`{{name|upper}}`) and
  `{{@selection}}`.
- **Visual Builder** in the editor: sections you can switch off and reorder, with Move up and
  Move down buttons as well as drag.
- **Playground:** try a prompt with test values and see exactly what would be inserted. Nothing is
  saved and no AI is used.
- **Health check:** missing blocks, unclosed conditions, duplicate shortcuts and similar problems.
  It never changes anything itself.
- **Workspaces**, **smart collections** (such as "Used 3 times or more" and "Need attention") and
  **saved and recent searches**. Search also matches category and workspace names.
- **Bulk actions:** select many prompts to pin, move, tag, export or trash, with a confirmation,
  a report of anything skipped, and Undo. Ctrl+Z (Cmd+Z) undoes the last action while the page is
  open.
- **Duplicate detection** when saving. Prompts are never merged automatically.
- **Manual workflows:** a checklist of prompts used in order. Each step is shown for you to copy
  or insert; nothing is sent for you.
- **Per-site controls:** pause suggestions, use a different trigger (such as `;;`), or prefer a
  workspace or categories on a site. The popup shows a **Pause here** switch for the current site.
- **Context ranking:** prompts that fit the site and the active workspace come first. It can be
  switched off.
- **Template gallery:** 68 templates in English and Bangla. **Add to library** or **Customize
  first**.
- **Prompt packs** for sharing, without device-only prompts, usage data, history or variable
  values.
- **CSV import and export** with a column-mapping preview; exported cells that start with `=`,
  `+`, `-` or `@` are protected from running as formulas. **Markdown and text export.**
- **Usage history and Insights**, kept on this device, with a retention period (7 to 365 days),
  an off switch and Clear.
- **Privacy page:** everything Prompt Vault keeps, where it is stored, and a Clear action for
  each item.
- **Insert the last used prompt** from the popup or a keyboard shortcut you assign.
- **On-device AI:** new **Suggest a variation**. Chrome's model does not support Bangla, so the
  AI buttons are turned off for Bangla text with a note saying why.
- Options navigation regrouped into Prompts, Build, Review and Setup, with a workspace switcher.
- Onboarding shows the new field types, blocks and variables, and links to the new views.

### Changed

- The unsaved editor draft now survives a browser restart (it moved from session to local
  storage) and appears on the Privacy page.
- Copy from the popup, side panel and library rows gives the same text an insert would, with
  blocks and variables filled in.

### Fixed before release (final stabilization)

- Undo never overwrites a change you made after the action: anything edited since is left as it
  is and the message says so. Undo still works after reloading the options page (for 30
  minutes; the list is kept in memory only and cleared when Chrome closes).
- Undoing a block rename puts the prompts that use it back too, and leaves them alone if the
  block was changed since. Undoing "Add" on a prompt you have since edited moves it to the
  Trash instead of removing it.
- Quick Capture from the popup button now picks up the selected text, and prefers the page's
  own selection over one left in an embedded frame.
- Importing a backup made by 1.0 or 1.1 keeps the workspace and source page of your prompts.
- A damaged pack is refused with a message; the pack preview names blocks it cannot supply.
- The editor says when the first on-device AI use will make Chrome download its model.
- Form fields have clearer outlines (3:1 contrast). The skip link no longer switches views, and
  keyboard focus returns to the button after a confirmation dialog.
- Long libraries open faster: the first prompts appear in about 0.2 s at 1,000 prompts and
  0.6 s at 5,000 (1.1: 0.5 s and 2.4 s), and the rest of the list fills in after. Search no
  longer slows down with library size as it did in 1.2 before release.
- If two of your computers save changes at almost the same moment (or one was offline), the
  copy Chrome Sync did not keep is no longer lost silently: your edits are kept in Earlier
  versions and new prompts stay on that computer as device-only, with a notice.
- An Undo that fails part way (for example when Chrome Sync is full) can be tried again and
  finishes the rest. A restore that fails part way no longer leaves prompts pointing at blocks
  or workspaces that were not restored.
- While Chrome downloads its on-device AI model, the editor shows the progress and a Stop
  button.
- The options page and popup follow Chrome's font size setting, and long navigation labels wrap
  instead of being cut off. At the default size nothing changes.
- CSV import accepts "হ্যাঁ" in the Pinned column. The toast close button uses an icon.
- In a long library, End jumps to the real last prompt and Ctrl+F (Cmd+F) finds every prompt,
  even while the list is still filling in.
- In Draft.js and Lexical editors, a multi-line prompt no longer deletes or merges the text
  already in the paragraph.
- With text selected in a rich editor, Alt+Shift+P inserts the prompt right after the selection
  instead of at the start of the editor.
- In CKEditor 5, the typed `//` trigger no longer stays in the text, and inserting with text
  selected no longer replaces the selection.
- In Lexical and Slate editors, the caret now lands on `{{cursor}}` instead of at the end of the
  prompt.
- A prompt is never inserted twice, even by an editor that handles the paste in an unusual way. If
  an editor takes only part of a prompt, or none of it, the whole prompt goes to the clipboard and
  the message says so.
- Typing or moving the caret right after inserting is never overridden by the `{{cursor}}` move.
- If you keep typing or move the caret in the moment between picking a prompt and it arriving, the
  prompt is copied instead of landing in the middle of what you typed, and the message says so.
- In Slate editors, the list opens right after `//`.
- Bangla wording is consistent across the extension (one term for each idea).

### Known limitations

- On-device AI cannot read or write Bangla (Chrome's model does not support it); translation is
  not implemented.
- A computer still running 1.0 does not have the protection for two computers saving at once;
  update every computer to 1.2.
- Two real computers on one Chrome Sync account were not tested; the protection above was tested
  with a simulated sync service.
- Real third-party sites (ChatGPT, Claude, Gemini, Gmail), Windows, macOS and screen readers
  were not tested for this release; local test pages in Chrome on Linux were.
- The Bangla templates and strings have not been reviewed by a native editor.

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
