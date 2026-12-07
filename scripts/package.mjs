// Produces release/prompt-vault-<version>.zip from dist/ for Chrome Web Store submission, plus
// release/prompt-vault-<version>.build.json (version, git commit, dirty flag, content hash,
// SHA-256) and an updated release/SHA256SUMS. Run AFTER `npm run build` (the `package` npm
// script chains them). No new dependencies: uses the system `zip`/`unzip` (Info-ZIP).
//
// Guards, each added after a real incident or store rejection:
// - dist/manifest.json must carry the package.json version (a 1.1.0-named zip once shipped 1.2
//   code because the version was bumped after packaging).
// - An existing package for the same version is never overwritten silently. If its content
//   differs, the script stops. `--replace` moves the old package to release/superseded/ first;
//   nothing is deleted.
// - The zip is reproducible: files are added in sorted order with a fixed timestamp, so the
//   same dist/ content always gives the same SHA-256.
// - No sourcemaps, OS junk, or files that look like credentials.

import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  utimesSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const dist = join(root, 'dist');
const releaseDir = join(root, 'release');
const replace = process.argv.includes('--replace');
const version = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).version;
const zipName = `prompt-vault-${version}.zip`;
const zipPath = join(releaseDir, zipName);
const infoPath = join(releaseDir, `prompt-vault-${version}.build.json`);
// 2020-01-01T00:00:00Z. Any fixed value works; it only has to be the same on every run.
const FIXED_MTIME = 1577836800;

const JUNK = /(^|\/)(\.DS_Store|Thumbs\.db|__MACOSX)/;
const SOURCEMAP = /\.map$/;
const SENSITIVE_NAME = /(^|\/)(\.env(\..*)?|.*\.(pem|key|p12|pfx|crx)|id_rsa.*|credentials.*)$/i;
const SENSITIVE_TEXT = /-----BEGIN [A-Z ]*PRIVATE KEY-----/;

function fail(msg) {
  console.error(`[package] FAIL: ${msg}`);
  process.exit(1);
}
const sha256 = (buf) => createHash('sha256').update(buf).digest('hex');
function git(...args) {
  try {
    return execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim();
  } catch {
    return null;
  }
}

if (!existsSync(dist)) fail('dist/ not found. Run `npm run build` first.');

// 1. The runtime files dist should ship: everything except sourcemaps and OS junk.
function walk(dir) {
  const out = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const abs = join(dir, entry.name);
    const rel = relative(dist, abs).split('\\').join('/');
    if (JUNK.test(rel) || SOURCEMAP.test(rel)) continue;
    if (entry.isDirectory()) out.push(...walk(abs));
    else out.push(rel);
  }
  return out;
}
const distFiles = walk(dist).sort();

// 2. manifest.json at the root, with the package.json version.
if (!distFiles.includes('manifest.json')) fail('manifest.json is not at dist/ root.');
const manifest = JSON.parse(readFileSync(join(dist, 'manifest.json'), 'utf8'));
if (manifest.version !== version)
  fail(
    `dist/manifest.json says ${manifest.version} but package.json says ${version}. Rebuild (npm run build) after changing the version.`,
  );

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

// 4. No credentials or keys in the package.
for (const rel of distFiles) {
  if (SENSITIVE_NAME.test(rel)) fail(`"${rel}" looks like a credential or key file.`);
  if (
    /\.(js|json|html|css|txt|md)$/.test(rel) &&
    SENSITIVE_TEXT.test(readFileSync(join(dist, rel), 'utf8'))
  )
    fail(`"${rel}" contains a private key block.`);
}

// 5. Content hash: what the package contains, independent of zip timestamps.
const fileHashes = distFiles.map((rel) => `${sha256(readFileSync(join(dist, rel)))}  ${rel}`);
const contentHash = sha256(fileHashes.join('\n'));

// 6. Never overwrite another build of the same version silently.
mkdirSync(releaseDir, { recursive: true });
if (existsSync(zipPath)) {
  let previous = null;
  try {
    previous = JSON.parse(readFileSync(infoPath, 'utf8'));
  } catch {
    // No metadata: treat as different, so it is never overwritten blindly.
  }
  if (previous?.contentHash !== contentHash) {
    if (!replace)
      fail(
        `${zipName} already exists with different content. Bump the version, or run with --replace to move the old package to release/superseded/ first.`,
      );
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const dest = join(releaseDir, 'superseded', `${version}-${stamp}`);
    mkdirSync(dest, { recursive: true });
    renameSync(zipPath, join(dest, zipName));
    if (existsSync(infoPath))
      renameSync(infoPath, join(dest, `prompt-vault-${version}.build.json`));
    console.log(`[package] moved the previous ${zipName} to ${relative(root, dest)}/`);
  }
}

// 7. Reproducible zip: fixed timestamps, sorted file list, no extra attributes.
for (const rel of distFiles) utimesSync(join(dist, rel), FIXED_MTIME, FIXED_MTIME);
rmSync(zipPath, { force: true });
execFileSync('zip', ['-X', '-D', '-q', zipPath, '-@'], {
  cwd: dist,
  input: distFiles.join('\n'),
  stdio: ['pipe', 'inherit', 'inherit'],
  env: { ...process.env, TZ: 'UTC' },
});

// 8. Read the zip back and assert its contents exactly match the expected file set.
const listed = execFileSync('unzip', ['-Z1', zipPath], { encoding: 'utf8' })
  .split('\n')
  .map((l) => l.trim())
  .filter((l) => l && !l.endsWith('/'));
const expected = new Set(distFiles);
const actual = new Set(listed);
const extra = [...actual].filter((f) => !expected.has(f));
const missing = [...expected].filter((f) => !actual.has(f));
if (extra.length) fail(`zip contains unexpected entries: ${extra.join(', ')}`);
if (missing.length) fail(`zip is missing expected entries: ${missing.join(', ')}`);
if (listed.some((f) => SOURCEMAP.test(f) || JUNK.test(f)))
  fail('zip contains a sourcemap or OS junk file.');

// 9. Build metadata and checksums.
const zipSha = sha256(readFileSync(zipPath));
const size = statSync(zipPath).size;
const dirty = git('status', '--porcelain');
const info = {
  name: zipName,
  version,
  manifestVersion: manifest.version,
  sha256: zipSha,
  bytes: size,
  files: listed.length,
  contentHash,
  permissions: manifest.permissions ?? [],
  hostPermissions: manifest.host_permissions ?? [],
  gitCommit: git('rev-parse', 'HEAD'),
  gitBranch: git('rev-parse', '--abbrev-ref', 'HEAD'),
  gitDirty: dirty === null ? null : dirty.length > 0,
  builtAt: new Date().toISOString(),
  node: process.version,
  fileHashes,
};
writeFileSync(infoPath, `${JSON.stringify(info, null, 2)}\n`);

const sumsPath = join(releaseDir, 'SHA256SUMS');
const sums = existsSync(sumsPath)
  ? readFileSync(sumsPath, 'utf8')
      .split('\n')
      .filter((l) => l.trim() && !l.endsWith(`  ${zipName}`))
  : [];
sums.push(`${zipSha}  ${zipName}`);
writeFileSync(
  sumsPath,
  `${sums.sort((a, b) => a.slice(66).localeCompare(b.slice(66))).join('\n')}\n`,
);

const kb = (size / 1024).toFixed(1);
console.log(
  `[package] OK: release/${zipName}: ${listed.length} files, ${kb} KB, version ${version}, sha256 ${zipSha}${info.gitDirty ? ' (built from uncommitted changes)' : ''}`,
);
