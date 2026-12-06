import { describe, expect, it } from 'vitest';
import {
  jsonStringByteLength,
  splitIntoChunks,
  toChunkRecords,
  utf8ByteLength,
  validateAndAssemble,
} from '../src/shared/chunking';
import type { ChunkRecord } from '../src/shared/types';

/** Detects any UTF-16 lone surrogate (a split emoji half). */
function hasLoneSurrogate(s: string): boolean {
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    if (c >= 0xd800 && c <= 0xdbff) {
      const next = s.charCodeAt(i + 1);
      if (!(next >= 0xdc00 && next <= 0xdfff)) return true; // high surrogate, no low follows
      i++; // valid pair; skip the low half
    } else if (c >= 0xdc00 && c <= 0xdfff) {
      return true; // low surrogate with no preceding high
    }
  }
  return false;
}

describe('utf8ByteLength', () => {
  it('counts UTF-8 bytes per code point', () => {
    expect(utf8ByteLength('a')).toBe(1); // U+0061
    expect(utf8ByteLength('é')).toBe(2); // U+00E9
    expect(utf8ByteLength('€')).toBe(3); // U+20AC
    expect(utf8ByteLength('😀')).toBe(4); // U+1F600 (surrogate pair, 4 bytes)
    expect(utf8ByteLength('a😀€')).toBe(1 + 4 + 3);
  });
});

describe('splitIntoChunks', () => {
  it('rejects a byte budget too small to hold a single code point', () => {
    expect(() => splitIntoChunks('x', 5)).toThrow(/maxBytes must be >= 6/);
  });

  it('keeps every chunk within the byte budget', () => {
    const text = 'The quick brown fox jumps over the lazy dog. '.repeat(100);
    const chunks = splitIntoChunks(text, 64);
    for (const chunk of chunks) {
      expect(utf8ByteLength(chunk)).toBeLessThanOrEqual(64);
    }
    expect(chunks.join('')).toBe(text);
  });

  it('round-trips an empty payload as a single empty chunk', () => {
    expect(splitIntoChunks('', 8)).toEqual(['']);
  });

  // Approved change #2: a multi-byte astral character must never be split across a
  // chunk boundary. We sweep many small budgets so the emoji lands on the boundary at
  // several different offsets, and assert byte-for-byte reassembly with no lone halves.
  it('never splits a surrogate pair across a chunk boundary (round-trip safe)', () => {
    const original = 'ab😀cd🎉ef€gh𝕏ij😀kl'; // mix of 3- and 4-byte chars
    for (let maxBytes = 6; maxBytes <= 16; maxBytes++) {
      const chunks = splitIntoChunks(original, maxBytes);
      // 1. Byte budget respected.
      for (const chunk of chunks) {
        expect(utf8ByteLength(chunk)).toBeLessThanOrEqual(maxBytes);
      }
      // 2. No chunk contains a lone surrogate half.
      for (const chunk of chunks) {
        expect(hasLoneSurrogate(chunk)).toBe(false);
      }
      // 3. Exact reassembly.
      expect(chunks.join('')).toBe(original);
    }
  });

  it('places a 4-byte char at the exact boundary into the next chunk, intact', () => {
    // "aaaaaa" = 6 bytes fills a 6-byte chunk; the emoji (4 bytes) must start a new chunk.
    const chunks = splitIntoChunks('aaaaaa😀', 6);
    expect(chunks).toEqual(['aaaaaa', '😀']);
    expect(chunks[1]).toBe('😀');
    expect(hasLoneSurrogate(chunks[1]!)).toBe(false);
  });
});

describe('chunk size as chrome.storage.sync measures it', () => {
  it('counts the escapes Chrome adds when it serializes a stored string', () => {
    expect(jsonStringByteLength('a')).toBe(1);
    expect(jsonStringByteLength('"')).toBe(2); // \"
    expect(jsonStringByteLength('\\')).toBe(2); // \\
    expect(jsonStringByteLength('\n')).toBe(2);
    expect(jsonStringByteLength('<')).toBe(6); // \u003C in Chromium
    expect(jsonStringByteLength('\u0001')).toBe(6);
    expect(jsonStringByteLength('ক')).toBe(3);
  });

  // Regression: chunks were sized by raw UTF-8 bytes, so JSON-heavy prompts (whose serialized
  // form is full of \" escapes) produced items over the 8,192-byte per-item quota.
  it('keeps every stored item under QUOTA_BYTES_PER_ITEM for quote-heavy content', () => {
    const prompts = Array.from({ length: 12 }, (_v, i) => ({
      id: `p${i}`,
      body: `{"key":"value","list":["a","b"],"html":"<b>x</b>","path":"C:\\\\dir"}\n`.repeat(40),
    }));
    const slices = splitIntoChunks(JSON.stringify(prompts), 7000);
    expect(slices.length).toBeGreaterThan(1);
    for (const [i, d] of toChunkRecords(slices, 123456).entries()) {
      const json = JSON.stringify(d).replace(/</g, '\\u003C');
      expect(`pv:chunk:${i}`.length + new TextEncoder().encode(json).length).toBeLessThan(8192);
    }
    expect(slices.join('')).toBe(JSON.stringify(prompts));
  });
});

describe('validateAndAssemble (writeId consistency check)', () => {
  const recs = (writeIds: number[]): ChunkRecord[] =>
    writeIds.map((w, i) => ({ w, i, d: `part${i}` }));

  it('assembles when writeId and count match', () => {
    const chunks = recs([7, 7, 7]);
    const result = validateAndAssemble(chunks, 7, 3);
    expect(result).toEqual({ ok: true, serialized: 'part0part1part2' });
  });

  it('rejects a chunk from a previous generation (writeId mismatch)', () => {
    const chunks: ChunkRecord[] = [
      { w: 7, i: 0, d: 'a' },
      { w: 6, i: 1, d: 'b' }, // stale
    ];
    expect(validateAndAssemble(chunks, 7, 2)).toEqual({ ok: false, reason: 'writeid-mismatch' });
  });

  it('rejects a missing chunk from an interrupted write', () => {
    const chunks: Array<ChunkRecord | undefined> = [{ w: 7, i: 0, d: 'a' }, undefined];
    expect(validateAndAssemble(chunks, 7, 2)).toEqual({ ok: false, reason: 'missing-chunk' });
  });

  it('rejects a count mismatch', () => {
    expect(validateAndAssemble(recs([7, 7]), 7, 3)).toEqual({
      ok: false,
      reason: 'count-mismatch',
    });
  });

  it('rejects out-of-order chunks', () => {
    const chunks: ChunkRecord[] = [
      { w: 7, i: 1, d: 'a' },
      { w: 7, i: 0, d: 'b' },
    ];
    expect(validateAndAssemble(chunks, 7, 2)).toEqual({ ok: false, reason: 'out-of-order' });
  });

  it('round-trips through toChunkRecords', () => {
    const slices = splitIntoChunks('hello 😀 world', 6);
    const records = toChunkRecords(slices, 42);
    const result = validateAndAssemble(records, 42, records.length);
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.serialized).toBe('hello 😀 world');
  });
});
