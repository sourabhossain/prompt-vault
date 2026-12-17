// Passphrase-encrypted backups using only the Web Crypto API (no dependency, no network).
//   key  = PBKDF2-SHA-256(passphrase, 16-byte random salt, 600 000 iterations) → AES-256
//   data = AES-GCM(key, 12-byte random IV, UTF-8 JSON)   (GCM authenticates: tampering fails)
// The envelope is self-describing so future versions can raise the work factor.

export const ENCRYPTED_FORMAT = 'prompt-vault-encrypted';
const ITERATIONS = 600_000;

export interface EncryptedEnvelope {
  format: typeof ENCRYPTED_FORMAT;
  v: 1;
  kdf: { name: 'PBKDF2'; hash: 'SHA-256'; iterations: number; salt: string };
  cipher: { name: 'AES-GCM'; iv: string };
  data: string;
}

function b64(bytes: Uint8Array): string {
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin);
}

function unb64(text: string): Uint8Array<ArrayBuffer> {
  const bin = atob(text);
  const out = new Uint8Array(new ArrayBuffer(bin.length));
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function deriveKey(
  passphrase: string,
  salt: Uint8Array<ArrayBuffer>,
  iterations: number,
): Promise<CryptoKey> {
  const material = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(passphrase),
    'PBKDF2',
    false,
    ['deriveKey'],
  );
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', hash: 'SHA-256', salt, iterations },
    material,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

export function isEncryptedEnvelope(raw: unknown): raw is EncryptedEnvelope {
  return (
    typeof raw === 'object' &&
    raw !== null &&
    (raw as { format?: unknown }).format === ENCRYPTED_FORMAT
  );
}

/** Minimum passphrase length, in characters, for an encrypted backup. */
export const MIN_PASSPHRASE_CHARS = 8;

export async function encryptJson(
  value: unknown,
  passphrase: string,
  iterations = ITERATIONS,
): Promise<EncryptedEnvelope> {
  // The export dialog enforces this too; checked here so no caller can produce a weak file.
  if ([...passphrase].length < MIN_PASSPHRASE_CHARS) throw new Error('passphrase-too-short');
  const salt = crypto.getRandomValues(new Uint8Array(new ArrayBuffer(16)));
  const iv = crypto.getRandomValues(new Uint8Array(new ArrayBuffer(12)));
  const key = await deriveKey(passphrase, salt, iterations);
  const plaintext = new TextEncoder().encode(JSON.stringify(value));
  const cipher = new Uint8Array(
    await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, plaintext),
  );
  return {
    format: ENCRYPTED_FORMAT,
    v: 1,
    kdf: { name: 'PBKDF2', hash: 'SHA-256', iterations, salt: b64(salt) },
    cipher: { name: 'AES-GCM', iv: b64(iv) },
    data: b64(cipher),
  };
}

/**
 * Throws Error('wrong-passphrase') when the passphrase is wrong or the file was altered after
 * it was written, Error('unsupported-format') for a format this version does not read, and
 * Error('damaged-file') when the envelope's fields are not valid base64 or numbers.
 */
export async function decryptJson(
  envelope: EncryptedEnvelope,
  passphrase: string,
): Promise<unknown> {
  if (envelope.v !== 1 || envelope.kdf?.name !== 'PBKDF2' || envelope.cipher?.name !== 'AES-GCM') {
    throw new Error('unsupported-format');
  }
  let salt: Uint8Array<ArrayBuffer>;
  let iv: Uint8Array<ArrayBuffer>;
  let data: Uint8Array<ArrayBuffer>;
  try {
    salt = unb64(envelope.kdf.salt);
    iv = unb64(envelope.cipher.iv);
    data = unb64(envelope.data);
  } catch {
    throw new Error('damaged-file');
  }
  if (!Number.isFinite(envelope.kdf.iterations)) throw new Error('damaged-file');
  const iterations = Math.min(Math.max(envelope.kdf.iterations, 100_000), 5_000_000);
  const key = await deriveKey(passphrase, salt, iterations);
  let plain: ArrayBuffer;
  try {
    plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, data);
  } catch {
    throw new Error('wrong-passphrase');
  }
  return JSON.parse(new TextDecoder().decode(plain)) as unknown;
}
