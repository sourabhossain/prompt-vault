// Manifest content scripts only reach pages loaded AFTER the extension is installed or updated.
// Without this, a fresh install does nothing in the tabs the user already has open (the very
// first thing most people try), and after an update every open tab keeps an orphaned copy
// whose extension context is gone. On install and update we inject the same script into
// open web tabs; src/content/index.ts makes the newest copy replace any orphaned one.

/** Install and update are the only events after which open tabs lack a live content script. */
export function shouldInjectIntoOpenTabs(reason: string): boolean {
  return reason === 'install' || reason === 'update';
}

/** Web pages only: Chrome refuses chrome://, the Web Store and other extensions anyway. */
export function isInjectableTab(tab: { id?: number; url?: string; discarded?: boolean }): boolean {
  // A discarded tab reloads when the user returns to it, and gets the manifest script then.
  if (tab.id === undefined || tab.discarded) return false;
  return /^(https?|file):/.test(tab.url ?? '');
}

export async function injectIntoOpenTabs(): Promise<number> {
  const files = chrome.runtime.getManifest().content_scripts?.flatMap((cs) => cs.js ?? []) ?? [];
  if (files.length === 0) return 0;
  // tabs.query returns URLs for hosts we have access to, so no "tabs" permission is needed.
  const tabs = (await chrome.tabs.query({})).filter(isInjectableTab);
  const results = await Promise.all(
    tabs.map((tab) =>
      chrome.scripting
        .executeScript({ target: { tabId: tab.id as number, allFrames: true }, files })
        .then(
          () => true,
          // A tab can close, navigate or block scripting (e.g. file:// without access) between
          // the query and the injection. That tab simply picks the script up on its next load.
          () => false,
        ),
    ),
  );
  return results.filter(Boolean).length;
}
