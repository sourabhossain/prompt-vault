// DOM/file glue for import & export, shared by the options page and the toolbar popup.
// The pure logic (versioning, strict validation, merge modes) lives in importExport.ts and
// the storage repository; this module only builds the download blob and parses a picked file,
// so every surface triggers import/export identically (no duplication).

import { buildExport, IMPORT_LIMITS, validateImport } from './importExport';
import { decryptJson, encryptJson, isEncryptedEnvelope, type EncryptedEnvelope } from './crypto';
import { normalizeExtras } from './extras';
import type { Category, Extras, Prompt, Settings } from './types';

type ExportData = {
  prompts: Prompt[];
  categories: Category[];
  settings: Settings;
  /** Workspaces, blocks, profiles, workflows, saved searches and site rules (v1.2+). */
  extras?: Extras;
};

/** Download any text file (CSV, Markdown, plain text, packs). */
export function downloadText(
  content: string,
  filename: string,
  mime = 'text/plain;charset=utf-8',
  doc: Document = document,
): void {
  triggerDownload(content, filename, doc, mime);
}

export function fileStamp(): string {
  return new Date().toISOString().slice(0, 10);
}

function triggerDownload(
  content: string,
  filename: string,
  doc: Document,
  mime = 'application/json',
): void {
  const blob = new Blob([content], { type: mime });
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

const stamp = fileStamp;

/** The backup file: the library, plus the workspace extras when given. */
function withExtras(data: ExportData): object {
  const file = buildExport(data, new Date().toISOString());
  // Older versions ignore the extra key, so a 1.2 backup still restores prompts there.
  return data.extras ? { ...file, extras: data.extras } : file;
}

/** Serialize the library to a pretty JSON file and trigger a browser download. */
export function downloadExport(data: ExportData, doc: Document = document): void {
  const file = withExtras(data);
  triggerDownload(JSON.stringify(file, null, 2), `prompt-vault-export-${stamp()}.json`, doc);
}

/** Same as downloadExport, but the file is encrypted with a passphrase (AES-GCM). */
export async function downloadEncryptedExport(
  data: ExportData,
  passphrase: string,
  doc: Document = document,
): Promise<void> {
  const file = withExtras(data);
  const envelope = await encryptJson(file, passphrase);
  triggerDownload(JSON.stringify(envelope), `prompt-vault-export-${stamp()}.encrypted.json`, doc);
}

export type ImportParse =
  | {
      ok: true;
      data: { prompts: Prompt[]; categories: Category[]; settings: Settings; extras?: Extras };
    }
  /** The file is a valid encrypted backup; call decryptImport with the passphrase. */
  | { ok: false; kind: 'encrypted'; envelope: EncryptedEnvelope; error: string }
  // `kind` lets each surface phrase the distinct failures in its own words.
  | { ok: false; kind: 'invalid-json' | 'invalid-data' | 'too-large'; error: string };

function validated(raw: unknown): ImportParse {
  const result = validateImport(raw);
  if (!result.ok) return { ok: false, kind: 'invalid-data', error: result.error };
  const extrasRaw = (raw as { extras?: unknown }).extras;
  return extrasRaw && typeof extrasRaw === 'object'
    ? { ok: true, data: { ...result.data, extras: normalizeExtras(extrasRaw) } }
    : { ok: true, data: result.data };
}

/** Read a picked file, parse JSON, and run the strict whole-file validation. */
export async function readImportFile(file: File): Promise<ImportParse> {
  if (file.size > IMPORT_LIMITS.FILE_BYTES) {
    return { ok: false, kind: 'too-large', error: 'file is larger than 16 MB' };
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

/**
 * Decrypt an encrypted backup and validate it. Only a failed authentication check asks for the
 * passphrase again; a damaged or unsupported file is reported as invalid data.
 */
export async function decryptImport(
  envelope: EncryptedEnvelope,
  passphrase: string,
): Promise<ImportParse | { ok: false; kind: 'wrong-passphrase'; error: string }> {
  let raw: unknown;
  try {
    raw = await decryptJson(envelope, passphrase);
  } catch (e) {
    const reason = e instanceof Error ? e.message : String(e);
    if (reason === 'wrong-passphrase') {
      return { ok: false, kind: 'wrong-passphrase', error: 'wrong passphrase or damaged file' };
    }
    const error =
      reason === 'unsupported-format'
        ? 'it was made by a newer version of Prompt Vault'
        : 'the encrypted file is damaged';
    return { ok: false, kind: 'invalid-data', error };
  }
  return validated(raw);
}
