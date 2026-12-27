import '../shared/ui/app.css';
import '../shared/ui/controls.css';
import './onboarding.css';
import { startContentScript } from '../content/controller';
import { applyDocumentLocale, t, uiLocale } from '../shared/i18n';
import { defaultPackFor } from '../shared/starterPacks';
import { isActive, readVault } from '../shared/storage';
import { button, h } from '../shared/ui/dom';
import { checkIcon, slashMark } from '../shared/ui/icons';
import { starterPackButton } from '../shared/ui/starterPack';
import { applyAppearance, injectTokens } from '../shared/ui/tokens';

// First-run tour with a live playground: the real content-script controller runs on this page,
// so the user tries the actual trigger, popup and fill-in form before visiting any site. A short
// checklist tracks the steps that make the extension stick, in the order they happen: add
// prompts, insert one, pin the extension, learn the keyboard shortcut.

const root = document.getElementById('app')!;

type StepId = 'try' | 'pin' | 'prompts' | 'shortcut';
const done = new Set<StepId>();
const stepEls = new Map<StepId, HTMLElement>();

function markDone(id: StepId): void {
  if (done.has(id)) return;
  done.add(id);
  const el = stepEls.get(id);
  el?.classList.add('done');
  el?.querySelector('.step-check')?.setAttribute('aria-label', t('onbStepDone'));
}

function step(id: StepId, title: string, body: Array<HTMLElement | string>): HTMLElement {
  const el = h(
    'li',
    { class: 'step' },
    h(
      'span',
      { class: 'step-check', attrs: { role: 'img', 'aria-label': t('onbStepTodo') } },
      checkIcon(document),
    ),
    h(
      'div',
      { class: 'step-body' },
      h('h3', { text: title }),
      ...body.map((b) => (typeof b === 'string' ? h('p', { text: b }) : b)),
    ),
  );
  stepEls.set(id, el);
  return el;
}

/** `addPrompts`: shown in the box while the library is empty, so the first try has prompts. */
function playground(trigger: string, addPrompts: HTMLElement | null): HTMLElement {
  const area = h('textarea', {
    class: 'input playground',
    attrs: {
      rows: '5',
      placeholder: t('onbPlaygroundPlaceholder', trigger),
      'aria-label': t('onbPlaygroundLabel'),
    },
  });
  let lastLength = 0;
  area.addEventListener('input', () => {
    // An insertion adds many characters at once; typing adds one.
    if (area.value.length - lastLength > 6) markDone('try');
    lastLength = area.value.length;
  });
  return h(
    'section',
    { class: 'playground-panel', attrs: { 'aria-labelledby': 'pv-play' } },
    h('h2', { text: t('onbPlaygroundTitle'), attrs: { id: 'pv-play' } }),
    h('p', { class: 'panel-desc', text: t('onbPlaygroundHelp', trigger) }),
    addPrompts ? h('div', { class: 'playground-add' }, addPrompts) : null,
    h(
      'div',
      { class: 'composer' },
      area,
      h(
        'div',
        { class: 'composer-keys', attrs: { 'aria-hidden': 'true' } },
        h('kbd', { class: 'trigger-key', text: trigger }),
        h('kbd', { text: '↑↓' }),
        h('kbd', { text: 'Tab' }),
      ),
    ),
  );
}

async function render(): Promise<void> {
  const read = await readVault();
  const settings = read.data.settings;
  applyAppearance(document.documentElement, settings.theme, settings.density);
  const trigger = settings.triggerSequence;
  const activeCount = read.data.prompts.filter(isActive).length;
  const pack = defaultPackFor(uiLocale());

  // The pack can be added from the checklist or from the practice box (while the library is
  // empty). The practice box has the one primary button; the checklist repeats it as a secondary
  // one. Either way both are done with: the checklist says "Added" instead of a greyed-out
  // button, and focus moves to the practice box, where the next step is inserting a prompt.
  const addLabel = t('onbAddStarter', t(pack.nameKey));
  let addInBox: HTMLButtonElement | null = null;
  const onAdded = (): void => {
    markDone('prompts');
    addPrompts.replaceWith(h('span', { class: 'badge ok', text: t('packInstalled') }));
    addInBox?.closest('.playground-add')?.remove();
    addInBox = null;
    root.querySelector<HTMLTextAreaElement>('.playground')?.focus();
  };
  const addPrompts = starterPackButton(addLabel, 'btn', onAdded);
  if (activeCount === 0) addInBox = starterPackButton(addLabel, 'btn primary', onAdded);

  // Without a shortcut there is nothing to learn yet: ask for one instead of "with not set".
  const shortcutText = h('kbd', { text: '…' });
  const shortcutLine = h('p', {}, t('onbStepShortcutBody'), ' ', shortcutText);
  void chrome.commands?.getAll?.().then((cmds) => {
    const key = cmds.find((c) => c.name === 'open-browse')?.shortcut;
    if (key) shortcutText.textContent = key;
    else shortcutLine.replaceChildren(t('onbStepShortcutUnset'));
  });

  const logo = h(
    'div',
    { class: 'brand-mark logo', attrs: { 'aria-hidden': 'true' } },
    slashMark(document),
  );
  const variable = (code: string, text: string): HTMLElement[] => [
    h('dt', {}, h('code', { class: 'var-code', text: code })),
    h('dd', { text }),
  ];
  root.replaceChildren(
    h(
      'header',
      { class: 'hero' },
      h(
        'div',
        { class: 'hero-copy' },
        logo,
        h('h1', { text: t('onbTitle') }),
        h('p', { class: 'lead', text: t('onbLead') }),
      ),
      playground(trigger, addInBox),
    ),
    h(
      'section',
      { class: 'panel' },
      h('h2', { text: t('onbChecklist') }),
      h(
        'ol',
        { class: 'steps' },
        step('prompts', t('onbStepPrompts'), [t('onbStepPromptsBody'), h('div', {}, addPrompts)]),
        step('try', t('onbStepTry'), [t('onbStepTryBody', trigger)]),
        step('pin', t('onbStepPin'), [t('onbStepPinBody')]),
        step('shortcut', t('onbStepShortcut'), [
          shortcutLine,
          h(
            'div',
            {},
            button(t('actionCustomizeShortcuts'), {
              class: 'btn tiny',
              onClick: () => {
                markDone('shortcut');
                void chrome.tabs.create({ url: 'chrome://extensions/shortcuts' });
              },
            }),
          ),
        ]),
      ),
    ),
    h(
      'section',
      { class: 'panel' },
      h('h2', { text: t('onbTemplatesTitle') }),
      h(
        'dl',
        { class: 'vars' },
        ...variable('{{name}}', t('onbVarText')),
        ...variable('{{tone:formal|friendly}}', t('onbVarChoice')),
        ...variable('{{clipboard}}', t('onbVarClipboard')),
        ...variable('{{cursor}}', t('onbVarCursor')),
        ...variable('{{@date}}', t('onbVarDate')),
        ...variable('{{topic!}}', t('onbVarRequired')),
        ...variable('{{block:signature}}', t('onbVarBlock')),
        ...variable('{{profile.company}}', t('onbVarProfile')),
      ),
    ),
    h(
      'section',
      { class: 'panel' },
      h('h2', { text: t('onbMoreTitle') }),
      h('p', { class: 'panel-desc', text: t('onbMoreBody') }),
      h(
        'div',
        { class: 'row gap wrap' },
        ...(
          [
            ['templates', 'navTemplates'],
            ['blocks', 'navBlocks'],
            ['categories', 'navOrganize'],
            ['sites', 'navSites'],
          ] as const
        ).map(([hash, key]) =>
          button(t(key), {
            class: 'btn tiny',
            onClick: () =>
              void chrome.tabs.create({
                url: chrome.runtime.getURL(`src/options/index.html#${hash}`),
              }),
          }),
        ),
      ),
    ),
    h(
      'footer',
      { class: 'foot' },
      h(
        'div',
        { class: 'foot-copy' },
        h('h2', { text: t('onbPrivacyTitle') }),
        h('p', { class: 'panel-desc', text: t('onbPrivacyBody') }),
      ),
      button(t('actionOpenOptions'), {
        class: 'btn',
        onClick: () => void chrome.runtime.openOptionsPage(),
      }),
    ),
  );

  // A library that already has prompts needs no pack offer: the step is simply done.
  if (activeCount > 0) {
    markDone('prompts');
    addPrompts.remove();
  }
  void checkPinned();
}

async function checkPinned(): Promise<void> {
  try {
    const s = await chrome.action.getUserSettings();
    if (s.isOnToolbar) markDone('pin');
  } catch {
    /* API unavailable: leave the step as a suggestion */
  }
}

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') void checkPinned();
});
window.addEventListener('focus', () => void checkPinned());

injectTokens();
applyDocumentLocale();
document.title = t('onbDocTitle');
void render();
// The real in-page experience, running on this page so the playground behaves exactly like
// any website.
startContentScript();
