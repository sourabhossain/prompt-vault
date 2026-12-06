// House style: the repository contains no em dashes, neither in user-facing text (both
// locales, starter prompts, store listing) nor in code, comments, tests, scripts or docs.
// Use a colon, comma, full stop, semicolon or parentheses, whichever reads naturally.
//
// Usage: node scripts/check-no-em-dash.mjs [dir ...]
// With no arguments it scans the repository (run by `npm run lint`). Pass `dist` to audit the
// built extension as well. The character is built from its code point so this file does not
// trip its own check.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';

const EM_DASH = String.fromCodePoint(0x2014);
const ROOT = resolve(import.meta.dirname, '..');
const SKIP_DIRS = new Set(['node_modules', '.git', 'shots', 'coverage']);
const TEXT_EXT = /\.(ts|mts|js|mjs|cjs|json|md|html|css|txt|ya?ml)$/;
const SKIP_FILES = new Set(['package-lock.json']);

const args = process.argv.slice(2);
// The repository scan skips build output; an explicit `dist` argument audits it.
const scanningRepo = args.length === 0;
const roots = scanningRepo ? [ROOT] : args.map((a) => resolve(a));

function textFiles(dir, out = []) {
  for (const name of readdirSync(dir)) {
    if (SKIP_DIRS.has(name) || (scanningRepo && name === 'dist')) continue;
    const path = join(dir, name);
    if (statSync(path).isDirectory()) textFiles(path, out);
    else if (TEXT_EXT.test(name) && !SKIP_FILES.has(name)) out.push(path);
  }
  return out;
}

const files = roots.flatMap((r) => textFiles(r));
const hits = [];
for (const file of files) {
  readFileSync(file, 'utf8')
    .split('\n')
    .forEach((line, i) => {
      if (line.includes(EM_DASH)) hits.push(`${relative(ROOT, file)}:${i + 1}`);
    });
}

const mustScan = ['public/_locales/en/messages.json', 'public/_locales/bn/messages.json'];
if (scanningRepo) {
  const scanned = new Set(files.map((f) => relative(ROOT, f)));
  const missing = mustScan.filter((f) => !scanned.has(f));
  if (missing.length) {
    console.error(`[no-em-dash] FAIL: expected to scan ${missing.join(', ')}`);
    process.exit(1);
  }
}

if (hits.length) {
  console.error(`[no-em-dash] FAIL: ${hits.length} em dash(es). Rewrite the sentence instead:`);
  for (const h of hits) console.error(`  ${h}`);
  process.exit(1);
}
console.log(`[no-em-dash] OK: ${files.length} text files, no em dashes.`);
