// Builds docs/l10n/BANGLA_REVIEW.md: every Bangla text in the product next to its English source,
// for a native Bangla reviewer, plus mechanical checks a script can do (placeholders, template
// syntax, untranslated words, em dashes). Run: node --experimental-strip-types scripts/l10n-review.mjs
// Exit code 1 if a mechanical check fails. It cannot judge naturalness or tone: a person must.

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { format, resolveConfig } from 'prettier';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(join(root, p), 'utf8');
const en = JSON.parse(read('public/_locales/en/messages.json'));
const bn = JSON.parse(read('public/_locales/bn/messages.json'));
const { TEMPLATES, TEMPLATE_CATEGORIES } = await import(join(root, 'src/shared/templates.ts'));
const { STARTER_PACKS } = await import(join(root, 'src/shared/starterPacks.ts'));
const { parseToken } = await import(join(root, 'src/shared/variables.ts'));

const EM_DASH = String.fromCharCode(0x2014);
const failures = [];
const cell = (s) => String(s).replace(/\|/g, '\\|').replace(/\n/g, '<br>');
const placeholders = (s) => [...s.matchAll(/\{\d\}/g)].map((m) => m[0]).sort();
const tokens = (s) => [...s.matchAll(/\{\{[^}]*\}\}/g)].map((m) => m[0]).sort();

// Latin words that are fine inside Bangla text: product and brand names, key names, formats,
// template syntax, literal values the parser accepts, and terms kept in English on purpose
// (see the glossary). Anything else is listed as possibly untranslated.
const ALLOWED_LATIN = new Set(
  (
    'Prompt Vault Chrome Google Sync AI API CSV JSON Markdown KB MB Enter Tab Esc Alt Shift Ctrl ' +
    'Cmd V C P Gmail Notion ChatGPT LinkedIn Excel Sheets Gemini Nano URL key yes no thanks ' +
    'company time url title long bool number date if unless English Essentials example.com ' +
    'chatgpt.com Space Backspace Home End'
  ).split(' '),
);
const latinWords = (s) =>
  [...s.replace(/\{\{[^}]*\}\}|\{\d\}/g, '').matchAll(/[A-Za-z][A-Za-z.]*[A-Za-z]|[A-Za-z]/g)]
    .map((m) => m[0])
    .filter((w) => !ALLOWED_LATIN.has(w));

// ---- UI strings -----------------------------------------------------------------------------
const rows = [];
let flagged = 0;
for (const key of Object.keys(en).sort()) {
  const e = en[key].message;
  const b = bn[key]?.message;
  const notes = [];
  if (b === undefined) {
    notes.push('MISSING');
    failures.push(`${key}: no Bangla text`);
  } else {
    if (placeholders(e).join() !== placeholders(b).join()) {
      notes.push('placeholders differ');
      failures.push(`${key}: placeholders ${placeholders(e)} vs ${placeholders(b)}`);
    }
    // A token may be renamed for Bangla readers ({{name}} as {{নাম}}) if it is still valid syntax.
    const te = tokens(e);
    const tb = tokens(b);
    if (te.join() !== tb.join()) {
      const valid = te.length === tb.length && tb.every((x) => parseToken(x.slice(2, -2)));
      if (valid) notes.push(`example token in Bangla: ${tb.join(', ')}`);
      else {
        notes.push('template tokens differ');
        failures.push(`${key}: tokens ${te} vs ${tb}`);
      }
    }
    if (b.includes(EM_DASH)) failures.push(`${key}: em dash`);
    const latin = latinWords(b);
    if (latin.length) notes.push(`English words: ${[...new Set(latin)].join(', ')}`);
    if (b === e && /[A-Za-z]/.test(e) && !/^[\s\S]*Prompt Vault[\s\S]*$/.test(e))
      notes.push('same as English');
  }
  if (notes.length) flagged++;
  rows.push(`| \`${key}\` | ${cell(e)} | ${cell(b ?? '')} | ${cell(notes.join('; '))} | |`);
}

// ---- Glossary: how often each competing rendering is used -----------------------------------
const GLOSSARY = [
  ['prompt', 'প্রম্পট', []],
  ['library', 'লাইব্রেরি', []],
  ['workspace', 'ওয়ার্কস্পেস', ['workspace', 'Workspace']],
  ['workflow', 'ওয়ার্কফ্লো', ['workflow', 'Workflow']],
  ['block', 'ব্লক', []],
  ['variable', 'ভেরিয়েবল', ['ভ্যারিয়েবল']],
  ['template', 'টেমপ্লেট', ['টেম্পলেট']],
  ['shortcut', 'শর্টকাট', []],
  ['trigger', 'ট্রিগার', []],
  ['sync', 'সিঙ্ক', ['সিংক']],
  ['backup', 'ব্যাকআপ', []],
  ['import / export', 'ইমপোর্ট / এক্সপোর্ট', ['Import', 'Export']],
  ['device-only', 'শুধু-এই-ডিভাইসে', []],
  ['Trash', 'ট্র্যাশ', []],
  ['Undo / restore', 'ফিরিয়ে আনা', ['আনডু']],
  ['history', 'ইতিহাস', ['history', 'History']],
  ['save', 'সংরক্ষণ', ['সেভ']],
  ['selected text', 'নির্বাচিত লেখা', ['সিলেক্ট করা']],
  ['search (noun)', 'সার্চ', []],
  ['insert', 'বসান', []],
  ['key (keyboard key, block key)', 'key (kept in English: "কী" reads as the question word)', []],
];
const allBn = Object.values(bn)
  .map((m) => m.message)
  .join('\n');
const count = (w) => allBn.split(w).length - 1;
const glossary = GLOSSARY.map(
  ([term, chosen, others]) =>
    `| ${term} | ${chosen} | ${chosen.startsWith('key') ? '' : count(chosen.split(' / ')[0])} | ${others.map((o) => `${o}: ${count(o)}`).join(', ')} |`,
);

// ---- Templates ------------------------------------------------------------------------------
const tplFailures = [];
const checkBody = (t) => {
  for (const m of t.body.matchAll(/\{\{([^}]*)\}\}/g)) {
    const inner = m[1];
    if (/^[#/]|^else$/.test(inner.trim())) continue; // conditionals
    if (!parseToken(inner)) tplFailures.push(`${t.id}: cannot parse {{${inner}}}`);
  }
  if ((t.body.match(/\{\{/g) ?? []).length !== (t.body.match(/\}\}/g) ?? []).length)
    tplFailures.push(`${t.id}: unbalanced braces`);
  if (`${t.title}${t.description}${t.body}`.includes(EM_DASH)) tplFailures.push(`${t.id}: em dash`);
};
const enBySlug = new Map(TEMPLATES.filter((t) => t.lang === 'en').map((t) => [t.id.slice(7), t]));
const tplRows = [];
for (const t of TEMPLATES.filter((x) => x.lang === 'bn')) {
  checkBody(t);
  const match = enBySlug.get(t.id.slice(7));
  tplRows.push(
    `### ${t.title}\n\n` +
      `- Id: \`${t.id}\`; category: ${TEMPLATE_CATEGORIES[t.category].bn} (${t.category}); tags: ${t.tags.join(', ')}\n` +
      `- English counterpart: ${match ? `\`${match.id}\` "${match.title}"` : 'none (written in Bangla, not translated)'}\n\n` +
      `| | English | বাংলা |\n|---|---|---|\n` +
      `| Title | ${cell(match?.title ?? '')} | ${cell(t.title)} |\n` +
      `| Description | ${cell(match?.description ?? '')} | ${cell(t.description)} |\n` +
      `| Body | ${cell(match?.body ?? '')} | ${cell(t.body)} |\n` +
      (t.notes ? `| Notes | ${cell(match?.notes ?? '')} | ${cell(t.notes)} |\n` : '') +
      `\nReviewer note:\n`,
  );
}
for (const t of TEMPLATES.filter((x) => x.lang === 'en')) checkBody(t);
failures.push(...tplFailures);

// ---- Starter packs (paired by position) -----------------------------------------------------
const packEn = STARTER_PACKS.find((p) => p.lang === 'en');
const packBn = STARTER_PACKS.find((p) => p.lang === 'bn');
const packRows = [];
for (let i = 0; i < Math.max(packEn.prompts.length, packBn.prompts.length); i++) {
  const a = packEn.prompts[i];
  const b = packBn.prompts[i];
  if (b) checkBody({ id: b.id, title: b.title, description: '', body: b.body });
  packRows.push(
    `| ${cell(a ? `${a.title}<br><br>${a.body}` : '')} | ${cell(b ? `${b.title}<br><br>${b.body}` : '')} | |`,
  );
}

// ---- Store screenshots and listing ----------------------------------------------------------
const assets = read('scripts/store-assets.mjs');
const copyStart = assets.indexOf('const COPY = bn');
const bnStart = assets.indexOf('? {', copyStart);
const enStart = assets.indexOf('\n  : {', bnStart);
const end = assets.indexOf('\n    };', enStart);
const lits = (s) => [...s.matchAll(/'((?:[^'\\]|\\.)*)'/g)].map((m) => m[1].replace(/\\n/g, ' '));
const capBn = lits(assets.slice(bnStart, enStart));
const capEn = lits(assets.slice(enStart, end));
if (capBn.length !== capEn.length) failures.push('store-assets: caption lists differ in length');
const capRows = capEn.map((e, i) => `| ${cell(e)} | ${cell(capBn[i] ?? '')} | |`);

const listing = read('STORE_LISTING.md');
const section = (title) => {
  const s = listing.indexOf(title);
  const e2 = listing.indexOf('\n## ', s + title.length);
  return listing.slice(s + title.length, e2 === -1 ? undefined : e2).trim();
};
const listingEn = section('## Detailed description: English');
const listingBn = section('## Detailed description: Bangla (বাংলা)');
if (listingBn.includes(EM_DASH)) failures.push('STORE_LISTING Bangla: em dash');

// ---- Write ----------------------------------------------------------------------------------
const doc = `# Bangla (বাংলা) Review Pack: Prompt Vault 1.2.0

Generated by \`scripts/l10n-review.mjs\` from the source files. Do not edit by hand; edit the
source and run the script again.

**Status: Pending Native Review.** The Bangla text has been checked by scripts (below) and read by
an AI for consistency. It has not been reviewed by a native Bangla editor. Nothing here should be
described as native-reviewed until a person signs section 1.

## 1. For the reviewer

Please read every Bangla text below as a user in Bangladesh would see it, and write in the
"Reviewer note" column only where something should change. For each note, say what is wrong
(spelling, grammar, unnatural, unclear, inconsistent, wrong meaning) and the text you suggest.

Look especially for:

- Natural, friendly, professional tone (not literal translation, not too formal).
- The terms in the glossary (section 3): are they the words your users would use?
- Button labels: short, clear, and a verb where the English is a verb.
- Placeholders like \`{0}\` and \`{{name}}\` must stay exactly as they are; you may move them
  within the sentence.
- Mixed Bangla and English (brand names, keys like Enter and Alt) should read naturally.
- Plural pairs (\`_one\` / \`_other\`) are usually the same in Bangla; that is expected.

Where the product shows these texts: extension popup and side panel, the options page (library,
settings, data, privacy, templates, workflows and the other views), the in-page suggestion list,
Quick Capture, onboarding, Chrome Web Store listing and screenshots.

Sign-off: name ____________ date ____________ result: approved / approved with changes / changes needed

## 2. Mechanical checks (run by the script)

| Check | Result |
| --- | --- |
| Every English UI string has a Bangla string | ${Object.keys(en).every((k) => bn[k]) ? 'Pass' : 'Fail'} (${Object.keys(en).length} strings) |
| Placeholders \`{0}\` match in every string | ${failures.some((f) => f.includes('placeholders')) ? 'Fail' : 'Pass'} |
| Template tokens \`{{...}}\` match in every string | ${failures.some((f) => f.includes('tokens')) ? 'Fail' : 'Pass'} |
| Gallery and starter templates parse with the product's own variable parser | ${tplFailures.length ? `Fail (${tplFailures.length})` : 'Pass'} |
| No em dash in any Bangla text | ${failures.some((f) => f.includes('em dash')) ? 'Fail' : 'Pass'} |
| Store screenshot captions: same number in both languages | ${capBn.length === capEn.length ? 'Pass' : 'Fail'} (${capEn.length}) |
| UI strings with a note for the reviewer (English words left in, or same as English) | ${flagged} |

${failures.length ? `Failures:\n\n${failures.map((f) => `- ${f}`).join('\n')}\n` : 'No mechanical failures.'}

Font rendering, clipping and overflow are checked in the browser by \`npm run test:e2e:a11y\`
(reflow at 320 px) and by the store screenshots in Bangla; they are not checked by this script.

## 3. Glossary (terms chosen for consistency; counts are uses in the UI strings)

| English | Bangla used | Uses | Other renderings still present |
| --- | --- | --- | --- |
${glossary.join('\n')}

## 4. Store listing (Chrome Web Store)

### English

${listingEn}

### বাংলা

${listingBn}

Reviewer note:

## 5. Store screenshot captions

| English | বাংলা | Reviewer note |
| --- | --- | --- |
${capRows.join('\n')}

## 6. Starter pack (installed from onboarding), paired by position

| English | বাংলা | Reviewer note |
| --- | --- | --- |
${packRows.join('\n')}

## 7. Template gallery: Bangla templates (${TEMPLATES.filter((t) => t.lang === 'bn').length})

${tplRows.join('\n')}

## 8. UI strings (${Object.keys(en).length}, sorted by key)

| Key | English | বাংলা | Script note | Reviewer note |
| --- | --- | --- | --- | --- |
${rows.join('\n')}
`;

const out = join(root, 'docs/l10n/BANGLA_REVIEW.md');
mkdirSync(dirname(out), { recursive: true });
// Formatted like every other file in the repo, so `prettier --check` passes on the output.
writeFileSync(out, await format(doc, { ...(await resolveConfig(out)), filepath: out }));
console.log(
  `[l10n-review] ${failures.length ? 'FAIL' : 'OK'}: ${Object.keys(en).length} strings, ${flagged} with notes, ${TEMPLATES.filter((t) => t.lang === 'bn').length} Bangla templates, ${capEn.length} captions -> docs/l10n/BANGLA_REVIEW.md`,
);
for (const f of failures) console.log(`  ${f}`);
process.exit(failures.length ? 1 : 0);
