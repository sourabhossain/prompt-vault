# Prompt Vault

A Chrome extension to save reusable prompts and insert them into any text field with a slash trigger.

[Chrome Web Store](URL)

## Features

- Slash trigger (`//`) opens an inline, searchable suggestion popup in any editable field.
- Focus icon appears on editable fields as a discoverable entry point. It shows on AI chat sites by default, and can be set to all sites, a custom list, or off. The slash trigger works on every site regardless.
- Browse mode: search your whole library and insert with a click or the keyboard.
- Template variables: `{{name}}` fill-in form, `{{clipboard}}`, and `{{cursor}}`.
- Pin favorites to the top of every list.
- Copy a prompt's body to the clipboard.
- Save selected page text as a new prompt (right-click menu or browse mode).
- Categories to group prompts.
- Fuzzy search across titles, bodies, and tags.
- Import and export your prompts as JSON.
- Local-only storage; no accounts, servers, or analytics.

## Tech stack

TypeScript, Vite, Manifest V3, Vitest.

## Getting started

### Prerequisites

- Node 24 (see [.nvmrc](.nvmrc)). The project requires Node >= 20.19.
- npm.

### Install

```bash
npm install
```

### Build

```bash
npm run build
```

The built extension is written to the `dist/` folder.

### Load in Chrome

1. Go to `chrome://extensions`.
2. Enable Developer mode.
3. Click Load unpacked.
4. Select the `dist/` folder.

### Development

`npm run dev` starts the Vite dev server with hot reload for the popup and options pages. Content script changes are not covered by hot reload, so run `npm run build` and reload the extension to see them.

## Scripts

| Script                   | Description                                                           |
| ------------------------ | --------------------------------------------------------------------- |
| `npm run dev`            | Start the Vite dev server (popup and options pages).                  |
| `npm run build`          | Type-check, build the extension to `dist/`, and run the verify gates. |
| `npm run typecheck`      | Run the TypeScript compiler with no output.                           |
| `npm test`               | Run the unit tests once (Vitest).                                     |
| `npm run test:watch`     | Run the unit tests in watch mode.                                     |
| `npm run lint`           | Run ESLint.                                                           |
| `npm run lint:fix`       | Run ESLint and apply fixes.                                           |
| `npm run format`         | Format all files with Prettier.                                       |
| `npm run format:check`   | Check formatting without writing changes.                             |
| `npm run gen:icons`      | Regenerate the icon set.                                              |
| `npm run verify:sw`      | Check that the service worker bundle is DOM-free.                     |
| `npm run verify:content` | Check that the content script is self-contained.                      |
| `npm run package`        | Build and produce the store zip.                                      |

## Testing

Run the unit tests with:

```bash
npm test
```

## Packaging

`npm run package` builds the extension and produces the Chrome Web Store zip.

## Data and privacy

Prompts are stored locally in your browser and sync with your Chrome account when Chrome Sync is on. See [PRIVACY.md](PRIVACY.md) for details.

## License

MIT, see [LICENSE](LICENSE).
