# Prompt Vault — Privacy Policy

_Last updated: 2026-07-07 · Applies to Prompt Vault version 1.0.0_

Prompt Vault is a browser extension that saves reusable text prompts and inserts them into
editable fields. This policy explains exactly what the extension does and does not do with
your data. In plain terms: **everything stays on your device, and nothing is ever sent to us
or to anyone else.**

## What data the extension stores

- **Your prompts, categories, and settings.** These are saved using the browser's built-in
  extension storage (`chrome.storage`). When Chrome Sync is enabled on your browser account,
  the browser itself may sync this data across your own signed-in devices — this happens
  entirely within your browser account and never passes through any server operated by us.
  If the data exceeds the sync quota, it is stored locally on the device instead.

## What the extension does NOT do

- **No servers.** Prompt Vault has no backend. It makes no network requests and works fully
  offline.
- **No analytics or tracking.** There is no telemetry, no usage tracking, no advertising, and
  no third‑party code.
- **No accounts.** There is no sign-up or login.
- **No selling or sharing of data.** We never collect your data, so there is nothing to sell
  or share.
- **No reading of page content.** The content script only reads the small amount of text
  immediately around your cursor in the field you are typing in, solely to detect the slash
  trigger and to insert the prompt text you choose. It does not read, collect, or transmit
  the contents of the pages you visit.

## Clipboard access

The clipboard is accessed **only in response to an explicit action you take**, and only in
that moment:

- When you insert a prompt that contains the `{{clipboard}}` placeholder, the extension reads
  the clipboard once to fill that placeholder.
- When you use **Copy to clipboard** on a prompt, the extension writes that prompt's text to
  the clipboard.

The extension never monitors or reads the clipboard in the background.

## Selected text (“Save selection to Prompt Vault”)

When you right‑click selected text and choose **Save selection to Prompt Vault**, the selected
text is stored locally as a draft and used to pre-fill a new prompt in the options page. This
happens only when you explicitly choose that menu item. The text is handled as plain text and
is never sent anywhere.

## Permissions and why they are needed

- **storage** — to save your prompts, categories, and settings in the browser's extension
  storage.
- **contextMenus** — to add the single “Save selection to Prompt Vault” right-click item.
- **Host access to all sites (`<all_urls>`)** — so the slash trigger works in the text box you
  are already typing in, on any website. The extension only reads text around your cursor to
  detect the trigger and only writes the prompt text you insert. It fetches and runs no remote
  code and makes no network requests.

## Data retention and deletion

Your data lives in your browser's extension storage. You can delete individual prompts at any
time, export everything to a JSON file, or remove all data by uninstalling the extension.

## Changes to this policy

If this policy changes, the updated version will be published at the same location with a new
"last updated" date.

## Contact

Questions about this policy can be directed to the developer via the extension's listing page.
