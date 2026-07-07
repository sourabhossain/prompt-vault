// Copy a prompt's BODY to the system clipboard. This is distinct from "duplicate" (which
// clones the prompt inside the vault): copying puts the raw template text on the clipboard.
//
// Rules (both unit-tested):
//   • {{name}} / {{clipboard}} placeholders are copied VERBATIM — resolving them would need
//     the fill-in form, but a user copying a prompt usually wants the reusable template.
//   • {{cursor}} is stripped — it marks a caret position and is meaningless outside insertion.
//
// Copying deliberately does NOT touch usageCount / lastUsedAt: "usage" means insertion.

const CURSOR_TOKEN = /\{\{\s*cursor\s*\}\}/g;

/** The exact text a copy places on the clipboard: {{cursor}} removed, everything else kept. */
export function clipboardText(body: string): string {
  return body.replace(CURSOR_TOKEN, '');
}

export interface CopyResult {
  ok: boolean;
  error?: string;
}

/** Write the prompt body (minus {{cursor}}) to the clipboard. Never throws. */
export async function copyPromptBody(prompt: { body: string }): Promise<CopyResult> {
  try {
    await navigator.clipboard.writeText(clipboardText(prompt.body));
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) };
  }
}
