// DOM/file glue for import & export, shared by the options page and the toolbar popup.
// The pure logic — versioning, strict validation, skip-duplicate-by-id merge — lives in
// importExport.ts and the storage repository; this module only builds the download blob and
// parses a picked file, so both surfaces trigger import/export identically (no duplication).

import { buildExport, validateImport } from './importExport';
import type { Category, Prompt, Settings } from './types';

/** Serialize the vault to a pretty JSON file and trigger a browser download. */
export function downloadExport(
  data: { prompts: Prompt[]; categories: Category[]; settings: Settings },
  doc: Document = document,
): void {
  const file = buildExport(data, new Date().toISOString());
  const blob = new Blob([JSON.stringify(file, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = doc.createElement('a');
  a.href = url;
  a.download = `prompt-vault-export-${new Date().toISOString().slice(0, 10)}.json`;
  doc.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export type ImportParse =
  | { ok: true; data: { prompts: Prompt[]; categories: Category[]; settings: Settings } }
  // `kind` lets each surface phrase the two distinct failures (unreadable file vs. a
  // readable file that fails strict validation) in its own words.
  | { ok: false; kind: 'invalid-json' | 'invalid-data'; error: string };

/** Read a picked file, parse JSON, and run the strict whole-file validation. */
export async function readImportFile(file: File): Promise<ImportParse> {
  let raw: unknown;
  try {
    raw = JSON.parse(await file.text());
  } catch {
    return { ok: false, kind: 'invalid-json', error: 'file is not valid JSON' };
  }
  const result = validateImport(raw);
  if (!result.ok) return { ok: false, kind: 'invalid-data', error: result.error };
  return { ok: true, data: result.data };
}
