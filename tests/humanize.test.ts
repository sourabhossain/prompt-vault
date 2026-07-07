import { describe, expect, it } from 'vitest';
import { humanizeLabel } from '../src/shared/humanize';

describe('humanizeLabel', () => {
  it('title-cases snake_case', () => {
    expect(humanizeLabel('user_name')).toBe('User Name');
    expect(humanizeLabel('order_id')).toBe('Order Id');
  });

  it('splits camelCase', () => {
    expect(humanizeLabel('firstName')).toBe('First Name');
    expect(humanizeLabel('customerEmailAddress')).toBe('Customer Email Address');
  });

  it('splits kebab-case', () => {
    expect(humanizeLabel('due-date')).toBe('Due Date');
  });

  it('capitalizes a single word', () => {
    expect(humanizeLabel('topic')).toBe('Topic');
  });

  it('passes non-cased scripts (Bangla) through unchanged', () => {
    expect(humanizeLabel('নাম')).toBe('নাম');
    expect(humanizeLabel('গ্রাহক_নাম')).toBe('গ্রাহক নাম'); // separator handled, letters untouched
  });
});
