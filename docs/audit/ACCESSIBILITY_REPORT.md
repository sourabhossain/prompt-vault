# Accessibility Report: Prompt Vault 1.2.0

## Automated scan

- **Tool:** axe-core in real Chrome 158 (headless), rule tags `wcag2a`, `wcag2aa`, `wcag21a`,
  `wcag21aa`, `wcag22aa`.
- **Pages:** popup, side panel, onboarding, all 17 options views, and the library with the
  editor open; each in light and dark color schemes: **42 runs, 0 violations**.
- **Data state:** the profile was seeded with the starter packs (prompts and categories). Blocks,
  variables, workflows, site rules and insights were empty, so those views were scanned with their
  empty states and "add" forms, not with filled lists or open editors. The workflow runner, the
  CSV mapping table, the pack preview and the export dialog were not scanned.

## Built-in practices in the 1.2 views (source review)

| Practice                                                                                                                                                                | Where                                                                       |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| Every input, select and checkbox has a visible label or an `aria-label` that names its row (for example "Pause suggestions on example.com", "Value of company in Work") | Sites, Variables, Workflows, bulk bar, pack preview                         |
| Tables use `<th scope="col">` and `<th scope="row">`                                                                                                                    | Variables, Sites, shortcuts, Privacy inventory, CSV mapping                 |
| Status changes are announced (`role="status"` or `aria-live="polite"`)                                                                                                  | Template count, health summary, playground output, AI result, duplicate box |
| Current workflow step marked `aria-current="step"`; progress also shown as text                                                                                         | Workflow runner                                                             |
| Preview toggles expose `aria-expanded`                                                                                                                                  | Template cards                                                              |
| Bulk toolbar is a `role="toolbar"` with a label                                                                                                                         | Library                                                                     |
| Builder reordering works with buttons (Move up and Move down), not only drag; focus follows the moved section                                                           | Visual Builder                                                              |
| Undo is offered in toasts and by Ctrl/Cmd+Z, never only by a mouse gesture                                                                                              | Options page                                                                |
| Focus ring on every control, including the new export choice buttons                                                                                                    | `--pv-focus-ring`                                                           |
| Motion: the only new transition is turned off under `prefers-reduced-motion`                                                                                            | `.choice`                                                                   |
| Insight bars are decorative (`aria-hidden`); the number is in text beside each bar                                                                                      | Insights                                                                    |
| Icons-only glyphs carry `aria-label` and `title` on their buttons                                                                                                       | Popup footer (reuse last, capture)                                          |

## Known gaps

| Gap                                                                                                             | Severity       |
| --------------------------------------------------------------------------------------------------------------- | -------------- |
| No screen-reader pass (NVDA, JAWS, VoiceOver, ChromeVox) on any surface                                         | Not Tested     |
| Input borders at about 1.5:1 contrast against the page (carried over, PV-036)                                   | P4, documented |
| The Undo stack is announced only through the toast; there is no list of undoable actions                        | P4             |
| Drag reordering in the builder has no keyboard equivalent for the drag itself (the Move buttons cover the need) | By design      |
| 200 % zoom and Windows high-contrast mode not checked for the new views                                         | Not Tested     |
