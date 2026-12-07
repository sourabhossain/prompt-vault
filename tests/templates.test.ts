import { describe, expect, it } from 'vitest';
import {
  TEMPLATE_CATEGORIES,
  TEMPLATES,
  templatesFor,
  type TemplateCategory,
} from '../src/shared/templates';
import { conditionalsBalanced, fillVariables } from '../src/shared/variables';
import { checkTemplateHealth } from '../src/shared/health';

const EM = String.fromCharCode(0x2014);
const EN_DASH = String.fromCharCode(0x2013);
const categories = Object.keys(TEMPLATE_CATEGORIES) as TemplateCategory[];

describe('template gallery content', () => {
  it('has enough templates per language', () => {
    expect(TEMPLATES.length).toBeGreaterThanOrEqual(60);
    expect(TEMPLATES.filter((t) => t.lang === 'en').length).toBeGreaterThanOrEqual(40);
    expect(TEMPLATES.filter((t) => t.lang === 'bn').length).toBeGreaterThanOrEqual(20);
  });

  it('uses every category at least twice', () => {
    for (const c of categories)
      expect(TEMPLATES.filter((t) => t.category === c).length, c).toBeGreaterThanOrEqual(2);
  });

  it('has unique, well-formed ids matching their language', () => {
    const ids = TEMPLATES.map((t) => t.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const t of TEMPLATES) {
      expect(t.id).toMatch(/^tpl-(en|bn)-[a-z0-9-]+$/);
      expect(t.id.startsWith(`tpl-${t.lang}-`)).toBe(true);
    }
  });

  it('has sane metadata', () => {
    for (const t of TEMPLATES) {
      expect(t.tags.length, t.id).toBeGreaterThanOrEqual(1);
      expect(t.tags.length, t.id).toBeLessThanOrEqual(4);
      for (const tag of t.tags) expect(tag).toBe(tag.toLowerCase());
      expect(t.title.trim()).not.toBe('');
      expect(t.description.trim()).not.toBe('');
      expect(t.body.length, t.id).toBeLessThan(1600);
      expect(t.category in TEMPLATE_CATEGORIES).toBe(true);
    }
  });

  it('contains no em or en dashes', () => {
    for (const t of TEMPLATES) {
      const all = [t.id, t.title, t.description, t.body, t.notes ?? '', ...t.tags].join('\n');
      expect(all.includes(EM), t.id).toBe(false);
      expect(all.includes(EN_DASH), t.id).toBe(false);
    }
    for (const c of Object.values(TEMPLATE_CATEGORIES)) {
      expect(c.en + c.bn).not.toContain(EM);
    }
  });

  it('has well-formed template syntax in every body', () => {
    for (const t of TEMPLATES) {
      expect(conditionalsBalanced(t.body), t.id).toBe(true);
      const issues = checkTemplateHealth(t.body, { blocks: [], variables: null });
      expect(
        issues.filter((i) => i.severity === 'error'),
        t.id,
      ).toEqual([]);
      expect(t.body).not.toContain('{{block:');
      expect(t.body).not.toContain('{{profile.');
      expect(t.body.split('{{').length, t.id).toBe(t.body.split('}}').length);
    }
  });

  it('parses every token (nothing is left as literal braces)', () => {
    for (const t of TEMPLATES) {
      const out = fillVariables(t.body, {}).text;
      expect(out, t.id).not.toContain('{{');
    }
  });

  it('writes Bangla templates in Bangla script', () => {
    for (const t of TEMPLATES.filter((x) => x.lang === 'bn')) {
      expect(t.title, t.id).toMatch(/[ঀ-৿]/);
      expect(t.body, t.id).toMatch(/[ঀ-৿]/);
    }
  });
});

describe('templatesFor', () => {
  it('filters by language', () => {
    const bn = templatesFor('bn');
    expect(bn.length).toBeGreaterThanOrEqual(20);
    expect(bn.every((t) => t.lang === 'bn')).toBe(true);
    expect(templatesFor('all').length).toBe(TEMPLATES.length);
  });

  it('filters by category', () => {
    const r = templatesFor('en', 'coding');
    expect(r.length).toBeGreaterThanOrEqual(2);
    expect(r.every((t) => t.lang === 'en' && t.category === 'coding')).toBe(true);
    expect(templatesFor('all', 'all').length).toBe(TEMPLATES.length);
  });

  it('filters by query, case-insensitively', () => {
    const r = templatesFor('all', 'all', 'SQL');
    expect(r.some((t) => t.id === 'tpl-en-sql-query')).toBe(true);
    expect(templatesFor('en', 'all', 'zzzz-no-such-thing')).toEqual([]);
  });

  it('matches Bangla queries after NFC normalization', () => {
    const decomposed = 'কোড'.normalize('NFD');
    const r = templatesFor('bn', 'all', decomposed);
    expect(r.some((t) => t.id === 'tpl-bn-code-explain')).toBe(true);
  });

  it('combines filters', () => {
    const r = templatesFor('en', 'career', 'resume');
    expect(r.map((t) => t.id)).toContain('tpl-en-resume-bullets');
    expect(r.every((t) => t.category === 'career')).toBe(true);
  });
});
