import { beforeEach, describe, expect, it } from 'vitest';
import { handleMessage, isValidMessage, REQUEST_LIMITS } from '../src/background/router';
import {
  decodeShareCode,
  IMPORT_LIMITS,
  mergeImport,
  validateImport,
} from '../src/shared/importExport';
import { readLastValues } from '../src/shared/localData';
import { normalizeShortcut, shortcutKey } from '../src/shared/shortcut';
import { createCategory, createPrompt, renameCategory } from '../src/shared/storage';
import { actionButton, guarded } from '../src/shared/ui/actions';
import type { Prompt } from '../src/shared/types';
import { installFakeChrome } from './helpers/fakeChrome';

function mkPrompt(id: string, extra: Partial<Prompt> = {}): Prompt {
  return {
    id,
    title: id,
    body: '',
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

describe('shortcuts follow one rule everywhere', () => {
  it('normalizes and rejects the same way the editor does', () => {
    expect(normalizeShortcut('  hi ')).toBe('hi');
    expect(normalizeShortcut('নাম')).toBe('নাম');
    expect(normalizeShortcut('a.b-c_d')).toBe('a.b-c_d');
    expect(normalizeShortcut('')).toBeUndefined();
    expect(normalizeShortcut('two words')).toBeUndefined();
    expect(normalizeShortcut('slash/no')).toBeUndefined();
    expect(normalizeShortcut('x'.repeat(33))).toBeUndefined();
    // Bangla vowel signs and hasanta are combining marks; shortcuts must accept them.
    expect(normalizeShortcut('উত্তর')).toBe('উত্তর');
    expect(normalizeShortcut('ধন্যবাদ')).toBe('ধন্যবাদ');
  });

  it('matches the same Bangla text typed with either Unicode form', () => {
    const precomposed = '\u09A8\u09DF'; // ন + য় (U+09DF)
    const decomposed = '\u09A8\u09AF\u09BC'; // ন + য + nukta
    expect(precomposed).not.toBe(decomposed);
    expect(shortcutKey(precomposed)).toBe(shortcutKey(decomposed));
    expect(shortcutKey('Hi')).toBe('hi');
  });

  it('import keeps your shortcut and drops a colliding or invalid one from incoming prompts', () => {
    const existing = { prompts: [mkPrompt('mine', { shortcut: 'Hi' })], categories: [] };
    const incoming = {
      prompts: [
        mkPrompt('a', { shortcut: 'hi' }), // collides with yours (case-insensitive)
        mkPrompt('b', { shortcut: 'bye' }),
        mkPrompt('c', { shortcut: 'BYE' }), // collides with another incoming prompt
        mkPrompt('d', { shortcut: 'no way!' }), // the editor would reject it
      ],
      categories: [],
    };
    const r = mergeImport(existing, incoming);
    const by = (id: string) => r.prompts.find((p) => p.id === id)!;
    expect(by('mine').shortcut).toBe('Hi');
    expect(by('a').shortcut).toBeUndefined();
    expect(by('b').shortcut).toBe('bye');
    expect(by('c').shortcut).toBeUndefined();
    expect(by('d').shortcut).toBeUndefined();
    expect(r.imported).toBe(4); // the prompts themselves all arrive
  });

  it('a replace import does not collide with prompts it moves to the Trash', () => {
    const existing = { prompts: [mkPrompt('old', { shortcut: 'hi' })], categories: [] };
    const r = mergeImport(
      existing,
      { prompts: [mkPrompt('new', { shortcut: 'hi' })], categories: [] },
      'replace',
    );
    expect(r.prompts.find((p) => p.id === 'new')!.shortcut).toBe('hi');
  });
});

describe('import and share-code limits', () => {
  const file = (categories: unknown[], prompts: unknown[] = []) => ({
    schemaVersion: 1,
    exportedAt: 1,
    prompts,
    categories,
    settings: {
      triggerSequence: '//',
      contentEditableEnabled: true,
    },
  });

  it('rejects oversized category lists, names and ids', () => {
    const many = Array.from({ length: IMPORT_LIMITS.CATEGORIES + 1 }, (_, i) => ({
      id: `c${i}`,
      name: `C${i}`,
      createdAt: 1,
    }));
    expect(validateImport(file(many)).ok).toBe(false);
    expect(validateImport(file([{ id: 'c', name: 'n'.repeat(61), createdAt: 1 }])).ok).toBe(false);
    expect(validateImport(file([{ id: '', name: 'Work', createdAt: 1 }])).ok).toBe(false);
    expect(validateImport(file([], [mkPrompt('x'.repeat(129))])).ok).toBe(false);
  });

  it('refuses an enormous share code before decoding it', () => {
    const huge = `PV1.${'A'.repeat(IMPORT_LIMITS.FILE_BYTES * 2)}`;
    const started = performance.now();
    const res = decodeShareCode(huge);
    expect(res.ok).toBe(false);
    expect(performance.now() - started).toBeLessThan(200);
  });
});

describe('the service worker validates every request at runtime', () => {
  beforeEach(() => {
    installFakeChrome();
  });

  it('rejects wrong field types and oversized fields', () => {
    expect(isValidMessage({ type: 'GET_PROMPT', id: 42 })).toBe(false);
    expect(
      isValidMessage({ type: 'GET_PROMPT', id: 'x'.repeat(REQUEST_LIMITS.ID_CHARS + 1) }),
    ).toBe(false);
    expect(isValidMessage({ type: 'SET_PINNED', id: 'a', pinned: 'yes' })).toBe(false);
    expect(isValidMessage({ type: 'SEARCH', query: 'a', limit: Infinity, host: 'h' })).toBe(false);
    expect(isValidMessage({ type: 'RECORD_USAGE', id: 'a', host: 'h'.repeat(254), chars: 1 })).toBe(
      false,
    );
    const tooMany = Object.fromEntries(
      Array.from({ length: REQUEST_LIMITS.VALUE_FIELDS + 1 }, (_, i) => [`f${i}`, 'v']),
    );
    expect(isValidMessage({ type: 'SAVE_VALUES', id: 'a', values: tooMany })).toBe(false);
    expect(isValidMessage({ type: 'SAVE_VALUES', id: 'a', values: { f: 'v' } })).toBe(true);
    expect(isValidMessage(null)).toBe(false);
  });

  it('answers an invalid request with an error instead of acting on it', async () => {
    expect(await handleMessage({ type: 'SET_PINNED', id: 'a', pinned: 'yes' } as never)).toEqual({
      ok: false,
      error: 'invalid message',
    });
  });

  it('remembers fill-in values only for a prompt that exists', async () => {
    const { prompt } = await createPrompt({ title: 'Mail', body: 'Dear {{name}}' });
    await handleMessage({ type: 'SAVE_VALUES', id: 'no-such-prompt', values: { name: 'X' } });
    await handleMessage({ type: 'SAVE_VALUES', id: prompt.id, values: { name: 'Rahim' } });
    expect(await readLastValues('no-such-prompt')).toEqual({});
    expect(await readLastValues(prompt.id)).toEqual({ name: 'Rahim' });
  });
});

describe('async actions in the pages', () => {
  beforeEach(() => {
    installFakeChrome();
    document.body.innerHTML = '';
  });

  it('a double click runs the work once, and a failure tells the user', async () => {
    let runs = 0;
    let release!: () => void;
    const btn = actionButton('Import', {
      run: () =>
        new Promise<void>((resolve) => {
          runs += 1;
          release = resolve;
        }),
    });
    document.body.append(btn);
    btn.click();
    btn.click();
    expect(runs).toBe(1);
    expect(btn.disabled).toBe(true);
    expect(btn.getAttribute('aria-busy')).toBe('true');
    release();
    await new Promise((r) => setTimeout(r, 0));
    expect(btn.disabled).toBe(false);

    const failing = actionButton('Save', { run: () => Promise.reject(new Error('quota')) });
    document.body.append(failing);
    failing.click();
    await new Promise((r) => setTimeout(r, 0));
    expect(document.querySelector('.toast-error')).not.toBeNull();
    expect(failing.disabled).toBe(false);
  });

  it('an error toast is spoken once, by the assertive region only', async () => {
    guarded(() => Promise.reject(new Error('x')))();
    await new Promise((r) => setTimeout(r, 0));
    const toastEl = document.querySelector('.toast-error')!;
    expect(toastEl.getAttribute('role')).toBeNull();
    expect(toastEl.getAttribute('aria-live')).toBeNull();
    expect(document.getElementById('pv-live-alert')?.textContent).toBe(
      toastEl.querySelector('.toast-text')?.textContent,
    );
  });

  it('refuses to rename a category to a name another category already has', async () => {
    const { category: work } = await createCategory('Work');
    const { category: home } = await createCategory('Home');
    const res = await renameCategory(home.id, ' work ');
    expect(res.duplicate).toBe(true);
    expect(res.category).toBeNull();
    const again = await renameCategory(work.id, 'WORK'); // its own name, recased
    expect(again.category?.name).toBe('WORK');
  });
});
