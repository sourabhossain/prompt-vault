import { describe, expect, it } from 'vitest';
import {
  focusIconAllowsHost,
  hostnameInAllowlist,
  hostnameMatchesEntry,
  normalizeHostList,
  normalizeHostname,
  normalizeSettings,
  validateTriggerSequence,
} from '../src/shared/settingsRules';
import { DEFAULT_FOCUS_ICON_ALLOWLIST } from '../src/shared/constants';

describe('validateTriggerSequence', () => {
  it('rejects empty, whitespace, and too-long sequences with stable codes (localized by the UI)', () => {
    expect(validateTriggerSequence('')).toEqual({ ok: false, error: 'empty' });
    expect(validateTriggerSequence('a b')).toEqual({ ok: false, error: 'whitespace' });
    expect(validateTriggerSequence('  ')).toEqual({ ok: false, error: 'whitespace' });
    expect(validateTriggerSequence('////')).toEqual({ ok: false, error: 'length' }); // 4 chars
    expect(validateTriggerSequence('১২৩').ok).toBe(true); // 3 Bangla digits = 3 code points
  });

  it('accepts 1–3 char sequences', () => {
    expect(validateTriggerSequence('//').ok).toBe(true);
    expect(validateTriggerSequence(';;').ok).toBe(true);
    expect(validateTriggerSequence('/p').ok).toBe(true);
  });

  it('warns for a single common character but still accepts it', () => {
    expect(validateTriggerSequence('/')).toEqual({ ok: true, warning: 'common-single' });
  });

  it('does not warn for a non-common single character', () => {
    expect(validateTriggerSequence('q')).toEqual({ ok: true });
  });
});

describe('normalizeHostname', () => {
  it('strips scheme, path, query, hash, and port and lowercases', () => {
    expect(normalizeHostname('https://Example.com/path?q=1#x')).toBe('example.com');
    expect(normalizeHostname('Example.COM')).toBe('example.com');
    expect(normalizeHostname('http://localhost:3000/app')).toBe('localhost');
    expect(normalizeHostname('sub.Domain.co.uk/page')).toBe('sub.domain.co.uk');
  });

  it('returns null for empty input', () => {
    expect(normalizeHostname('')).toBeNull();
    expect(normalizeHostname('   ')).toBeNull();
  });
});

describe('normalizeHostList', () => {
  it('normalizes, dedupes, and preserves first-seen order (reusing normalizeHostname)', () => {
    expect(normalizeHostList(['https://Claude.ai/app', 'claude.ai', 'CHAT.openai.com'])).toEqual([
      'claude.ai',
      'chat.openai.com',
    ]);
  });

  it('drops entries that normalize to nothing', () => {
    expect(normalizeHostList(['', '   ', 'ok.com'])).toEqual(['ok.com']);
  });
});

describe('hostnameMatchesEntry (allowlist matching rule)', () => {
  it('matches the hostname itself', () => {
    expect(hostnameMatchesEntry('claude.ai', 'claude.ai')).toBe(true);
    expect(hostnameMatchesEntry('gemini.google.com', 'gemini.google.com')).toBe(true);
  });

  // REQUIRED CASE 1 — subdomain match.
  it('matches a subdomain of the entry (app.claude.ai vs claude.ai)', () => {
    expect(hostnameMatchesEntry('app.claude.ai', 'claude.ai')).toBe(true);
    expect(hostnameMatchesEntry('a.b.claude.ai', 'claude.ai')).toBe(true);
  });

  // REQUIRED CASE 2 — parent-domain non-match.
  it('does NOT match a parent or sibling domain (gemini.google.com must not enable mail/docs/google)', () => {
    expect(hostnameMatchesEntry('mail.google.com', 'gemini.google.com')).toBe(false);
    expect(hostnameMatchesEntry('docs.google.com', 'gemini.google.com')).toBe(false);
    expect(hostnameMatchesEntry('google.com', 'gemini.google.com')).toBe(false);
  });

  it('does not match on a shared suffix that is not a dot boundary (evilclaude.ai vs claude.ai)', () => {
    expect(hostnameMatchesEntry('evilclaude.ai', 'claude.ai')).toBe(false);
    expect(hostnameMatchesEntry('notclaude.ai', 'claude.ai')).toBe(false);
  });

  it('a more specific entry does not match its parent (entry app.claude.ai vs host claude.ai)', () => {
    expect(hostnameMatchesEntry('claude.ai', 'app.claude.ai')).toBe(false);
  });
});

describe('focusIconAllowsHost', () => {
  const list = ['claude.ai', 'gemini.google.com'];

  it('"off" never shows, regardless of host', () => {
    expect(focusIconAllowsHost('off', list, 'claude.ai')).toBe(false);
  });

  it('"all" always shows, regardless of host', () => {
    expect(focusIconAllowsHost('all', [], 'anything.example.com')).toBe(true);
  });

  it('"allowlist" shows only for a matching host or subdomain', () => {
    expect(focusIconAllowsHost('allowlist', list, 'claude.ai')).toBe(true);
    expect(focusIconAllowsHost('allowlist', list, 'app.claude.ai')).toBe(true);
    expect(focusIconAllowsHost('allowlist', list, 'mail.google.com')).toBe(false);
    expect(focusIconAllowsHost('allowlist', list, 'example.com')).toBe(false);
  });

  it('hostnameInAllowlist mirrors the allowlist branch', () => {
    expect(hostnameInAllowlist('app.claude.ai', list)).toBe(true);
    expect(hostnameInAllowlist('google.com', list)).toBe(false);
  });
});

describe('normalizeSettings (focus-icon migration + backfill)', () => {
  it('derives "all" from a legacy showFocusIcon:true with no focusIconMode', () => {
    const s = normalizeSettings({
      triggerSequence: '//',
      contentEditableEnabled: true,
      showFocusIcon: true,
      blocklist: [],
      backupHintDismissed: false,
    });
    expect(s.focusIconMode).toBe('all');
  });

  it('derives "off" from a legacy showFocusIcon:false with no focusIconMode', () => {
    const s = normalizeSettings({ showFocusIcon: false });
    expect(s.focusIconMode).toBe('off');
  });

  it('derives "all" when both showFocusIcon and focusIconMode are absent (oldest data)', () => {
    expect(normalizeSettings({}).focusIconMode).toBe('all');
    expect(normalizeSettings(undefined).focusIconMode).toBe('all');
  });

  it('keeps an explicit focusIconMode and does NOT derive from showFocusIcon', () => {
    // A fresh-install record: mode present as "allowlist" even though showFocusIcon is true.
    expect(
      normalizeSettings({ focusIconMode: 'allowlist', showFocusIcon: true }).focusIconMode,
    ).toBe('allowlist');
  });

  it('backfills a missing focusIconAllowlist to the default list, and keeps a provided one', () => {
    expect(normalizeSettings({}).focusIconAllowlist).toEqual([...DEFAULT_FOCUS_ICON_ALLOWLIST]);
    expect(normalizeSettings({ focusIconAllowlist: ['claude.ai'] }).focusIconAllowlist).toEqual([
      'claude.ai',
    ]);
  });

  it('backfills every other setting default too (triggerSequence, blocklist, flags)', () => {
    const s = normalizeSettings({ focusIconMode: 'off' });
    expect(s.triggerSequence).toBe('//');
    expect(s.contentEditableEnabled).toBe(true);
    expect(s.blocklist).toEqual([]);
    expect(s.backupHintDismissed).toBe(false);
  });
});
