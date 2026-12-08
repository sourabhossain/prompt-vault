# System Architecture: Prompt Vault 1.2.0

Prompt Vault is a Chrome Manifest V3 extension with no server. Everything runs in the user's
browser; the only data path off the device is the user's own Chrome Sync, and only when it is on.

## Surfaces

| Surface              | Entry                                                         | Role                                                                                                                                                                                          |
| -------------------- | ------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Service worker       | `src/background/service-worker.ts`                            | Message router, context menu, keyboard commands, migrations, Quick Capture window, onboarding. Holds no DOM (checked by `scripts/verify-sw-dom.mjs`).                                         |
| Content script       | `src/content/controller.ts` (one self-contained bundle)       | Watches typing for the trigger, shows the in-page list, browse and fill-in form inside a closed shadow root, inserts text. Asks the service worker for prompts; never reads storage directly. |
| Popup and side panel | `src/popup/main.ts` (one app; `data-surface` switches layout) | Search, insert, copy, quick edit, current-site pause switch, reuse last, Quick Capture, workflow resume.                                                                                      |
| Options page         | `src/options/main.ts` and one module per view                 | The full workspace: library, bulk actions, templates, blocks, variables, workflows, playground, health, insights, categories and workspaces, sites, settings, data, privacy.                  |
| Quick Capture window | `src/capture/main.ts`                                         | A small popup window that saves selected text as a prompt.                                                                                                                                    |
| Onboarding           | `src/onboarding/main.ts`                                      | First-run checklist and syntax guide.                                                                                                                                                         |

## Layers

```
 UI surfaces (popup, side panel, options, capture, onboarding, content script)
        |                         |
        | direct calls            | chrome.runtime messages (content script only)
        v                         v
 shared domain modules  <---  background/router.ts (validates every message)
   search, variables, compose, resolve, health, duplicates, collections, builder,
   csv, packs, diff, templates
        |
        v
 storage modules
   storage.ts      library: prompts, categories, settings (chunked, sync or local)
   extras.ts       workspace extras: blocks, profiles, workspaces, workflows,
                   saved searches, site rules (separate chunked record)
   localData.ts    device-only records: stats, history, values, drafts, insights
   workflowRuns.ts, capture.ts
        |
        v
 chrome.storage.sync / chrome.storage.local / chrome.storage.session
```

## How a prompt becomes inserted text

1. The content script detects the trigger (default `//`, or the site rule's trigger) and asks
   the router to `SEARCH` with the page hostname.
2. The router ranks matches (fuzzy text score, then a capped context boost for the active
   workspace and the site rule's workspace and categories, if context ranking is on).
3. On selection the router returns the prompt through `forUse()`, which calls
   `resolve.resolvePrompt`: reusable blocks (`{{block:key}}`) and profile variables
   (`{{profile.key}}`) are expanded by `compose.composeTemplate`.
4. The content script parses the remaining fields (`variables.parseVariables`), shows the
   fill-in form if needed, then fills built-ins (`{{@date}}`, `{{@selection}}`, ...) and
   conditionals, and inserts with the editor-specific insertion path.
5. `RECORD_USAGE` updates counts and history, each only if its switch is on.

The popup, side panel, playground and workflow runner use the same `resolve` module, so every
surface produces the same text.

## Messages

`src/shared/messages.ts` defines request and response types; `router.ts` validates each request
with a per-type validator and size limits (`REQUEST_LIMITS`) before handling it. New in 1.2:
`GET_SETTINGS` takes an optional `host` and may answer `sitePaused`; `GET_LAST_USED`; tab
messages `REUSE_LAST` and `GET_SELECTION`.

## Keyboard commands

`open-browse` (Alt+Shift+P suggested), `save-selection` (Quick Capture), `reuse-last` and
`open-side-panel` (unbound by default). Users assign keys on `chrome://extensions/shortcuts`.

## Caching and change propagation

The router caches the decoded vault and the resolve environment. Any `chrome.storage` change to
a `pv:` key clears the cache. Open pages, the popup and the options page listen for the keys
they show and refresh themselves.

## Permissions (unchanged from 1.1)

`storage`, `contextMenus`, `sidePanel`, `scripting`, host access `<all_urls>` (the trigger must
work in any text box). The extension page CSP is `script-src 'self'; connect-src 'self'` with no
frames or forms, so extension pages cannot reach any server.
