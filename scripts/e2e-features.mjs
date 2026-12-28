// Real-browser end-to-end tests for the 1.2 features that unit tests alone cannot prove: Quick
// Capture, bulk actions, CSV and pack import, workflows, full backup and restore, and Undo across
// a reload. Each step drives the real UI of the BUILT extension in Chrome and then checks the
// stored state (chrome.storage), not just what the page shows.
//
// Usage: npm run build && node scripts/e2e-features.mjs [dist]
import { createServer } from 'node:http';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { launch, READ_STATE, sleep } from './lib/cdp.mjs';

const dist = resolve(process.argv[2] ?? 'dist');
const en = JSON.parse(readFileSync(join(dist, '_locales/en/messages.json'), 'utf8'));
/** The English UI string for a message key, with {0}.. substitutions (as the extension does). */
const L = (key, ...subs) => {
  const m = en[key]?.message;
  if (m === undefined) throw new Error(`no message ${key}`);
  return m.replace(/\{(\d+)\}/g, (_x, i) => String(subs[Number(i)] ?? ''));
};
const LP = (key, n, ...rest) => L(`${key}_${n === 1 ? 'one' : 'other'}`, n, ...rest);

const results = [];
const check = (name, ok, detail = '') => {
  results.push({ name, ok: ok === true, detail });
  console.log(`${ok === true ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`);
};
const work = mkdtempSync(join(tmpdir(), 'pv-features-'));
const downloads = join(work, 'downloads');

// --- Test pages ---------------------------------------------------------------------------
const CAPTURE_TEXT =
  'Summarize the meeting notes below.\nবাংলায় সংক্ষেপে লিখুন: মূল সিদ্ধান্ত ও পরবর্তী কাজ।\nKeep it under 120 words.';
const pages = {
  '/capture': `<!doctype html><html><head><meta charset="utf-8"><title>Capture page</title></head>
<body><p id="src">${CAPTURE_TEXT.replace(/\n/g, '<br>')}</p><textarea id="ta"></textarea></body></html>`,
};
const server = createServer((req, res) => {
  const body = pages[req.url.split('?')[0]] ?? '<!doctype html><title>x</title>';
  res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
  res.end(body);
}).listen(0);
const origin = `http://127.0.0.1:${server.address().port}`;

// --- Fixtures -----------------------------------------------------------------------------
const NOW = Date.now();
const mkPrompt = (id, title, body, extra = {}) => ({
  id,
  title,
  body,
  category: 'general',
  tags: [],
  pinned: false,
  createdAt: NOW - 100_000,
  updatedAt: NOW - 100_000,
  lastUsedAt: NOW - 100_000,
  usageCount: 0,
  ...extra,
});
const SEED = {
  schemaVersion: 1,
  exportedAt: new Date(NOW).toISOString(),
  prompts: [
    mkPrompt('p-reply', 'Polite reply', 'Hi {{name}},\n\n{{block:sign}}', {
      tags: ['mail'],
      shortcut: 'reply',
      category: 'cat-work',
    }),
    mkPrompt('p-summary', 'Summary', 'Summarize: {{@selection}}', { tags: ['ai'] }),
    mkPrompt('p-bn', 'বাংলা ইমেইল', 'প্রিয় {{নাম}},\nধন্যবাদ।', { tags: ['বাংলা'] }),
    mkPrompt('p-code', 'Code review', '```ts\nconst x = 1;\n```\nReview this.', { pinned: true }),
    mkPrompt('p-outline', 'Outline', 'Outline the topic {{topic!}}', { workspace: 'ws-client' }),
    mkPrompt('p-draft', 'Draft', 'Draft the article from the outline.'),
    mkPrompt('p-mine', 'Private note', 'device only text', { localOnly: true }),
  ],
  categories: [
    { id: 'general', name: 'General', createdAt: NOW - 200_000 },
    { id: 'cat-work', name: 'Work', createdAt: NOW - 200_000 },
    { id: 'cat-ops', name: 'Ops', createdAt: NOW - 200_000 },
  ],
  settings: { triggerSequence: '//', contentEditableEnabled: true, blocklist: [] },
  extras: {
    v: 1,
    workspaces: [{ id: 'ws-client', name: 'Client', createdAt: NOW - 200_000 }],
    blocks: [
      {
        id: 'b-sign',
        key: 'sign',
        title: 'Signature',
        body: 'Best,\nRahim',
        createdAt: NOW - 200_000,
        updatedAt: NOW - 200_000,
      },
    ],
    profiles: [{ id: 'prof-work', name: 'Work', values: { company: 'Example Ltd' } }],
    localKeys: [],
    workflows: [
      {
        id: 'wf-article',
        name: 'Article',
        steps: [
          { id: 's1', title: 'Outline', promptId: 'p-outline' },
          { id: 's2', title: 'Draft', promptId: 'p-draft' },
          { id: 's3', title: 'Polish', text: 'Polish the draft for {{audience}}.', optional: true },
        ],
        createdAt: NOW - 200_000,
        updatedAt: NOW - 200_000,
      },
    ],
    savedSearches: [],
    siteRules: [],
    updatedAt: NOW - 200_000,
  },
};
const seedPath = join(work, 'seed-backup.json');
writeFileSync(seedPath, JSON.stringify(SEED, null, 2));

// --- Shared helpers (run against a page session) -------------------------------------------
let b; // browser
let restartedProfile = null; // kept across the restart test; removed at the end
const state = (sid) => b.evaluate(sid, READ_STATE);
const byTitle = (s, title) => s.prompts.find((p) => p.title === title);
const click = (sid, label, scope = 'document') =>
  b.evaluate(
    sid,
    `(() => { const L = ${JSON.stringify(label)}; const el = [...${scope}.querySelectorAll('button, a')].find(e => !e.disabled && (e.textContent.trim() === L || e.getAttribute('aria-label') === L || e.title === L)); if (!el) return false; el.click(); return true; })()`,
  );
const waitClick = async (sid, label, scope = 'document', timeout = 5000) => {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    if (await click(sid, label, scope).catch(() => false)) return true;
    await sleep(120);
  }
  return false;
};
const dialogClick = (sid, label) => waitClick(sid, label, `document.querySelector('dialog[open]')`);
const setSelect = (sid, selector, value) =>
  b.evaluate(
    sid,
    `(() => { const s = ${selector}; if (!s) return false; s.value = ${JSON.stringify(value)}; s.dispatchEvent(new Event('change', { bubbles: true })); return s.value === ${JSON.stringify(value)}; })()`,
  );
const setInput = (sid, selector, value) =>
  b.evaluate(
    sid,
    `(() => { const i = ${selector}; if (!i) return false; i.focus(); i.value = ${JSON.stringify(value)}; i.dispatchEvent(new Event('input', { bubbles: true })); i.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`,
  );
const toggleByLabel = (sid, label, on, scope = 'document') =>
  b.evaluate(
    sid,
    `(() => { const t = [...${scope}.querySelectorAll('label.toggle')].find(l => l.querySelector('.toggle-label')?.textContent.trim() === ${JSON.stringify(label)}); const i = t?.querySelector('input'); if (!i) return false; if (i.checked !== ${on}) i.click(); return i.checked === ${on}; })()`,
  );
const toastText = (sid) =>
  b.evaluate(sid, `[...document.querySelectorAll('.toast')].map(t => t.textContent).join(' | ')`);
const waitToast = (sid, includes, timeout = 5000) =>
  b.waitEval(
    sid,
    `[...document.querySelectorAll('.toast')].some(t => t.textContent.includes(${JSON.stringify(includes)}))`,
    timeout,
  );
const go = async (sid, view) => {
  await b.evaluate(sid, `location.hash = '#${view}', true`);
  await sleep(400);
};
const rowCheckbox = (sid, title, checked = true) =>
  b.evaluate(
    sid,
    `(() => { const box = [...document.querySelectorAll('input.bulk-check')].find(i => i.getAttribute('aria-label') === ${JSON.stringify(L('bulkSelectOne', title))}); if (!box) return false; if (box.checked !== ${checked}) box.click(); return box.checked === ${checked}; })()`,
  );
const latestDownload = async (suffix, timeout = 6000) => {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    let names = [];
    try {
      names = readdirSync(downloads);
    } catch {
      // not created yet
    }
    const f = names
      .filter((n) => n.endsWith(suffix) && !n.endsWith('.crdownload'))
      .map((n) => join(downloads, n));
    if (f.length) return f.sort().at(-1);
    await sleep(150);
  }
  return null;
};
const clearDownloads = () => {
  rmSync(downloads, { recursive: true, force: true });
  mkdirSync(downloads, { recursive: true });
};
mkdirSync(downloads, { recursive: true });

async function openOptions(extId, view = 'library') {
  const { sid, targetId } = await b.open(
    `chrome-extension://${extId}/src/options/index.html#${view}`,
  );
  await b.waitEval(sid, `!!document.querySelector('.sidebar, nav')`, 8000);
  await sleep(300);
  return { sid, targetId };
}

const clearToasts = (sid) =>
  b.evaluate(sid, `document.querySelectorAll('.toast').forEach((t) => t.remove()), true`);

async function importFile(sid, path, mode) {
  await go(sid, 'data');
  await clearToasts(sid);
  await b.setFile(sid, 'input[type=file]', path);
  await sleep(600);
  if (mode) await setSelect(sid, `document.querySelector('.import-preview select, select')`, mode);
}

async function startBrowser(profile) {
  b = await launch({ profile });
  await b.send('Browser.setDownloadBehavior', {
    behavior: 'allow',
    downloadPath: downloads,
    eventsEnabled: true,
  });
}

// ===========================================================================================
async function main() {
  await startBrowser();
  const extId = await b.loadExtension(dist);
  await sleep(1500);
  await b.send('Browser.grantPermissions', {
    origin: `chrome-extension://${extId}`,
    permissions: ['clipboardReadWrite', 'clipboardSanitizedWrite'],
  });
  const { sid: op } = await openOptions(extId, 'data');

  // --- 1. Full backup restore into a fresh profile ----------------------------------------
  await importFile(op, seedPath);
  const previewShown = await b.waitEval(
    op,
    `document.body.innerText.includes(${JSON.stringify(L('actionImport'))})`,
  );
  await waitClick(op, L('actionImport'));
  await b.waitEval(op, `!!document.querySelector('.toast')`, 6000);
  await sleep(500);
  let s = await state(op);
  const seededIds = SEED.prompts.map((p) => p.id).sort();
  check(
    'backup restore: every prompt, category and extras record arrives',
    previewShown === true &&
      JSON.stringify(s.prompts.map((p) => p.id).sort()) === JSON.stringify(seededIds) &&
      s.categories.some((c) => c.id === 'cat-ops') &&
      s.extras?.blocks?.some((x) => x.key === 'sign') &&
      s.extras?.workflows?.[0]?.steps?.length === 3 &&
      s.extras?.workspaces?.[0]?.id === 'ws-client',
    `${s.prompts.length} prompts`,
  );
  check(
    'backup restore: a device-only prompt stays out of sync',
    byTitle(s, 'Private note')?.localOnly === true &&
      !s.syncedPromptIds.includes('p-mine') &&
      !s.syncText.includes('device only text'),
  );
  check(
    'backup restore: Bangla, code and fields survive byte for byte',
    byTitle(s, 'বাংলা ইমেইল')?.body === 'প্রিয় {{নাম}},\nধন্যবাদ।' &&
      byTitle(s, 'Code review')?.body === SEED.prompts[3].body &&
      byTitle(s, 'Polite reply')?.shortcut === 'reply' &&
      byTitle(s, 'Outline')?.workspace === 'ws-client',
  );

  // --- 2. Backup failure paths leave the library untouched --------------------------------
  const before = JSON.stringify((await state(op)).prompts);
  const bad = {
    corrupt: ['{"schemaVersion": 1, "prompts": [', L('importInvalidJson')],
    future: [JSON.stringify({ ...SEED, schemaVersion: 99 }), 'newer than supported'],
    shape: [JSON.stringify({ ...SEED, prompts: [{ id: 1 }] }), 'must be'],
  };
  for (const [name, [content, expected]] of Object.entries(bad)) {
    const p = join(work, `bad-${name}.json`);
    writeFileSync(p, content);
    await importFile(op, p);
    const shown = await waitToast(op, expected, 4000);
    const after = JSON.stringify((await state(op)).prompts);
    check(
      `backup failure (${name}): clear error, library unchanged`,
      shown === true && after === before,
      String(await toastText(op)).slice(0, 90),
    );
  }

  // --- 3. Encrypted backup: export, wrong passphrase, right passphrase --------------------
  clearDownloads();
  await go(op, 'data');
  await waitClick(op, L('actionExportEncrypted'));
  await b.waitEval(op, `!!document.querySelector('dialog[open] input[type=password]')`);
  const PASS = 'correct horse battery staple 42';
  await b.evaluate(
    op,
    `(() => { const [a, c] = document.querySelectorAll('dialog[open] input[type=password]'); for (const i of [a, c]) { i.value = ${JSON.stringify(PASS)}; i.dispatchEvent(new Event('input', { bubbles: true })); } return true; })()`,
  );
  await b.evaluate(op, `document.querySelector('dialog[open] button[type=submit]').click(), true`);
  const encFile = await latestDownload('.encrypted.json', 15000);
  const encText = encFile ? readFileSync(encFile, 'utf8') : '';
  check(
    'encrypted export: file holds no readable prompt text',
    !!encFile &&
      !encText.includes('Polite reply') &&
      !encText.includes('বাংলা') &&
      JSON.parse(encText || '{}').cipher?.name === 'AES-GCM',
  );
  clearDownloads();
  await waitClick(op, L('actionExport'));
  const plainFile = await latestDownload('.json', 6000);
  const plain = plainFile ? JSON.parse(readFileSync(plainFile, 'utf8')) : null;
  check(
    'plain export: prompts, categories, settings and extras are all in the file',
    !!plain &&
      plain.prompts.length === SEED.prompts.length &&
      plain.categories.length >= 3 &&
      plain.extras?.workflows?.length === 1 &&
      plain.extras?.blocks?.length === 1,
  );

  // Restore the encrypted file into a second, empty profile.
  const second = await launch();
  const extId2 = await second.loadExtension(dist);
  await sleep(1500);
  const save = b;
  b = second;
  const { sid: op2 } = await openOptions(extId2, 'data');
  const encCopy = join(work, 'enc.encrypted.json');
  writeFileSync(encCopy, encText);
  await b.setFile(op2, 'input[type=file]', encCopy);
  await b.waitEval(op2, `!!document.querySelector('dialog[open] input[type=password]')`);
  await b.evaluate(
    op2,
    `(() => { const i = document.querySelector('dialog[open] input[type=password]'); i.value = 'wrong passphrase'; i.dispatchEvent(new Event('input', { bubbles: true })); document.querySelector('dialog[open] button[type=submit]').click(); return true; })()`,
  );
  const wrongShown = await b.waitEval(
    op2,
    `document.querySelector('dialog[open]')?.textContent.includes(${JSON.stringify(L('importWrongPassphrase'))}) === true`,
  );
  const emptyAfterWrong = (await state(op2)).prompts.length === 0;
  await b.evaluate(
    op2,
    `(() => { const i = document.querySelector('dialog[open] input[type=password]'); i.value = ${JSON.stringify(PASS)}; i.dispatchEvent(new Event('input', { bubbles: true })); document.querySelector('dialog[open] button[type=submit]').click(); return true; })()`,
  );
  await sleep(800);
  await waitClick(op2, L('actionImport'));
  await sleep(1200);
  const restored = await state(op2);
  const norm = (ps) =>
    JSON.stringify(
      ps
        .map(({ id, title, body, category, tags, pinned, shortcut, workspace, localOnly }) => ({
          id,
          title,
          body,
          category,
          tags,
          pinned: !!pinned,
          shortcut,
          workspace,
          localOnly: !!localOnly,
        }))
        .sort((x, y) => x.id.localeCompare(y.id)),
    );
  check(
    'encrypted restore: wrong passphrase is refused and nothing is written',
    wrongShown === true && emptyAfterWrong,
  );
  check(
    'encrypted restore: semantic equality with the original (prompts, categories, extras)',
    norm(restored.prompts) === norm((await save.evaluate(op, READ_STATE)).prompts) &&
      restored.categories.length === (await save.evaluate(op, READ_STATE)).categories.length &&
      restored.extras?.blocks?.[0]?.body === 'Best,\nRahim' &&
      restored.extras?.workflows?.[0]?.steps?.length === 3,
  );
  check(
    'encrypted restore: device-only prompt restored as device-only',
    byTitle(restored, 'Private note')?.localOnly === true &&
      !restored.syncText.includes('device only text'),
  );
  await second.close();
  b = save;

  // --- 4. Quick Capture --------------------------------------------------------------------
  const page = await b.open(`${origin}/capture`);
  await b.waitEval(page.sid, `!!document.getElementById('src')`);
  await b.evaluate(
    page.sid,
    `(() => { const r = document.createRange(); r.selectNodeContents(document.getElementById('src')); const s = getSelection(); s.removeAllRanges(); s.addRange(r); return s.toString().length > 0; })()`,
  );
  await b.send('Target.activateTarget', { targetId: page.targetId });
  const sw = await b.waitTarget((t) => t.type === 'service_worker' && t.url.includes(extId));
  const swSid = await b.attach(sw.targetId);
  const popupOpened = await b
    .evaluate(swSid, `chrome.action.openPopup().then(() => true, (e) => String(e))`)
    .catch((e) => String(e));
  const popupT = await b.waitTarget((t) => t.url.includes('src/popup/index.html'), 5000);
  let cap = null;
  if (popupT) {
    const ps = await b.attach(popupT.targetId);
    await b.waitEval(ps, `!!document.querySelector('.popup-footer')`);
    await click(ps, L('actionCaptureSelection'));
    const capT = await b.waitTarget((t) => t.url.includes('src/capture/index.html'), 6000);
    if (capT) cap = await b.attach(capT.targetId);
  }
  check(
    'quick capture: the popup capture button opens the capture window',
    !!cap,
    `openPopup: ${popupOpened}`,
  );
  if (cap) {
    await b.waitEval(cap, `!!document.querySelector('textarea.body-input')`);
    const fields = await b.evaluate(
      cap,
      `({ body: document.querySelector('textarea.body-input').value, title: document.querySelector('input.input').value })`,
    );
    const selectedOnPage = await b.evaluate(page.sid, `getSelection().toString()`);
    check(
      'quick capture: selected text (English + Bangla, line breaks) arrives unchanged',
      fields.body === selectedOnPage &&
        fields.body.includes('বাংলায় সংক্ষেপে') &&
        fields.body.split('\n').length === 3,
      JSON.stringify(fields.body.slice(0, 40)),
    );
    check(
      'quick capture: title suggested from the first line',
      fields.title === 'Summarize the meeting notes below',
    );
    const pending = (await state(op)).capture;
    check(
      'quick capture: pending text kept on this device until saved',
      pending?.text === fields.body && !(await state(op)).syncText.includes('meeting notes'),
    );

    // Assign category, tags, workspace, device-only; keep the source page.
    await setSelect(
      cap,
      `[...document.querySelectorAll('select')].find(s => [...s.options].some(o => o.value === 'cat-ops'))`,
      'cat-ops',
    );
    await setInput(
      cap,
      `[...document.querySelectorAll('input')].find(i => i.placeholder === ${JSON.stringify(L('editorTagsPlaceholder'))})`,
      'meeting, বাংলা',
    );
    await setSelect(
      cap,
      `[...document.querySelectorAll('select')].find(s => [...s.options].some(o => o.value === 'ws-client'))`,
      'ws-client',
    );
    await toggleByLabel(cap, L('editorLocalOnly'), true);
    const kept = await toggleByLabel(cap, L('captureKeepSource'), true);
    await click(cap, L('editorCreate'));
    const saved = await b.waitEval(
      cap,
      `document.body.innerText.includes(${JSON.stringify(L('captureSaved'))})`,
    );
    s = await state(op);
    const captured = s.prompts.find((p) => p.body === fields.body);
    check(
      'quick capture: save stores category, tags, workspace and device-only exactly',
      saved === true &&
        !!captured &&
        captured.category === 'cat-ops' &&
        JSON.stringify(captured.tags) === JSON.stringify(['meeting', 'বাংলা']) &&
        captured.workspace === 'ws-client' &&
        captured.localOnly === true &&
        !s.syncedPromptIds.includes(captured?.id),
      captured
        ? JSON.stringify({
            c: captured.category,
            t: captured.tags,
            w: captured.workspace,
            l: captured.localOnly,
          })
        : 'not saved',
    );
    check(
      'quick capture: source page kept without query or fragment, pending capture cleared',
      kept === true && captured?.sourceUrl === `${origin}/capture` && s.capture === null,
      captured?.sourceUrl,
    );

    // Undo right after saving removes it again.
    const undone = await click(cap, L('actionUndo'));
    await sleep(800);
    s = await state(op);
    check(
      'quick capture: Undo after save removes the new prompt',
      undone === true && !s.prompts.some((p) => p.id === captured?.id),
    );
  }

  // Duplicate detection: capturing text that is already a prompt offers the choices.
  await b.evaluate(
    op,
    `chrome.storage.local.set({ 'pv:capture': { text: ${JSON.stringify(SEED.prompts[5].body)}, at: Date.now() } }).then(() => true)`,
  );
  const dup = await b.open(`chrome-extension://${extId}/src/capture/index.html`);
  const dupShown = await b.waitEval(
    dup.sid,
    `!!document.querySelector('.dup-box:not(.hidden)') && document.querySelector('.dup-box').textContent.includes(${JSON.stringify(L('dupKeepBoth'))})`,
    6000,
  );
  check(
    'quick capture: duplicate text is detected with keep-both, variation and open choices',
    dupShown === true,
    String(
      await b.evaluate(dup.sid, `document.querySelector('.dup-box')?.textContent ?? 'none'`),
    ).slice(0, 120),
  );
  // Cancel leaves the library as it was and drops the pending capture.
  const countBefore = (await state(op)).prompts.length;
  await click(dup.sid, L('actionCancel'));
  await sleep(700);
  s = await state(op);
  check(
    'quick capture: Cancel saves nothing and clears the pending text',
    s.prompts.length === countBefore && s.capture === null,
  );

  // Long text is kept up to the limit and saved whole.
  const long = 'A'.repeat(99_000) + '\nend';
  await b.evaluate(
    op,
    `chrome.storage.local.set({ 'pv:capture': { text: ${JSON.stringify(long)}, at: Date.now() } }).then(() => true)`,
  );
  const lc = await b.open(`chrome-extension://${extId}/src/capture/index.html`);
  await b.waitEval(lc.sid, `document.querySelector('textarea.body-input')?.value.length > 0`);
  await setInput(lc.sid, `document.querySelector('input.input')`, 'Long capture');
  await click(lc.sid, L('editorCreate'));
  await b.waitEval(
    lc.sid,
    `document.body.innerText.includes(${JSON.stringify(L('captureSaved'))})`,
    8000,
  );
  s = await state(op);
  check(
    'quick capture: a 99,000-character selection saves whole',
    byTitle(s, 'Long capture')?.body === long,
    String(byTitle(s, 'Long capture')?.body.length),
  );

  // Restricted page (no content script): the window opens empty with an explanation.
  await b.evaluate(
    op,
    `chrome.storage.local.set({ 'pv:capture': { text: '', url: 'chrome://settings/', at: Date.now() } }).then(() => true)`,
  );
  const rc = await b.open(`chrome-extension://${extId}/src/capture/index.html`);
  const notice = await b.waitEval(
    rc.sid,
    `document.body.innerText.includes(${JSON.stringify(L('captureNoSelection'))})`,
  );
  check(
    'quick capture: a page without selection access opens an empty capture with a notice',
    notice === true,
  );
  await click(rc.sid, L('actionCancel'));

  // --- 5. Bulk actions ---------------------------------------------------------------------
  await go(op, 'library');
  await b.evaluate(op, `location.reload(), true`);
  await b.waitEval(op, `!!document.querySelector('.list-pane')`, 8000);
  await waitClick(op, L('bulkSelect'));
  await b.waitEval(op, `!!document.querySelector('.bulk-bar')`);
  for (const title of ['Summary', 'Draft', 'Code review']) await rowCheckbox(op, title, true);
  const counted = await b.evaluate(op, `document.querySelector('.bulk-count')?.textContent`);
  check('bulk: multi-selection is counted', counted === LP('bulkCount', 3), counted);
  await click(op, L('actionPin'), `document.querySelector('.bulk-bar')`);
  await sleep(700);
  s = await state(op);
  check(
    'bulk pin: only the selected prompts change; already pinned ones are reported as skipped',
    byTitle(s, 'Summary').pinned &&
      byTitle(s, 'Draft').pinned &&
      byTitle(s, 'Code review').pinned &&
      !byTitle(s, 'Outline').pinned &&
      (await waitToast(op, L('bulkResultPartial', 2, 1))) === true,
    await toastText(op),
  );

  // Concurrent change from another page, then Undo: the edited prompt is left alone.
  await b.evaluate(op, `location.reload(), true`); // also proves Undo survives a reload
  await b.waitEval(op, `!!document.querySelector('.list-pane')`, 8000);
  const other = await b.open(
    `chrome-extension://${extId}/src/options/index.html#library?id=p-draft`,
  );
  await b.waitEval(
    other.sid,
    `document.querySelector('textarea.body-input')?.value === ${JSON.stringify(SEED.prompts[5].body)}`,
    8000,
  );
  await setInput(
    other.sid,
    `document.querySelector('textarea.body-input')`,
    'Draft, edited in another tab after the bulk pin.',
  );
  await click(other.sid, L('editorSave'));
  await sleep(900);
  await b.send('Target.activateTarget', {
    targetId: (await b.targets()).find(
      (t) => t.url.includes('options/index.html#library') && t.type === 'page',
    )?.targetId,
  });
  await b.send('Page.bringToFront', {}, op);
  await clearToasts(op);
  await b.evaluate(op, `document.activeElement?.blur(), true`);
  await b.key(op, 'z', 'KeyZ', 90, 2);
  await sleep(1200);
  s = await state(op);
  check(
    'undo after reload: the bulk pin is undone where nothing changed since',
    !byTitle(s, 'Summary').pinned,
    `Summary pinned=${byTitle(s, 'Summary').pinned}`,
  );
  check(
    'undo never overwrites a later edit: "Draft" keeps its new text and pin, and the toast says so',
    byTitle(s, 'Draft').body === 'Draft, edited in another tab after the bulk pin.' &&
      byTitle(s, 'Draft').pinned === true &&
      (await waitToast(op, en.undoPartial_one.message.split('{1}')[1].trim())) === true,
    await toastText(op),
  );

  // Category, tag and workspace moves, then select-all, export, delete and restore.
  await waitClick(op, L('bulkSelect'));
  for (const title of ['Summary', 'Outline']) await rowCheckbox(op, title, true);
  await setSelect(
    op,
    `[...document.querySelectorAll('select')].find(x => x.getAttribute('aria-label') === ${JSON.stringify(L('bulkMoveCategory'))})`,
    'cat-work',
  );
  await sleep(700);
  s = await state(op);
  check(
    'bulk: move to category',
    byTitle(s, 'Summary').category === 'cat-work' && byTitle(s, 'Outline').category === 'cat-work',
  );
  for (const title of ['Summary', 'Outline']) await rowCheckbox(op, title, true);
  await setInput(op, `document.querySelector('.bulk-bar input.tiny-input')`, 'q4');
  await click(op, L('bulkAddTag'), `document.querySelector('.bulk-bar')`);
  await sleep(700);
  s = await state(op);
  check(
    'bulk: add a tag',
    byTitle(s, 'Summary').tags.includes('q4') && byTitle(s, 'Outline').tags.includes('q4'),
  );
  // Tags are shown as "#tag", so people type the "#" too: both buttons must read it the same way.
  await rowCheckbox(op, 'Summary', true);
  await setInput(op, `document.querySelector('.bulk-bar input.tiny-input')`, '#urgent');
  await click(op, L('bulkAddTag'), `document.querySelector('.bulk-bar')`);
  await sleep(700);
  s = await state(op);
  check(
    'bulk: add a tag typed as "#urgent" stores "urgent"',
    byTitle(s, 'Summary').tags.includes('urgent') &&
      !byTitle(s, 'Summary').tags.some((tg) => tg.startsWith('#')),
    JSON.stringify(byTitle(s, 'Summary').tags),
  );
  await rowCheckbox(op, 'Summary', true);
  await setInput(op, `document.querySelector('.bulk-bar input.tiny-input')`, '#urgent');
  await click(op, L('bulkRemoveTag'), `document.querySelector('.bulk-bar')`);
  await sleep(700);
  s = await state(op);
  check(
    'bulk: remove the tag typed as "#urgent" again',
    !byTitle(s, 'Summary').tags.some((tg) => tg.replace(/^#+/, '') === 'urgent'),
    JSON.stringify(byTitle(s, 'Summary').tags),
  );
  for (const title of ['Summary', 'Outline']) await rowCheckbox(op, title, true);
  await setInput(op, `document.querySelector('.bulk-bar input.tiny-input')`, 'q4');
  await click(op, L('bulkRemoveTag'), `document.querySelector('.bulk-bar')`);
  await sleep(700);
  s = await state(op);
  check(
    'bulk: remove a tag from every selected prompt, keeping the others',
    !byTitle(s, 'Summary').tags.includes('q4') &&
      !byTitle(s, 'Outline').tags.includes('q4') &&
      byTitle(s, 'Summary').tags.includes('ai'),
    JSON.stringify([byTitle(s, 'Summary').tags, byTitle(s, 'Outline').tags]),
  );
  for (const title of ['Draft', 'Code review']) await rowCheckbox(op, title, true);
  await clearToasts(op);
  await click(op, L('actionUnpin'), `document.querySelector('.bulk-bar')`);
  await sleep(700);
  s = await state(op);
  check(
    'bulk: unpin',
    !byTitle(s, 'Draft').pinned && !byTitle(s, 'Code review').pinned,
    `${byTitle(s, 'Draft').pinned} ${byTitle(s, 'Code review').pinned} ${await toastText(op)}`,
  );
  // Pin them again: later steps expect them at the top of a list that grows to 2,000 rows.
  for (const title of ['Draft', 'Code review']) await rowCheckbox(op, title, true);
  await click(op, L('actionPin'), `document.querySelector('.bulk-bar')`);
  await sleep(700);
  await rowCheckbox(op, 'Summary', true);
  await click(op, L('bulkDeviceOnly'), `document.querySelector('.bulk-bar')`);
  await sleep(900);
  s = await state(op);
  // In the storage-full fallback the library lives on this device and the last copy in Chrome
  // Sync is left as it was until the library fits again, so the raw sync text is checked only
  // while the library is syncing.
  const inFallback = await b.evaluate(
    op,
    `chrome.storage.local.get('pv:fallback').then((x) => x['pv:fallback'] === true)`,
  );
  check(
    'bulk: keep on this device takes the prompt out of the synced library',
    byTitle(s, 'Summary').localOnly === true &&
      !s.syncedPromptIds.includes('p-summary') &&
      (inFallback || !s.syncText.includes('Summarize:')),
    `fallback=${inFallback} ${JSON.stringify(s.syncedPromptIds)}`,
  );
  await rowCheckbox(op, 'Summary', true);
  await click(op, L('bulkSyncAgain'), `document.querySelector('.bulk-bar')`);
  const syncAsked = await b.waitEval(op, `!!document.querySelector('dialog[open]')`);
  await b.evaluate(
    op,
    `(() => { const d = document.querySelector('dialog[open]'); [...d.querySelectorAll('button')].find(b => b.classList.contains('danger') || b.classList.contains('primary')).click(); return true; })()`,
  );
  await sleep(900);
  s = await state(op);
  check(
    'bulk: sync again asks first, then puts the prompt back in sync storage',
    syncAsked === true &&
      !byTitle(s, 'Summary').localOnly &&
      s.syncedPromptIds.includes('p-summary'),
    JSON.stringify(s.syncedPromptIds),
  );
  for (const title of ['Summary']) await rowCheckbox(op, title, true);
  await setSelect(
    op,
    `[...document.querySelectorAll('select')].find(x => x.getAttribute('aria-label') === ${JSON.stringify(L('bulkMoveWorkspace'))})`,
    'ws-client',
  );
  await sleep(700);
  s = await state(op);
  check('bulk: move to workspace', byTitle(s, 'Summary').workspace === 'ws-client');

  await rowCheckbox(op, 'Summary', true);
  await rowCheckbox(op, 'Code review', true);
  clearDownloads();
  await click(op, L('bulkExport'), `document.querySelector('.bulk-bar')`);
  await b.waitEval(op, `!!document.querySelector('dialog[open]')`);
  const exportChoice = await b.evaluate(
    op,
    `[...document.querySelectorAll('dialog[open] button')].map(b => b.textContent.trim()).join(' | ')`,
  );
  await b.evaluate(
    op,
    `(() => { const btn = [...document.querySelectorAll('dialog[open] button')].find(b => /JSON|backup/i.test(b.textContent)); btn?.click(); return !!btn; })()`,
  );
  const selFile = await latestDownload('.json', 6000);
  const sel = selFile ? JSON.parse(readFileSync(selFile, 'utf8')) : null;
  check(
    'bulk export: the file holds exactly the selected prompts',
    !!sel &&
      JSON.stringify((sel.prompts ?? []).map((p) => p.title).sort()) ===
        JSON.stringify(['Code review', 'Summary']),
    sel ? (sel.prompts ?? []).map((p) => p.title).join(',') : `choices: ${exportChoice}`,
  );
  await b.evaluate(op, `document.querySelector('dialog[open]')?.close(), true`);

  const visibleCount = await b.evaluate(op, `document.querySelectorAll('input.bulk-check').length`);
  await click(op, L('bulkSelectAll', visibleCount), `document.querySelector('.bulk-bar')`);
  const allChecked = await b.evaluate(
    op,
    `[...document.querySelectorAll('input.bulk-check')].every(b => b.checked)`,
  );
  check('bulk: select all selects every visible prompt', allChecked === true, String(visibleCount));
  await click(op, L('bulkSelectNone'), `document.querySelector('.bulk-bar')`);
  for (const title of ['Summary', 'Draft']) await rowCheckbox(op, title, true);
  await click(op, L('actionDelete'), `document.querySelector('.bulk-bar')`);
  const confirmShown = await b.waitEval(op, `!!document.querySelector('dialog[open]')`);
  await b.evaluate(
    op,
    `(() => { const d = document.querySelector('dialog[open]'); const btn = [...d.querySelectorAll('button')].find(b => b.classList.contains('danger') || b.classList.contains('primary')); btn.click(); return true; })()`,
  );
  await sleep(800);
  s = await state(op);
  check(
    'bulk delete: asks first, then moves the prompts to the Trash (not deleted)',
    confirmShown === true &&
      typeof byTitle(s, 'Summary').deletedAt === 'number' &&
      typeof byTitle(s, 'Draft').deletedAt === 'number',
    `dialog=${confirmShown} ${byTitle(s, 'Summary').deletedAt} ${byTitle(s, 'Draft').deletedAt} ${await toastText(op)}`,
  );
  await b.evaluate(op, `document.activeElement?.blur(), true`);
  await b.key(op, 'z', 'KeyZ', 90, 2);
  await sleep(900);
  s = await state(op);
  check(
    'bulk delete: Undo brings both back',
    byTitle(s, 'Summary').deletedAt === undefined && byTitle(s, 'Draft').deletedAt === undefined,
  );
  const otherIds = s.prompts
    .map((p) => p.id)
    .sort()
    .join();
  check(
    'bulk: no prompt was lost or duplicated across all bulk steps',
    new Set(s.prompts.map((p) => p.id)).size === s.prompts.length && otherIds.includes('p-reply'),
  );

  // Restore from the Trash page with the bulk bar.
  await rowCheckbox(op, 'Code review', true);
  await click(op, L('actionDelete'), `document.querySelector('.bulk-bar')`);
  await b.waitEval(op, `!!document.querySelector('dialog[open]')`);
  await b.evaluate(
    op,
    `(() => { const d = document.querySelector('dialog[open]'); [...d.querySelectorAll('button')].find(b => b.classList.contains('danger') || b.classList.contains('primary')).click(); return true; })()`,
  );
  await sleep(800);
  await go(op, 'trash');
  if (!(await b.evaluate(op, `!!document.querySelector('.bulk-bar')`)))
    await waitClick(op, L('bulkSelect'));
  await b.waitEval(op, `!!document.querySelector('input.bulk-check')`);
  await rowCheckbox(op, 'Code review', true);
  await click(op, L('actionRestore'), `document.querySelector('.bulk-bar')`);
  await sleep(800);
  s = await state(op);
  check(
    'bulk: restore from the Trash page',
    byTitle(s, 'Code review').deletedAt === undefined,
    String(byTitle(s, 'Code review').deletedAt),
  );
  await go(op, 'library');
  await sleep(1000); // let the refresh after the Restore write finish before the next step
  if (!(await b.evaluate(op, `!!document.querySelector('.bulk-bar')`)))
    await waitClick(op, L('bulkSelect'));
  await b.waitEval(op, `!!document.querySelector('input.bulk-check')`);

  // Undo when the library write fails (PV-077): the first library write after the patch is made
  // to fail inside the real page, as a full or unavailable storage would. Undo must keep its
  // entry and offer Try again, and Try again must finish the job.
  if (!(await b.evaluate(op, `!!document.querySelector('.bulk-bar')`)))
    await waitClick(op, L('bulkSelect'));
  await rowCheckbox(op, 'Outline', true);
  await click(op, L('actionDelete'), `document.querySelector('.bulk-bar')`);
  await b.waitEval(op, `!!document.querySelector('dialog[open]')`);
  await b.evaluate(
    op,
    `(() => { const d = document.querySelector('dialog[open]'); [...d.querySelectorAll('button')].find(b => b.classList.contains('danger') || b.classList.contains('primary')).click(); return true; })()`,
  );
  await sleep(800);
  await clearToasts(op);
  const patched = await b.evaluate(
    op,
    `(() => { let fail = 1; for (const area of [chrome.storage.sync, chrome.storage.local]) { const set = area.set.bind(area); area.set = (items, ...rest) => { if (fail > 0 && items && typeof items === 'object' && 'pv:meta' in items) { fail--; return Promise.reject(new Error('Simulated storage failure')); } return set(items, ...rest); }; } return chrome.storage.sync.set !== undefined; })()`,
  );
  await b.evaluate(op, `document.activeElement?.blur(), true`);
  await b.key(op, 'z', 'KeyZ', 90, 2);
  const retryShown = await waitToast(op, L('actionTryAgain'), 5000);
  // Read the library the way the extension does (the service worker's search, which validates
  // the write seal). The raw chunks may already hold the half-written copy, which every reader
  // rejects because the metadata write failed.
  const outlineActive = () =>
    b.evaluate(
      op,
      `chrome.runtime.sendMessage({ type: 'SEARCH', query: 'Outline', limit: 50, host: 'x' }).then(r => (r.results ?? r.prompts ?? []).some(x => (x.prompt ?? x).title === 'Outline'))`,
    );
  const activeAfterFailure = await outlineActive();
  check(
    'undo: when the write fails, the prompt stays in the Trash and the toast offers Try again',
    patched === true && retryShown === true && activeAfterFailure === false,
    `${await toastText(op)} active=${activeAfterFailure}`,
  );
  await click(op, L('actionTryAgain'), `document.querySelector('.toast')`);
  await sleep(1000);
  s = await state(op);
  check(
    'undo: Try again finishes the Undo (the prompt is back, nothing duplicated)',
    (await outlineActive()) === true &&
      byTitle(s, 'Outline').deletedAt === undefined &&
      new Set(s.prompts.map((p) => p.id)).size === s.prompts.length,
    `deletedAt=${byTitle(s, 'Outline').deletedAt} ${await toastText(op)}`,
  );

  // --- 6. CSV import ------------------------------------------------------------------------
  const csv = [
    'Title,Text,Category,Tags,Shortcut,Workspace',
    '"Welcome mail","Hello {{name}},\nwelcome aboard!",Onboarding,"hr, mail",welcome,Client',
    '"বাংলা নোট","আজকের কাজ: ""রিপোর্ট"" জমা দিন",Ops,বাংলা,,',
    '"Formula","=1+2 should stay text",,,,',
    '"Polite reply","Hi {{name}},\n\n{{block:sign}}",Work,mail,reply,',
  ].join('\r\n');
  const csvPath = join(work, 'prompts.csv');
  writeFileSync(csvPath, `﻿${csv}`);
  const beforeCsv = (await state(op)).prompts.length;
  await importFile(op, csvPath);
  const mapping = await b.waitEval(
    op,
    `document.body.innerText.includes(${JSON.stringify(L('csvMapHelp'))})`,
  );
  // Cancel first: nothing may change.
  await click(op, L('actionCancel'));
  await sleep(400);
  check(
    'csv: preview with column mapping, Cancel changes nothing',
    mapping === true && (await state(op)).prompts.length === beforeCsv,
  );
  await importFile(op, csvPath);
  await b.waitEval(op, `document.body.innerText.includes(${JSON.stringify(L('csvMapHelp'))})`);
  await waitClick(op, L('actionImport'));
  await sleep(1200);
  s = await state(op);
  const welcome = byTitle(s, 'Welcome mail');
  check(
    'csv: rows import with multi-line text, quotes, Bangla, tags and shortcut',
    welcome?.body === 'Hello {{name}},\nwelcome aboard!' &&
      JSON.stringify(welcome?.tags) === JSON.stringify(['hr', 'mail']) &&
      welcome?.shortcut === 'welcome' &&
      byTitle(s, 'বাংলা নোট')?.body === 'আজকের কাজ: "রিপোর্ট" জমা দিন',
    welcome ? JSON.stringify(welcome.body) : 'missing',
  );
  check(
    'csv: missing categories are created by name and the existing workspace is matched',
    s.categories.some((c) => c.name === 'Onboarding') && welcome?.workspace === 'ws-client',
  );
  check(
    'csv: a duplicate of an existing prompt is skipped by default',
    s.prompts.filter((p) => p.title === 'Polite reply').length === 1 &&
      s.prompts.length === beforeCsv + 3,
    `${s.prompts.length - beforeCsv} added`,
  );
  check(
    'csv: a formula-looking cell is imported as plain text',
    byTitle(s, 'Formula')?.body === '=1+2 should stay text',
  );

  // Invalid and empty CSV files.
  const emptyCsv = join(work, 'empty.csv');
  writeFileSync(emptyCsv, 'Title,Text\r\n');
  await importFile(op, emptyCsv);
  check(
    'csv: a file with no rows is refused with a message',
    (await waitToast(op, L('csvEmpty'))) === true,
  );
  const binCsv = join(work, 'binary.csv');
  writeFileSync(binCsv, Buffer.from([0, 1, 2, 255, 254, 0, 10, 13]));
  const beforeBin = JSON.stringify((await state(op)).prompts);
  await importFile(op, binCsv);
  await sleep(600);
  const binImport = await click(op, L('actionImport'));
  await sleep(600);
  check(
    'csv: a binary file imports nothing',
    JSON.stringify((await state(op)).prompts) === beforeBin,
    `import button: ${binImport}`,
  );
  await click(op, L('actionCancel'));

  // Large CSV: 2,000 rows.
  const big = [
    'Title,Text',
    ...Array.from({ length: 2000 }, (_v, i) => `Row ${i},"Body ${i} with ${'x'.repeat(40)}"`),
  ].join('\n');
  const bigPath = join(work, 'big.csv');
  writeFileSync(bigPath, big);
  await importFile(op, bigPath);
  await b.waitEval(
    op,
    `document.body.innerText.includes(${JSON.stringify(L('csvMapHelp'))})`,
    8000,
  );
  const t0 = Date.now();
  await waitClick(op, L('actionImport'));
  await b.waitEval(
    op,
    `[...document.querySelectorAll('.toast')].some(t => t.textContent.includes('2000') || t.textContent.includes('2,000'))`,
    20000,
  );
  const bigMs = Date.now() - t0;
  s = await state(op);
  check(
    'csv: 2,000 rows import completely',
    s.prompts.filter((p) => /^Row \d+$/.test(p.title)).length === 2000,
    `${bigMs} ms`,
  );

  // CSV export then re-import: everything is a duplicate, nothing is added.
  clearDownloads();
  await go(op, 'data');
  await waitClick(op, L('actionExportFormats'));
  await b.waitEval(op, `!!document.querySelector('dialog[open]')`);
  await b.evaluate(
    op,
    `(() => { const btn = [...document.querySelectorAll('dialog[open] button')].find(b => /CSV/.test(b.textContent)); btn?.click(); return !!btn; })()`,
  );
  const csvOut = await latestDownload('.csv', 8000);
  const csvOutText = csvOut ? readFileSync(csvOut, 'utf8') : '';
  check(
    'csv export: formula cells are neutralized with an apostrophe',
    csvOutText.includes("'=1+2 should stay text"),
  );
  const csvHeader = csvOutText.replace(/^\uFEFF/, '').split('\r\n')[0];
  check(
    'csv export: the header row has readable column titles and on/off cells say Yes or No',
    csvHeader ===
      '"Title","Prompt","Category","Tags","Shortcut","Pinned","Workspace","Device only"' &&
      /^"Formula",.*,"(Yes|No)",.*,"(Yes|No)"\r?$/m.test(csvOutText),
    csvHeader,
  );
  const countBeforeRt = (await state(op)).prompts.length;
  if (csvOut) {
    await importFile(op, csvOut);
    await b.waitEval(
      op,
      `document.body.innerText.includes(${JSON.stringify(L('csvMapHelp'))})`,
      8000,
    );
    await waitClick(op, L('actionImport'));
    await sleep(2500);
  }
  s = await state(op);
  check(
    'csv round trip: re-importing the export adds nothing and changes no text',
    s.prompts.length === countBeforeRt &&
      byTitle(s, 'Formula')?.body === '=1+2 should stay text' &&
      byTitle(s, 'বাংলা নোট')?.body === 'আজকের কাজ: "রিপোর্ট" জমা দিন',
    `${s.prompts.length - countBeforeRt} added`,
  );

  // Markdown export: a titled document with labelled details under each prompt.
  clearDownloads();
  await waitClick(op, L('actionExportFormats'));
  await b.waitEval(op, `!!document.querySelector('dialog[open]')`);
  await b.evaluate(
    op,
    `(() => { const btn = [...document.querySelectorAll('dialog[open] button')].find(b => b.querySelector('.choice-label')?.textContent === ${JSON.stringify(L('formatMarkdown'))}); btn?.click(); return !!btn; })()`,
  );
  const mdOut = await latestDownload('.md', 8000);
  const mdText = mdOut ? readFileSync(mdOut, 'utf8') : '';
  const summaryLine = new RegExp(
    `^# Prompt Vault\\n\\n${L('exportFileSummary', '.+', '.+')}\\n\\n## `,
  );
  check(
    'markdown export: a title, a summary line, then each prompt with labelled details',
    summaryLine.test(mdText) && /\n## Formula\n\n- \*\*Category:\*\* [^\n]+\n/.test(mdText),
    mdText.split('\n').slice(0, 3).join(' / '),
  );

  // --- 7. Prompt packs ---------------------------------------------------------------------
  const pack = {
    format: 'prompt-vault-pack',
    version: 1,
    name: 'Team pack',
    prompts: [
      {
        id: 'k1',
        title: 'Pack: greeting',
        body: 'Hello {{block:pack-sign}} and {{profile.team}}',
        tags: ['pack'],
      },
      { id: 'k2', title: 'Pack: needs missing', body: 'Uses {{block:not-in-pack}}', tags: [] },
      { id: 'k3', title: 'Pack: unselected', body: 'skip me', tags: [] },
    ],
    blocks: [{ key: 'pack-sign', title: 'Pack signature', body: 'The team' }],
    variables: ['team'],
  };
  const packPath = join(work, 'team.pack.json');
  writeFileSync(packPath, JSON.stringify(pack));
  await importFile(op, packPath);
  const packPreview = await b.waitEval(
    op,
    `document.body.innerText.includes('Pack: greeting')`,
    5000,
  );
  const packText = await b.evaluate(
    op,
    `document.getElementById('pv-import-preview')?.innerText ?? ''`,
  );
  if (packPreview === true) {
    await b.evaluate(
      op,
      `(() => { const box = [...document.querySelectorAll('.pack-item input[type=checkbox], label input[type=checkbox]')].find(i => i.closest('label, li')?.textContent.includes('Pack: unselected')); if (box && box.checked) box.click(); return !!box; })()`,
    );
    const beforePack = (await state(op)).prompts.length;
    await waitClick(op, L('actionImport'));
    await sleep(1200);
    s = await state(op);
    check(
      'pack: only the chosen prompts import, with their block',
      !!byTitle(s, 'Pack: greeting') &&
        !!byTitle(s, 'Pack: needs missing') &&
        !byTitle(s, 'Pack: unselected') &&
        s.prompts.length === beforePack + 2 &&
        s.extras.blocks.some((x) => x.key === 'pack-sign'),
      `added ${s.prompts.length - beforePack}`,
    );
    check(
      'pack: the preview warns about blocks it cannot supply and variables you have not set',
      packText.includes(L('packMissingBlocks', '{{block:not-in-pack}}')) &&
        packText.includes(L('packVariablesNote', '{{profile.team}}')) &&
        packText.includes(LP('packBlocksNote', 1)),
      packText.slice(0, 200).replace(/\n/g, ' / '),
    );
  } else {
    // Our own pack format may differ: export a real pack and re-import it.
    check('pack: preview opens for a pack file', false, String(await toastText(op)).slice(0, 120));
  }
  const corruptPack = join(work, 'corrupt.pack.json');
  writeFileSync(
    corruptPack,
    JSON.stringify({ format: 'prompt-vault-pack', version: 1, prompts: 'nope' }),
  );
  const beforeCorrupt = JSON.stringify((await state(op)).prompts);
  await importFile(op, corruptPack);
  const corruptMsg = await waitToast(op, L('packEmpty'));
  check(
    'pack: a corrupted pack is refused and nothing changes',
    corruptMsg === true && JSON.stringify((await state(op)).prompts) === beforeCorrupt,
    String(await toastText(op)).slice(0, 100),
  );

  // --- 8. Workflows ------------------------------------------------------------------------
  await go(op, 'workflows');
  await b.evaluate(op, `location.reload(), true`);
  await b.waitEval(op, `document.body.innerText.includes('Article')`, 8000);
  await waitClick(op, L('workflowStart'));
  await b.waitEval(op, `!!document.querySelector('.wf-runner')`);
  const stepOut = `document.querySelector('.wf-runner textarea[aria-label=${JSON.stringify(L('workflowStepText'))}]')`;
  const topicField = `document.querySelector('.wf-fields input.input')`;
  const step1 = await b.evaluate(op, `${stepOut}?.value`);
  const topicLabel = await b.evaluate(
    op,
    `document.querySelector('.wf-fields label[for="' + ${topicField}?.id + '"]')?.textContent`,
  );
  // The empty required field shows its name in brackets on a tint band behind the text; the
  // band layer must share the text box's metrics or the band would sit off the words.
  const band = await b.evaluate(
    op,
    `(() => { const t = ${stepOut}; const m = document.querySelector('.wf-runner .body-backdrop mark.tok'); const d = m?.parentElement; if (!t || !d) return null; const a = getComputedStyle(t), c = getComputedStyle(d); const same = ['fontFamily', 'fontSize', 'lineHeight', 'paddingTop', 'paddingLeft', 'borderTopWidth', 'whiteSpace'].every((k) => a[k] === c[k]); const tr = t.getBoundingClientRect(), dr = d.getBoundingClientRect(); return { mark: m.textContent, same, box: Math.round(tr.width) === Math.round(dr.width) && Math.round(tr.height) === Math.round(dr.height) }; })()`,
  );
  check(
    'workflow: the first step shows its prompt text with a field for {{topic!}}',
    step1 === 'Outline the topic [Topic]' &&
      topicLabel === `Topic (${L('formRequired')})` &&
      band?.mark === '[Topic]' &&
      band.same &&
      band.box,
    JSON.stringify([step1, topicLabel, band]),
  );
  await b.send('Emulation.setFocusEmulationEnabled', { enabled: true }, op);
  await b.evaluate(op, `navigator.clipboard.writeText('pv-clip-before').then(() => true)`);
  await click(op, L('actionCopy'));
  await sleep(400);
  const blocked = await b.evaluate(
    op,
    `(() => { const i = ${topicField}; const why = document.getElementById(i?.getAttribute('aria-describedby') ?? ''); return { focused: document.activeElement === i, invalid: i?.getAttribute('aria-invalid'), why: why?.textContent }; })()`,
  );
  const clipBlocked = await b.evaluate(op, `navigator.clipboard.readText().catch(e => 'ERR ' + e)`);
  check(
    'workflow: Copy is refused while the required field is empty, with the reason and focus there',
    clipBlocked === 'pv-clip-before' &&
      blocked?.focused === true &&
      blocked?.invalid === 'true' &&
      blocked?.why === L('formRequiredCopy'),
    JSON.stringify({ clipBlocked, blocked }),
  );
  await setInput(op, topicField, 'Solar power');
  const step1Filled = await b.evaluate(op, `${stepOut}?.value`);
  await click(op, L('actionCopy'));
  await sleep(400);
  const clip = await b.evaluate(op, `navigator.clipboard.readText().catch(e => 'ERR ' + e)`);
  check(
    'workflow: a filled field updates the text and Copy puts it on the clipboard (nothing is sent)',
    step1Filled === 'Outline the topic Solar power' && clip === 'Outline the topic Solar power',
    JSON.stringify([step1Filled, String(clip).slice(0, 60)]),
  );
  await click(op, L('workflowMarkDone'));
  await sleep(500);
  s = await state(op);
  check(
    'workflow: progress is stored on this device after a step',
    s.runs?.['wf-article']?.step === 1,
    JSON.stringify(s.runs),
  );
  // Pause: reload the page, then restart the whole browser; progress must remain.
  await b.evaluate(op, `location.reload(), true`);
  const resumed = await b.waitEval(
    op,
    `document.body.innerText.includes(${JSON.stringify(L('workflowContinue'))})`,
    8000,
  );
  check('workflow: after a reload the workflow offers Continue at the same step', resumed === true);

  const profile = b.profile;
  restartedProfile = profile;
  // Keep the profile: close Chrome without deleting it, wait until the process has exited (a
  // second Chrome on a profile that is still shutting down can see it locked or not yet
  // flushed), then start it again on the same profile.
  await b.close({ keepProfile: true });
  await startBrowser(profile);
  // Unpacked extensions loaded over DevTools are not reinstalled at startup; loading the same
  // folder again gives the same id, so the extension sees the same stored data.
  const extIdAfter = await b.loadExtension(dist);
  await sleep(2000);
  check('restart: the same extension id after reloading the folder', extIdAfter === extId);
  let op3;
  try {
    ({ sid: op3 } = await openOptions(extIdAfter, 'workflows'));
  } catch {
    op3 = null;
  }
  const afterRestart = op3 ? await state(op3).catch(() => null) : null;
  check(
    'workflow: progress survives a browser restart',
    afterRestart?.runs?.['wf-article']?.step === 1,
    afterRestart ? JSON.stringify(afterRestart.runs) : 'extension did not reload with the profile',
  );
  if (op3) {
    // A deleted prompt that a step uses is flagged, not silently dropped.
    await go(op3, 'library');
    await b.waitEval(op3, `!!document.querySelector('.list-pane')`, 8000);
    await waitClick(op3, L('bulkSelect'));
    await rowCheckbox(op3, 'Draft', true);
    await click(op3, L('actionDelete'), `document.querySelector('.bulk-bar')`);
    await b.waitEval(op3, `!!document.querySelector('dialog[open]')`);
    await b.evaluate(
      op3,
      `(() => { const d = document.querySelector('dialog[open]'); [...d.querySelectorAll('button')].find(b => b.classList.contains('danger') || b.classList.contains('primary')).click(); return true; })()`,
    );
    await sleep(700);
    await go(op3, 'workflows');
    const flagged = await b.waitEval(
      op3,
      `document.body.innerText.includes(${JSON.stringify(LP('workflowMissing', 1))})`,
      5000,
    );
    const x = (await state(op3)).extras;
    check(
      'workflow: a step whose prompt was deleted is flagged and kept',
      flagged === true && x.workflows[0].steps[1].promptId === 'p-draft',
    );
    // Edit: reorder and remove a step, then save.
    await waitClick(op3, L('actionEdit'));
    await b.waitEval(op3, `!!document.querySelector('.wf-step-edit')`);
    await click(op3, L('stepMoveDownN', 1));
    await sleep(200);
    await b.evaluate(
      op3,
      `(() => { const rows = document.querySelectorAll('.wf-step-edit'); const btn = [...rows[2].querySelectorAll('button')].find(b => b.textContent.trim() === ${JSON.stringify(L('actionRemove'))}); btn.click(); return true; })()`,
    );
    await click(op3, L('stepAdd'));
    await sleep(200);
    await setInput(
      op3,
      `[...document.querySelectorAll('.wf-step-edit')].at(-1).querySelector('input')`,
      'Check facts',
    );
    await setInput(
      op3,
      `[...document.querySelectorAll('.wf-step-edit')].at(-1).querySelector('textarea')`,
      'Check every number in {{doc}}.',
    );
    await waitClick(op3, L('actionSave'));
    await sleep(800);
    const wf = (await state(op3)).extras.workflows[0];
    check(
      'workflow: reorder, remove and add steps are saved in order',
      JSON.stringify(wf.steps.map((st) => st.title)) ===
        JSON.stringify(['Draft', 'Outline', 'Check facts']),
      wf.steps.map((st) => st.title).join(' > '),
    );
    // Finish and reset.
    await waitClick(op3, L('workflowContinue')).catch(() => false);
    await waitClick(op3, L('workflowStart')).catch(() => false);
    await b.waitEval(op3, `!!document.querySelector('.wf-runner')`);
    await click(op3, L('workflowReset'));
    await sleep(500);
    const runsAfterReset = (await state(op3)).runs;
    check(
      'workflow: Reset clears the stored progress',
      !runsAfterReset?.['wf-article'],
      JSON.stringify(runsAfterReset),
    );
  }
}

try {
  await main();
} catch (err) {
  check('feature run', false, String(err?.stack ?? err).slice(0, 400));
} finally {
  await b?.close().catch(() => undefined);
  if (restartedProfile) rmSync(restartedProfile, { recursive: true, force: true });
  server.close();
  rmSync(work, { recursive: true, force: true });
}
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
writeFileSync(
  resolve('node_modules/.cache/e2e-features.json'),
  JSON.stringify({ at: new Date().toISOString(), results }, null, 2),
);
process.exit(failed.length ? 1 : 0);
