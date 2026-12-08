import { setCapture, type CapturePayload } from '../shared/capture';
import { saveDraft } from '../shared/storage';

export const CAPTURE_PATH = 'src/capture/index.html';

/**
 * Store the capture and open the Quick Capture window (chrome.windows.create needs no
 * permission). If a window cannot be opened, the text goes to the library editor instead, as
 * before Quick Capture existed, so a capture is never lost.
 */
export async function openCaptureWindow(payload: CapturePayload): Promise<void> {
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
