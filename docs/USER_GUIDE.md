# Prompt Vault User Guide

Prompt Vault keeps your prompts and reusable text in your browser and puts them into any text
box. Nothing is sent to us or to any AI service.

## 1. Insert a prompt

- Type `//` in a text box and keep typing a few letters of the title. Press **Enter** or
  **Tab** to insert the highlighted prompt, **Esc** to close the list.
- Give a prompt a **shortcut** (for example `reply`) and type `//reply` followed by a space to
  insert it directly.
- Press **Alt+Shift+P** to search all prompts from the page.
- Click the toolbar icon to search, insert or copy from the popup. The side-panel button keeps
  the same list open beside the page.
- **Insert the last used prompt**: the circular-arrow button in the popup, or a keyboard
  shortcut you assign on `chrome://extensions/shortcuts`.

## 2. Fill-in fields

Write `{{name}}` in a prompt and Prompt Vault asks for it before inserting.

| Write                                                       | You get                                                         |
| ----------------------------------------------------------- | --------------------------------------------------------------- |
| `{{name}}`                                                  | A text field                                                    |
| `{{topic!}}`                                                | A required field: the prompt is not inserted until it is filled |
| `{{tone:formal\|friendly}}`                                 | A choice                                                        |
| `{{notes:long}}`                                            | A larger text box                                               |
| `{{urgent:bool}}`, `{{count:number}}`, `{{due:date}}`       | Checkbox, number, date                                          |
| `{{#if urgent}}Reply today.{{else}}Reply this week.{{/if}}` | Text that depends on a field                                    |
| `{{name\|upper}}`                                           | The value in capitals (also `lower`, `capitalize`, `trim`)      |
| `{{clipboard}}`, `{{cursor}}`, `{{@date}}`                  | Clipboard text, cursor position, today's date                   |
| `{{@selection}}`                                            | The text selected on the page                                   |
| `{{@url}}`, `{{@url:full}}`, `{{@title}}`                   | Page address (without `?` and `#` parts; `full` keeps them)     |

A prompt with `{{clipboard}}` always opens the form first, with the clipboard text masked, so
you can check what will be inserted. If the clipboard is empty, the form says so.

## 3. Save text from a page (Quick Capture)

Select text, right-click and choose **Save selection to Prompt Vault**, or use the capture
button in the popup. A small window opens with the text and a suggested title. If the same text
is already in your library, you can keep both, save it as a variation, or open the existing
prompt. The page address is kept only if you switch on **Keep the page it came from**, and then
without anything after `?` or `#`.

## 4. Build once, reuse everywhere

- **Blocks** (Build > Blocks): write a signature, a tone guide or a disclaimer once and use it
  in any prompt as `{{block:key}}`. Change the block and every prompt that uses it changes.
- **Variables** (Build > Variables): values such as your name or company, used as
  `{{profile.company}}`. Keep different sets in **profiles** (Work, Personal). Variables are
  **not encrypted**: never store passwords, API keys or card numbers there.
- **Templates** (Build > Templates): 68 ready-made prompts in English and Bangla. **Add to
  library** copies one; **Customize first** opens it in the editor.
- **Workflows** (Build > Workflows): a checklist of prompts used in order. Prompt Vault shows
  each step's text for you to copy; it never sends anything itself.
- **Playground** (Build > Playground): try a prompt with test values and see exactly what would
  be inserted. Nothing is saved.
- **Visual Builder** (editor): edit a prompt as sections you can switch off and reorder.

## 5. Organize

- **Workspaces** (Setup > Categories and workspaces): keep prompts for different clients or
  projects apart. Pick the active workspace at the top of the sidebar; its prompts are listed and
  suggested first.
- **Collections and saved searches**: the Collection menu in the library shows groups such as
  "Used 3 times or more" or "Need attention"; **Save search** keeps your current search.
- **Select** in the library to pin, move, tag, export or trash many prompts at once. Each action
  can be undone, and Ctrl+Z (Cmd+Z on Mac) undoes the last one. Undo still works after you
  reload the page, for up to 30 minutes and your last 20 changes. If you changed a prompt after
  the action, Undo leaves your newer change in place and tells you. Deleting for good from the
  Trash cannot be undone.
- **Health check** (Review > Health check) lists prompts with missing blocks, unclosed
  conditions, duplicate shortcuts and similar problems. It never changes anything itself.

## 6. Sites

Setup > Sites and shortcuts: pause suggestions on a site, use a different trigger there (for
example `;;`), or prefer a workspace or categories. The popup also shows a **Pause here** switch
for the site you are on. A paused site still answers the browse shortcut and the toolbar.

## 7. Back up, move and share

Setup > Data & sync:

- **Export** saves a full backup, including blocks, variables, workspaces and workflows.
  **Export encrypted** asks for a passphrase; without it the file cannot be read.
- **Import** shows exactly what will change before anything is saved. It accepts backups,
  prompt packs and CSV files (you match each column to a field).
- **Export as CSV, Markdown or a pack**. A **pack** is for sharing: it leaves out device-only
  prompts, usage, history and variable values.

**Two computers saving at once.** If two of your computers change the library at almost the same
moment (or one was offline), Chrome Sync keeps one copy. Prompt Vault then keeps what the other
computer would have lost on that computer: edited text under **Earlier versions** in the editor,
and new prompts as **Keep on this device only**. A notice says how many. Check them and
**Restore** or sync them if you want them everywhere.

## 8. Privacy

Setup > Privacy lists everything Prompt Vault keeps, where it is stored, and lets you clear each
item. You can switch off usage history, usage counts and site-and-workspace ranking. Prompt
Vault makes no network requests of its own and has no analytics.

## 9. On-device AI (optional)

If your Chrome supports its built-in model, the editor offers **Improve**, **Suggest a
variation**, **Suggest title** and **Suggest tags**. Suggestions are shown first and change
nothing until you accept them. The model runs on your computer. It supports English, Spanish,
Japanese, German and French; Bangla is not supported yet.

The first use may make Chrome download its model, which can be large. The editor says so before
you click, shows the download progress, and has a **Stop** button.

## 10. Larger text

The options page and popup follow Chrome's font size (Settings > Appearance > Font size) and
page zoom (Ctrl and +).
