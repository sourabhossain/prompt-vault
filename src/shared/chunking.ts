import { SAFE_CHUNK_BYTES } from './constants';
import type { ChunkRecord } from './types';

/** UTF-8 byte length of a single Unicode code point (1..4). */
function codePointUtf8Length(cp: number): number {
  if (cp <= 0x7f) return 1;
  if (cp <= 0x7ff) return 2;
  if (cp <= 0xffff) return 3;
  return 4;
}

/** UTF-8 byte length of a string, counted by code point (no buffer allocation). */
export function utf8ByteLength(str: string): number {
  let bytes = 0;
  for (const ch of str) {
    bytes += codePointUtf8Length(ch.codePointAt(0)!);
  }
  return bytes;
}

/**
 * Bytes a code point takes once Chrome serializes a stored string value to JSON (that is how
 * chrome.storage.sync measures QUOTA_BYTES_PER_ITEM: key length + JSON of the value). Chunks
 * hold already-serialized JSON, so every quote and backslash is escaped a second time; control
 * characters, `<` and U+2028/2029 become \uXXXX in Chromium's JSON writer. Counted
 * conservatively so a chunk can never exceed the per-item quota whatever the prompt contains.
 */
function jsonCodePointLength(cp: number): number {
  if (cp === 0x22 || cp === 0x5c) return 2; // \" and \\
  if (cp === 0x08 || cp === 0x09 || cp === 0x0a || cp === 0x0c || cp === 0x0d) return 2;
  if (cp < 0x20 || cp === 0x3c || cp === 0x7f || cp === 0x2028 || cp === 0x2029) return 6;
  if (cp >= 0xd800 && cp <= 0xdfff) return 6; // lone surrogate
  return codePointUtf8Length(cp);
}

/** Bytes `str` takes inside a JSON-serialized chrome.storage value (without the quotes). */
export function jsonStringByteLength(str: string): number {
  let bytes = 0;
  for (const ch of str) bytes += jsonCodePointLength(ch.codePointAt(0)!);
  return bytes;
}

/**
 * Split a serialized string into chunks whose stored size (each code point counted as Chrome
 * counts it in the JSON of the value, see jsonCodePointLength) never exceeds `maxBytes`.
 *
 * Splitting happens on Unicode code-point boundaries (never between the high and low
 * halves of a surrogate pair), so every chunk is a valid standalone string and simple
 * concatenation reproduces the input exactly. This is what lets astral-plane characters
 * (emoji, etc.) that straddle a chunk boundary survive a round-trip intact.
 *
 * @throws if maxBytes < 4 (a single code point can be up to 4 UTF-8 bytes).
 */
export function splitIntoChunks(serialized: string, maxBytes: number = SAFE_CHUNK_BYTES): string[] {
  if (maxBytes < 6) {
    throw new Error(`maxBytes must be >= 6 to hold any single escaped code point, got ${maxBytes}`);
  }

  const chunks: string[] = [];
  let current = '';
  let currentBytes = 0;

  for (const ch of serialized) {
    const chBytes = jsonCodePointLength(ch.codePointAt(0)!);
    if (currentBytes + chBytes > maxBytes && current.length > 0) {
      chunks.push(current);
      current = '';
      currentBytes = 0;
    }
    current += ch;
    currentBytes += chBytes;
  }

  if (current.length > 0) chunks.push(current);
  // A payload that serializes to "" still needs one (empty) chunk so chunkCount is >= 1.
  if (chunks.length === 0) chunks.push('');
  return chunks;
}

/** 32-bit FNV-1a over UTF-16 code units, as 8 hex digits (integrity check, not security). */
export function contentHash(str: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

/** Wrap raw string slices into writeId-stamped, ordered chunk records. */
export function toChunkRecords(slices: string[], writeId: number): ChunkRecord[] {
  return slices.map((d, i) => ({ w: writeId, i, d }));
}

export type AssembleResult =
  | { ok: true; serialized: string }
  | { ok: false; reason: 'count-mismatch' | 'missing-chunk' | 'writeid-mismatch' | 'out-of-order' };

/**
 * writeId consistency check + reassembly.
 *
 * Validates a set of chunk records against the expected writeId and count, then
 * concatenates them back into the serialized string. Any inconsistency (a leftover
 * chunk from a previous generation (wrong writeId), a missing chunk from an
 * interrupted write, or a wrong count) fails the check so the caller can fall back
 * to the last-known-good cache instead of returning corrupt data.
 */
export function validateAndAssemble(
  chunks: ReadonlyArray<ChunkRecord | undefined>,
  expectedWriteId: number,
  expectedCount: number,
): AssembleResult {
  if (chunks.length !== expectedCount) {
    return { ok: false, reason: 'count-mismatch' };
  }

  let serialized = '';
  for (let i = 0; i < expectedCount; i++) {
    const rec = chunks[i];
    if (!rec) return { ok: false, reason: 'missing-chunk' };
    if (rec.w !== expectedWriteId) return { ok: false, reason: 'writeid-mismatch' };
    if (rec.i !== i) return { ok: false, reason: 'out-of-order' };
    serialized += rec.d;
  }
  return { ok: true, serialized };
}
