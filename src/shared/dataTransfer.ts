// DOM/file glue for import & export, shared by the options page and the toolbar popup.
// The pure logic — versioning, strict validation, merge modes — lives in importExport.ts and
// the storage repository; this module only builds the download blob and parses a picked file,
// so every surface triggers import/export identically (no duplication).

import { buildExport, IMPORT_LIMITS, validateImport } from './importExport';
import { decryptJson, encryptJson, isEncryptedEnvelope, type EncryptedEnvelope } from './crypto';
import type { Category, Prompt, Settings } from './types';

type ExportData = { prompts: Prompt[]; categories: Category[]; settings: Settings };

function triggerDownload(content: string, filename: string, doc: Document): void {
  const blob = new Blob([content], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = doc.createElement('a');
  a.href = url;
  a.download = filename;
  doc.body.appendChild(a);
  a.click();
  a.remove();
  // Revoke on the next task: revoking synchronously can cancel the download in some builds.
  setTimeout(() => URL.revokeObjectURL(url), 1_000);
}

function stamp(): string {
  return new Date().toISOString().slice(0, 10);
}

/** Serialize the library to a pretty JSON file and trigger a browser download. */
export function downloadExport(data: ExportData, doc: Document = document): void {
  const file = buildExport(data, new Date().toISOString());
  triggerDownload(JSON.stringify(file, null, 2), `prompt-vault-export-${stamp()}.json`, doc);
}

/** Same as downloadExport, but the file is encrypted with a passphrase (AES-GCM). */
export async function downloadEncryptedExport(
  data: ExportData,
  passphrase: string,
  doc: Document = document,
): Promise<void> {
  const file = buildExport(data, new Date().toISOString());
  const envelope = await encryptJson(file, passphrase);
  triggerDownload(JSON.stringify(envelope), `prompt-vault-export-${stamp()}.encrypted.json`, doc);
}

export type ImportParse =
  | { ok: true; data: { prompts: Prompt[]; categories: Category[]; settings: Settings } }
  /** The file is a valid encrypted backup; call decryptImport with the passphrase. */
  | { ok: false; kind: 'encrypted'; envelope: EncryptedEnvelope; error: string }
  // `kind` lets each surface phrase the distinct failures in its own words.
  | { ok: false; kind: 'invalid-json' | 'invalid-data' | 'too-large'; error: string };

function validated(raw: unknown): ImportParse {
  const result = validateImport(raw);
  if (!result.ok) return { ok: false, kind: 'invalid-data', error: result.error };
  return { ok: true, data: result.data };
}

/** Read a picked file, parse JSON, and run the strict whole-file validation. */
export async function readImportFile(file: File): Promise<ImportParse> {
  if (file.size > IMPORT_LIMITS.FILE_BYTES) {
    return { ok: false, kind: 'too-large', error: 'file is larger than 5 MB' };
  }
  let raw: unknown;
  try {
    raw = JSON.parse(await file.text());
  } catch {
    return { ok: false, kind: 'invalid-json', error: 'file is not valid JSON' };
  }
  if (isEncryptedEnvelope(raw)) {
    return { ok: false, kind: 'encrypted', envelope: raw, error: 'passphrase required' };
  }
  return validated(raw);
}

/** Decrypt an encrypted backup and validate it. Wrong passphrase → kind 'invalid-data'. */
export async function decryptImport(
  envelope: EncryptedEnvelope,
  passphrase: string,
): Promise<ImportParse | { ok: false; kind: 'wrong-passphrase'; error: string }> {
  let raw: unknown;
  try {
    raw = await decryptJson(envelope, passphrase);
  } catch {
    return { ok: false, kind: 'wrong-passphrase', error: 'wrong passphrase or damaged file' };
  }
  return validated(raw);
}
