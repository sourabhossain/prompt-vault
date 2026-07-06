import { defineManifest } from '@crxjs/vite-plugin';
import pkg from './package.json';

// Single source of truth for the MV3 manifest. Permissions are deliberately minimal;
// each entry below documents why it is present.
export default defineManifest({
  manifest_version: 3,
  name: 'Prompt Vault',
  version: pkg.version,
  description: pkg.description,

  // "storage" is the only API permission needed for the vault. Notably absent:
  //  - "tabs"/"scripting": not used; content scripts are declared statically (Phase 2).
  //  - "clipboardRead": the {{clipboard}} variable (Phase 4) uses navigator.clipboard
  //    behind a user gesture, which requires no permission.
  permissions: ['storage'],

  // host_permissions <all_urls>: the slash-trigger content script (Phase 2) must run on
  // every site the user types into — ChatGPT, Gmail, LinkedIn, and arbitrary intranet
  // apps alike — so the host surface is genuinely all URLs. "activeTab" is insufficient
  // because insertion is keystroke-triggered and must work without first clicking the
  // extension icon on every page. No remote code is ever fetched or executed.
  host_permissions: ['<all_urls>'],

  background: {
    // Deliberately NOT src/background/index.ts — a basename collision with
    // src/content/index.ts wires the SW to the wrong chunk (see scripts/verify-sw-dom.mjs).
    service_worker: 'src/background/service-worker.ts',
    type: 'module',
  },

  action: {
    default_title: 'Prompt Vault',
    default_popup: 'src/popup/index.html',
  },

  options_ui: {
    page: 'src/options/index.html',
    open_in_tab: true,
  },

  // The slash-trigger runs on every site the user types into. all_frames:true injects
  // into same-origin child frames too (each frame runs its own self-contained instance);
  // cross-origin frames get an isolated instance and cannot be coordinated (a platform
  // limitation, not a bug). run_at document_idle keeps injection off the critical path.
  content_scripts: [
    {
      matches: ['<all_urls>'],
      js: ['src/content/index.ts'],
      run_at: 'document_idle',
      all_frames: true,
    },
  ],

  icons: {
    16: 'public/icons/icon-16.png',
    32: 'public/icons/icon-32.png',
    48: 'public/icons/icon-48.png',
    128: 'public/icons/icon-128.png',
  },
});
