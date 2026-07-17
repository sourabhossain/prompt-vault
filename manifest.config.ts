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
  //  - "contextMenus": the "Save selection to Prompt Vault" right-click item (Feature B).
  permissions: ['storage', 'contextMenus'],

  // Global shortcut (Feature C) to open browse mode on the focused field. User-remappable
  // at chrome://extensions/shortcuts. No permission needed for the commands API.
  commands: {
    'open-browse': {
      suggested_key: { default: 'Alt+P', mac: 'Alt+P' },
      description: 'Prompt Vault: browse & insert into the focused field',
    },
    // Defined but unbound by default: saving a selection now lives in browse mode and the
    // right-click menu. Users may still assign a key at chrome://extensions/shortcuts.
    'save-selection': {
      description: 'Prompt Vault: save the current selection as a prompt',
    },
  },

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

  // NOTE: content_scripts are intentionally NOT declared here. crxjs would ESM-wrap the
  // content script and load its real chunk via a runtime import() of a web-accessible
  // resource — which strict-site CSP and use_dynamic_url gating can block. Instead the
  // content script is built as a self-contained classic IIFE (vite.content.config.ts) and
  // injected into the manifest by build/inject-content-script.mjs. No web_accessible_resources,
  // no runtime import, no CSP exposure. all_frames:true is applied there (same-origin child
  // frames run their own instance; cross-origin frames are isolated — a platform limitation).

  // Icons live in public/ and Vite copies them to the dist root, so they are referenced at
  // icons/… (not public/icons/…) — referencing the public/ source path would make crxjs emit
  // a second, redundant copy under dist/public/icons.
  icons: {
    16: 'icons/icon-16.png',
    32: 'icons/icon-32.png',
    48: 'icons/icon-48.png',
    128: 'icons/icon-128.png',
  },
});
