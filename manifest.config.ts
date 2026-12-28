import { defineManifest } from '@crxjs/vite-plugin';
import pkg from './package.json';

// Single source of truth for the MV3 manifest. Permissions are deliberately minimal; each entry
// below documents why it is present. User-facing strings come from public/_locales (English is
// the default; Bangla ships alongside).
export default defineManifest((env) => ({
  manifest_version: 3,
  name: '__MSG_extName__',
  short_name: '__MSG_extShortName__',
  description: '__MSG_extDescription__',
  default_locale: 'en',
  version: pkg.version,
  // The store page's link to the product site. The source repository stays in HOMEPAGE_URL.
  homepage_url: 'https://sourabhossain.github.io/prompt-vault/',
  // sidePanel.open() and the Popover API used by the in-page UI need Chrome 116+.
  minimum_chrome_version: '116',

  // Permissions present and why:
  //  - "storage": the vault (sync, with local fallback) and device-local data.
  //  - "contextMenus": the "Save selection to Prompt Vault" right-click item.
  //  - "sidePanel": the optional side panel (a persistent library next to the page).
  //  - "scripting": on install and update only, inject the content script into tabs that are
  //    already open, so the trigger works there without a reload. No install warning of its own.
  // Notably absent:
  //  - "tabs"/"activeTab": not needed; tab ids and URLs come from chrome.tabs.query, which
  //    returns URLs for hosts covered by host_permissions.
  //  - "clipboardRead": {{clipboard}} uses navigator.clipboard behind a user gesture.
  //  - "commands" needs no permission entry; the keyboard shortcuts are declared below.
  permissions: ['storage', 'contextMenus', 'sidePanel', 'scripting'],

  // host_permissions <all_urls>: the slash trigger must work on every site the user types into:
  // ChatGPT, Gmail, LinkedIn and arbitrary intranet apps alike. "activeTab" is insufficient
  // because insertion is keystroke-triggered and must work without first clicking the icon.
  // No remote code is ever fetched or executed, and no page content is ever transmitted.
  host_permissions: ['<all_urls>'],

  background: {
    // Deliberately NOT src/background/index.ts: a basename collision with
    // src/content/index.ts wires the SW to the wrong chunk (see scripts/verify-sw-dom.mjs).
    service_worker: 'src/background/service-worker.ts',
    type: 'module',
  },

  action: {
    default_title: '__MSG_actionTitle__',
    default_popup: 'src/popup/index.html',
  },

  options_ui: {
    page: 'src/options/index.html',
    open_in_tab: true,
  },

  side_panel: {
    default_path: 'src/sidepanel/index.html',
  },

  // Remappable at chrome://extensions/shortcuts. Alt+Shift+P avoids the common Alt+P
  // collisions (print dialogs in some apps, menu access keys on Windows).
  commands: {
    'open-browse': {
      suggested_key: { default: 'Alt+Shift+P', mac: 'Alt+Shift+P' },
      description: '__MSG_commandOpenBrowse__',
    },
    // Unbound by default (users pick keys at chrome://extensions/shortcuts): Chrome allows only
    // four suggested keys and common combinations clash with sites.
    'save-selection': {
      description: '__MSG_commandSaveSelection__',
    },
    'reuse-last': {
      description: '__MSG_commandReuseLast__',
    },
    'open-side-panel': {
      description: '__MSG_commandOpenSidePanel__',
    },
  },

  // Enterprise policy (chrome.storage.managed): admins can keep data on-device, force-block
  // sites, and turn off remembered values or the {{clipboard}} variable.
  storage: {
    managed_schema: 'managed_schema.json',
  },

  // Production builds pin a strict CSP for extension pages (the MV3 default plus tighter
  // object/base rules). Dev builds keep crxjs's default so HMR can connect.
  ...(env.mode === 'production'
    ? {
        content_security_policy: {
          // connect-src 'self' keeps the "no servers" promise enforced by the browser (only the
          // extension's own files can be fetched); extension pages embed no frames or forms.
          // Images and fonts come from the package or inlined data: URIs, never the network.
          extension_pages:
            "script-src 'self'; object-src 'none'; base-uri 'none'; connect-src 'self'; frame-src 'none'; form-action 'none'; img-src 'self' data:; font-src 'self' data:; media-src 'none'",
        },
      }
    : {}),

  // NOTE: content_scripts are intentionally NOT declared here. crxjs would ESM-wrap the
  // content script and load its real chunk via a runtime import() of a web-accessible
  // resource, which strict-site CSP and use_dynamic_url gating can block. Instead the
  // content script is built as a self-contained classic IIFE (vite.content.config.ts) and
  // injected into the manifest by build/inject-content-script.mjs. No web_accessible_resources,
  // no runtime import, no CSP exposure.

  // Icons live in public/ and Vite copies them to the dist root.
  icons: {
    16: 'icons/icon-16.png',
    32: 'icons/icon-32.png',
    48: 'icons/icon-48.png',
    128: 'icons/icon-128.png',
  },
}));
