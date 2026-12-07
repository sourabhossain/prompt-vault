# Design System: Prompt Vault 1.2.0

The single source of truth is `src/shared/ui/tokens.ts`. Extension pages get the tokens
injected into `<head>`; the in-page UI gets the same tokens inside its closed shadow root. No
component hard-codes a color, size or duration.

## Identity: "Ink and Jamdani green"

- Cool green-grey paper and graphite ink carry almost every surface.
- One deep Bangladesh green (`#00684A`; `#5ec79e` in dark mode) marks the primary action,
  selection and focus, and nothing else. Status colors (ok, warn, info, danger) are separate
  tokens.
- The `//` mark is the one signature element: logo, shortcut keycaps, empty states.
- Extension pages use Anek Bangla, one variable family drawn for Bangla and Latin, so mixed
  text shares one voice. The in-page UI uses the system font stack, because a closed shadow
  root cannot declare fonts without touching the host page.

## Tokens

| Group          | Tokens                                                                                                                                                                                          |
| -------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Type (pages)   | `--pv-fs-meta` 12, `secondary` 13, `body` 14, `emphasis` 15, `title` 17, `page` 26 px; comfortable density adds 1 px                                                                            |
| Type (in page) | 11, 12, 13, 14, 16, 22 px                                                                                                                                                                       |
| Spacing        | `--pv-space-1` to `--pv-space-8` on a 4 px scale                                                                                                                                                |
| Radius         | `chip` 6, `control` 8, `card` 12, `popup` 14 px                                                                                                                                                 |
| Elevation      | `--pv-shadow-resting`, `raised`, `floating`                                                                                                                                                     |
| Motion         | `--pv-dur-fast`, `--pv-dur`, `--pv-ease`, `--pv-ease-spring`; `prefers-reduced-motion` turns transitions off                                                                                    |
| Color          | `bg`, `surface`, `elevated`, `row-bg`, `fg`, `fg-muted`, `fg-subtle`, `border`, `divider`, `accent` (+ `hover`, `tint`, `line`, `fg`), `ok`, `warn`, `info`, `danger` (bg and fg), `focus-ring` |

Light, dark and system themes; compact and comfortable density; Bangla raises line height.

## Components (shared)

`src/shared/ui/dom.ts` builds every element with `h()`; text is always set as text, never as
HTML. Shared parts: buttons (`.btn`, `primary`, `ghost`, `tiny`, `danger`, `danger-outline`),
`field`, `toggle`, `selectEl`, `section`, `kbd`, banners (`info`, `ok`, `warn`, `error`),
`badge` (`ok`, `warn`), chips, toast with an action, confirm and passphrase dialogs, prompt
rows with roving focus, the editor.

## Patterns added in 1.2

| Pattern                                  | Class                                            | Used by                                                     |
| ---------------------------------------- | ------------------------------------------------ | ----------------------------------------------------------- |
| Sidebar groups with headings             | `.nav-group`, `.nav-heading`                     | Options navigation (Prompts, Build, Review, Setup)          |
| Workspace switcher                       | `.workspace-switch`                              | Sidebar                                                     |
| Sticky bulk toolbar                      | `.bulk-bar`, `.bulk-check`, `.selectable`        | Library selection mode                                      |
| Choice list (big buttons with help text) | `.choices`, `.choice`                            | Export format dialog                                        |
| Item list rows                           | `.block-list`, `.block-row`, `.block-head`       | Blocks, health, workflows                                   |
| Data table                               | `.var-table`, `.table-wrap`                      | Variables, sites, shortcuts, privacy inventory, CSV mapping |
| Card grid                                | `.tpl-grid`, `.tpl-card`                         | Template gallery                                            |
| Step pills                               | `.wf-progress li` (`current`, `done`, `skipped`) | Workflow runner                                             |
| Stat tiles and bars                      | `.stat-grid`, `.stat`, `.bars`, `.bar-row`       | Insights                                                    |
| Site line                                | `.site-strip` (`paused`)                         | Popup and side panel                                        |

## Rules

- **Icons only.** No emoji or Unicode symbols as UI glyphs; every glyph is an SVG from
  `icons.ts` (Lucide-style strokes). `tests/icons.test.ts` checks that every icon is a pure-ASCII stroke SVG
  with no text glyph. 1.2 adds 15 icons.
- **No em dash** in any UI string, code comment or document (`scripts/check-no-em-dash.mjs`
  runs in `npm run lint` and on `dist/`).
- **Sentence case**, plain verbs, the same name for an action and its result ("Add to library"
  then "Added to your library").
- **Every destructive action** confirms first or offers Undo, and says what it will change.
- **Focus** is always visible (`--pv-focus-ring`); every control has a label or `aria-label`.
