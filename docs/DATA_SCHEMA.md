# Data Schema: Prompt Vault 1.2.0

Types are defined in `src/shared/types.ts`. Library schema version: unchanged
(`SCHEMA_VERSION` in `src/shared/constants.ts`); 1.2 adds optional fields and a separate record,
so no migration step rewrites existing data.

## Prompt (library, synced unless device-only)

| Field                                  | Type     | Notes                                                                                                             |
| -------------------------------------- | -------- | ----------------------------------------------------------------------------------------------------------------- |
| `id`                                   | string   | UUID.                                                                                                             |
| `title`, `body`                        | string   | Body up to 100,000 characters.                                                                                    |
| `category`                             | string   | Category id; `general` by default.                                                                                |
| `tags`                                 | string[] |                                                                                                                   |
| `shortcut`                             | string?  | 1 to 32 letters (any script), digits, `.`, `-`, `_`; unique case-insensitively.                                   |
| `pinned`                               | boolean  |                                                                                                                   |
| `localOnly`                            | boolean? | Stored only in `chrome.storage.local`.                                                                            |
| `createdAt`, `updatedAt`, `lastUsedAt` | number   | Epoch ms.                                                                                                         |
| `usageCount`                           | number   |                                                                                                                   |
| `deletedAt`                            | number?  | In the Trash; purged after 30 days.                                                                               |
| `workspace`                            | string?  | **New.** Workspace id.                                                                                            |
| `sourceUrl`                            | string?  | **New.** Quick Capture, opt-in only: `origin + path`, no query or fragment, http(s) only, at most 500 characters. |

## Settings (library meta, synced)

New in 1.2, each with a default applied when absent:

| Field            | Default  | Meaning                                                  |
| ---------------- | -------- | -------------------------------------------------------- |
| `contextRanking` | `true`   | Rank by active workspace and site rules.                 |
| `historyEnabled` | `true`   | Keep the device-local usage history and recent searches. |
| `historyDays`    | `30`     | Retention, 7 to 365.                                     |
| `statsEnabled`   | `true`   | Keep usage counts and Insights.                          |
| `defaultSort`    | `recent` | Library sort on open.                                    |

## Extras record (new, separate from the library)

```ts
interface Extras {
  v: 1;
  workspaces: Workspace[]; // { id, name, createdAt, profileId? }
  blocks: Block[]; // { id, key, title, body, workspace?, localOnly?, createdAt, updatedAt }
  profiles: VariableProfile[]; // { id, name, values: Record<key, string> }
  localKeys: string[]; // variable keys whose values stay on this device
  workflows: Workflow[]; // { id, name, description?, workspace?, steps, createdAt, updatedAt }
  savedSearches: SavedSearch[];
  siteRules: SiteRule[]; // { host, paused?, trigger?, workspace?, categories? }
  updatedAt: number;
}
```

`WorkflowStep`: `{ id, title, promptId?, text?, optional?, notes? }`.

Limits (`EXTRAS_LIMITS` in `extras.ts`): 50 workspaces, 200 blocks (20,000 characters each),
10 profiles, 100 variables (2,000 characters each), 100 workflows of up to 50 steps, 50 saved
searches, 200 site rules.

Keys: block keys match `^[a-z0-9][a-z0-9-]{0,47}$`, variable keys `^[a-z0-9][a-z0-9_-]{0,39}$`.

Device-only parts (`localOnly` blocks and the values of `localKeys`) are split out by
`splitExtras` and written only to the local layer.

## Device-local records

| Key               | Content                                                                                             |
| ----------------- | --------------------------------------------------------------------------------------------------- |
| `pv:hist`         | `HistoryEntry[]`: `{ id, at }`, newest first, at most 300, pruned by `historyDays`.                 |
| `pv:recent-q`     | Up to 8 recent library searches.                                                                    |
| `pv:x:runs`       | `Record<workflowId, WorkflowRun>`: `{ workflowId, step, done[], skipped[], startedAt, updatedAt }`. |
| `pv:x:active`     | `{ workspaceId, profileId }` for this device.                                                       |
| `pv:capture`      | Pending Quick Capture: `{ text (max 100,000), url?, pageTitle?, at, draft? }`.                      |
| `pv:editor-draft` | Unsaved editor draft, now including `workspace`.                                                    |

## Template syntax (additions)

| Syntax                                                                | Meaning                                                                          |
| --------------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| `{{block:key}}`                                                       | Reusable block text.                                                             |
| `{{profile.key}}`                                                     | Value from the active profile; filters allowed (`{{profile.name\|upper}}`).      |
| `{{name!}}`                                                           | Required field.                                                                  |
| `{{name:bool}}`, `{{name:number}}`, `{{name:date}}`                   | Checkbox, number, date fields.                                                   |
| `{{#if name}}...{{else}}...{{/if}}`, `{{#unless name}}...{{/unless}}` | Conditionals on a field being filled.                                            |
| `{{name\|upper}}`                                                     | Filters: `upper`, `lower`, `capitalize`, `trim`.                                 |
| `{{@selection}}`, `{{@language}}`                                     | Selected text on the page (read only when the prompt uses it), browser language. |

## File formats

**Backup (`prompt-vault-export-*.json`)**: the 1.1 format plus an optional top-level `extras`
object. 1.1 ignores the extra key, so a 1.2 backup still restores prompts there.

**Encrypted backup**: `{ format: "prompt-vault-encrypted", v: 1, kdf: { PBKDF2, SHA-256,
600000, salt }, cipher: { AES-GCM, iv }, data }`.

**Prompt pack (`prompt-vault-pack-*.json`)**:

```json
{ "format": "prompt-vault-pack", "version": 1, "name": "...", "description": "...",
  "createdAt": "ISO date",
  "prompts":    [{ "id", "title", "body", "category", "tags", "shortcut?" }],
  "categories": [{ "id", "name" }],
  "blocks":     [{ "key", "title", "body" }],
  "variables":  ["names only, never values"] }
```

**CSV**: columns `title, body, category, tags, shortcut, pinned, workspace`; tags separated by
commas; cells that start with `= + - @`, tab or CR are prefixed with `'`.
