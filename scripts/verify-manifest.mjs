// Build gate: fail the build if any web_accessible_resources entry in the produced
// manifest lacks `use_dynamic_url: true`. This protects the hardening applied by
// build/dynamic-war.mjs against a future crxjs upgrade silently regressing it — the
// check reads the FINAL on-disk manifest, after every crxjs hook has run.
//
// Usage: node scripts/verify-manifest.mjs [path-to-manifest.json]  (defaults to dist/)
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const arg = process.argv[2];
const path = arg ? resolve(arg) : resolve('dist', 'manifest.json');

let manifest;
try {
  manifest = JSON.parse(readFileSync(path, 'utf8'));
} catch (err) {
  console.error(`[verify-manifest] cannot read ${path}: ${err.message}`);
  process.exit(1);
}

const war = manifest.web_accessible_resources;
if (!Array.isArray(war) || war.length === 0) {
  console.log('[verify-manifest] OK: no web_accessible_resources entries to check.');
  process.exit(0);
}

const bad = war.filter((entry) => entry?.use_dynamic_url !== true);
if (bad.length > 0) {
  console.error(
    `[verify-manifest] FAIL: ${bad.length}/${war.length} web_accessible_resources entries lack use_dynamic_url:true.`,
  );
  console.error(
    '[verify-manifest] A crxjs change likely bypassed build/dynamic-war.mjs. Fix the patch before shipping.',
  );
  process.exit(1);
}

console.log(
  `[verify-manifest] OK: all ${war.length} web_accessible_resources entries have use_dynamic_url:true.`,
);
process.exit(0);
