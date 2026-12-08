# Product Roadmap: Prompt Vault

Prompt Vault stays a private, local prompt workspace: no account, no server, no telemetry. Each
item below keeps that promise.

## Shipped in 1.2.0 (this release)

Quick Capture; workspaces; reusable blocks; global variables and profiles; advanced fields and
conditionals; Visual Prompt Builder; workflows; playground; health check; smart collections and
saved searches; bulk actions with Undo; duplicate detection; per-site controls; context ranking;
template gallery (68); prompt packs; CSV import and export; Markdown and text export; usage
history and Insights; privacy dashboard; on-device AI variations. Details in
FEATURE_IMPLEMENTATION_STATUS.md.

## Next (1.3), from the gaps found in this release

| Item                                                                                 | Why                                           |
| ------------------------------------------------------------------------------------ | --------------------------------------------- |
| Persist the Undo stack for the session (survive a page reload)                       | Undo is in memory today.                      |
| Real-site verification on ChatGPT, Claude, Gemini, Gmail, Google Docs, Notion, Slack | Only local test pages were tested.            |
| Native-speaker review of the 25 Bangla templates and new Bangla strings              | Written without a professional editor.        |
| E2E coverage for Quick Capture, bulk actions, CSV import, packs, workflows           | Unit-tested only.                             |
| Markdown import                                                                      | Export exists; import does not.               |
| Screen-reader pass (NVDA, VoiceOver) on the new views                                | Not tested.                                   |
| A home dashboard combining Insights, Health and recent prompts                       | Insights and Health are separate views today. |

## Later

- Translation through Chrome's Translator API once it covers Bangla, with the same opt-in and
  preview rules as the current AI help.
- Workflow templates in the gallery.
- Per-workspace export.
- Firefox and Edge packages (the code avoids Chrome-only APIs where it can; side panel and
  on-device AI are Chrome-only).

## Not planned

- Cloud accounts, server sync, team sharing through a server.
- Reading AI responses from pages, auto-submitting, background page or clipboard monitoring.
- Telemetry or analytics of any kind.
- Storing secrets: variables are not a password manager and will not be marketed as one.
