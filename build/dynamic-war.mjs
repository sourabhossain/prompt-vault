import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

/**
 * Vite plugin: after crxjs writes dist/manifest.json, enable `use_dynamic_url` on every
 * web_accessible_resources entry. Dynamic resource URLs rotate per session, so a page
 * cannot fingerprint the extension by probing a fixed resource path.
 *
 * Implemented in the `post` writeBundle hook (patching the file on disk) because crxjs
 * finalizes the manifest after generateBundle, so an earlier hook's edits are discarded.
 *
 * (Kept as .mjs with a sibling .d.ts so its Node fs usage stays out of the strict app
 * typecheck without pulling in @types/node.)
 */
export function dynamicWebAccessibleResources() {
  return {
    name: 'pv:dynamic-war',
    enforce: 'post',
    writeBundle(options) {
      const dir = options.dir ?? 'dist';
      const path = resolve(dir, 'manifest.json');

      let raw;
      try {
        raw = readFileSync(path, 'utf8');
      } catch {
        return;
      }

      const manifest = JSON.parse(raw);
      if (!Array.isArray(manifest.web_accessible_resources)) return;

      let changed = false;
      for (const entry of manifest.web_accessible_resources) {
        if (entry.use_dynamic_url !== true) {
          entry.use_dynamic_url = true;
          changed = true;
        }
      }
      if (changed) writeFileSync(path, `${JSON.stringify(manifest, null, 2)}\n`);
    },
  };
}
