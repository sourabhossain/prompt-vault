import { beforeEach, describe, expect, it, vi } from 'vitest';

// Integration smoke test for the popup controller, driven through the real DOM in
// jsdom against an in-memory chrome.storage. Complements the storage/search unit tests
// by exercising the render → create → delete UI path end to end.

interface FakeArea {
  get(keys?: string | string[] | null): Promise<Record<string, unknown>>;
  set(obj: Record<string, unknown>): Promise<void>;
  remove(keys: string | string[]): Promise<void>;
}

function makeArea(): FakeArea {
  const store = new Map<string, unknown>();
  return {
    async get(keys) {
      if (keys == null) {
        return Object.fromEntries([...store.entries()].map(([k, v]) => [k, structuredClone(v)]));
      }
      const list = Array.isArray(keys) ? keys : [keys];
      const out: Record<string, unknown> = {};
      for (const k of list) if (store.has(k)) out[k] = structuredClone(store.get(k));
      return out;
    },
    async set(obj) {
      for (const [k, v] of Object.entries(obj)) store.set(k, structuredClone(v));
    },
    async remove(keys) {
      const list = Array.isArray(keys) ? keys : [keys];
      for (const k of list) store.delete(k);
    },
  };
}

function findButton(label: string, root: ParentNode = document): HTMLButtonElement {
  const btn = [...root.querySelectorAll('button')].find((b) => b.textContent === label);
  if (!btn) throw new Error(`button "${label}" not found`);
  return btn;
}

function findByLabel(label: string, root: ParentNode = document): HTMLButtonElement {
  const btn = root.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`);
  if (!btn) throw new Error(`button [aria-label="${label}"] not found`);
  return btn;
}

beforeEach(() => {
  vi.resetModules();
  document.body.innerHTML = '<main id="app"></main>';
  (globalThis as unknown as { chrome: unknown }).chrome = {
    storage: { sync: makeArea(), local: makeArea() },
  };
});

async function loadPopup(): Promise<void> {
  await import('../src/popup/main');
  await vi.waitFor(() => {
    if (!document.querySelector('.list-view')) throw new Error('popup not rendered yet');
  });
}

async function createPromptViaUi(title: string): Promise<void> {
  findButton('New prompt').click();
  const titleInput = document.querySelector<HTMLInputElement>('.editor input.field');
  if (!titleInput) throw new Error('title input not found');
  titleInput.value = title;
  findButton('Save prompt').click();
  await vi.waitFor(() => {
    if (document.querySelector('.card-title')?.textContent !== title) {
      throw new Error('card not rendered yet');
    }
  });
}

describe('popup', () => {
  it('renders the empty state on first load', async () => {
    await loadPopup();
    expect(document.querySelector('.empty')?.textContent).toContain('No prompts yet');
    expect(findButton('New prompt')).toBeTruthy();
  });

  it('creates a prompt through the editor and shows it in the list', async () => {
    await loadPopup();
    await createPromptViaUi('My prompt');
    expect(document.querySelector('.card-title')?.textContent).toBe('My prompt');
  });

  it('surfaces quiet export / import / options actions in the toolbar popup', async () => {
    await loadPopup();
    expect(findButton('Export')).toBeTruthy();
    expect(findButton('Import')).toBeTruthy();
    expect(findButton('Options')).toBeTruthy();
    // Quiet styling: no loud accent on the data actions.
    expect(findButton('Export').classList.contains('primary')).toBe(false);
  });

  it('shows the backup hint only once there are prompts, and hides it after dismiss', async () => {
    await loadPopup();
    // Empty vault: nothing to lose, so no nudge.
    expect(document.querySelector('.backup-hint')).toBeNull();

    await createPromptViaUi('Worth backing up');
    expect(document.querySelector('.backup-hint')).toBeTruthy();

    findButton('Dismiss', document.querySelector('.backup-hint')!).click();
    await vi.waitFor(() => {
      if (document.querySelector('.backup-hint')) throw new Error('hint still showing');
    });
    expect(document.querySelector('.backup-hint')).toBeNull();
    // The prompt is still there — dismissing the hint doesn't touch data.
    expect(document.querySelector('.card-title')?.textContent).toBe('Worth backing up');
  });

  it('requires two steps to delete a prompt (never deletes silently)', async () => {
    await loadPopup();
    await createPromptViaUi('Doomed');

    // First activation only reveals the confirmation — the prompt is still present.
    findByLabel('Delete prompt', document.querySelector('.card')!).click();
    expect(document.querySelector('.row-confirm')).toBeTruthy();
    expect(document.querySelector('.card-title')?.textContent).toBe('Doomed');

    // Confirming actually deletes it (the confirm "Delete" is a text button).
    findButton('Delete', document.querySelector('.card')!).click();
    await vi.waitFor(() => {
      if (!document.querySelector('.empty')) throw new Error('not deleted yet');
    });
    expect(document.querySelector('.card')).toBeNull();
  });
});
