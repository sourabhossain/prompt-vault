import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_SETTINGS } from '../src/shared/constants';
import type { Workflow } from '../src/shared/types';
import type { OptionsContext } from '../src/options/context';
import { installFakeChrome, tick } from './helpers/fakeChrome';

// A workflow card carries two buttons (Start, Edit), as docs/DESIGN_SYSTEM.md asks of every
// card; Delete lives in the editor of a saved workflow, still behind a confirm and with Undo.

const en = (key: string): string =>
  (
    globalThis as unknown as { chrome: { i18n: { getMessage(k: string): string } } }
  ).chrome.i18n.getMessage(key);

const workflow: Workflow = {
  id: 'wf-1',
  name: 'Article',
  steps: [{ id: 's1', title: 'Outline', text: 'Outline the article.' }],
  createdAt: 1,
  updatedAt: 1,
};

describe('workflow cards and editor', () => {
  let host: HTMLElement;
  let ctx: OptionsContext;
  let confirm: ReturnType<typeof vi.fn>;

  const labels = (root: ParentNode): string[] =>
    [...root.querySelectorAll('button')].map((b) => b.textContent?.trim() ?? '');
  const btn = (root: ParentNode, label: string): HTMLButtonElement => {
    const b = [...root.querySelectorAll('button')].find((x) => x.textContent?.trim() === label);
    if (!b) throw new Error(`no button ${label}`);
    return b;
  };
  const settle = async (): Promise<void> => {
    for (let i = 0; i < 6; i++) await tick();
  };

  beforeEach(async () => {
    vi.resetModules();
    installFakeChrome();
    confirm = vi.fn(async () => true);
    vi.doMock('../src/shared/ui/dialog', () => ({ confirmDialog: confirm }));
    const { mutateExtras, readExtras } = await import('../src/shared/extras');
    await mutateExtras((x) => {
      x.workflows = [structuredClone(workflow)];
      return { value: null };
    });
    const { buildWorkflows } = await import('../src/options/workflows');
    host = document.createElement('div');
    document.body.replaceChildren(host);
    ctx = {
      state: {
        all: [],
        categories: [],
        settings: { ...DEFAULT_SETTINGS },
        extras: await readExtras(),
        active: { workspaceId: null, profileId: null },
      } as unknown as OptionsContext['state'],
      reload: async () => {
        ctx.state.extras = await readExtras();
      },
      render: () => host.replaceChildren(buildWorkflows(ctx)),
      note: () => {},
      navigate: () => {},
    };
    ctx.render();
    await settle();
  });

  it('a card shows Start and Edit, and nothing else', () => {
    const card = host.querySelector('.wf-row')!;
    expect(labels(card)).toEqual([en('workflowStart'), en('actionEdit')]);
  });

  it("a saved workflow's editor has Delete after Cancel and Save; it confirms, deletes and closes", async () => {
    btn(host.querySelector('.wf-row')!, en('actionEdit')).click();
    const editor = host.querySelector('.wf-editor')!;
    expect(editor).not.toBeNull();
    const del = btn(editor, en('actionDelete'));
    expect(del.classList.contains('danger-outline')).toBe(true);
    const footer = labels(del.parentElement!);
    expect(footer).toEqual([en('actionCancel'), en('actionSave'), en('actionDelete')]);

    del.click();
    await settle();
    expect(confirm).toHaveBeenCalledWith(
      expect.objectContaining({ title: en('workflowDeleteTitle'), danger: true }),
    );
    const { readExtras } = await import('../src/shared/extras');
    expect((await readExtras()).workflows).toEqual([]);
    expect(host.querySelector('.wf-editor')).toBeNull();
    expect(host.querySelector('.wf-row')).toBeNull();
  });

  it('cancelling the confirm keeps the workflow and the editor open', async () => {
    confirm.mockResolvedValueOnce(false);
    btn(host.querySelector('.wf-row')!, en('actionEdit')).click();
    btn(host.querySelector('.wf-editor')!, en('actionDelete')).click();
    await settle();
    const { readExtras } = await import('../src/shared/extras');
    expect((await readExtras()).workflows.map((w) => w.id)).toEqual(['wf-1']);
    expect(host.querySelector('.wf-editor')).not.toBeNull();
  });

  it('a new workflow has nothing to delete yet', () => {
    btn(host, en('workflowNew')).click();
    const editor = host.querySelector('.wf-editor')!;
    expect(labels(editor)).not.toContain(en('actionDelete'));
  });
});
