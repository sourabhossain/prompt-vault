// After the standalone content-script IIFE build, wire it into the emitted manifest.
// The content script is a directly-injected classic script, with no web_accessible_resources.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const dir = process.argv[2] ?? 'dist';
const manifestPath = resolve(dir, 'manifest.json');
const scriptPath = resolve(dir, 'content-script.js');

if (!existsSync(manifestPath)) {
  console.error(`[inject-content-script] missing ${manifestPath}`);
  process.exit(1);
}
if (!existsSync(scriptPath)) {
  console.error(`[inject-content-script] missing ${scriptPath}. Did the content build run?`);
  process.exit(1);
}

const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
manifest.content_scripts = [
  {
    matches: ['<all_urls>'],
    js: ['content-script.js'],
    run_at: 'document_start',
    all_frames: true,
    // Also about:blank, about:srcdoc and blob: frames, where classic rich-text editors keep
    // their editable body. Not a permission: those frames inherit an origin <all_urls> covers.
    match_origin_as_fallback: true,
  },
];
writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
console.log('[inject-content-script] wired content-script.js into manifest.content_scripts');
