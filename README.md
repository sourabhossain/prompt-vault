# Prompt Vault

A Manifest V3 Chrome extension to save reusable text prompts and insert them into any
editable field on any website with a slash trigger (default `//`).

> **Status:** Phase 0 complete (scaffold, build pipeline, typed storage layer with
> schema versioning). Feature phases follow — see [Roadmap](#roadmap).

## Tech stack

- **TypeScript** (strict) · **Vite** + **@crxjs/vite-plugin** (MV3 bundling)
- Vanilla TS + Shadow DOM for content-script UI · vanilla TS for popup/options
- **chrome.storage.sync** for prompt data, **chrome.storage.local** for the quota
  fallback and the last-known-good recovery cache
- **Vitest** (jsdom) · **ESLint** (flat config) + **Prettier**
- **Node ≥ 20.19** (developed on Node 24; see `.nvmrc`)

## Commands

```bash
npm install
npm run gen:icons   # generate placeholder PNG icons (real set in Phase 6)
npm run build       # tsc --noEmit && vite build  ->  dist/
npm run dev         # Vite dev server with MV3 HMR
npm test            # Vitest unit tests
npm run lint        # ESLint
npm run format      # Prettier --write
```

Load the extension: `chrome://extensions` → enable Developer mode → **Load unpacked** →
select the `dist/` directory.

## Architecture

```
src/
├── background/   service worker: install events + storage migrations
├── content/      trigger detection, caret tracking, insertion, suggestion UI (Phase 2+)
├── popup/        quick management UI (Phase 1)
├── options/      full management, import/export, settings (Phase 5)
└── shared/       types, storage repository, chunking, fuzzy search, messages, constants
```

**Module boundaries.** All persistence flows through the single typed repository
`src/shared/storage.ts`; no other module touches `chrome.storage` directly. Content ↔
background communication uses the discriminated-union contract in
`src/shared/messages.ts` (no untyped messages).

**Content-script write policy.** Content scripts never touch `chrome.storage` — not even
for reads. They read via `GET_PROMPTS` / `GET_SETTINGS` and mutate via `INCREMENT_USAGE`,
all handled by the background worker, which **serializes every write through a single FIFO
queue** (`src/background/queue.ts`) so concurrent read-modify-write operations cannot
clobber each other. (Popup/options are extension pages and currently write directly via
the repository; routing them through the worker too is a Phase 5 follow-up.)

## Storage schema

Data model (`src/shared/types.ts`):

```ts
Prompt   { id, title, body, category, tags[], createdAt, updatedAt, lastUsedAt, usageCount }
Category { id, name, createdAt }
Settings { triggerSequence, contentEditableEnabled, blocklist[] }
```

### Layout & chunking

`chrome.storage.sync` limits are **8 KB per item / 100 KB total / 512 items**. The
repository stores:

| Key            | Contents                                                                       |
| -------------- | ------------------------------------------------------------------------------ |
| `pv:meta`      | `StorageMeta` — `schemaVersion`, `writeId`, `chunkCount`, categories, settings |
| `pv:chunk:{i}` | `ChunkRecord` `{ w, i, d }` — a UTF-8-safe slice of the serialized `Prompt[]`  |

The full `Prompt[]` is serialized to one JSON string and split into chunks of
**≤ 7 KB each** (headroom under the 8 KB item cap for the key and the `{w,i,d}`
wrapper). Splitting happens on **Unicode code-point boundaries**, never inside a
surrogate pair, so a prompt containing emoji or other astral-plane characters survives
a chunk boundary and reassembles byte-for-byte. A single prompt larger than 8 KB is
handled automatically because the _byte stream_ is chunked, not individual prompts.

### Torn-write safety (`writeId`)

Multi-item writes are not atomic, so a write is committed in a specific order:

1. write all chunks stamped with a new, incremented `writeId`;
2. commit `pv:meta` **last** — its `writeId` is the seal;
3. delete any stale chunks from a previously longer write.

On read, every chunk's `writeId` must equal `meta.writeId` and all indices must be
present. If the check fails (interrupted write, leftover stale chunk, bad JSON), the
repository recovers from the **last-known-good snapshot** in
`chrome.storage.local` (`pv:lkg`) instead of returning corrupt data, and surfaces a
non-blocking warning.

### Quota fallback

If a sync write exceeds quota, the repository transparently rewrites the same layout to
`chrome.storage.local`, sets `pv:fallback = true`, and returns a `quota-fallback`
warning for the UI to surface. Reads consult the flag to choose the source.

### Schema migrations

`meta.schemaVersion` starts at **1**. On install/update the service worker runs
`runMigrations()`, which applies an ordered `from → to` migration map (empty at v1) and
seeds a fresh vault on first run. The pure chaining logic (`applyMigrations`) is
unit-tested independently of `chrome.storage`.

## Security

- Minimal permissions: only `storage` + `<all_urls>` host permissions (justified inline
  in `manifest.config.ts`). No `tabs`, `scripting`, or `clipboardRead`.
- No remote code, no `eval`, no inline scripts (MV3 CSP compliant).
- Prompt bodies are inserted as **plain text only** — never via `innerHTML`.
- No analytics and no network calls; the extension works fully offline.
- Prompt contents are never logged to the console.

## Known limitations

- **Sync ceiling:** ~100 KB of prompt JSON before the local fallback engages
  (device-local from that point).
- Canvas/custom-model editors (Google Docs, Monaco) are detected and fail gracefully
  rather than inserting (Phase 2+).
- Cross-origin iframes cannot be reached by the content script (platform limitation);
  same-origin iframes are supported.

## Roadmap

| Phase | Scope                                                             |
| ----- | ----------------------------------------------------------------- |
| 0 ✅  | Scaffold, build pipeline, typed storage + schema versioning       |
| 1 ✅  | Popup CRUD + storage + search                                     |
| 2 ✅  | Content-script trigger + suggestion popup + input/textarea insert |
| 3     | contenteditable insertion + framework event dispatch              |
| 4     | Template variables + `{{clipboard}}`                              |
| 5     | Options page, import/export, settings, per-site disable           |
| 6     | Accessibility, dark mode, icons, store listing                    |

### Backlog

- **Phase 6:** enable type-checked ESLint rules (`typescript-eslint`
  `recommendedTypeChecked`) scoped to `src/shared/`, where the code is free of the
  `any`-typed `chrome.*` surfaces that make project-wide type-checked linting noisy.
