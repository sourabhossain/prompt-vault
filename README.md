# Prompt Vault: AI prompt manager and templates for Chrome

Prompt Vault is a Chrome extension that keeps your AI prompts, email replies and other reusable
text in one searchable library. Type `//` in a supported text field or editor to insert one, or
use a keyboard shortcut, the toolbar popup or the side panel. Templates take fill-in fields such
as `{{name}}` and `{{tone:formal|casual}}`. English and Bangla (বাংলা) UI.

[Website](https://sourabhossain.github.io/prompt-vault/) · [Chrome Web Store](https://chromewebstore.google.com/detail/prompt-vault/kpimmhpdfgmfmjbnidbnappdnnmjlddf) · [Privacy](PRIVACY.md) · [Changelog](CHANGELOG.md)

## Features

**Insert where you write**

- Type `//` in a text field or rich editor (for example in AI chat apps and webmail) to open
  an inline list. Keep typing to search, then press Tab to insert.
- Enter belongs to the page unless you highlight a prompt, so pressing Enter still sends your
  chat message. You can choose Tab-only.
- Text expander: give a prompt a shortcut such as `hi` and type `//hi` followed by a space to
  expand it instantly.
- `Alt+Shift+P` opens search on a web page. With no text box focused, the chosen prompt is
  copied to the clipboard instead.
- Click a prompt in the toolbar popup or the side panel to insert it into the focused field. If
  there is nowhere to insert, it is copied instead.
- Inserting into a plain text field goes through the browser's own editing, so Ctrl+Z undoes
  it. Bangla, emoji and other complex scripts are replaced character-exactly.

**Templates**

- `{{name}}`, `{{name=default}}`, `{{notes:long}}` and `{{tone:formal|casual}}` open a quick
  form. Values can be remembered per prompt.
- `{{clipboard}}` (the form always opens first, with the clipboard masked until you reveal
  it), `{{cursor}}`, `{{@date:YYYY-MM-DD}}`, `{{@time}}`, `{{@url}}` (the page address without
  anything after `?` or `#`; `{{@url:full}}` keeps them) and `{{@title}}`.
- The editor highlights template syntax, shows a live preview, and keeps version history for
  restoring earlier text.

**Organize and protect**

- Categories, tags, pins and fuzzy multi-word search with match highlighting.
- Deleting moves a prompt to the Trash, with Undo. The Trash keeps it for 30 days.
- A secret warning flags card numbers, API keys and passwords before saving, and offers
  **Keep on this device only**.
- Backups as plain or passphrase-encrypted JSON (AES-256-GCM). The import preview shows exactly
  what will be added, updated or moved to the Trash before anything changes.
- Share codes to hand a prompt to someone without a server, plus English and Bangla starter
  packs.
- Optional on-device AI (Chrome's built-in model): improve a prompt, suggest a variation, or
  suggest a title and tags. The model does not support Bangla yet, so these buttons are off for
  Bangla text.

**Workspace (1.2)**

- Quick Capture: save selected text from a web page in a small window with a suggested title and
  a duplicate check. The page address is kept only if you choose, without `?` or `#` parts.
- Reusable blocks (`{{block:signature}}`), global variables and profiles
  (`{{profile.company}}`), required fields (`{{topic!}}`), checkbox, number and date fields,
  conditionals (`{{#if urgent}}...{{/if}}`) and filters (`{{name|upper}}`).
- Visual Builder, a Playground that previews exactly what would be inserted, and a Health check
  that lists broken blocks, unclosed conditions and duplicate shortcuts.
- Workspaces, smart collections, saved and recent searches, and bulk actions (pin, move, tag,
  export, trash) with Undo.
- Manual workflows: a checklist of prompts used in order. Nothing is sent for you.
- Per-site controls: pause suggestions, a different trigger, or a preferred workspace per site,
  plus a **Pause here** switch in the popup.
- A gallery of 68 templates in English and Bangla, prompt packs for sharing, CSV import and
  export (with formula protection), Markdown and text export.
- Usage history and Insights, both local, with a retention period, an off switch and Clear.
- A Privacy page that lists everything stored, where, and clears each item.

**Respectful by design**

- No servers, analytics or remote code. The content script stays idle until you type in a
  field, and never runs in password, one-time-code or payment-card fields.
- Per-site blocklist. Enterprise policies through managed storage (see
  [public/managed_schema.json](public/managed_schema.json)).
- Light and dark themes, compact and comfortable density, keyboard-first, with screen-reader
  announcements.

## Tech stack

TypeScript (strict), Vite, `@crxjs/vite-plugin`, Manifest V3 (Chrome 116+), Vitest and jsdom,
plus a dependency-free real-Chrome E2E test. The interface typeface is
[Anek Bangla](https://fonts.google.com/specimen/Anek+Bangla) (variable, Latin and Bengali),
bundled from `@fontsource-variable/anek-bangla` so no font is fetched at run time.

## Architecture at a glance

```
src/
  background/   service worker: typed message router, context menu, commands, onboarding
  content/      content script: lazy controller, trigger detection, insertion strategies,
                Shadow-DOM popup (top layer via the Popover API)
  popup/        toolbar popup; also served as the side panel (src/sidepanel)
  options/      full library, settings, data and sync, about
  onboarding/   first-run tour with a live playground
  shared/       storage (sync with chunking, locks, a reversible local fallback, Trash),
                device-local data, search, templates, i18n, crypto, UI kit
public/_locales  en + bn message catalogues (English is the source of truth)
```

Content scripts receive prompt summaries only. A prompt's full text is fetched when you pick
it. Usage statistics, history and remembered values stay in `chrome.storage.local` and never
count against the sync quota.

## Getting started

Prerequisites: Node 24 (see [.nvmrc](.nvmrc); the minimum is 20.19) and npm.

```bash
npm install
npm run build        # writes the extension to dist/
```

Load it in Chrome: open `chrome://extensions`, enable **Developer mode**, click **Load
unpacked** and select `dist/`.

`npm run dev` serves the popup and options pages with hot reload. Content-script changes need
`npm run build` and an extension reload.

## Scripts

| Script                   | Description                                                                            |
| ------------------------ | -------------------------------------------------------------------------------------- |
| `npm run build`          | Type-check, build to `dist/`, inject the content script, run the verify gates.         |
| `npm test`               | Unit and integration tests (Vitest + jsdom, through the real message router).          |
| `npm run test:e2e`       | Real Chrome: load `dist/`, drive popup, content script, side panel, options (en + bn). |
| `npm run typecheck`      | `tsc --noEmit` (strict).                                                               |
| `npm run lint`           | ESLint (`lint:fix` to apply fixes).                                                    |
| `npm run format`         | Prettier (`format:check` in CI).                                                       |
| `npm run package`        | Build and produce the Chrome Web Store zip (fails on missing files or sourcemaps).     |
| `npm run verify:sw`      | Check that the service worker bundle is DOM-free.                                      |
| `npm run verify:content` | Check that the content script is self-contained.                                       |
| `npm run gen:icons`      | Regenerate the icon set.                                                               |

`test:e2e` needs Google Chrome. Set `CHROME_PATH` if it is not in the default location.

## Quality gates

CI ([.github/workflows/ci.yml](.github/workflows/ci.yml)) runs the format check, lint,
typecheck, tests, build, the real-Chrome E2E test and packaging on every push and pull request.
Manual release checks are in [MANUAL_TESTING.md](MANUAL_TESTING.md).

House style: the repository contains no em dashes, in UI text (both languages), code, comments
or docs. Use a colon, comma, full stop, semicolon or parentheses, whichever fits the sentence.
`scripts/check-no-em-dash.mjs` runs in `npm run lint` and audits `dist/` after every build, so one
slipping in fails CI.

## Localization

Strings live in `public/_locales/<lang>/messages.json`. Use `{0}`, `{1}`… for substitutions
(never `$`). A test fails if any key referenced in the code is missing, or if the Bangla
catalogue is missing a key or differs in placeholders. To add a language, copy `en/` and
translate.

## Data and privacy

Prompts sync through your own Chrome account when Chrome Sync is on. Everything else stays on
the device. See [PRIVACY.md](PRIVACY.md).

## License

MIT, see [LICENSE](LICENSE). The bundled Anek Bangla font is licensed under the
[SIL Open Font License 1.1](https://openfontlicense.org).
