import { openCaptureWindow } from '../src/background/captureWindow';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { handleMessage } from '../src/background/router';
import { aiUnsupportedText } from '../src/shared/ai';
import { readCapture, setCapture, suggestTitle } from '../src/shared/capture';
import { csvCell, parseCsv, promptsToCsv, rowsFromCsv, guessMapping } from '../src/shared/csv';
import { emptyExtras, mergeExtras, mutateExtras } from '../src/shared/extras';
import {
  clearUsageHistory,
  pushRecentSearch,
  readHistory,
  readRecentSearches,
  readUsageHistory,
  recordUsageHistory,
} from '../src/shared/localData';
import { buildPack, packPromptsToImport, parsePack, PACK_FORMAT } from '../src/shared/packs';
import { siteRuleFor } from '../src/shared/resolve';
import {
  bulkUpdate,
  createPrompt,
  readVault,
  restoreSnapshot,
  sanitizeSourceUrl,
  undoCreate,
  updateBodies,
  updateSettings,
} from '../src/shared/storage';
import type { Block, Extras, Prompt, Workflow } from '../src/shared/types';
import { advance, back, isFinished, startRun } from '../src/shared/workflowRuns';
import { installFakeChrome } from './helpers/fakeChrome';

const DAY = 86_400_000;

function mkPrompt(id: string, extra: Partial<Prompt> = {}): Prompt {
  return {
    id,
    title: id,
    body: `body of ${id}`,
    category: 'general',
    tags: [],
    pinned: false,
    createdAt: 10,
    updatedAt: 10,
    lastUsedAt: 10,
    usageCount: 0,
    ...extra,
  };
}

function mkBlock(key: string, body: string, extra: Partial<Block> = {}): Block {
  return { id: `b-${key}`, key, title: key, body, createdAt: 1, updatedAt: 1, ...extra };
}

describe('prompt packs', () => {
  it('leave out device-only prompts and blocks, and carry referenced blocks recursively', () => {
    const prompts = [
      mkPrompt('a', { body: 'Hi {{block:sig}} {{profile.company}} {{name}}' }),
      mkPrompt('secret', { body: 'private', localOnly: true }),
      mkPrompt('b', { body: 'Uses {{block:mine}}' }),
    ];
    const blocks = [
      mkBlock('sig', 'Regards, {{block:team}}'),
      mkBlock('team', 'The team'),
      mkBlock('mine', 'device only', { localOnly: true }),
      mkBlock('unused', 'not referenced'),
    ];
    const res = buildPack('Test', prompts, [], blocks, '2026-01-01T00:00:00.000Z');
    expect(res.pack.format).toBe(PACK_FORMAT);
    expect(res.pack.prompts.map((p) => p.id).sort()).toEqual(['a', 'b']);
    expect(res.skippedDeviceOnly).toBe(1);
    expect(res.pack.blocks.map((b) => b.key).sort()).toEqual(['sig', 'team']);
    expect(res.skippedBlocks).toEqual(['mine']);
    // Only the variable names travel, never values.
    expect(res.pack.variables).toEqual(['company']);
    const json = JSON.stringify(res.pack);
    expect(json).not.toContain('usageCount');
    expect(json).not.toContain('private');
  });

  it('parse strictly and import only the selected prompts with fresh usage', () => {
    expect(parsePack({ format: 'other' }).ok).toBe(false);
    expect(parsePack({ format: PACK_FORMAT, version: 2 }).ok).toBe(false);
    // Nothing usable inside (damaged or hand-edited file): refused, not shown as an empty pack.
    expect(parsePack({ format: PACK_FORMAT, version: 1, prompts: 'nope' })).toEqual({
      ok: false,
      error: 'empty',
    });
    expect(parsePack({ format: PACK_FORMAT, version: 1, prompts: [{ id: 1 }] }).ok).toBe(false);
    const parsed = parsePack({
      format: PACK_FORMAT,
      version: 1,
      name: 'P',
      prompts: [
        { id: 'x', title: 'X', body: 'x body', tags: ['t'], category: 'c1' },
        { id: '__proto__', title: 'bad', body: 'bad' },
        { id: 'y', title: 'Y', body: 'y body', shortcut: 'not valid!' },
        'junk',
      ],
      categories: [{ id: 'c1', name: 'Cat' }],
      blocks: [
        { key: 'Bad Key', body: 'x' },
        { key: 'ok-key', title: 'Ok', body: 'fine' },
      ],
      variables: ['company', 'NOT OK'],
    });
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.pack.prompts.map((p) => p.id)).toEqual(['x', 'y']);
    expect(parsed.pack.prompts[1]!.shortcut).toBeUndefined();
    expect(parsed.pack.blocks.map((b) => b.key)).toEqual(['ok-key']);
    expect(parsed.pack.variables).toEqual(['company']);
    const imp = packPromptsToImport(parsed.pack, new Set(['x']), 500);
    expect(imp.prompts).toHaveLength(1);
    expect(imp.prompts[0]).toMatchObject({ id: 'x', usageCount: 0, pinned: false, createdAt: 500 });
    expect(imp.categories.map((c) => c.id)).toEqual(['c1']);
  });
});

describe('merging extras from a backup never overwrites', () => {
  it('keeps existing ids and block keys, adds the rest', () => {
    const base: Extras = {
      ...emptyExtras(),
      blocks: [mkBlock('sig', 'mine')],
      siteRules: [{ host: 'a.com', paused: true }],
    };
    const incoming: Extras = {
      ...emptyExtras(),
      blocks: [{ ...mkBlock('sig', 'theirs'), id: 'other-id' }, mkBlock('new', 'new block')],
      siteRules: [
        { host: 'a.com', trigger: ';;' },
        { host: 'b.com', paused: true },
      ],
      workspaces: [{ id: 'w1', name: 'Work', createdAt: 1 }],
    };
    const res = mergeExtras(base, incoming);
    expect(res.next.blocks.find((b) => b.key === 'sig')!.body).toBe('mine');
    expect(res.next.blocks.map((b) => b.key).sort()).toEqual(['new', 'sig']);
    expect(res.next.siteRules.find((r) => r.host === 'a.com')).toEqual({
      host: 'a.com',
      paused: true,
    });
    expect(res.next.siteRules.map((r) => r.host).sort()).toEqual(['a.com', 'b.com']);
    expect(res.next.workspaces).toHaveLength(1);
    expect(res.added).toBe(3);
    expect(res.skipped).toBe(2);
  });
});

describe('CSV is spreadsheet-safe and round-trips', () => {
  it('neutralizes formula cells and re-imports them unchanged', () => {
    expect(csvCell('=SUM(A1)')).toBe(`"'=SUM(A1)"`);
    expect(csvCell('@cmd')).toBe(`"'@cmd"`);
    expect(csvCell('plain "quoted"')).toBe('"plain ""quoted"""');
    const prompts = [
      mkPrompt('a', {
        title: '=HYPERLINK("x")',
        body: 'line 1\nline 2, with comma',
        tags: ['x', 'y'],
      }),
      mkPrompt('b', { title: 'বাংলা', body: '-minus first', pinned: true }),
    ];
    const csv = promptsToCsv(prompts, [{ id: 'general', name: 'General', createdAt: 1 }], []);
    const [header, ...rows] = parseCsv(csv);
    const back = rowsFromCsv(rows, guessMapping(header!));
    expect(back.map((r) => r.title)).toEqual(['=HYPERLINK("x")', 'বাংলা']);
    expect(back[0]!.body).toBe('line 1\nline 2, with comma');
    expect(back[0]!.tags).toEqual(['x', 'y']);
    expect(back[1]!.body).toBe('-minus first');
    expect(back[1]!.pinned).toBe(true);
  });

  it('reads the Bangla "yes" (হ্যাঁ) in the pinned column, as the Bangla label says', () => {
    const rows = [
      ['A', 'body a', 'হ্যাঁ'],
      ['B', 'body b', 'না'],
    ];
    const back = rowsFromCsv(rows, { title: 0, body: 1, pinned: 2 });
    expect(back.map((r) => r.pinned)).toEqual([true, false]);
  });
});

describe('small helpers', () => {
  it('suggests a title from the first meaningful line', () => {
    expect(suggestTitle('\n\n## Summarize this article.\nmore')).toBe('Summarize this article');
    const long = suggestTitle(`${'word '.repeat(30)}end`);
    expect(long.length).toBeLessThanOrEqual(61);
    expect(long.endsWith('…')).toBe(true);
  });

  it('finds the exact or closest parent-domain site rule', () => {
    const rules = [{ host: 'example.com', paused: true }, { host: 'docs.example.com' }];
    expect(siteRuleFor(rules, 'docs.example.com')?.host).toBe('docs.example.com');
    expect(siteRuleFor(rules, 'a.b.example.com')?.host).toBe('example.com');
    expect(siteRuleFor(rules, 'notexample.com')).toBeNull();
  });

  it('never stores a captured page query string or fragment, and drops stale captures (PV-104)', async () => {
    installFakeChrome();
    await setCapture({ text: 'sel', url: 'https://a.com/reset?token=SECRET#t=1', at: Date.now() });
    const raw = JSON.stringify(await chrome.storage.local.get(null));
    expect(raw).not.toContain('SECRET');
    expect((await readCapture())?.url).toBe('https://a.com/reset');
    await setCapture({ text: 'old', at: Date.now() - 8 * 24 * 60 * 60 * 1000 });
    expect(await readCapture()).toBeNull();
    expect(JSON.stringify(await chrome.storage.local.get(null))).not.toContain('"old"');
  });

  it('takes nothing from a page on the admin "always disabled" list (PV-119)', async () => {
    const fake = installFakeChrome();
    await fake.managed.set({ forcedBlocklist: ['corp.example'] });
    const opened: unknown[] = [];
    (chrome as unknown as { windows: unknown }).windows = {
      create: async (o: unknown) => void opened.push(o),
    };
    await openCaptureWindow({
      text: 'internal figures',
      url: 'https://wiki.corp.example/page',
      pageTitle: 'Internal',
      at: Date.now(),
    });
    expect(opened).toHaveLength(1);
    expect(await readCapture()).toMatchObject({ text: '' });
    expect(JSON.stringify(await chrome.storage.local.get(null))).not.toContain('internal figures');

    // A frame embedded in a blocked page is covered by the page's address.
    await openCaptureWindow(
      { text: 'frame text', url: 'https://widget.example/x', at: Date.now() },
      'https://corp.example/home',
    );
    expect(await readCapture()).toMatchObject({ text: '' });

    await openCaptureWindow({ text: 'public', url: 'https://news.example/a', at: Date.now() });
    expect(await readCapture()).toMatchObject({ text: 'public' });
  });

  it('keeps only origin and path of a source URL', () => {
    expect(sanitizeSourceUrl('https://a.com/p/q?token=SECRET#frag')).toBe('https://a.com/p/q');
    expect(sanitizeSourceUrl('javascript:alert(1)')).toBe('');
    expect(sanitizeSourceUrl('chrome://settings')).toBe('');
    expect(sanitizeSourceUrl('https://user:pass@a.com/')).not.toContain('pass');
  });

  it('flags Bangla text as unsupported by the on-device model', () => {
    expect(aiUnsupportedText('Write an email')).toBe(false);
    expect(aiUnsupportedText('একটি ইমেইল লিখুন')).toBe(true);
  });

  it('walks a workflow forward and back', () => {
    const w: Workflow = {
      id: 'w',
      name: 'W',
      steps: [
        { id: 's1', title: 'One', text: '1' },
        { id: 's2', title: 'Two', text: '2', optional: true },
      ],
      createdAt: 1,
      updatedAt: 1,
    };
    let run = startRun(w, 5);
    run = advance(run, w, 'done');
    expect(run.step).toBe(1);
    run = advance(run, w, 'skip');
    expect(isFinished(run, w)).toBe(true);
    expect(run.done).toEqual(['s1']);
    expect(run.skipped).toEqual(['s2']);
    run = back(run);
    run = advance(run, w, 'done');
    expect(run.skipped).toEqual([]);
    expect(run.done).toEqual(['s1', 's2']);
  });
});

describe('storage: bulk actions, undo and history', () => {
  beforeEach(() => {
    installFakeChrome();
  });

  it('bulk pin and tag report changed and skipped, and a snapshot undoes them', async () => {
    const a = (await createPrompt({ title: 'A', body: 'a', category: 'general', tags: ['x'] }))
      .prompt;
    const b = (await createPrompt({ title: 'B', body: 'b', category: 'general', pinned: true }))
      .prompt;
    const pin = await bulkUpdate([a.id, b.id, 'gone'], { kind: 'pin', pinned: true });
    expect(pin.changed).toBe(1);
    expect(pin.skipped).toBe(2);
    const tag = await bulkUpdate([a.id, b.id], { kind: 'add-tag', tag: 'x' });
    expect(tag.changed).toBe(1);
    const restored = await restoreSnapshot([...pin.before, ...tag.before]);
    expect(restored.restored).toBe(2);
    const after = (await readVault()).data.prompts;
    expect(after.find((p) => p.id === a.id)!.pinned).toBe(false);
    expect(after.find((p) => p.id === b.id)!.tags).toEqual([]);
  });

  it('bulk trash then restore, and undoCreate removes a fresh prompt', async () => {
    const a = (await createPrompt({ title: 'A', body: 'a', category: 'general' })).prompt;
    const trash = await bulkUpdate([a.id], { kind: 'trash' });
    expect(trash.changed).toBe(1);
    expect((await readVault()).data.prompts.find((p) => p.id === a.id)!.deletedAt).toBeDefined();
    await bulkUpdate([a.id], { kind: 'restore' });
    expect((await readVault()).data.prompts.find((p) => p.id === a.id)!.deletedAt).toBeUndefined();
    await undoCreate(a.id);
    expect((await readVault()).data.prompts.some((p) => p.id === a.id)).toBe(false);
  });

  it('updateBodies keeps the previous text in version history', async () => {
    const a = (await createPrompt({ title: 'A', body: 'old {{block:x}}', category: 'general' }))
      .prompt;
    const res = await updateBodies([
      { id: a.id, body: 'new {{block:y}}' },
      { id: 'missing', body: 'x' },
    ]);
    expect(res.changed).toBe(1);
    const p = (await readVault()).data.prompts.find((x) => x.id === a.id)!;
    expect(p.body).toBe('new {{block:y}}');
    expect((await readHistory(a.id)).some((v) => v.body === 'old {{block:x}}')).toBe(true);
  });

  it('usage history honours retention and can be cleared', async () => {
    const now = 100 * DAY;
    await recordUsageHistory('old', 30, now - 40 * DAY);
    await recordUsageHistory('new', 30, now);
    expect((await readUsageHistory(30, now)).map((e) => e.id)).toEqual(['new']);
    await clearUsageHistory();
    expect(await readUsageHistory(30, now)).toEqual([]);
  });

  it('recent searches are de-duplicated, newest first, and ignore one-letter queries', async () => {
    await pushRecentSearch('email');
    await pushRecentSearch('x');
    await pushRecentSearch('summary');
    await pushRecentSearch('email');
    expect(await readRecentSearches()).toEqual(['email', 'summary']);
  });
});

describe('router: site rules, reuse last and the privacy switches', () => {
  beforeEach(() => {
    installFakeChrome();
  });

  it('GET_SETTINGS applies a site trigger and reports a paused site', async () => {
    await mutateExtras((x) => {
      x.siteRules.push(
        { host: 'chat.example.com', trigger: ';;' },
        { host: 'paused.com', paused: true },
      );
      return { value: null };
    });
    const res = (await handleMessage({ type: 'GET_SETTINGS', host: 'chat.example.com' })) as {
      settings: { triggerSequence: string };
      sitePaused?: boolean;
    };
    expect(res.settings.triggerSequence).toBe(';;');
    expect(res.sitePaused).toBeUndefined();
    const paused = (await handleMessage({ type: 'GET_SETTINGS', host: 'www.paused.com' })) as {
      sitePaused?: boolean;
    };
    expect(paused.sitePaused).toBe(true);
    const other = (await handleMessage({ type: 'GET_SETTINGS', host: 'other.org' })) as {
      settings: { triggerSequence: string };
    };
    expect(other.settings.triggerSequence).toBe('//');
  });

  it('RECORD_USAGE writes history only when it is on, and GET_LAST_USED returns the prompt', async () => {
    const a = (await createPrompt({ title: 'A', body: 'Hello {{block:sig}}', category: 'general' }))
      .prompt;
    await mutateExtras((x) => {
      x.blocks.push(mkBlock('sig', 'Regards'));
      return { value: null };
    });
    await handleMessage({ type: 'RECORD_USAGE', id: a.id, host: 'x.com', chars: 5 });
    const last = (await handleMessage({ type: 'GET_LAST_USED' } as never)) as {
      prompt: Prompt | null;
    };
    expect(last.prompt?.id).toBe(a.id);
    // The prompt is ready to insert: blocks expanded.
    expect(last.prompt?.body).toBe('Hello Regards');

    // History off but usage counts on: the counters still know the last prompt (PV-042).
    await clearUsageHistory();
    await updateSettings({ historyEnabled: false });
    const fromStats = (await handleMessage({ type: 'GET_LAST_USED' } as never)) as {
      prompt: Prompt | null;
    };
    expect(fromStats.prompt?.id).toBe(a.id);

    await updateSettings({ historyEnabled: false, statsEnabled: false });
    await handleMessage({ type: 'RECORD_USAGE', id: a.id, host: 'x.com', chars: 5 });
    expect(await readUsageHistory(365)).toEqual([]);
    const none = (await handleMessage({ type: 'GET_LAST_USED' } as never)) as {
      prompt: Prompt | null;
    };
    expect(none.prompt).toBeNull();
  });
});

describe('copy from a prompt row expands blocks and profile variables (PV-040)', () => {
  it('writes the resolved text, not the raw tokens', async () => {
    const { renderPromptRow } = await import('../src/shared/ui/promptRow');
    const { resolvePrompt } = await import('../src/shared/resolve');
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    const extras: Extras = {
      ...emptyExtras(),
      blocks: [mkBlock('sig', 'Regards, Team')],
      profiles: [{ id: 'p1', name: 'Work', values: { company: 'Acme' } }],
    };
    const env = { extras, active: { workspaceId: null, profileId: 'p1' } };
    const p = mkPrompt('a', { body: 'Hello from {{profile.company}}. {{block:sig}}' });
    const noop = (): void => undefined;
    const row = renderPromptRow(
      p,
      { onOpen: noop, onEdit: noop, onDuplicate: noop, onTogglePin: noop, onDelete: noop },
      {
        categoryName: 'General',
        now: 0,
        openLabel: 'Insert',
        resolve: (x) => resolvePrompt(x, env),
      },
    );
    document.body.append(row);
    row.querySelector<HTMLButtonElement>('button[aria-label="Copy text"]')!.click();
    await vi.waitFor(() => expect(writeText).toHaveBeenCalled());
    expect(writeText).toHaveBeenCalledWith('Hello from Acme. Regards, Team');
    row.remove();
  });
});
