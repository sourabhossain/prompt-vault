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

// A rounded-square background with two parallel forward-slash strokes ("//").
function pixel(x, y, size) {
  const radius = size * 0.22;
  // Rounded-corner mask: transparent outside the rounded square.
  const inCorner = (cx, cy) => (x - cx) ** 2 + (y - cy) ** 2 > radius ** 2;
  if (
    (x < radius && y < radius && inCorner(radius, radius)) ||
    (x > size - radius && y < radius && inCorner(size - radius, radius)) ||
    (x < radius && y > size - radius && inCorner(radius, size - radius)) ||
    (x > size - radius && y > size - radius && inCorner(size - radius, size - radius))
  ) {
    return [0, 0, 0, 0];
  }

  // Two "/" strokes: a forward slash lies along constant (x + y). Clip to a central band.
  const stroke = Math.max(1.2, size * 0.12);
  const margin = size * 0.24;
  const s = x + y;
  const onSlash =
    (Math.abs(s - size * 0.62) <= stroke / 2 || Math.abs(s - size * 0.98) <= stroke / 2) &&
    x >= margin &&
    x <= size - margin &&
    y >= margin &&
    y <= size - margin;

  const [r, g, b] = onSlash ? WHITE : GREEN;
  return [r, g, b, 255];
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
