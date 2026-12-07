# Storage Architecture: Prompt Vault 1.2.0

## Areas

| Area                     | Used for                                                                                                          | Leaves the device?                      |
| ------------------------ | ----------------------------------------------------------------------------------------------------------------- | --------------------------------------- |
| `chrome.storage.sync`    | Library (prompts, categories, settings) and the extras record, while they fit Chrome's quota                      | Only through the user's own Chrome Sync |
| `chrome.storage.local`   | Device-only prompts, the fallback copy when sync is full, last-good copies, usage data, drafts, workflow progress | No                                      |
| `chrome.storage.session` | Diagnostics ring buffer (event codes only)                                                                        | No; cleared when the browser closes     |
| `chrome.storage.managed` | Admin policy (read only)                                                                                          | n/a                                     |

## Two chunked records

Both the library and the 1.2 extras use the same scheme:

- A `meta` item (schema version, write id, chunk count, content hash, and for the library the
  hash of the record it replaced, `baseHash`) and `chunk:N` items, each
  under Chrome Sync's 8,192-byte per-item limit.
- Readers accept a set of chunks only if write ids and the hash match, so a half-finished write
  from another device is never read as data.
- A last-good copy (`pv:lkg`, `pv:x:lkg`) in local storage repairs an interrupted write.
- On a size-quota error the record falls back to local storage and the UI says "This device
  only"; **Try sync again** moves it back when it fits. Rate-limit errors are not mistaken for a
  full quota.

**Two devices writing at once (sync clash guard).** Chrome Sync keeps one copy of each key and
does not document how it picks one. When a library arrives from sync that was not built on the
copy this device knows (`baseHash` and write id), the guard compares it with the repair copy,
limited to the prompts this device changed itself (`pv:lkg:d`). Edited text goes into Earlier
versions; prompts missing from the incoming copy are added back on this device as device-only.
Nothing is written to sync, so the guard cannot overwrite another device or undo its choices.

The extras live in their own keyspace (`pv:x:*`) so a device still on 1.1 never reads, rewrites
or drops them.

## Keys

| Key                                                  | Area          | Content                                                                                                                           |
| ---------------------------------------------------- | ------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| `pv:meta`, `pv:chunk:N`                              | sync or local | Library                                                                                                                           |
| `pv:local`                                           | local         | Device-only prompts                                                                                                               |
| `pv:lkg`, `pv:lkg:w`, `pv:fallback`, `pv:sync-error` | local         | Library repair copy and its write id, fallback flag, last sync-write failure                                                      |
| `pv:lkg:h`, `pv:lkg:d`, `pv:writing`                 | local         | Sync clash guard: repair copy's hash, ids this device changed since it last read a newer library, a mark while this device writes |
| `pv:sync-recovery`                                   | local         | Prompts the guard kept after a clash (added back as device-only), notice counts                                                   |
| `pv:draft`                                           | local         | Selection saved from the in-page browse, waiting to open in the editor                                                            |
| `pv:x:meta`, `pv:x:chunk:N`                          | sync or local | Extras record                                                                                                                     |
| `pv:x:local`                                         | local         | Device-only blocks and device-only variable values                                                                                |
| `pv:x:lkg`, `pv:x:fallback`                          | local         | Extras repair copy, fallback flag                                                                                                 |
| `pv:x:active`                                        | local         | This device's workspace and profile                                                                                               |
| `pv:x:runs`                                          | local         | Workflow progress                                                                                                                 |
| `pv:stats`, `pv:insights`                            | local         | Usage counts, weekly totals                                                                                                       |
| `pv:hist`, `pv:recent-q`                             | local         | Usage history, recent searches                                                                                                    |
| `pv:history`                                         | local         | Earlier versions of prompts                                                                                                       |
| `pv:values`                                          | local         | Last values typed into forms                                                                                                      |
| `pv:editor-draft`, `pv:capture`                      | local         | Drafts (moved from session to local in 1.2)                                                                                       |
| `pv:whats-new`                                       | local         | Update badge state                                                                                                                |
| `pv:diag`                                            | session       | Diagnostics                                                                                                                       |

## Concurrency

All library writes go through `storage.mutate`, extras writes through `extras.mutateExtras`
(`apply` mutates the object and returns `{ value, write? }`), and device-local lists through a
local lock. Writes from the popup, options page and service worker are serialized, so one cannot
overwrite another's change.

## Device-only guarantee

`splitExtras` separates what may sync from what must not before every write. Unit tests read the
raw fake `chrome.storage.sync` and assert that device-only block text and variable values are
never present; the real-Chrome audit does the same for device-only prompts.
