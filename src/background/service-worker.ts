import { BRAND_ACCENT, STORAGE_KEYS, UNINSTALL_SURVEY_URL } from '../shared/constants';
import { t } from '../shared/i18n';
import { clearWhatsNew, setWhatsNew } from '../shared/localData';
import type { Message, TabMessage, TabResponse } from '../shared/messages';
import { applySyncRecovery, purgeExpiredTrashNow, readVault } from '../shared/storage';
import { upgradeStoredAllowlist } from './allowlistUpgrade';
import { openCaptureWindow } from './captureWindow';
import { runMigrations } from './migrations';
import { ONBOARDING_PATH, shouldOpenOnboarding, shouldAnnounceUpdate } from './onboarding';
import { injectIntoOpenTabs, shouldInjectIntoOpenTabs } from './injectOpenTabs';
import { handleMessage, invalidateVaultCache } from './router';

// Background service worker. MV3 workers are ephemeral (they spin up for an event and are
// torn down when idle), so all work here is minimal and idempotent; the only in-memory state
// is the router's read cache, which is invalidated on every storage change.
//
// Entry filename note: this file is intentionally NOT named index.ts. Two entries that
// share the basename `index.ts` collide in crxjs's manifest mapping and can wire the SW
// to the wrong chunk. Enforced by scripts/verify-sw-dom.mjs (see README).

const SAVE_SELECTION_ID = 'pv-save-selection';

/** Idempotent: removeAll first so repeated install/startup never throws a duplicate-id error. */
function registerContextMenu(): void {
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({
      id: SAVE_SELECTION_ID,
      title: t('contextMenuSaveSelection'),
      contexts: ['selection'],
    });
  });
}

chrome.runtime.onInstalled.addListener((details) => {
  void runMigrations()
    .then(() => upgradeStoredAllowlist(details.reason, details.previousVersion).catch(() => false))
    .then(() => purgeExpiredTrashNow())
    .catch(() => undefined);
  registerContextMenu();

  if (shouldInjectIntoOpenTabs(details.reason)) void injectIntoOpenTabs();

  if (shouldOpenOnboarding(details.reason)) {
    // chrome.tabs.create needs no permission.
    void chrome.tabs.create({ url: chrome.runtime.getURL(ONBOARDING_PATH) });
  }

  const version = chrome.runtime.getManifest().version;
  if (shouldAnnounceUpdate(details.reason, details.previousVersion, version)) {
    // A quiet badge instead of a tab: the popup shows "What's new" and clears it.
    void setWhatsNew(version);
    void chrome.action.setBadgeBackgroundColor({ color: BRAND_ACCENT });
    void chrome.action.setBadgeText({ text: t('badgeNew') });
  } else if (details.reason === 'install') {
    void clearWhatsNew();
  }

  if (UNINSTALL_SURVEY_URL) void chrome.runtime.setUninstallURL(UNINSTALL_SURVEY_URL);
});

// The SW is ephemeral; re-register the menu on each startup (removeAll makes it safe).
chrome.runtime.onStartup.addListener(() => {
  registerContextMenu();
  // "Deleted for good after 30 days" must hold even if nothing else writes for a while.
  void purgeExpiredTrashNow().catch(() => undefined);
  void applySyncRecovery().catch(() => undefined);
});

// Right-click "Save selection": opens Quick Capture with the selected text. The page address
// is passed along but only stored if the user turns on "Keep the page it came from".
chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (info.menuItemId !== SAVE_SELECTION_ID) return;
  const text = info.selectionText ?? '';
  if (text.trim() === '') return;
  void openCaptureWindow(
    { text, url: info.frameUrl ?? info.pageUrl, pageTitle: tab?.title, at: Date.now() },
    info.pageUrl,
  );
});

/** Quick Capture shortcut: ask the focused frame for its selection (only now), then open. */
async function quickCapture(): Promise<void> {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  let text = '';
  if (tab?.id !== undefined) {
    try {
      const res = (await chrome.tabs.sendMessage(tab.id, { type: 'GET_SELECTION' })) as
        TabResponse | undefined;
      if (res?.ok) text = res.selection ?? '';
    } catch {
      // A page without the content script (chrome://, the Web Store): capture starts empty.
    }
  }
  await openCaptureWindow({ text, url: tab?.url, pageTitle: tab?.title, at: Date.now() });
}

/**
 * Send a message to every frame of the active tab; only the frame that owns focus answers.
 * Returns true when a frame handled it.
 */
async function sendToActiveTab(message: TabMessage): Promise<boolean> {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (tab?.id === undefined) return false;
  try {
    const res = (await chrome.tabs.sendMessage(tab.id, message)) as TabResponse | undefined;
    return res?.ok === true;
  } catch {
    return false; // restricted page (chrome://, Web Store, PDF viewer): no content script
  }
}

// Global shortcuts (remappable at chrome://extensions/shortcuts). The commands API needs no
// permission. On pages where content scripts cannot run, fall back to the toolbar popup.
chrome.commands.onCommand.addListener((command) => {
  if (command === 'open-browse') {
    void sendToActiveTab({ type: 'OPEN_BROWSE' }).then((delivered) => {
      if (!delivered) void chrome.action.openPopup?.().catch(() => undefined);
    });
  } else if (command === 'save-selection') {
    void quickCapture();
  } else if (command === 'reuse-last') {
    void sendToActiveTab({ type: 'REUSE_LAST' }).then((delivered) => {
      if (!delivered) void chrome.action.openPopup?.().catch(() => undefined);
    });
  } else if (command === 'open-side-panel') {
    // A keyboard shortcut is a user gesture, which sidePanel.open requires.
    void chrome.windows
      .getCurrent()
      .then((w) => (w.id === undefined ? undefined : chrome.sidePanel.open({ windowId: w.id })))
      .catch(() => undefined);
  }
});

// Any Prompt Vault key changing (from this worker, a page, or another device via sync)
// invalidates the read cache.
chrome.storage.onChanged.addListener((changes, area) => {
  if (Object.keys(changes).some((k) => k.startsWith('pv:'))) invalidateVaultCache();
  // A sync clash left prompts to keep on this device (PV-080): write them under the lock.
  if (area === 'local' && STORAGE_KEYS.syncRecovery in changes)
    void applySyncRecovery().catch(() => undefined);
  // Another device changed the library: read it now, so the clash guard compares it with this
  // device's copy before anything else refreshes that copy.
  if (area === 'sync' && STORAGE_KEYS.meta in changes) void readVault().catch(() => undefined);
});

// Typed message handling. Only our own extension's contexts can reach this listener (no
// externally_connectable), and we verify the sender anyway as defense in depth.
chrome.runtime.onMessage.addListener((message: Message, sender, sendResponse) => {
  if (sender.id !== chrome.runtime.id) return false;
  void handleMessage(message).then(sendResponse);
  return true; // keep the channel open for the async response
});
