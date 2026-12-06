import type enMessages from '../../public/_locales/en/messages.json';

// Localization. Strings live in public/_locales/<locale>/messages.json (English is the source
// of truth and the fallback; Bangla ships alongside). Chrome picks the locale from the browser
// UI language. Substitutions use {0}…{8} tokens replaced here, with no messages.json placeholder
// declarations needed, and no "$" may appear in messages.

export type MessageKey = keyof typeof enMessages;

type I18nApi = { getMessage(key: string): string; getUILanguage(): string };

function api(): I18nApi | undefined {
  return (globalThis as { chrome?: { i18n?: I18nApi } }).chrome?.i18n;
}

/** Translate `key`, replacing {0}, {1}, … with `subs`. Falls back to the key itself. */
export function t(key: MessageKey, ...subs: Array<string | number>): string {
  let message: string;
  try {
    message = api()?.getMessage(key) ?? '';
  } catch {
    message = '';
  }
  if (message === '') message = key;
  if (subs.length === 0) return message;
  return message.replace(/\{(\d)\}/g, (match, index: string) => {
    const value = subs[Number(index)];
    return value === undefined ? match : typeof value === 'number' ? formatNumber(value) : value;
  });
}

/** The browser UI locale, e.g. "en-US" or "bn". */
export function uiLocale(): string {
  try {
    const lang = api()?.getUILanguage();
    if (lang) return lang;
  } catch {
    // fall through
  }
  return globalThis.navigator?.language || 'en';
}

/** True when the UI language is Bangla. */
export function isBangla(): boolean {
  return uiLocale().toLowerCase().startsWith('bn');
}

export function formatNumber(n: number): string {
  try {
    return new Intl.NumberFormat(uiLocale()).format(n);
  } catch {
    return String(n);
  }
}

/**
 * Plural-aware lookup: uses `${base}_one` / `${base}_other` per Intl.PluralRules for the UI
 * locale, substituting the count as {0}.
 */
export function plural(base: string, count: number, ...rest: Array<string | number>): string {
  let category: Intl.LDMLPluralRule;
  try {
    category = new Intl.PluralRules(uiLocale()).select(count);
  } catch {
    category = count === 1 ? 'one' : 'other';
  }
  const key = (category === 'one' ? `${base}_one` : `${base}_other`) as MessageKey;
  return t(key, count, ...rest);
}

/** Set <html lang dir> for an extension page from the active locale. */
export function applyDocumentLocale(doc: Document = document): void {
  doc.documentElement.lang = uiLocale();
  let dir: string;
  try {
    dir = api()?.getMessage('@@bidi_dir') || 'ltr';
  } catch {
    dir = 'ltr';
  }
  doc.documentElement.dir = dir;
}
