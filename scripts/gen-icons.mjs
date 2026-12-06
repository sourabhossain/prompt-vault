// Generates the extension icon set (16/32/48/128) with no external dependencies. The
// product signature is a stylized double-slash "//" mark in white on a deep green rounded
// square (the brand accent). Uses only Node built-ins (zlib for IDAT, a hand-rolled CRC32).
import { deflateSync } from 'node:zlib';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([length, typeBuf, data, crc]);
}

// Jamdani green accent (matches --pv-accent #00684a). White // mark reads crisply on it.
const GREEN = [0, 104, 74];
const WHITE = [255, 255, 255];

/** Is (px, py) within `r` of the segment (ax, ay)-(bx, by)? */
function nearSegment(px, py, ax, ay, bx, by, r) {
  const dx = bx - ax;
  const dy = by - ay;
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy)));
  return (px - ax - t * dx) ** 2 + (py - ay - t * dy) ** 2 <= r * r;
}

// A rounded-square background with two parallel forward-slash strokes ("//"), sampled at
// continuous coordinates inside an artwork box (x0, y0, side) so it can be supersampled.
function sample(x, y, x0, y0, side) {
  const u = x - x0;
  const v = y - y0;
  if (u < 0 || v < 0 || u > side || v > side) return null; // transparent padding
  const r = side * 0.22;
  const cx = Math.min(Math.max(u, r), side - r);
  const cy = Math.min(Math.max(v, r), side - r);
  if ((u - cx) ** 2 + (v - cy) ** 2 > r * r) return null; // outside the rounded corners
  // Two equal, parallel slashes with round caps, centred: the product's "//" trigger.
  const w = side * 0.115;
  const onSlash = [0, 0.2].some((dx) =>
    nearSegment(u / side, v / side, 0.3 + dx, 0.73, 0.5 + dx, 0.27, w / side / 2),
  );
  return onSlash ? WHITE : GREEN;
}

// 8x8 supersampling per pixel: smooth, anti-aliased edges with no dependencies.
const SS = 8;
function pixel(x, y, size) {
  // Chrome Web Store: a 128px icon is 96px of artwork with 16px of transparent padding per
  // side. Toolbar sizes use the full square so the mark stays legible at 16px.
  const pad = size === 128 ? 16 : 0;
  const side = size - pad * 2;
  let r = 0;
  let g = 0;
  let b = 0;
  let a = 0;
  for (let i = 0; i < SS; i++) {
    for (let j = 0; j < SS; j++) {
      const c = sample(x + (i + 0.5) / SS, y + (j + 0.5) / SS, pad, pad, side);
      if (!c) continue;
      r += c[0];
      g += c[1];
      b += c[2];
      a += 1;
    }
  }
  if (a === 0) return [0, 0, 0, 0];
  // Colour averaged over covered samples (unpremultiplied); alpha is the coverage.
  return [
    Math.round(r / a),
    Math.round(g / a),
    Math.round(b / a),
    Math.round((a / (SS * SS)) * 255),
  ];
}

function iconPng(size) {
  const signature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // color type: RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const raw = Buffer.alloc((1 + size * 4) * size);
  let o = 0;
  for (let y = 0; y < size; y++) {
    raw[o++] = 0; // filter: none
    for (let x = 0; x < size; x++) {
      const [r, g, b, a] = pixel(x, y, size);
      raw[o++] = r;
      raw[o++] = g;
      raw[o++] = b;
      raw[o++] = a;
    }
  }
  const idat = deflateSync(raw);

  return Buffer.concat([
    signature,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', idat),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

const outDir = join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'icons');
mkdirSync(outDir, { recursive: true });
for (const size of [16, 32, 48, 128]) {
  writeFileSync(join(outDir, `icon-${size}.png`), iconPng(size));
}
console.log(`Wrote icon set to ${outDir}`);
