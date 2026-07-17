# Prompt Vault

A Manifest V3 Chrome extension to save reusable text prompts and insert them into any
editable field on any website with a slash trigger (default `//`).

> **Status:** All phases (0–6) implemented and passing every automated gate. **v1 is not
> "done"** until the manual regression pass on the built `dist/` succeeds, in particular
> the Phase 3 five-point criteria on claude.ai and chatgpt.com. See
> [MANUAL_TESTING.md](MANUAL_TESTING.md).

## Features

- Save/edit/duplicate/delete prompts; user-defined categories (default "General").
- Slash trigger (`//` by default) → inline fuzzy-searchable suggestion popup in any
  editable field; arrow keys navigate, Enter/Tab insert, Esc dismisses.
- Insertion into `<input>`, `<textarea>`, and rich contenteditable editors
  (ProseMirror/Lexical/classic) via a tiered fallback chain.
- Template variables: `{{name}}` (fill-in form with humanized labels), `{{clipboard}}` (with
  a preview), `{{cursor}}`.
- **Discoverability (v1.1):** a subtle focus icon appears on editable fields; clicking it
  opens **Browse mode**, the full library with a search box, which inserts via the exact
  same pipeline as the typed trigger. A one-time **onboarding page** opens on fresh install.
- **Power features (v1.2):** pin/favorite prompts (pinned sort to the top of every list;
  toggle in popup/options, or Alt+Enter in browse); **save selection as prompt** via the
  right-click context menu or the **Alt+Shift+S** shortcut (**Option+Shift+S** on macOS); a **global
  shortcut** (default **Alt+P**, shown as **Option+P** on macOS; remappable at
  `chrome://extensions/shortcuts`) to open browse on the focused field.
- **Copy to clipboard (v1.3.3):** copy a prompt's body to the system clipboard from the
  toolbar-popup and options row actions (clipboard icon → "Copied"), or with **Alt+C** in
  browse mode. This is distinct from **Duplicate** (which clones the prompt inside the vault).
  The body is copied as plain text: `{{name}}`/`{{clipboard}}` placeholders are kept
  **verbatim** (a copy usually wants the reusable template) and `{{cursor}}` is stripped
  (it only means something during insertion). Copying does **not** count as usage, so it never
  changes `usageCount` or `lastUsedAt`.
- **Design identity (v1.3):** see the section below.
- Options page: full management, category rename/delete (reassign to General),
  settings (custom trigger, contenteditable toggle, **focus-icon toggle**, per-site
  blocklist), JSON export/import.

## Design identity

The UI aims for the quiet, dense, neutral-dominant feel of Linear / Raycast / Things. Quality
from restraint, not decoration. All design values live in one token file
(`src/shared/ui/tokens.ts`), injected onto `:root` for the extension pages and mirrored into
the content script's Shadow DOM (`:host`). Nothing hardcodes a color, size, or duration.

- **Palette: warm graphite + one burnt-amber accent.** A warm-neutral gray ramp does ~90% of
  the work; the single accent (`#b45309` light, `#e8a44c` dark) is used _only_ for the primary
  action, selection, and focus. The amber evokes a highlighter marking text, the product's
  core act, and is a deliberate move away from the violet/blue/teal that reads as
  AI-generated. Dark mode is designed independently (warm near-black), not inverted. WCAG AA is
  verified for body and muted-metadata text in both modes.
- **Type roles.** System font stack for UI text and titles (no bundled webfont, Inter et al.
  have themselves become a "premium SaaS" tell; the system stack is quieter and dependency-free,
  which the Shadow-DOM UI requires anyway). A monospace role carries the trigger sequence,
  variable names, and all numbers (usage counts, result counts) with tabular figures.
- **Signature: the `//` mark.** One crafted double-slash, drawn as inline SVG from the icon
  set, is the product's identity: the extension icon, the focus icon, the empty-state glyph,
  and the onboarding motif. One signature; everything else stays quiet.
- **Iconography.** A single stroke-based inline-SVG set (`src/shared/ui/icons.ts`, 1.5px stroke,
  16px optical box, `currentColor`). No icon font, no dependency, and **no unicode/emoji
  glyphs** anywhere in the UI (enforced by `tests/icons.test.ts`).
- **Structure over borders.** Lists are borderless rows separated by spacing and low-alpha
  hairline dividers, with hover/selection shown by a subtle fill (not a border). Categories are
  a 6px dot + muted text, never a filled pill. One accent primary button per view; everything
  else is quiet until hover; danger styling is reserved for the delete-confirm step. Popups get
  one refined shadow; nothing else casts one. Motion is opacity/transform only, 120–160ms, and
  `prefers-reduced-motion` collapses it to 0ms.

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
npm run gen:icons   # regenerate the double-slash glyph icon set (no dependencies)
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

**Content-script write policy.** Content scripts never touch `chrome.storage`, not even
for reads. They read via `GET_PROMPTS` / `GET_SETTINGS` and mutate via `INCREMENT_USAGE`,
all handled by the background worker, which **serializes every write through a single FIFO
queue** (`src/background/queue.ts`) so concurrent read-modify-write operations cannot
clobber each other. (Popup/options are extension pages and write directly via the
repository, the same single write path the popup has always used; routing them through the
worker too is a post-v1 follow-up.)

**Lazy initialization.** The content script is injected into every frame (`all_frames`), so
its only load-time footprint is **two passive listeners: `input` and `focusin`**. The first
storage read (settings) happens on the first field input or focus; prompts, the Shadow DOM
host, the caret mirror, and the focus icon are all built on demand. A frame the user never
interacts with does zero storage reads and builds no DOM.

## Insertion engine

Each editable surface has a strategy behind one `InsertionStrategy` interface, chosen by a
detector (`src/content/insertion/detect.ts`); unsupported surfaces return a typed failure,
never throw. `<input>`/`<textarea>` replace text via the native value setter +
`InputEvent`. **Contenteditable** (ProseMirror/Lexical/classic) uses a tiered fallback
chain where **at most one DOM-mutating tier runs**, so a framework's asynchronous
reconciliation can never cause a double-insert:

1. **Tier 1: `beforeinput` probe.** Dispatch a cancelable `insertText` `beforeinput`.
   - Canceled → a framework claimed it → **stop** (we never mutate). `verified` comes from a
     synchronous content-signature check: changed ⇒ `verified:true`; unchanged ⇒
     `verified:false` + `frameworkCanceledNoChange:true` (cancellation can also mean
     rejection: read-only, input filters).
   - Not canceled → fall through.
2. **Tier 2: `execCommand('insertText')`.** Native input pipeline + undo integration; the
   most reliable path for framework editors. Used when available and it changes content.
3. **Tier 3: manual `Range` mutation + `input`.** Last resort (plain text node only,
   never `innerHTML`); returned with `verified:false`.

The winning tier + verification flags ride in the result and are logged (content-free)
via `console.debug` for manual-test correlation. Trigger detection reuses the same pure
`matchTrigger`; the contenteditable path extracts text before the caret across text-node
boundaries and nested inlines, skipping `contenteditable="false"` islands
(`src/content/trigger/contentEditable.ts`). Caret anchoring uses
`Range.getBoundingClientRect` with a last-resort temporary zero-width span (removed
synchronously, no events).

If a priority editor provably rejects all three tiers because of `isTrusted` checks, the
extension stops and surfaces it rather than resorting to debugger/keyboard-simulation hacks.

## Storage schema

Data model (`src/shared/types.ts`):

```ts
Prompt   { id, title, body, category, tags[], createdAt, updatedAt, lastUsedAt, usageCount }
Category { id, name, createdAt }
Settings { triggerSequence, contentEditableEnabled, showFocusIcon, blocklist[], backupHintDismissed }
```

### Layout & chunking

`chrome.storage.sync` limits are **8 KB per item / 100 KB total / 512 items**. The
repository stores:

| Key            | Contents                                                                      |
| -------------- | ----------------------------------------------------------------------------- |
| `pv:meta`      | `StorageMeta`: `schemaVersion`, `writeId`, `chunkCount`, categories, settings |
| `pv:chunk:{i}` | `ChunkRecord` `{ w, i, d }`: a UTF-8-safe slice of the serialized `Prompt[]`  |

The full `Prompt[]` is serialized to one JSON string and split into chunks of
**≤ 7 KB each** (headroom under the 8 KB item cap for the key and the `{w,i,d}`
wrapper). Splitting happens on **Unicode code-point boundaries**, never inside a
surrogate pair, so a prompt containing emoji or other astral-plane characters survives
a chunk boundary and reassembles byte-for-byte. A single prompt larger than 8 KB is
handled automatically because the _byte stream_ is chunked, not individual prompts.

### Torn-write safety (`writeId`)

Multi-item writes are not atomic, so a write is committed in a specific order:

1. write all chunks stamped with a new, incremented `writeId`;
2. commit `pv:meta` **last**, whose `writeId` is the seal;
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

### Where your data lives

Prompts, categories, and settings are stored in your browser via `chrome.storage`, in
`chrome.storage.sync` (or `chrome.storage.local` once the quota fallback engages). With
Chrome Sync on, the browser mirrors this data across your own signed-in devices. There is
no server, account, or analytics.

Uninstalling removes the local copy on that device; a synced copy may remain in your
Google account and can return on reinstall. Clearing browser data deletes the vault. Use
**Export** (in the toolbar popup or the options page) to save a JSON backup. Import skips
prompts whose id already exists, so re-importing never overwrites or duplicates prompts.

## Security

- Minimal permissions: `storage` + `contextMenus` + `<all_urls>` host permissions (justified
  inline in `manifest.config.ts`). `contextMenus` powers the "Save selection to Prompt Vault"
  right-click item; the selected text is stored as a local draft and inserted as plain text
  only. No `tabs`, `scripting`, or `clipboardRead` (the global shortcut uses the `commands`
  API, which needs no permission, and `chrome.tabs.create`/`sendMessage` need none either).
- No remote code, no `eval`, no inline scripts (MV3 CSP compliant).
- Prompt bodies are inserted as **plain text only**, never via `innerHTML`.
- No analytics and no network calls; the extension works fully offline.
- Prompt contents are never logged to the console.
- **No `web_accessible_resources` at all.** The content script is built as a single
  self-contained classic **IIFE** (`vite.content.config.ts`) and injected directly, it
  loads no chunks at runtime, so it needs no web-accessible resources. This removes the
  fingerprinting surface entirely (better than the earlier `use_dynamic_url` approach) and
  eliminates the strict-site CSP / dynamic-URL gating that could block a runtime `import()`.

## Build gates

`npm run build` runs `tsc`, the crxjs build, the standalone content-script IIFE build
(`vite.content.config.ts`, minified), manifest injection (`build/inject-content-script.mjs`),
then two verification gates that fail the build:

1. **`scripts/verify-content-standalone.mjs`**: the content script is a directly-injected
   IIFE (`content-script.js`) with **no** runtime `import()`, **no** `chrome.runtime.getURL`
   chunk loading, and the manifest has **no `web_accessible_resources`**. Guards against
   regressing to the crxjs ESM loader (which strict-site CSP can block).
2. **`scripts/verify-sw-dom.mjs`**: walks the service worker's transitive chunk graph in
   `dist/` and enforces three invariants:
   - **negative:** no DOM-only global (`document`, `window`, …) is referenced at module top
     level in any SW-reachable chunk (would crash SW registration, since MV3 SWs have no DOM);
   - **positive:** the SW graph contains the real background entry (marker `runMigrations`),
     so a mis-wiring that hands the SW a wrong-but-DOM-free chunk cannot pass silently;
   - **collision class:** no two JS entries in `manifest.config.ts` share a basename.

**Entry-naming invariant.** crxjs-managed JS entries must have distinct basenames, two
`index.ts` entries collide in its basename-keyed manifest mapping. This is why the
background entry is `src/background/service-worker.ts`. (The content script is now built
outside crxjs as an IIFE, so it is no longer a crxjs entry; HTML entries are keyed by full
path and don't collide.)

## Accessibility

- Popup, options, suggestion popup, and variable form are fully keyboard-operable
  (native focusable controls; arrows/Enter/Tab/Esc in the suggestion popup).
- The suggestion list uses the listbox/option ARIA pattern (`role="listbox"`,
  `role="option"`, `aria-selected`). Note: because the popup lives in a **closed** Shadow
  DOM and the page's text field keeps focus, `aria-activedescendant` cannot cross the shadow
  boundary. Screen-reader tracking of the inline list is a known best-effort limitation.
- The variable fill-in form is a `role="dialog"` (`aria-modal`) with a Tab focus trap and
  focus restoration to the editable field on submit/cancel.
- All surfaces are theme-aware (light/dark via `prefers-color-scheme`).

## Known limitations

- **Sync ceiling:** ~100 KB of prompt JSON before the local fallback engages
  (device-local from that point).
- **Unsupported editors (graceful no-op):** canvas/custom-model and code editors are
  detected via heuristics and return the typed `unsupported` result. Monaco
  (`.monaco-editor`), CodeMirror (`.cm-editor`, `.CodeMirror`), and Google Docs
  (`.kix-appview-editor` or host `docs.google.com`). New surfaces may need heuristics added
  (`src/content/insertion/unsupportedEditors.ts`).
- **Async-flushing editors (e.g. Lexical microtask updates):** on the Tier-1
  framework-canceled path, a synchronous signature check can report a conservative
  false-negative `verified:false` (+ `frameworkCanceledNoChange`) even though the editor
  applies the change a microtask later. This is intentional. The extension does no polling
  or async waits, so the flag is a hint, not a definitive failure.
- **Contenteditable caret on empty lines:** when a collapsed range reports a zero rect, the
  extension briefly inserts and removes a zero-width span to measure it. It dispatches no
  events, but a framework's MutationObserver may still observe the transient node.
- **Undo (Ctrl+Z):** behavior is per-editor. `execCommand` (Tier 2) integrates with the
  native undo stack; Tier 1/Tier 3 paths may not, which is a documented per-editor limitation.
- **`{{cursor}}` placement:** exact for single-line resolved text (text fields use a UTF-16
  offset; contenteditable moves back by grapheme clusters via `Intl.Segmenter`). For
  multi-line resolved text in contenteditable it is best-effort, because `selection.modify`
  counts line breaks as single steps.
- **`{{clipboard}}`:** read via `navigator.clipboard.readText()` under the insertion user
  gesture with no extra permission. If the browser denies access, the value is inserted
  empty and the fill-in form shows a note. Some sites' permissions policies may block it.
- Cross-origin iframes cannot be reached by the content script (platform limitation);
  same-origin iframes are supported.
- **Live settings propagation:** settings are read once per frame (lazy init) and take
  effect on the next page load. Live propagation would require a per-frame
  `storage.onChanged` / message listener at load, which violates the lazy-init boundary
  (zero load-time work per iframe) and the "content never touches chrome.storage" policy,
  so a reload is required by design.
- **Content script in dev (`npm run dev`):** the content script is built by a separate
  production step (`vite.content.config.ts`) and injected via `build/inject-content-script.mjs`,
  so it is **not** part of the crxjs dev server / HMR. Iterating on the content script means
  re-running `npm run build` and reloading the unpacked extension. The shipped `dist/` is the
  source of truth for testing; this affects local development only.

## Roadmap

| Phase | Scope                                                                      |
| ----- | -------------------------------------------------------------------------- |
| 0 ✅  | Scaffold, build pipeline, typed storage + schema versioning                |
| 1 ✅  | Popup CRUD + storage + search                                              |
| 2 ✅  | Content-script trigger + suggestion popup + input/textarea insert          |
| 3 ⚑   | contenteditable insertion + framework event dispatch (pending manual pass) |
| 4 ✅  | Template variables + `{{clipboard}}`                                       |
| 5 ✅  | Options page, import/export, settings, per-site disable                    |
| 6 ✅  | Accessibility, dark mode, icons, store listing                             |

⚑ Phase 3 is implemented and unit-covered; its five-point criteria on claude.ai and
chatgpt.com are validated by the final manual regression on the packaged build (see
`MANUAL_TESTING.md`), which is the 1.0.0 acceptance gate.

### Backlog (post-1.0)

- **Single write path:** route popup/options writes through the background worker too (today
  they write directly via the repository, like the popup always has).
- **Category names in the content popup:** the suggestion/browse list omits the category
  label because the content script has category ids but not names without extra plumbing.
- **Category-dot purism:** the meta dot derives a low-saturation hue from the category id; a
  stricter neutral-only treatment is an option.
- **i18n / locale-aware relative time:** `formatRelativeTime` and copy are English-only;
  locale-aware `Intl` formatting and translated strings are future work.
- **Multi-line `{{cursor}}`:** exact for single-line resolved text; best-effort across line
  breaks in contenteditable (`selection.modify` counts a break as one step).
- **Richer screen-reader support** for the inline suggestion list (blocked by the closed
  Shadow DOM / cross-shadow `aria-activedescendant` limitation).
- **Live settings propagation** to open tabs without a reload (needs a design that respects
  the lazy-init boundary).
- **Browse-mode mouse copy:** browse rows are click-to-insert only; a pointer affordance for
  copy would fight the insertion target (Alt+C covers the keyboard path today).
