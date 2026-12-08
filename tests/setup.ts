import enMessages from '../public/_locales/en/messages.json';

// Global test setup. Many tests replace `globalThis.chrome` wholesale with a small fake; this
// accessor transparently adds a chrome.i18n implementation (backed by the real English
// messages.json) to whatever object they install, so localized UI renders real strings.

type Messages = Record<string, { message: string }>;
const messages = enMessages as Messages;

const i18n = {
  getMessage: (key: string): string => messages[key]?.message ?? '',
  getUILanguage: (): string => 'en-US',
};

let current: Record<string, unknown> | undefined = { i18n };

Object.defineProperty(globalThis, 'chrome', {
  configurable: true,
  get: () => current,
  set: (value: Record<string, unknown> | undefined) => {
    current = value && typeof value === 'object' ? { i18n, ...value } : value;
  },
});
