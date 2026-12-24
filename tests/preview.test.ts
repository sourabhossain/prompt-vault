import { describe, expect, it } from 'vitest';
import {
  flattenPreview,
  PREVIEW_MAX_CHARS,
  previewParts,
  previewText,
} from '../src/shared/preview';
import { countGraphemes } from '../src/shared/variables';
import { renderPromptRow, type RowHandlers } from '../src/shared/ui/promptRow';
import type { Prompt } from '../src/shared/types';

// UI polish, step "kha": one preview function for every prompt list (toolbar popup, side panel,
// options library, in-page list), so a row shows the line that tells prompts apart.

describe('previewParts / previewText', () => {
  it('English: skips a greeting line and shows the first line that describes the prompt', () => {
    expect(previewText('Hi {{name}},\n\nThanks for your time on the call today.')).toBe(
      'Thanks for your time on the call today.',
    );
    // A line already long enough is shown as it is (the worker's old behavior).
    expect(previewText('Hello there, this is the full body.\nSecond line')).toBe(
      'Hello there, this is the full body.',
    );
  });

  it('Bangla: skips "প্রিয় {{নাম}}," and counts characters, not UTF-16 units', () => {
    const body =
      'প্রিয় {{নাম}},\n\nআজকের আলোচনার জন্য ধন্যবাদ। সিদ্ধান্তসমূহ:\n\n{{সিদ্ধান্ত:long}}';
    expect(previewText(body)).toBe('আজকের আলোচনার জন্য ধন্যবাদ। সিদ্ধান্তসমূহ:');
    // Without its space, "প্রিয়জন বন্ধু" is 13 UTF-16 units but only 6 characters: short.
    expect(previewText('প্রিয়জন বন্ধু\nএই লাইনটি যথেষ্ট লম্বা এবং অর্থপূর্ণ')).toBe(
      'এই লাইনটি যথেষ্ট লম্বা এবং অর্থপূর্ণ',
    );
  });

  it('shows a fill-in by its name and marks it, so the row can style it', () => {
    const parts = previewParts('Rewrite this in a {{দৈর্ঘ্য:ক|খ}} way: {{text!}}');
    expect(parts).toEqual([
      { text: 'Rewrite this in a ' },
      { text: 'দৈর্ঘ্য', variable: true },
      { text: ' way: ' },
      { text: 'text', variable: true },
    ]);
    expect(flattenPreview(parts)).toEqual({
      text: 'Rewrite this in a দৈর্ঘ্য way: text',
      variables: [
        [18, 25],
        [31, 35],
      ],
    });
  });

  it('leaves out {{cursor}} and the {{#if}} marks, and tidies the spaces they leave', () => {
    expect(
      previewText('{{#if formal}}Dear team, {{cursor}} please review the attached plan{{/if}}'),
    ).toBe('Dear team, please review the attached plan');
    expect(
      previewText('{{#unless short}}\nSummarize the article in detail{{else}}{{/unless}}'),
    ).toBe('Summarize the article in detail');
  });

  it('keeps text it cannot parse, such as a time, exactly as written', () => {
    expect(previewText('Meeting moved to {{10:30}} on Monday morning')).toBe(
      'Meeting moved to {{10:30}} on Monday morning',
    );
  });

  it('empty and blank bodies have no preview', () => {
    expect(previewParts('')).toEqual([]);
    expect(previewText('   \n\n\t \n')).toBe('');
    expect(previewText('{{cursor}}\n{{#if a}}{{/if}}')).toBe('');
  });

  it('a body of fill-ins only shows them by name (every line is short, so the first one)', () => {
    expect(previewParts('{{name}}')).toEqual([{ text: 'name', variable: true }]);
    expect(previewText('{{greeting}} {{name}},\n{{body:long}}')).toBe('greeting name,');
  });

  it('when every line is short, shows the first one', () => {
    expect(previewText('Hi,\nThanks!\n- Sam')).toBe('Hi,');
  });

  it('a 1,00,000-character body: a short preview ending in "…", without splitting a character', () => {
    const long = `${'ক্ষ'.repeat(25_000)}${'🙂'.repeat(12_500)}`;
    expect(long.length).toBe(100_000);
    const started = performance.now();
    const text = previewText(long);
    const elapsed = performance.now() - started;
    expect(text.endsWith('…')).toBe(true);
    expect(countGraphemes(text)).toBe(PREVIEW_MAX_CHARS + 1);
    expect(text.slice(0, -1)).toBe('ক্ষ'.repeat(text.slice(0, -1).length / 3));
    // Generous bound: the point is that a huge body is not counted character by character.
    expect(elapsed).toBeLessThan(1000);

    const lines = `Hi,\n${'x'.repeat(99_996)}`;
    expect(lines.length).toBe(100_000);
    expect(previewText(lines)).toBe(`${'x'.repeat(PREVIEW_MAX_CHARS)}…`);
    expect(previewText('Hi\n'.repeat(33_333))).toBe('Hi');
  });

  it('cuts a long fill-in name like text, and adds "…" only when something was cut', () => {
    const exact = 'a'.repeat(PREVIEW_MAX_CHARS);
    expect(previewText(exact)).toBe(exact);
    const parts = previewParts(`${'b'.repeat(PREVIEW_MAX_CHARS - 2)} {{topic}}`);
    expect(parts.at(-1)).toEqual({ text: '…' });
    expect(parts.at(-2)).toEqual({ text: 't', variable: true });
  });
});

describe('prompt rows (shared by the popup, the side panel and the options page)', () => {
  const handlers: RowHandlers = {
    onOpen: () => undefined,
    onEdit: () => undefined,
    onDuplicate: () => undefined,
    onTogglePin: () => undefined,
    onDelete: () => undefined,
  };
  const prompt = (over: Partial<Prompt> = {}): Prompt => ({
    id: 'p1',
    title: 'Meeting follow-up',
    body: 'Hi {{name}},\nThanks for the {{topic}} discussion today.',
    category: 'general',
    tags: [],
    pinned: false,
    createdAt: 0,
    updatedAt: 0,
    lastUsedAt: 0,
    usageCount: 0,
    ...over,
  });
  const row = (p: Prompt): HTMLElement =>
    renderPromptRow(p, handlers, { categoryName: 'Work', now: 60_000, openLabel: 'Insert' });

  it('puts the category on the title line, beside the action buttons', () => {
    const el = row(prompt());
    const head = el.querySelector('.row-head')!;
    expect(head.querySelector('.row-end .meta-cat')?.textContent).toBe('Work');
    expect(head.querySelector('.row-end .row-actions')).toBeTruthy();
    expect(el.querySelectorAll('.meta-cat')).toHaveLength(1);
  });

  it('shows the describing line, with fill-ins by name in their own element', () => {
    const preview = row(prompt()).querySelector('.preview')!;
    expect(preview.textContent).toBe('Thanks for the topic discussion today.');
    expect([...preview.querySelectorAll('.preview-var')].map((e) => e.textContent)).toEqual([
      'topic',
    ]);
  });

  it('has no third line until the prompt has been used, then shows usage and recency', () => {
    expect(row(prompt()).querySelector('.row-meta')).toBeNull();
    const used = row(prompt({ usageCount: 3, lastUsedAt: 0 }));
    const meta = used.querySelector('.row-meta')!;
    expect(meta.querySelector('.meta-usage')?.textContent).toContain('3');
    expect(meta.querySelector('.meta-time')?.textContent).not.toBe('');
    expect(meta.querySelector('.meta-cat')).toBeNull();
  });

  it('still leaves out a preview that only repeats the title', () => {
    expect(
      row(
        prompt({ title: 'Summarize this article', body: 'Summarize this article' }),
      ).querySelector('.preview'),
    ).toBeNull();
  });
});
