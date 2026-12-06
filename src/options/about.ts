import { HOMEPAGE_URL } from '../shared/constants';
import { t, uiLocale } from '../shared/i18n';
import { readDiagnostics } from '../shared/localData';
import { ONBOARDING_PATH } from '../background/onboarding';
import { button, h } from '../shared/ui/dom';
import { toast } from '../shared/ui/toast';
import type { OptionsContext } from './context';

// About: version, what's new, keyboard reference, privacy, support and diagnostics.

const WHATS_NEW_KEYS = [
  'whatsNew1',
  'whatsNew2',
  'whatsNew3',
  'whatsNew4',
  'whatsNew5',
  'whatsNew6',
  'whatsNew7',
  'whatsNew8',
] as const;

function section(title: string, ...children: Array<HTMLElement | null>): HTMLElement {
  return h('section', { class: 'panel' }, h('h2', { text: title }), ...children);
}

function kbd(keys: string, label: string): HTMLElement {
  return h('div', { class: 'kbd-row' }, h('kbd', { text: keys }), h('span', { text: label }));
}

export function buildAbout(ctx: OptionsContext): HTMLElement {
  const version = chrome.runtime.getManifest().version;
  const trigger = ctx.state.settings.triggerSequence;
  return h(
    'div',
    { class: 'about' },
    h(
      'header',
      { class: 'page-head' },
      h('h1', { text: t('navAbout') }),
      h('span', { class: 'subtle', text: t('aboutVersion', version) }),
    ),
    section(
      t('aboutWhatsNew'),
      h('ul', { class: 'bullets' }, ...WHATS_NEW_KEYS.map((k) => h('li', { text: t(k) }))),
    ),
    section(
      t('aboutKeyboard'),
      h(
        'div',
        { class: 'kbd-list' },
        kbd(`${trigger}…`, t('kbdTrigger')),
        kbd(`${trigger}kw␣`, t('kbdExpander')),
        kbd('↑ ↓', t('kbdNavigate')),
        kbd('Tab', t('kbdTab')),
        kbd('Enter', t('kbdEnter')),
        kbd('Esc', t('kbdEsc')),
        kbd('Alt+Enter', t('kbdPin')),
        kbd('Alt+C', t('kbdCopy')),
        kbd('Ctrl/⌘+Enter', t('kbdFormSubmit')),
      ),
    ),
    section(
      t('aboutPrivacy'),
      h('p', { class: 'panel-desc', text: t('aboutPrivacyText') }),
      h('a', {
        text: t('aboutPrivacyLink'),
        attrs: { href: `${HOMEPAGE_URL}/blob/main/PRIVACY.md`, target: '_blank', rel: 'noopener' },
      }),
    ),
    section(
      t('aboutHelp'),
      h(
        'div',
        { class: 'row gap wrap' },
        button(t('actionOpenTour'), {
          class: 'btn',
          onClick: () => void chrome.tabs.create({ url: chrome.runtime.getURL(ONBOARDING_PATH) }),
        }),
        button(t('actionRate'), {
          class: 'btn',
          onClick: () =>
            void chrome.tabs.create({
              url: `https://chromewebstore.google.com/detail/${chrome.runtime.id}/reviews`,
            }),
        }),
        button(t('actionReportIssue'), {
          class: 'btn',
          onClick: () => void chrome.tabs.create({ url: `${HOMEPAGE_URL}/issues` }),
        }),
      ),
    ),
    section(
      t('aboutDiagnostics'),
      h('p', { class: 'panel-desc', text: t('aboutDiagnosticsText') }),
      button(t('actionCopyDiagnostics'), {
        class: 'btn',
        onClick: () =>
          void (async () => {
            const entries = await readDiagnostics();
            const report = {
              version,
              locale: uiLocale(),
              userAgent: navigator.userAgent,
              sync: ctx.state.sync?.mode ?? 'unknown',
              prompts: ctx.state.all.length,
              events: entries,
            };
            try {
              await navigator.clipboard.writeText(JSON.stringify(report, null, 2));
              toast(t('toastDiagnosticsCopied'), { tone: 'ok' });
            } catch {
              toast(t('toastCopyFailed'), { tone: 'error' });
            }
          })(),
      }),
    ),
  );
}
