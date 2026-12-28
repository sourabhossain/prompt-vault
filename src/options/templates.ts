import { normalizeForCompare } from '../shared/duplicates';
import { isBangla, plural, t } from '../shared/i18n';
import { createPrompt, isActive } from '../shared/storage';
import {
  TEMPLATE_CATEGORIES,
  templatesFor,
  type PromptTemplate,
  type TemplateCategory,
  type TemplateLang,
} from '../shared/templates';
import { actionButton } from '../shared/ui/actions';
import { button, h, selectEl } from '../shared/ui/dom';
import { searchIcon } from '../shared/ui/icons';
import { renderEmpty } from '../shared/ui/promptRow';
import type { OptionsContext } from './context';
import { offerUndo } from './undo';

// Template gallery: original, offline templates in English and Bangla. Adding one copies it
// into the library (it is then the user's own prompt); "Customize first" opens it in the editor.

let lang: TemplateLang | 'all' | null = null;
let category: TemplateCategory | 'all' = 'all';
let query = '';
const open = new Set<string>();

function catName(c: TemplateCategory): string {
  return TEMPLATE_CATEGORIES[c][isBangla() ? 'bn' : 'en'];
}

function categoryFor(ctx: OptionsContext, tpl: PromptTemplate): string {
  const names = [TEMPLATE_CATEGORIES[tpl.category].en, TEMPLATE_CATEGORIES[tpl.category].bn].map(
    (n) => n.toLowerCase(),
  );
  return ctx.state.categories.find((c) => names.includes(c.name.toLowerCase()))?.id ?? 'general';
}

function card(ctx: OptionsContext, tpl: PromptTemplate, have: Set<string>): HTMLElement {
  const added = have.has(normalizeForCompare(tpl.body));
  // The card carries two actions, "Add to library" and "Preview". "Customize first" sits in the
  // preview, under the text, for when the user wants to change it before saving.
  const customize = button(t('tplCustomize'), {
    class: 'btn tiny',
    onClick: () => {
      const s = ctx.state;
      s.selectedId = null;
      s.creating = true;
      s.initial = {
        title: tpl.title,
        body: tpl.body,
        tags: tpl.tags,
        category: categoryFor(ctx, tpl),
      };
      s.editorDirty = () => false;
      ctx.navigate('library');
    },
  });
  const preview = h(
    'div',
    { class: 'tpl-preview', attrs: { id: `tpl-preview-${tpl.id}` } },
    h('pre', { class: 'tpl-body', text: tpl.body }),
    h('div', { class: 'tpl-customize' }, customize),
  );
  preview.hidden = !open.has(tpl.id);
  const toggleBtn = button(open.has(tpl.id) ? t('tplHide') : t('tplPreview'), {
    class: 'btn tiny',
    onClick: () => {
      if (open.has(tpl.id)) open.delete(tpl.id);
      else open.add(tpl.id);
      preview.hidden = !open.has(tpl.id);
      toggleBtn.textContent = open.has(tpl.id) ? t('tplHide') : t('tplPreview');
      toggleBtn.setAttribute('aria-expanded', String(open.has(tpl.id)));
    },
  });
  toggleBtn.setAttribute('aria-expanded', String(open.has(tpl.id)));
  toggleBtn.setAttribute('aria-controls', preview.id);
  return h(
    'li',
    { class: 'tpl-card', attrs: { lang: tpl.lang } },
    h(
      'div',
      { class: 'block-head' },
      h('strong', { text: tpl.title }),
      h('span', { class: 'badge', text: catName(tpl.category) }),
      lang === 'all'
        ? h('span', { class: 'badge', text: tpl.lang === 'bn' ? 'বাংলা' : 'English' })
        : null,
    ),
    h('p', { class: 'tpl-desc', text: tpl.description }),
    tpl.notes ? h('p', { class: 'subtle', text: tpl.notes }) : null,
    h(
      'div',
      { class: 'chips' },
      ...tpl.tags.map((tg) => h('span', { class: 'chip', text: `#${tg}` })),
    ),
    preview,
    h(
      'div',
      { class: 'tpl-actions' },
      added
        ? h('span', { class: 'badge ok', text: t('tplAdded') })
        : // A secondary button: the grid repeats it on every card, and the accent is kept for
          // one main action per view.
          actionButton(t('tplAdd'), {
            class: 'btn tiny',
            run: async () => {
              const { prompt, fingerprint, warning } = await createPrompt({
                title: tpl.title,
                body: tpl.body,
                category: categoryFor(ctx, tpl),
                tags: tpl.tags,
                workspace: ctx.state.active.workspaceId ?? undefined,
              });
              ctx.note(warning);
              await ctx.reload();
              ctx.render();
              void offerUndo(t('tplAddedToast', tpl.title), {
                kind: 'remove-created',
                id: prompt.id,
                fingerprint,
              });
            },
          }),
      toggleBtn,
    ),
  );
}

export function buildTemplates(ctx: OptionsContext): HTMLElement {
  lang ??= isBangla() ? 'bn' : 'en';
  const have = new Set(ctx.state.all.filter(isActive).map((p) => normalizeForCompare(p.body)));
  const results = h('div', { class: 'tpl-results' });
  const count = h('p', { class: 'subtle', attrs: { role: 'status' } });
  const fill = (): void => {
    const list = templatesFor(lang!, category, query);
    count.textContent = plural('tplCount', list.length);
    results.replaceChildren(
      list.length > 0
        ? h('ul', { class: 'tpl-grid' }, ...list.map((tpl) => card(ctx, tpl, have)))
        : renderEmpty(t('tplNone')),
    );
  };
  const search = h('input', {
    class: 'input search',
    attrs: {
      type: 'search',
      placeholder: t('tplSearch'),
      'aria-label': t('tplSearch'),
      autocomplete: 'off',
    },
  });
  search.value = query;
  search.addEventListener('input', () => {
    query = search.value;
    fill();
  });
  const langSel = selectEl(
    [
      { value: 'en', label: 'English' },
      { value: 'bn', label: 'বাংলা' },
      { value: 'all', label: t('tplAllLanguages') },
    ],
    lang,
    (v) => {
      lang = v as TemplateLang | 'all';
      ctx.render();
    },
  );
  langSel.setAttribute('aria-label', t('tplLanguage'));
  const catSel = selectEl(
    [
      { value: 'all', label: t('categoryAll') },
      ...(Object.keys(TEMPLATE_CATEGORIES) as TemplateCategory[]).map((c) => ({
        value: c,
        label: catName(c),
      })),
    ],
    category,
    (v) => {
      category = v as TemplateCategory | 'all';
      fill();
    },
  );
  catSel.setAttribute('aria-label', t('categoryLabel'));
  fill();
  return h(
    'div',
    { class: 'templates' },
    h('header', { class: 'page-head' }, h('h1', { text: t('navTemplates') })),
    h('p', { class: 'subtle', text: t('tplIntro') }),
    h(
      'div',
      { class: 'tpl-tools' },
      h(
        'div',
        { class: 'search-wrap' },
        h('span', { class: 'search-icon', attrs: { 'aria-hidden': 'true' } }, searchIcon(document)),
        search,
      ),
      h('div', { class: 'controls' }, langSel, catSel),
    ),
    count,
    results,
  );
}
