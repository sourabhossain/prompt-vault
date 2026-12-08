# Agent instructions: Prompt Vault

These are standing rules for every development session in this project.

## Git and release workflow

Git management is the owner's responsibility. Product quality, implementation, testing and
verification are the agent's responsibility.

- Never run `git commit`, and never stage, push, amend, reset, rebase or force push.
- Do not write or propose commit messages unless the owner explicitly asks for one.
- Do not ask for approval to commit, and do not remind the owner to commit.
- Do not pause other approved development or testing work while waiting for a commit.
- Never upload, publish or permanently delete anything without the owner's approval. Move old
  or invalid build artifacts to `release/superseded/` or `release/quarantine/` instead of
  deleting them.
- A final release package needs a clean committed tree (`npm run verify:package -- --release`).
  If that blocks a task, say so once. Build the package and run strict release verification
  only after the owner has committed and asks for it.

## Report at the end of a task

Report only:

- What work was completed.
- What was changed.
- Which problems were fixed.
- Testing and verification results.
- Remaining issues and limitations.
- The real production readiness status.

## Project rules

- No em dash (U+2014) anywhere; `npm run lint` enforces it.
- Never present local-fixture tests as real-site tests, AI review of Bangla as native review,
  or automated axe results as full WCAG compliance.
- Do not raise a quality score without real human verification evidence.
- No new network requests, permissions, telemetry, remote code or `eval`.
- No AI model download without the owner's approval.
