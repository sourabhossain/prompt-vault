import { describe, expect, it } from 'vitest';
import { actionButton } from '../src/shared/ui/actions';

// A button that opens a confirm dialog is disabled while its action runs. When the dialog
// closes, the browser tries to return focus to it, finds it disabled, and focus falls to the
// page body: keyboard and screen-reader users lose their place.
describe('actionButton focus', () => {
  it('gets focus back when its action ends with focus lost to the page', async () => {
    let finish!: () => void;
    const btn = actionButton('Empty trash', {
      run: () =>
        new Promise<void>((resolve) => {
          finish = resolve;
        }),
    });
    document.body.append(btn);
    btn.focus();
    btn.click();
    expect(btn.disabled).toBe(true);
    // What the browser does when a focused button becomes disabled: focus falls to the body.
    const temp = document.createElement('input');
    document.body.append(temp);
    temp.focus();
    temp.remove();
    expect(document.activeElement).toBe(document.body);
    finish();
    await new Promise((r) => setTimeout(r, 5));
    expect(btn.disabled).toBe(false);
    expect(document.activeElement).toBe(btn);
    btn.remove();
  });

  it('leaves focus alone when the action moved it somewhere on purpose', async () => {
    const other = document.createElement('input');
    const btn = actionButton('Open', {
      run: async () => {
        other.focus();
      },
    });
    document.body.append(btn, other);
    btn.focus();
    btn.click();
    await new Promise((r) => setTimeout(r, 5));
    expect(document.activeElement).toBe(other);
    btn.remove();
    other.remove();
  });

  it('gets focus back from a dialog that is closing when the action ends', async () => {
    let finish!: () => void;
    const btn = actionButton('Empty trash', {
      run: () =>
        new Promise<void>((resolve) => {
          finish = resolve;
        }),
    });
    const dialog = document.createElement('dialog');
    const cancel = document.createElement('button');
    dialog.append(cancel);
    document.body.append(btn, dialog);
    btn.focus();
    btn.click();
    dialog.setAttribute('open', '');
    cancel.focus();
    dialog.removeAttribute('open'); // closed, still in the page while its close event runs
    finish();
    dialog.remove();
    await new Promise((r) => setTimeout(r, 5));
    expect(document.activeElement).toBe(btn);
    btn.remove();
  });

  it('does not take focus when it was not focused before the click', async () => {
    const btn = actionButton('Go', { run: async () => undefined });
    document.body.append(btn);
    (document.activeElement as HTMLElement | null)?.blur();
    btn.click();
    await new Promise((r) => setTimeout(r, 5));
    expect(document.activeElement).toBe(document.body);
    btn.remove();
  });
});
