import { setCapture, type CapturePayload } from '../shared/capture';
import { isHostBlocked, normalizeHostList } from '../shared/settingsRules';
import { readManagedPolicy, saveDraft } from '../shared/storage';

export const CAPTURE_PATH = 'src/capture/index.html';

/**
 * Store the capture and open the Quick Capture window (chrome.windows.create needs no
 * permission). If a window cannot be opened, the text goes to the library editor instead, as
 * before Quick Capture existed, so a capture is never lost.
 */
export async function openCaptureWindow(payload: CapturePayload, topUrl?: string): Promise<void> {
  // On a site an administrator disabled, the window still opens but takes nothing from the page.
  if (await adminBlocks([payload.url, topUrl])) payload = { text: '', at: payload.at };
  await setCapture(payload);
  try {
    await chrome.windows.create({
      url: chrome.runtime.getURL(CAPTURE_PATH),
      type: 'popup',
      width: 520,
      height: 720,
      focused: true,
    });
  } catch {
    await saveDraft(payload.text);
    await chrome.runtime.openOptionsPage();
  }
}

function hostOf(url: string | undefined): string | null {
  if (!url) return null;
  try {
    return new URL(url).hostname;
  } catch {
    return null;
  }
}

/** True when any of the pages is on the managed "always disabled" list. */
async function adminBlocks(urls: readonly (string | undefined)[]): Promise<boolean> {
  const hosts = urls.map(hostOf).filter((h): h is string => !!h);
  if (hosts.length === 0) return false;
  const forced = normalizeHostList((await readManagedPolicy()).forcedBlocklist ?? []);
  return forced.length > 0 && hosts.some((h) => isHostBlocked(forced, h));
}
