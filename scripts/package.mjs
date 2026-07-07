// Produces prompt-vault-<version>.zip from dist/ for Chrome Web Store submission.
// Run AFTER `npm run build` (the `package` npm script chains them). No new dependencies:
// uses the system `zip`/`unzip` (Info-ZIP), which ship on macOS and Linux. On Windows use
// WSL or Git Bash. The script fails loudly if the zip is missing files, contains sourcemaps,
// or contains OS junk — the store rejects surprises, so we catch them here.

import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const dist = join(root, 'dist');
const version = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).version;
const zipName = `prompt-vault-${version}.zip`;
const zipPath = join(root, zipName);

const JUNK = /(^|\/)(\.DS_Store|Thumbs\.db|__MACOSX)/;
const SOURCEMAP = /\.map$/;

function fail(msg) {
  console.error(`[package] FAIL: ${msg}`);
  process.exit(1);
}

if (!existsSync(dist)) fail('dist/ not found — run `npm run build` first.');

// 1. Enumerate the RUNTIME files dist should ship: everything except sourcemaps (the page
//    build emits .map files for local debugging; they are non-runtime and must not ship) and
//    OS junk. This is exactly the set the zip is expected to contain.
function walk(dir) {
  const out = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const abs = join(dir, entry.name);
    const rel = relative(dist, abs);
    if (JUNK.test(rel) || SOURCEMAP.test(rel)) continue;
    if (entry.isDirectory()) out.push(...walk(abs));
    else out.push(rel);
  }
  return out;
}
const distFiles = walk(dist);

// 2. manifest.json must sit at the zip root.
if (!distFiles.includes('manifest.json')) fail('manifest.json is not at dist/ root.');
const manifest = JSON.parse(readFileSync(join(dist, 'manifest.json'), 'utf8'));

// 3. Every file the manifest references must exist in dist.
const referenced = new Set();
(function collect(node) {
  if (typeof node === 'string') {
    if (/\.(png|js|css|html|json)$/.test(node)) referenced.add(node.replace(/^\//, ''));
  } else if (Array.isArray(node)) node.forEach(collect);
  else if (node && typeof node === 'object') Object.values(node).forEach(collect);
})(manifest);

for (const ref of referenced) {
  if (!existsSync(join(dist, ref)))
    fail(`manifest references "${ref}" but it is missing from dist/.`);
}

// 4. Build the zip (relative paths, manifest.json at root), excluding maps + junk.
rmSync(zipPath, { force: true });
execFileSync(
  'zip',
  ['-r', '-X', '-q', zipPath, '.', '-x', '*.map', '*.DS_Store', '*Thumbs.db', '__MACOSX*'],
  { cwd: dist, stdio: 'inherit' },
);

// 5. Read the zip back and assert its contents exactly match the expected file set.
const listed = execFileSync('unzip', ['-Z1', zipPath], { encoding: 'utf8' })
  .split('\n')
  .map((l) => l.trim())
  .filter((l) => l && !l.endsWith('/')); // drop dir entries

const expected = new Set(distFiles);
const actual = new Set(listed);
const extra = [...actual].filter((f) => !expected.has(f));
const missing = [...expected].filter((f) => !actual.has(f));
if (extra.length) fail(`zip contains unexpected entries: ${extra.join(', ')}`);
if (missing.length) fail(`zip is missing expected entries: ${missing.join(', ')}`);
if (listed.some((f) => SOURCEMAP.test(f) || JUNK.test(f)))
  fail('zip contains a sourcemap or OS junk file.');

const kb = (statSync(zipPath).size / 1024).toFixed(1);
console.log(`[package] OK: ${zipName} — ${listed.length} files, ${kb} KB, manifest.json at root.`);
