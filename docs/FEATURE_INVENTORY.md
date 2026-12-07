# Feature Inventory: Prompt Vault 1.2.0

Every user-facing feature, the surface it lives on, and whether it is new in 1.2.

| Area     | Feature                                                           | Surface                    |    New     |
| -------- | ----------------------------------------------------------------- | -------------------------- | :--------: |
| Insert   | Trigger (`//` by default) and in-page suggestion list             | Any text box               |            |
| Insert   | Text-expander shortcuts (`//shortcut` + space)                    | Any text box               |            |
| Insert   | Browse all prompts from the page (Alt+Shift+P)                    | Any text box               |            |
| Insert   | Fill-in form for variables, remembered values                     | Any text box               |            |
| Insert   | Required, checkbox, number and date fields; conditionals; filters | Fill-in form               |    Yes     |
| Insert   | `{{@selection}}`, `{{@language}}`                                 | Fill-in form               |    Yes     |
| Insert   | Insert the last used prompt (command and popup button)            | Page, popup                |    Yes     |
| Insert   | Copy with blocks and variables expanded                           | Popup, side panel, library |    Yes     |
| Capture  | Save selected text as a prompt (context menu, command, popup)     | Quick Capture window       |    Yes     |
| Capture  | Keep the source page (opt-in, origin and path only)               | Quick Capture              |    Yes     |
| Find     | Fuzzy and Bangla-aware search with highlighting                   | Everywhere                 |            |
| Find     | Context ranking by site and workspace (switch)                    | In-page list               |    Yes     |
| Find     | Saved searches, recent searches                                   | Library                    |    Yes     |
| Find     | Smart collections (9)                                             | Library                    |    Yes     |
| Organize | Categories, tags, pins, device-only prompts, Trash (30 days)      | Library                    |            |
| Organize | Workspaces with a default profile                                 | Sidebar, library           |    Yes     |
| Organize | Bulk actions with confirmation, Undo and partial results          | Library                    |    Yes     |
| Organize | Undo stack (Ctrl/Cmd+Z)                                           | Options page               |    Yes     |
| Edit     | Editor with live preview, secret warning, shortcut check          | All editors                |            |
| Edit     | Visual Prompt Builder                                             | Editor                     |    Yes     |
| Edit     | Duplicate check: keep both, variation, open, replace              | Editor                     |    Yes     |
| Edit     | Health issues inline                                              | Editor                     |    Yes     |
| Edit     | Version history with word diff                                    | Options editor             | Yes (diff) |
| Edit     | Drafts that survive closing the popup and a restart               | Popup, capture             |    Yes     |
| Edit     | On-device AI: improve, variation, title, tags (opt-in model)      | Editor                     | Variation  |
| Build    | Reusable blocks                                                   | Blocks                     |    Yes     |
| Build    | Global variables and profiles, device-only keys                   | Variables                  |    Yes     |
| Build    | Workflows with a step runner                                      | Workflows                  |    Yes     |
| Build    | Playground                                                        | Playground                 |    Yes     |
| Build    | Template gallery: 43 English, 25 Bangla                           | Templates                  |    Yes     |
| Review   | Health check                                                      | Health                     |    Yes     |
| Review   | Insights (local, method shown)                                    | Insights                   |    Yes     |
| Setup    | Per-site pause, trigger, workspace, categories                    | Sites; popup site line     |    Yes     |
| Setup    | Shortcut and command reference with clash flags                   | Sites                      |    Yes     |
| Setup    | Theme, density, trigger, accept key, blocklist, focus icon        | Settings                   |            |
| Setup    | Default sort                                                      | Settings                   |    Yes     |
| Data     | Backup and encrypted backup (now including extras)                | Data                       |   Extras   |
| Data     | Import preview with merge, update, replace                        | Data                       |            |
| Data     | CSV import with field mapping; CSV, Markdown, text export         | Data, bulk export          |    Yes     |
| Data     | Prompt packs (share without personal data)                        | Data, bulk export          |    Yes     |
| Data     | Share codes, starter packs                                        | Data                       |            |
| Privacy  | Privacy dashboard: inventory, clear, switches                     | Privacy                    |    Yes     |
| Privacy  | Usage history with retention and off switch                       | Privacy                    |    Yes     |
| Admin    | Managed policy (disable sync, clipboard variable, ...)            | n/a                        |            |
| Language | English and Bangla interface                                      | All                        |            |
