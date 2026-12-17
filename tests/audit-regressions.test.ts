import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { runMigrations } from '../src/background/migrations';
import { isSensitiveField } from '../src/content/surface';
import { signature } from '../src/content/insertion/contentEditable';
import { STORAGE_KEYS, TRASH_RETENTION_DAYS } from '../src/shared/constants';
import { mergeImport, mergeVaultPrompts, validateImport } from '../src/shared/importExport';
import { detectSecrets } from '../src/shared/secrets';
import {
  normalizeHostname,
  hostnameMatchesEntry,
  isHostBlocked,
} from '../src/shared/settingsRules';
import {
  createPrompt,
  deletePrompt,
  getSyncStatus,
  listPrompts,
  listTrash,
  purgeExpiredTrashNow,
  readVault,
  restorePrompt,
} from '../src/shared/storage';
import type { Category, Prompt, Settings } from '../src/shared/types';
import { fillVariables } from '../src/shared/variables';
import { installFakeChrome, type FakeChrome } from './helpers/fakeChrome';

// Regression tests for defects found in the pre-release audit (see ISSUE_TRACKER.md). Each test
// failed, or would have failed, on the code before its fix.

const mk = (id: string, extra: Partial<Prompt> = {}): Prompt => ({
  id,
  title: id,
  body: `body ${id}`,
  category: 'general',
  tags: [],
  pinned: false,
  createdAt: 10,
  updatedAt: 10,
  lastUsedAt: 10,
  usageCount: 0,
  ...extra,
});
const categories: Category[] = [{ id: 'general', name: 'General', createdAt: 1 }];
const settings: Settings = {
  triggerSequence: '//',
  contentEditableEnabled: true,
  showFocusIcon: true,
  focusIconMode: 'all',
  focusIconAllowlist: [],
  blocklist: [],
  backupHintDismissed: false,
  acceptKeys: 'enter-tab',
  expanderEnabled: true,
  theme: 'auto',
  density: 'compact',
  rememberValues: true,
  ratePromptDismissed: false,
  contextRanking: true,
  historyEnabled: true,
  historyDays: 30,
  statsEnabled: true,
  defaultSort: 'recent',
};

let fake: FakeChrome;
beforeEach(() => {
  fake = installFakeChrome();
});
afterEach(() => {
  vi.useRealTimers();
});
const syncedJson = (): string => JSON.stringify([...fake.sync.__store.entries()]);

describe('PV-001 import never clears device-only', () => {
  for (const mode of ['update', 'replace'] as const) {
    it(`keeps localOnly when an older backup overwrites the prompt (${mode})`, () => {
      const existing = [mk('p', { localOnly: true, updatedAt: 10 })];
      const incoming = [mk('p', { updatedAt: 20, body: 'from backup' })];
      const out = mergeImport(
        { prompts: existing, categories },
        { prompts: incoming, categories },
        mode,
      );
      const p = out.prompts.find((x) => x.id === 'p')!;
      expect(p.body).toBe('from backup');
      expect(p.localOnly).toBe(true);
    });
  }

  it('a newer remote edit never turns a device-only prompt back into a synced one', () => {
    const merged = mergeVaultPrompts(
      [mk('p', { localOnly: true, updatedAt: 10 })],
      [mk('p', { updatedAt: 99, body: 'edited elsewhere' })],
    );
    expect(merged).toHaveLength(1);
    expect(merged[0]!.localOnly).toBe(true);
  });
});

describe('PV-003 first run writes nothing to Chrome Sync', () => {
  it('leaves chrome.storage.sync empty until the user changes something', async () => {
    await runMigrations();
    expect(fake.sync.__store.size).toBe(0);
    expect((await readVault()).data.prompts).toEqual([]);
    await createPrompt({ title: 'first', body: 'b' });
    expect(syncedJson()).toContain('first');
  });
});

describe('PV-004 sync status is not "Sync on" after a failed write', () => {
  it('reports pending after a failed sync write and clears on the next success', async () => {
    await createPrompt({ title: 'a', body: 'b' });
    expect((await getSyncStatus()).pending).toBeUndefined();
    fake.sync.__failNextSetWith(new Error('Sync service unavailable'));
    await expect(createPrompt({ title: 'c', body: 'd' })).rejects.toThrow();
    const status = await getSyncStatus();
    expect(status.mode).toBe('sync');
    expect(status.pending).toBe(true);
    await createPrompt({ title: 'e', body: 'f' });
    expect((await getSyncStatus()).pending).toBeUndefined();
    expect(fake.local.__store.has(STORAGE_KEYS.syncError)).toBe(false);
  });
});

describe('PV-005 mixed chunks with the same writeId are detected', () => {
  it('falls back to the last good copy when chunk content does not match the meta hash', async () => {
    await createPrompt({ title: 'Original title', body: 'b' });
    const chunk = fake.sync.__store.get(`${STORAGE_KEYS.chunkPrefix}0`) as { d: string };
    // Same writeId and count, different (still valid JSON) content: what a cross-device mix
    // of two writes that both used writeId N+1 looks like.
    chunk.d = chunk.d.replace('Original title', 'Tampered title');
    const read = await readVault();
    expect(read.recovered).toBe(true);
    expect(read.data.prompts[0]!.title).toBe('Original title');
  });
});

describe('PV-006 Trash: 30 days means 30 days, restore keeps shortcuts unique', () => {
  it('expired trash is not listed or restorable, and the startup purge removes it', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-01-01T00:00:00Z'));
    const { prompt } = await createPrompt({ title: 'old', body: 'b' });
    await deletePrompt(prompt.id);
    expect((await listTrash()).map((p) => p.id)).toEqual([prompt.id]);
    vi.setSystemTime(
      new Date(Date.parse('2026-01-01T00:00:00Z') + (TRASH_RETENTION_DAYS + 1) * 86_400_000),
    );
    expect(await listTrash()).toEqual([]);
    expect((await restorePrompt(prompt.id)).restored).toBe(false);
    expect(syncedJson()).toContain('old'); // still stored until a write happens...
    expect(await purgeExpiredTrashNow()).toBe(1);
    expect(syncedJson()).not.toContain('"title":"old"'); // ...and the startup purge removes it
    expect(await purgeExpiredTrashNow()).toBe(0); // nothing expired: no write
  });

  it('a restored prompt gives up a shortcut another active prompt took meanwhile', async () => {
    const { prompt: a } = await createPrompt({ title: 'A', body: 'a', shortcut: 'hi' });
    await deletePrompt(a.id);
    await createPrompt({ title: 'B', body: 'b', shortcut: 'hi' });
    const res = await restorePrompt(a.id);
    expect(res.shortcutDropped).toBe('hi'); // the UI tells the user which shortcut it lost
    const list = await listPrompts();
    expect(list.find((p) => p.title === 'A')!.shortcut).toBeUndefined();
    expect(list.find((p) => p.title === 'B')!.shortcut).toBe('hi');
  });

  it('importing an id that is in the Trash restores it instead of skipping it', () => {
    const out = mergeImport(
      { prompts: [mk('pack-1', { deletedAt: 5 })], categories },
      { prompts: [mk('pack-1')], categories },
      'merge',
    );
    expect(out.imported).toBe(1);
    expect(out.prompts[0]!.deletedAt).toBeUndefined();
  });
});

describe('PV-010 Object.prototype names are plain names', () => {
  it('{{constructor}} and {{toString}} insert the typed value or nothing, never native code', () => {
    expect(fillVariables('Hi {{constructor}}!', { values: {} }).text).toBe('Hi !');
    expect(fillVariables('{{toString=x}}', { values: {} }).text).toBe('x');
    const values = JSON.parse('{"__proto__":"hello"}') as Record<string, string>;
    expect(fillVariables('X={{__proto__}}', { values }).text).toBe('X=hello');
  });

  it('import rejects prompt ids that collide with Object.prototype', () => {
    for (const id of ['__proto__', 'constructor', 'toString']) {
      const r = validateImport({
        schemaVersion: 1,
        exportedAt: 'x',
        prompts: [mk(id)],
        categories,
        settings,
      });
      expect(r.ok).toBe(false);
    }
  });
});

describe('PV-011 the change signal sees a same-length edit in a long document', () => {
  it('differs when 6 characters in the middle are replaced by 6 others', () => {
    const el = document.createElement('div');
    el.textContent = `${'A'.repeat(80)}//equa${'B'.repeat(80)}`;
    const before = signature(el);
    el.textContent = `${'A'.repeat(80)}Thanks${'B'.repeat(80)}`;
    expect(signature(el)).not.toBe(before);
  });
});

describe('PV-013 password-like fields are ignored even without type=password', () => {
  const input = (attrs: Record<string, string>): HTMLInputElement => {
    const el = document.createElement('input');
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
    return el;
  };
  it('matches common password, PIN and verification field names', () => {
    expect(isSensitiveField(input({ type: 'text', name: 'password' }))).toBe(true);
    expect(isSensitiveField(input({ type: 'text', name: 'pin' }))).toBe(true);
    expect(isSensitiveField(input({ type: 'text', id: 'verification_code' }))).toBe(true);
    expect(isSensitiveField(input({ type: 'text', placeholder: 'Password' }))).toBe(true);
  });
  it('does not catch ordinary fields with similar letters', () => {
    expect(isSensitiveField(input({ type: 'text', name: 'pinned-note' }))).toBe(false);
    expect(isSensitiveField(input({ type: 'text', name: 'spinner' }))).toBe(false);
    expect(isSensitiveField(input({ type: 'text', placeholder: 'Message' }))).toBe(false);
  });
  it('matches camelCase field names (PV-116)', () => {
    expect(isSensitiveField(input({ type: 'text', name: 'otpInput' }))).toBe(true);
    expect(isSensitiveField(input({ type: 'text', id: 'cvvField' }))).toBe(true);
    expect(isSensitiveField(input({ type: 'text', name: 'creditCardNumber' }))).toBe(true);
    expect(isSensitiveField(input({ type: 'text', name: 'topicInput' }))).toBe(false);
    expect(isSensitiveField(input({ type: 'text', name: 'chatMessage' }))).toBe(false);
  });
  it('matches PIN only as the whole value', () => {
    expect(isSensitiveField(input({ type: 'text', placeholder: 'PIN' }))).toBe(true);
    expect(isSensitiveField(input({ type: 'text', placeholder: 'Enter your PIN' }))).toBe(true);
    expect(isSensitiveField(input({ type: 'text', id: 'pin_code' }))).toBe(true);
    expect(isSensitiveField(input({ type: 'text', placeholder: 'Chat with Pin AI' }))).toBe(false);
    expect(isSensitiveField(input({ type: 'text', name: 'pin-board' }))).toBe(false);
  });
  it('leaves chat composers usable whatever their prose label says (PV-022)', () => {
    const ta = document.createElement('textarea');
    ta.setAttribute('aria-label', 'Message #otp-support');
    ta.setAttribute('placeholder', 'Describe your password reset issue');
    expect(isSensitiveField(ta)).toBe(false);
    const ce = document.createElement('div');
    ce.contentEditable = 'true';
    ce.setAttribute('aria-label', 'Write a message or pin a note about 2FA setup');
    expect(isSensitiveField(ce)).toBe(false);
    const long = input({
      type: 'text',
      placeholder: 'Ask the team about the password policy here',
    });
    expect(isSensitiveField(long)).toBe(false);
  });
});

describe('PV-014 blocklist entries are stored in the shape location.hostname has', () => {
  it('accepts wildcards, IPv6 and Unicode domains; rejects junk', () => {
    expect(normalizeHostname('*.Example.com')).toBe('example.com');
    expect(hostnameMatchesEntry('mail.example.com', normalizeHostname('*.example.com')!)).toBe(
      true,
    );
    expect(normalizeHostname('http://[::1]:8080/x')).toBe('[::1]');
    expect(normalizeHostname('bücher.de')).toBe('xn--bcher-kva.de');
    expect(normalizeHostname('https://example.com:443/path?q#h')).toBe('example.com');
    expect(normalizeHostname('exa mple')).toBeNull();
  });
});

describe('PV-016 a password warning shows none of the password', () => {
  it('masks the whole value', () => {
    const [finding] = detectSecrets('login: password=Hunter2Secret');
    expect(finding!.masked).not.toContain('cret');
    expect(finding!.masked).toContain('••••');
  });
});

describe('PV-023 the editor says when a paste hit the body limit', () => {
  it('replaces the character count with a limit notice at BODY_CHARS', async () => {
    const { renderEditor } = await import('../src/shared/ui/editor');
    const { IMPORT_LIMITS } = await import('../src/shared/importExport');
    const handle = renderEditor({
      prompt: null,
      categories,
      takenShortcuts: new Set(),
      onSave: () => {},
      onCancel: () => {},
    });
    document.body.append(handle.element);
    const body = handle.element.querySelector<HTMLTextAreaElement>('.body-input')!;
    const stats = handle.element.querySelector<HTMLElement>('.body-stats')!;
    expect(body.maxLength).toBe(IMPORT_LIMITS.BODY_CHARS);
    body.value = 'short';
    body.dispatchEvent(new Event('input', { bubbles: true }));
    expect(stats.classList.contains('warn-text')).toBe(false);
    body.value = 'x'.repeat(IMPORT_LIMITS.BODY_CHARS);
    body.dispatchEvent(new Event('input', { bubbles: true }));
    expect(stats.classList.contains('warn-text')).toBe(true);
    handle.element.remove();
  });
});

describe('PV-038 frames without a hostname act for the page that made them', () => {
  const fakeWin = (o: {
    hostname?: string;
    ancestors?: string[];
    opener?: unknown;
    referrer?: string;
  }) =>
    ({
      location: { hostname: o.hostname ?? '', ancestorOrigins: o.ancestors ?? [] },
      opener: o.opener ?? null,
      document: { referrer: o.referrer ?? '' },
    }) as unknown as Window;

  it('resolves own host, then parent, then opener, then referrer', async () => {
    const { frameHostname } = await import('../src/content/frameHost');
    expect(frameHostname(fakeWin({ hostname: 'a.com', ancestors: ['https://b.com'] }))).toBe(
      'a.com',
    );
    expect(
      frameHostname(fakeWin({ ancestors: ['https://docs.google.com', 'https://x.com'] })),
    ).toBe('docs.google.com');
    expect(frameHostname(fakeWin({ opener: { location: { hostname: 'bank.com' } } }))).toBe(
      'bank.com',
    );
    const crossOrigin = {
      get location(): never {
        throw new DOMException('Blocked', 'SecurityError');
      },
    };
    expect(frameHostname(fakeWin({ opener: crossOrigin, referrer: 'https://ref.org/p' }))).toBe(
      'ref.org',
    );
    expect(frameHostname(fakeWin({}))).toBe('');
  });

  it("Google Docs' about:blank typing iframe stays unsupported", async () => {
    const { isUnsupportedEditor } = await import('../src/content/insertion/unsupportedEditors');
    const el = document.createElement('div');
    const win = fakeWin({ ancestors: ['https://docs.google.com'] });
    Object.defineProperty(el, 'ownerDocument', { value: { defaultView: win } });
    expect(isUnsupportedEditor(el)).toBe(true);
    const other = document.createElement('div');
    Object.defineProperty(other, 'ownerDocument', {
      value: { defaultView: fakeWin({ ancestors: ['https://example.org'] }) },
    });
    expect(isUnsupportedEditor(other)).toBe(false);
  });
});

describe('PV-039 on-device AI declares its languages when it creates a session', () => {
  it('passes the same expected input and output languages to availability() and create()', async () => {
    const { aiAvailable, runAi } = await import('../src/shared/ai');
    const calls: { availability?: unknown; create?: Record<string, unknown> } = {};
    const g = globalThis as { LanguageModel?: unknown };
    g.LanguageModel = {
      availability: async (o: unknown) => ((calls.availability = o), 'available'),
      create: async (o: Record<string, unknown>) => {
        calls.create = o;
        return { prompt: async () => ' Short title ', destroy: () => {} };
      },
    };
    try {
      expect(await aiAvailable()).toBe(true);
      expect(await runAi('title', { title: '', body: 'b' })).toBe('Short title');
      expect(calls.create?.expectedOutputs).toEqual([{ type: 'text', languages: ['en'] }]);
      expect(calls.create?.expectedInputs).toEqual(
        (calls.availability as Record<string, unknown>).expectedInputs,
      );
    } finally {
      delete g.LanguageModel;
    }
  });
});

describe('PV-115 a fully qualified hostname (trailing dot) is the same site', () => {
  it('blocks "example.com." when "example.com" is blocked, and the other way round', () => {
    expect(isHostBlocked(['example.com'], 'example.com.')).toBe(true);
    expect(isHostBlocked(['example.com'], 'mail.example.com.')).toBe(true);
    expect(isHostBlocked([normalizeHostname('example.com.')!], 'example.com')).toBe(true);
    expect(normalizeHostname('https://Example.com./x')).toBe('example.com');
    expect(isHostBlocked(['example.com'], 'example.org.')).toBe(false);
  });
});

describe('PV-122 an AI suggestion never silently replaces edits made while it was written', () => {
  it('asks again before replacing a body or title the user changed meanwhile', async () => {
    const { renderEditor } = await import('../src/shared/ui/editor');
    let answer: (s: string) => void = () => {};
    const g = globalThis as { LanguageModel?: unknown };
    g.LanguageModel = {
      availability: async () => 'available',
      create: async () => ({
        prompt: () => new Promise<string>((r) => (answer = r)),
        destroy: () => {},
      }),
    };
    try {
      const handle = renderEditor({
        prompt: null,
        initial: { title: 'Draft', body: 'Write a note' },
        categories,
        takenShortcuts: new Set(),
        onSave: () => {},
        onCancel: () => {},
      });
      document.body.append(handle.element);
      const el = handle.element;
      const body = el.querySelector<HTMLTextAreaElement>('.body-input')!;
      const title = el.querySelector<HTMLInputElement>('input[maxlength="500"]')!;
      const aiButton = (label: string): HTMLButtonElement =>
        [...el.querySelectorAll<HTMLButtonElement>('.ai-row button')].find(
          (b) => b.textContent === label,
        )!;
      const settle = (): Promise<void> => new Promise((r) => setTimeout(r, 0));

      aiButton('Improve').click();
      await settle();
      body.value = 'Write a note to the team'; // typed while the model was working
      answer('Improved note');
      await settle();
      const accept = el.querySelector<HTMLElement>('.ai-result .btn.primary')!;
      accept.click();
      expect(body.value).toBe('Write a note to the team');
      expect(el.querySelector('.ai-result')!.textContent).toContain('replaces those changes');
      accept.click();
      expect(body.value).toBe('Improved note');

      aiButton('Suggest title').click();
      await settle();
      title.value = 'My own title';
      answer('Generated title');
      await settle();
      expect(title.value).toBe('My own title');
      handle.element.remove();
    } finally {
      delete g.LanguageModel;
    }
  });
});
