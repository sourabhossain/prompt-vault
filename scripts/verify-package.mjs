// Verifies a release package against the metadata `npm run package` wrote next to it.
//
// Usage: node scripts/verify-package.mjs [release/prompt-vault-<version>.zip]
//        (defaults to the package.json version)
//
// Checks: the file name, manifest and metadata agree on the version; the zip SHA-256 matches the
// metadata and release/SHA256SUMS; every file in the zip matches the recorded content hash; the
// permissions are exactly the reviewed set; the CSP blocks remote connections; and there are no
// sourcemaps, OS junk or credential-like files. Exit code 1 on any mismatch.

import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const pkgVersion = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).version;
const args = process.argv.slice(2);
// --release: the package must come from a clean, committed tree at the current HEAD, so the
// uploaded zip can be traced to one commit. Without it, provenance problems are warnings.
const release = args.includes('--release');
const zipArg = args.find((a) => !a.startsWith('--'));
const zipPath = resolve(zipArg ?? join(root, 'release', `prompt-vault-${pkgVersion}.zip`));

// The reviewed permission set (see manifest.config.ts). Anything else needs owner approval.
const EXPECTED_PERMISSIONS = ['contextMenus', 'scripting', 'sidePanel', 'storage'];
const EXPECTED_HOSTS = ['<all_urls>'];

const sha256 = (buf) => createHash('sha256').update(buf).digest('hex');
const failures = [];
const ok = [];
const check = (name, pass, detail = '') => {
  (pass ? ok : failures).push(`${name}${detail ? ` (${detail})` : ''}`);
};

if (!existsSync(zipPath)) {
  console.error(`[verify-package] FAIL: ${zipPath} not found`);
  process.exit(1);
}
const name = basename(zipPath);
const nameVersion = /^prompt-vault-(\d+\.\d+\.\d+)\.zip$/.exec(name)?.[1];
check('file name carries a version', !!nameVersion, name);

const infoPath = join(dirname(zipPath), `prompt-vault-${nameVersion}.build.json`);
const info = existsSync(infoPath) ? JSON.parse(readFileSync(infoPath, 'utf8')) : null;
check('build metadata present', !!info, relative(root, infoPath));

const zipSha = sha256(readFileSync(zipPath));
check('zip SHA-256 matches the metadata', info?.sha256 === zipSha, zipSha);
const sumsPath = join(dirname(zipPath), 'SHA256SUMS');
const sums = existsSync(sumsPath) ? readFileSync(sumsPath, 'utf8') : '';
check('zip SHA-256 listed in SHA256SUMS', sums.includes(`${zipSha}  ${name}`));

const tmp = mkdtempSync(join(tmpdir(), 'pv-verify-'));
try {
  execFileSync('unzip', ['-q', zipPath, '-d', tmp]);
  const walk = (dir) =>
    readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
      e.isDirectory()
        ? walk(join(dir, e.name))
        : [relative(tmp, join(dir, e.name)).split('\\').join('/')],
    );
  const files = walk(tmp).sort();
  const manifest = JSON.parse(readFileSync(join(tmp, 'manifest.json'), 'utf8'));

  check(
    'manifest version matches the file name',
    manifest.version === nameVersion,
    manifest.version,
  );
  check('metadata version matches the manifest', info?.version === manifest.version);
  if (nameVersion === pkgVersion) check('package.json version matches', true, pkgVersion);
  else
    check('package.json version matches', false, `package.json ${pkgVersion}, zip ${nameVersion}`);

  const hashes = files.map((rel) => `${sha256(readFileSync(join(tmp, rel)))}  ${rel}`);
  check('content hash matches the metadata', sha256(hashes.join('\n')) === info?.contentHash);

  const perms = [...(manifest.permissions ?? [])].sort();
  check(
    'permissions are exactly the reviewed set',
    JSON.stringify(perms) === JSON.stringify(EXPECTED_PERMISSIONS),
    perms.join(', '),
  );
  check(
    'host permissions are exactly the reviewed set',
    JSON.stringify(manifest.host_permissions ?? []) === JSON.stringify(EXPECTED_HOSTS),
  );
  check(
    'no optional permissions',
    !manifest.optional_permissions && !manifest.optional_host_permissions,
  );
  const csp = manifest.content_security_policy?.extension_pages ?? '';
  check("CSP allows connections only to 'self'", /connect-src 'self'(;|$)/.test(csp), csp);
  check('CSP has no remote or eval script source', !/script-src[^;]*(http|unsafe-eval)/.test(csp));
  check(
    'CSP loads images and fonts only from the package',
    /img-src 'self' data:(;|$)/.test(csp) && /font-src 'self' data:(;|$)/.test(csp),
    csp,
  );
  check(
    'no sourcemaps or OS junk',
    !files.some((f) => /\.map$|\.DS_Store|Thumbs\.db|__MACOSX/.test(f)),
  );
  check(
    'no credential-like files',
    !files.some((f) => /(^|\/)(\.env|.*\.(pem|key|p12|pfx|crx)|id_rsa|credentials)/i.test(f)),
  );
  check(
    'no development files',
    !files.some((f) =>
      /(^|\/)(node_modules|src\/.*\.ts$|tests?\/|\.git\/|package(-lock)?\.json$)/.test(f),
    ),
  );
} finally {
  rmSync(tmp, { recursive: true, force: true });
}

// Provenance: which commit the package was built from.
const warnings = [];
{
  let head = null;
  try {
    head = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim();
  } catch {
    // not a git checkout
  }
  const problems = [];
  if (info?.gitDirty !== false) problems.push('built from uncommitted changes');
  if (!info?.gitCommit || info.gitCommit !== head)
    problems.push(`built at ${info?.gitCommit ?? 'unknown commit'}, HEAD is ${head ?? 'unknown'}`);
  const name = 'built from a clean tree at the current commit';
  if (release) check(name, problems.length === 0, problems.join('; '));
  else if (problems.length)
    warnings.push(`${name}: no (${problems.join('; ')}); --release fails this`);
  else ok.push(name);
}

for (const line of ok) console.log(`PASS  ${line}`);
for (const line of warnings) console.log(`WARN  ${line}`);
for (const line of failures) console.log(`FAIL  ${line}`);
console.log(
  `[verify-package] ${failures.length ? 'FAIL' : 'OK'}: ${name}, ${ok.length} passed, ${failures.length} failed`,
);
process.exit(failures.length ? 1 : 0);
