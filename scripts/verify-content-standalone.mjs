// Build gate replacing the old WAR/use_dynamic_url check. Guards the CSP fix: the content
// script must be a directly-injected, self-contained IIFE with no runtime import(), no
// chrome.runtime.getURL chunk loading, and NO web_accessible_resources anywhere (which
// also means zero fingerprinting surface). A regression back to the crxjs ESM loader
// (which strict-site CSP / use_dynamic_url gating can block) fails the build here.
//
// Usage: node scripts/verify-content-standalone.mjs [dist-dir]
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const dir = resolve(process.argv[2] ?? 'dist');
const manifestPath = resolve(dir, 'manifest.json');

if (!existsSync(manifestPath)) {
  console.error(`[verify-content-standalone] missing ${manifestPath}`);
  process.exit(1);
}
const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));

const fail = (msg) => {
  console.error(`[verify-content-standalone] FAIL: ${msg}`);
  process.exit(1);
};

if (manifest.web_accessible_resources && manifest.web_accessible_resources.length > 0) {
  fail('web_accessible_resources present: the content script must not need any.');
}

const cs = manifest.content_scripts;
if (!Array.isArray(cs) || cs.length === 0) fail('no content_scripts declared.');
const jsFiles = cs.flatMap((entry) => entry.js ?? []);
if (jsFiles.length === 0) fail('content_scripts declares no js file.');

for (const rel of jsFiles) {
  const file = resolve(dir, rel);
  if (!existsSync(file)) fail(`content script ${rel} not found in dist.`);
  const src = readFileSync(file, 'utf8');
  // Dynamic import() / getURL chunk loading is exactly what strict-site CSP can block.
  if (/\bimport\s*\(/.test(src)) fail(`content script ${rel} contains a runtime import().`);
  if (/getURL\s*\(/.test(src))
    fail(`content script ${rel} loads a chunk via chrome.runtime.getURL.`);
}

console.log(
  `[verify-content-standalone] OK: ${jsFiles.length} self-contained content script(s), no WAR, no runtime import.`,
);
process.exit(0);
