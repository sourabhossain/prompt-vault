import { describe, expect, it } from 'vitest';
import { countGraphemes, fillVariables, parseVariables } from '../src/shared/variables';

describe('parseVariables', () => {
  it('extracts unique user variable names in first-seen order', () => {
    expect(parseVariables('Hi {{name}}, your order {{order}} for {{name}}.')).toMatchObject({
      names: ['name', 'order'],
      hasClipboard: false,
      hasCursor: false,
    });
  });

  it('detects clipboard and cursor tokens without listing them as fields', () => {
    expect(parseVariables('{{clipboard}} then {{cursor}} and {{who}}')).toMatchObject({
      names: ['who'],
      hasClipboard: true,
      hasCursor: true,
    });
  });

  it('tolerates whitespace inside braces and ignores malformed tokens', () => {
    expect(parseVariables('{{ spaced }} {not a var} {{}}')).toMatchObject({
      names: ['spaced'],
      hasClipboard: false,
      hasCursor: false,
    });
  });

  it('reports nothing for a plain body', () => {
    expect(parseVariables('just text')).toMatchObject({
      names: [],
      hasClipboard: false,
      hasCursor: false,
    });
  });
});

describe('fillVariables', () => {
  it('substitutes values, leaving missing ones empty', () => {
    expect(fillVariables('Dear {{name}} ({{title}})', { values: { name: 'Sam' } })).toEqual({
      text: 'Dear Sam ()',
    });
  });

  it('substitutes {{clipboard}}', () => {
    expect(fillVariables('paste: {{clipboard}}', { clipboard: 'COPIED' })).toEqual({
      text: 'paste: COPIED',
    });
  });

  it('removes {{cursor}} and reports its UTF-16 offset (first wins)', () => {
    expect(fillVariables('ab{{cursor}}cd{{cursor}}')).toEqual({ text: 'abcd', cursorOffset: 2 });
  });

  it('computes the cursor offset after substitutions', () => {
    expect(fillVariables('{{greet}}{{cursor}}!', { values: { greet: 'hello' } })).toEqual({
      text: 'hello!',
      cursorOffset: 5,
    });
  });
});

describe('countGraphemes (grapheme-correct cursor math)', () => {
  it('counts ASCII as one per character', () => {
    expect(countGraphemes('abc')).toBe(3);
  });

  it('counts an emoji as a single grapheme', () => {
    expect(countGraphemes('😀')).toBe(1); // 2 UTF-16 units, 1 grapheme
  });

  it('counts a combining sequence as a single grapheme (acute)', () => {
    expect(countGraphemes('á')).toBe(1); // 2 code points, 1 grapheme
  });

  it('counts a Bangla base + vowel sign as a single grapheme', () => {
    expect(countGraphemes('কা')).toBe(1); // কা: 2 code points, 1 grapheme
  });

  it('is what drives the backward move for a tail after {{cursor}}', () => {
    const { text, cursorOffset } = fillVariables('x{{cursor}}😀কা');
    expect(cursorOffset).toBe(1);
    const tail = text.slice(cursorOffset!);
    // UTF-16 length would over-count; graphemes give the correct selection.modify steps.
    expect(tail.length).toBe(4); // 😀 (2) + কা (2)
    expect(countGraphemes(tail)).toBe(2); // emoji + Bangla cluster
  });
});

describe('preview matches a real insert for yes/no fields (PV-106)', () => {
  it('starts a yes/no field unchecked, so {{#if}} previews the same branch as the form', async () => {
    const { previewFieldValue } = await import('../src/shared/variables');
    const body = '{{#if formal}}Dear Sir{{else}}Hi{{/if}} {{agree:bool}}';
    const values: Record<string, string> = {};
    for (const f of parseVariables(body).fields) values[f.name] = previewFieldValue(f);
    expect(fillVariables(body, { values }).text.trim()).toBe('Hi');
    expect(previewFieldValue({ name: 'n', kind: 'text', default: '', options: [] })).toBe('[n]');
  });
});

describe('required fields inside sections (PV-107)', () => {
  it('a required field only counts while its section is switched on', async () => {
    const { isFieldActive } = await import('../src/shared/variables');
    const body =
      '{{#if extra}}{{details!}}{{/if}}{{#unless short}}{{more!}}{{else}}{{brief}}{{/unless}}';
    const fields = parseVariables(body).fields;
    const details = fields.find((f) => f.name === 'details')!;
    const more = fields.find((f) => f.name === 'more')!;
    const brief = fields.find((f) => f.name === 'brief')!;
    expect(isFieldActive(details, { extra: '' })).toBe(false);
    expect(isFieldActive(details, { extra: 'yes' })).toBe(true);
    expect(isFieldActive(more, { short: '' })).toBe(true);
    expect(isFieldActive(more, { short: 'yes' })).toBe(false);
    expect(isFieldActive(brief, { short: 'yes' })).toBe(true);
    const both = parseVariables('{{#if a}}{{x!}}{{/if}} {{x}}').fields.find((f) => f.name === 'x')!;
    expect(isFieldActive(both, { a: '' })).toBe(true);
  });
});

describe('a field repeated many times (SEC-04)', () => {
  it('parses and fills in linear time', () => {
    const body = '{{a}}'.repeat(40000);
    const start = performance.now();
    const fields = parseVariables(body).fields;
    const text = fillVariables(body, { values: { a: 'x' } }).text;
    expect(performance.now() - start).toBeLessThan(1000);
    expect(fields.map((f) => f.name)).toEqual(['a']);
    expect(text).toBe('x'.repeat(40000));
  });

  it('keeps the section conditions of every use', async () => {
    const { isFieldActive } = await import('../src/shared/variables');
    const body = '{{#if a}}{{x!}}{{/if}}'.repeat(3) + '{{#unless b}}{{x}}{{/unless}}';
    const x = parseVariables(body).fields.find((f) => f.name === 'x')!;
    expect(isFieldActive(x, { a: '', b: 'yes' })).toBe(false);
    expect(isFieldActive(x, { a: 'yes', b: 'yes' })).toBe(true);
    expect(isFieldActive(x, { a: '', b: '' })).toBe(true);
  });
});
