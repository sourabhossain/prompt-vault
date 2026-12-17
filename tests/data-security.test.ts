import { describe, expect, it } from 'vitest';
import { decryptJson, encryptJson, isEncryptedEnvelope } from '../src/shared/crypto';
import { decryptImport, readImportFile } from '../src/shared/dataTransfer';
import {
  buildExport,
  decodeShareCode,
  encodeShareCode,
  mergeImport,
  mergeVaultPrompts,
} from '../src/shared/importExport';
import { detectSecrets, looksSensitive, luhnValid } from '../src/shared/secrets';
import { DEFAULT_SETTINGS } from '../src/shared/constants';
import type { Category, Prompt } from '../src/shared/types';

// Data protection: local secret scanning, passphrase-encrypted backups, share codes and the
// three import modes. No real card numbers, keys or credentials appear here: every "secret" is
// synthesized at runtime or uses an obviously fake [PLACEHOLDER]-style value.

/** Append a Luhn check digit to `body` (synthetic test number, not a real card). */
function withLuhnDigit(body: string): string {
  for (let d = 0; d <= 9; d++) if (luhnValid(body + d)) return body + d;
  throw new Error('unreachable');
}

const fakeCard = withLuhnDigit('900012345678901'); // 16 digits, non-issuing "9" prefix
const fakeToken = `sk_test_${'X'.repeat(24)}`;

function prompt(id: string, over: Partial<Prompt> = {}): Prompt {
  return {
    id,
    title: `T${id}`,
    body: `B${id}`,
    category: 'general',
    tags: [],
    pinned: false,
    createdAt: 1,
    updatedAt: 1,
    lastUsedAt: 1,
    usageCount: 0,
    ...over,
  };
}
const general: Category = { id: 'general', name: 'General', createdAt: 0 };

describe('secret scanner', () => {
  it('validates Luhn checksums', () => {
    expect(luhnValid(fakeCard)).toBe(true);
    expect(luhnValid(fakeCard.slice(0, -1) + ((Number(fakeCard.at(-1)) + 1) % 10))).toBe(false);
  });

  it('flags a Luhn-valid card number and masks all but the last four digits', () => {
    const spaced = fakeCard.replace(/(\d{4})(?=\d)/g, '$1 ');
    const findings = detectSecrets(`Pay with ${spaced} please`);
    expect(findings).toEqual([{ kind: 'card', masked: `•••• ${fakeCard.slice(-4)}` }]);
    // The full number never appears in the finding shown on screen.
    expect(JSON.stringify(findings)).not.toContain(fakeCard.slice(0, 8));
  });

  it('ignores order numbers, phone numbers and placeholder digits', () => {
    expect(detectSecrets('Order 1234567890123 shipped')).toEqual(
      luhnValid('1234567890123') ? [{ kind: 'card', masked: '•••• 0123' }] : [],
    );
    expect(detectSecrets('Call +880 1712-345678')).toEqual([]);
    expect(detectSecrets('Card: 0000 0000 0000 0000')).toEqual([]);
  });

  it('flags API tokens, private keys and password assignments', () => {
    const kinds = (s: string): string[] => detectSecrets(s).map((f) => f.kind);
    expect(kinds(`key ${fakeToken}`)).toContain('api-token');
    expect(kinds('-----BEGIN PRIVATE KEY-----\n[PLACEHOLDER]')).toContain('private-key');
    expect(kinds('password = hunter22xyz')).toContain('password');
  });

  it('does not flag template placeholders such as password={{password}}', () => {
    expect(detectSecrets('password={{password}}')).toEqual([]);
    expect(looksSensitive('Write a polite reply to {{name}}')).toBe(false);
  });
});

describe('encrypted backups', () => {
  const payload = { hello: 'বাংলা ✓', n: 42 };

  it('round-trips with the right passphrase and uses fresh salt/iv each time', async () => {
    const a = await encryptJson(payload, '[PLACEHOLDER-pass]', 100_000);
    const b = await encryptJson(payload, '[PLACEHOLDER-pass]', 100_000);
    expect(isEncryptedEnvelope(a)).toBe(true);
    expect(a.kdf.salt).not.toBe(b.kdf.salt);
    expect(a.cipher.iv).not.toBe(b.cipher.iv);
    expect(JSON.stringify(a)).not.toContain('বাংলা');
    expect(await decryptJson(a, '[PLACEHOLDER-pass]')).toEqual(payload);
  });

  it('rejects a wrong passphrase and a tampered file', async () => {
    const env = await encryptJson(payload, 'right-passphrase', 100_000);
    await expect(decryptJson(env, 'wrong-passphrase')).rejects.toThrow('wrong-passphrase');
    const tampered = {
      ...env,
      data: env.data.slice(0, -4) + (env.data.endsWith('AAAA') ? 'BBBB' : 'AAAA'),
    };
    await expect(decryptJson(tampered, 'right-passphrase')).rejects.toThrow();
  });

  it('flows through the import pipeline: detect → decrypt → validate', async () => {
    const file = buildExport(
      { prompts: [prompt('1')], categories: [general], settings: DEFAULT_SETTINGS },
      new Date(0).toISOString(),
    );
    const env = await encryptJson(file, 'correct horse', 100_000);
    const parsed = await readImportFile(new File([JSON.stringify(env)], 'backup.json'));
    expect(parsed.ok).toBe(false);
    if (parsed.ok || parsed.kind !== 'encrypted') throw new Error('expected encrypted');
    expect(await decryptImport(parsed.envelope, 'nope')).toMatchObject({
      ok: false,
      kind: 'wrong-passphrase',
    });
    const ok = await decryptImport(parsed.envelope, 'correct horse');
    expect(ok.ok && ok.data.prompts.map((p) => p.id)).toEqual(['1']);
  });

  it('does not ask for the passphrase again when the file itself is damaged (PV-118)', async () => {
    const env = await encryptJson({ any: 1 }, 'correct horse', 100_000);
    const notBase64 = await decryptImport({ ...env, data: '%%% not base64 %%%' }, 'correct horse');
    expect(notBase64).toMatchObject({ ok: false, kind: 'invalid-data' });
    const newer = await decryptImport({ ...env, v: 2 } as unknown as typeof env, 'correct horse');
    expect(newer).toMatchObject({ ok: false, kind: 'invalid-data' });
    expect(await decryptImport(env, 'wrong horse')).toMatchObject({ kind: 'wrong-passphrase' });
  });

  it('restores an encrypted backup of a library that fills local storage (PV-110)', async () => {
    // About 5 MB of compact JSON: what the local area holds next to its last-good copy.
    const big = Array.from({ length: 2_500 }, (_, i) => ({
      ...prompt(String(i)),
      body: `Synthetic body ${i} `.repeat(100),
    }));
    const file = buildExport(
      { prompts: big, categories: [general], settings: DEFAULT_SETTINGS },
      new Date(0).toISOString(),
    );
    expect(JSON.stringify(file).length).toBeGreaterThan(4.5 * 1024 * 1024);
    const env = await encryptJson(file, 'correct horse', 100_000);
    const parsed = await readImportFile(new File([JSON.stringify(env)], 'backup.json'));
    expect(parsed).toMatchObject({ ok: false, kind: 'encrypted' });
    if (parsed.ok || parsed.kind !== 'encrypted') return;
    const restored = await decryptImport(parsed.envelope, 'correct horse');
    expect(restored.ok && restored.data.prompts).toHaveLength(2_500);
  });

  it('reports invalid JSON distinctly', async () => {
    expect(await readImportFile(new File(['{nope'], 'x.json'))).toMatchObject({
      ok: false,
      kind: 'invalid-json',
    });
  });
});

describe('share codes', () => {
  it('round-trips Bangla, emoji and a shortcut through a compact URL-safe code', () => {
    const code = encodeShareCode([
      { title: 'শুভেচ্ছা 👋', body: 'নমস্কার {{name}}', tags: ['bn'], shortcut: 'hi' },
    ]);
    expect(code.startsWith('PV1.')).toBe(true);
    expect(code).toMatch(/^PV1\.[A-Za-z0-9_-]+$/);
    const decoded = decodeShareCode(`  ${code.slice(0, 20)}\n${code.slice(20)}  `); // tolerant of wrapping
    expect(decoded).toEqual({
      ok: true,
      prompts: [{ title: 'শুভেচ্ছা 👋', body: 'নমস্কার {{name}}', tags: ['bn'], shortcut: 'hi' }],
    });
  });

  it('rejects foreign and damaged codes without throwing', () => {
    expect(decodeShareCode('hello').ok).toBe(false);
    expect(decodeShareCode('PV1.@@@').ok).toBe(false);
    expect(decodeShareCode(`PV1.${btoa(JSON.stringify({ v: 1, p: [{ title: 1 }] }))}`).ok).toBe(
      false,
    );
  });

  it('never carries usage data, ids or timestamps', () => {
    const code = encodeShareCode([
      prompt('secret-id', { title: 'Hello', body: 'World', usageCount: 99 }),
    ]);
    const json = new TextDecoder().decode(
      Uint8Array.from(
        atob(
          code.slice(4).replace(/-/g, '+').replace(/_/g, '/') +
            '=='.slice(0, (4 - ((code.length - 4) % 4)) % 4),
        ),
        (c) => c.charCodeAt(0),
      ),
    );
    expect(json).not.toContain('secret-id');
    expect(json).not.toContain('99');
  });
});

describe('import modes', () => {
  const existing = {
    prompts: [prompt('1', { title: 'old', updatedAt: 10, usageCount: 5 }), prompt('2')],
    categories: [general],
  };

  it('merge adds new ids and never overwrites', () => {
    const res = mergeImport(
      existing,
      { prompts: [prompt('1', { title: 'new', updatedAt: 20 }), prompt('3')], categories: [] },
      'merge',
    );
    expect(res).toMatchObject({ imported: 1, updated: 0, skipped: 1, trashed: 0 });
    expect(res.prompts.find((p) => p.id === '1')?.title).toBe('old');
  });

  it('update overwrites only when the incoming copy is newer, keeping usage', () => {
    const res = mergeImport(
      existing,
      {
        prompts: [
          prompt('1', { title: 'new', updatedAt: 20, usageCount: 1 }),
          prompt('2', { title: 'stale', updatedAt: 0 }),
        ],
        categories: [],
      },
      'update',
    );
    expect(res).toMatchObject({ imported: 0, updated: 1, skipped: 1 });
    const p1 = res.prompts.find((p) => p.id === '1')!;
    expect(p1.title).toBe('new');
    expect(p1.usageCount).toBe(5);
  });

  it('replace moves everything not in the file to the trash (restorable), never deletes', () => {
    const res = mergeImport(existing, { prompts: [prompt('3')], categories: [] }, 'replace', 1234);
    expect(res).toMatchObject({ imported: 1, trashed: 2 });
    expect(res.prompts).toHaveLength(3);
    expect(
      res.prompts
        .filter((p) => p.deletedAt === 1234)
        .map((p) => p.id)
        .sort(),
    ).toEqual(['1', '2']);
  });

  it('reassigns unknown categories to General and drops unknown fields', () => {
    const odd = { ...prompt('9', { category: 'nope' }), evil: '<script>' } as unknown as Prompt;
    const res = mergeImport(existing, { prompts: [odd], categories: [] });
    const p9 = res.prompts.find((p) => p.id === '9')!;
    expect(p9.category).toBe('general');
    expect('evil' in p9).toBe(false);
  });

  it('unions libraries after a sync fallback with last-writer-wins per prompt', () => {
    const merged = mergeVaultPrompts(
      [
        prompt('a', { title: 'local-new', updatedAt: 5 }),
        prompt('b', { title: 'local-old', updatedAt: 1 }),
      ],
      [prompt('b', { title: 'remote-new', updatedAt: 9 }), prompt('c')],
    );
    const byId = Object.fromEntries(merged.map((p) => [p.id, p.title]));
    expect(byId).toEqual({ a: 'local-new', b: 'remote-new', c: 'Tc' });
  });
});
