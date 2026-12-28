# Prompt Vault Privacy Policy

_Last updated: 2026-12-24 · Applies to Prompt Vault version 1.3.0_

Prompt Vault is a browser extension that saves reusable text prompts and inserts them into the
text box you are typing in. This policy explains exactly what the extension does with your
data. In short: **your data stays in your browser. Prompt Vault has no servers, sends nothing
to us, and contains no analytics or third-party code.**

## What the extension stores, and where

| Data                                                                                                                                                                                                                                                                               | Where it lives                                                    | Leaves this device?                                                                                                                |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| Prompts, categories, settings                                                                                                                                                                                                                                                      | `chrome.storage.sync` (or `chrome.storage.local` if sync is full) | Only through **your own** Chrome Sync, to your own signed-in devices, if you have Chrome Sync turned on. Never to us.              |
| Prompts marked **Keep on this device only**                                                                                                                                                                                                                                        | `chrome.storage.local`                                            | **No.** Never written to sync.                                                                                                     |
| Usage counts, per-site ranking, weekly insert totals                                                                                                                                                                                                                               | `chrome.storage.local`                                            | No.                                                                                                                                |
| Earlier versions of edited prompts (history)                                                                                                                                                                                                                                       | `chrome.storage.local`                                            | No.                                                                                                                                |
| Last values typed into a prompt's fill-in form (if **Remember values** is on)                                                                                                                                                                                                      | `chrome.storage.local`                                            | No. You can turn this off and clear it in Settings.                                                                                |
| A last-good copy of the whole library, used to repair an interrupted sync write                                                                                                                                                                                                    | `chrome.storage.local`                                            | No. Replaced on every save.                                                                                                        |
| When two of your devices saved at almost the same time and Chrome Sync kept the other device's copy: your lost edits (kept in Earlier versions) and prompts that would have vanished (added back as **Keep on this device only**), plus a short marker while a save is in progress | `chrome.storage.local`                                            | **No.** Never written back to sync. Recovered prompts stay on this device until you choose to sync them.                           |
| Selected text you chose to save as a new prompt (draft)                                                                                                                                                                                                                            | `chrome.storage.local`                                            | No. Removed once you open it in the editor.                                                                                        |
| Unsaved editor draft and pending Quick Capture text (with the page's address, without anything after `?` or `#`, and its title)                                                                                                                                                    | `chrome.storage.local`                                            | No. Kept until you save or discard it, so a restart does not lose it. Listed on the Privacy page with **Clear**.                   |
| A small error log (event names only, never prompt text or page content)                                                                                                                                                                                                            | `chrome.storage.session`                                          | No. Cleared when the browser closes.                                                                                               |
| Undo list: copies of the prompts, blocks and values your last 20 changes touched (up to 30 minutes), so Undo still works after a page reload                                                                                                                                       | `chrome.storage.session` (memory only, never written to disk)     | No. Never synced. Cleared when the browser closes or the extension is updated or reloaded, and with **Clear** on the Privacy page. |
| Blocks, workspaces, variable profiles, workflows, saved searches, site rules                                                                                                                                                                                                       | Same place as your prompts (sync, or local if sync is full)       | Only through **your own** Chrome Sync, like prompts. Never to us.                                                                  |
| Blocks and variable values marked **Keep on this device only**                                                                                                                                                                                                                     | `chrome.storage.local`                                            | **No.** Never written to sync and never included in a prompt pack.                                                                 |
| Usage history (which prompt, and when; never what you typed or the page) and recent searches                                                                                                                                                                                       | `chrome.storage.local`                                            | No. Kept 7 to 365 days (you choose). Can be switched off and cleared on the Privacy page.                                          |
| Workflow progress, this device's active workspace and profile                                                                                                                                                                                                                      | `chrome.storage.local`                                            | No.                                                                                                                                |
| Site rules store a hostname only (for example `example.com`)                                                                                                                                                                                                                       | With the extras above                                             | Only through your own Chrome Sync.                                                                                                 |
| Trash                                                                                                                                                                                                                                                                              | Same place as the prompt                                          | Same as the prompt. Items in the Trash are permanently deleted after 30 days, or immediately when you choose **Delete forever**.   |

## What the extension does NOT do

- **No servers, no network requests.** Prompt Vault has no backend and works fully offline.
- **No analytics, tracking or advertising.** No telemetry and no third-party code. The
  production build enforces a strict Content Security Policy (`script-src 'self'`,
  `connect-src 'self'`), so no remote code can run and the extension's pages cannot contact any
  server.
- **No accounts.** There is nothing to sign up for.
- **No selling or sharing of data.** We never receive your data, so there is nothing to sell
  or share.
- **No reading of pages.** The content script reads only the few characters right before your
  cursor in the field you are typing in, to detect the trigger (for example `//`), and writes
  only the prompt text you choose. It does not collect or transmit page content.
- **No activity in sensitive fields.** The extension stays inactive in fields it recognizes as
  password, one-time-code, PIN or payment-card fields, by their type, `autocomplete` value or
  common names and labels. This is a heuristic: a field that carries none of these hints cannot
  be recognized, so never keep card numbers or passwords in prompts.

## Protecting sensitive content

- **Secret warning.** When you save a prompt, Prompt Vault checks it **on your device** for
  things that look like payment card numbers, API keys, private keys or passwords. If it finds
  any, it warns you and offers **Keep on this device only**, so the prompt is not synced.
  Nothing is sent anywhere to perform this check. Do not store payment card data, passwords or
  other credentials in prompts. Use a password manager for those.
- **Clipboard.** The clipboard is read **only** when you insert a prompt that contains the
  `{{clipboard}}` placeholder, at that moment, as part of your action. Such a prompt always
  opens the fill-in form first, and its preview is **masked** until you choose **Show**. The clipboard is written only when you
  choose **Copy**, or as a fallback when a page does not accept inserted text. The extension
  never watches the clipboard in the background. Because the read happens in the page you are
  typing in, Chrome may ask whether _that site_ can see copied text; if you block it, the
  placeholder stays empty.
- **Selected text.** **Save selection to Prompt Vault** (right-click menu, keyboard shortcut or
  the popup's capture button) opens Quick Capture with the selected text, only when you choose
  it. The page address is saved with the prompt only if you switch on **Keep the page it came
  from**, and then without anything after `?` or `#`, which often carry tokens. A kept address
  is part of the prompt, so it syncs with it unless the prompt is kept on this device only. An unsaved
  capture is kept on this device for at most 7 days. A prompt that contains `{{@selection}}`
  reads the selected text on the page at the moment you insert it. Selected text is never read
  from password or one-time-code fields. On a site your administrator has disabled, Quick
  Capture opens empty and takes nothing from the page.
- **Page address in prompts.** `{{@url}}` inserts the page address without anything after `?`
  or `#`; only `{{@url:full}}` inserts the whole address. **Fill in and copy** in the toolbar
  popup and side panel reads the active tab's title for `{{@title}}`, and its address for
  `{{@url}}` only on web pages, when you open the form. Values typed into that form or into a
  workflow step's fields are kept in memory only and never saved.
- **Global variables are not a password manager.** Values such as your name or company are
  stored like prompts, unencrypted. Prompt Vault warns you if a value looks like a password or
  key. Never store passwords, API keys or card numbers there.
- **Prompt packs** are for sharing and leave out device-only prompts and blocks, usage data,
  history and variable values.
- **Remember values** never stores a value from a field named like a password, PIN, one-time
  code, token or API key, or a value that looks like a card number, a key, a password written
  as `password=…` or in JSON, an `Authorization` header or a database address with a password.
- **CSV export** puts an apostrophe before cells that start with `=`, `+`, `-` or `@`, so a
  spreadsheet cannot run them as formulas. Its **Device only** column keeps that setting, so a
  device-only prompt stays off Chrome Sync when the file is imported again.

## Optional features

- **On-device AI (Improve, Suggest a variation, Suggest title, Suggest tags).** These buttons
  use Chrome's built-in AI model (the Prompt API), which runs **locally on your device**. They
  appear only where Chrome provides that model, and run only when you click one. Prompt Vault
  sends no text to any online AI service and never falls back to one. If the model is not on
  your computer yet, the editor says so: the first click makes **Chrome** download its model
  from Google (a one-time download Chrome manages, which can be large). While Chrome downloads,
  the editor shows its progress and a **Stop** button. Your prompt text is not part of that
  download.
- **Encrypted backups.** **Export (encrypted)** protects the backup file with a passphrase you
  choose (AES-256-GCM, with the key derived using PBKDF2-SHA-256). The passphrase is never
  stored. If you forget it, the file cannot be recovered.
- **Share codes.** A share code is the prompt's title, text, tags and shortcut, encoded as
  text. It is created on your device and does not include your usage data. Anyone you give the
  code to can read the prompt, so share it the way you would share the text itself. No server
  is involved.

## Managed (enterprise) policy

If your organization manages your browser, an administrator can set policies through
`chrome.storage.managed`: turn off sync for prompts, force sites onto the blocklist, turn off
**Remember values**, or turn off the `{{clipboard}}` placeholder. These policies are read-only
for the extension and only ever **reduce** what it does. When sync is turned off by policy,
Prompt Vault moves the library that was already in Chrome Sync to this device on first use and
then removes it from Chrome Sync. If a policy read fails, the last policy read is kept.

## Permissions and why they are needed

- **storage**: to save your prompts, categories and settings in the browser's extension
  storage.
- **contextMenus**: to add the single **Save selection to Prompt Vault** right-click item.
- **sidePanel**: to offer your library in Chrome's side panel, which you open yourself.
- **scripting**: right after you install or update Prompt Vault, to start it in the tabs you
  already have open, so you don't need to reload them. It runs the extension's own bundled
  script, never code from the internet.
- **Host access to all sites (`<all_urls>`)**: so the trigger can work in the text box you
  are using on the sites you visit. You can turn the extension off for any site in
  **Settings → Blocked sites**.

## Your control over your data

You can edit or delete any prompt, empty the Trash, clear remembered form values, export
everything (plain or encrypted), or remove all extension data by uninstalling Prompt Vault.

## Changes to this policy

If this policy changes, the updated version will be published at the same location with a new
"Last updated" date and noted in the changelog.

## Contact

Questions about this policy can be sent to the developer through the extension's listing page
or the project's issue tracker.
