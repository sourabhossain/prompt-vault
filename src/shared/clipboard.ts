import { parseVariables } from './variables';

// Copy a prompt's BODY to the system clipboard. This is distinct from "duplicate" (which
// clones the prompt inside the vault): copying puts the raw template text on the clipboard.
//
// Rules (both unit-tested):
//   • {{name}} / {{clipboard}} placeholders are copied VERBATIM; resolving them would need
//     the fill-in form, but a user copying a prompt often wants the reusable template. The
//     popup and side panel offer the form ("Fill in and copy") next to "Copy template" when
//     hasFillIns() is true; everywhere else Copy stays one click.
//   • {{cursor}} is stripped; it marks a caret position and is meaningless outside insertion.
//
// Copying deliberately does NOT touch usageCount / lastUsedAt: "usage" means insertion.

const CURSOR_TOKEN = /\{\{\s*cursor\s*\}\}/g;

/**
 * True when a copy could fill something in: a field, {{clipboard}} or a built-in such as
 * {{@date}}. {{cursor}} alone does not count. Pass the body with blocks and profile variables
 * already expanded.
 */
export function hasFillIns(body: string): boolean {
  const parsed = parseVariables(body);
  return parsed.fields.length > 0 || parsed.hasClipboard || parsed.builtins.length > 0;
}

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
