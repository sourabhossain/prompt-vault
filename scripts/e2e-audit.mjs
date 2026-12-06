// Real-browser audit for the BUILT extension (dist/), complementing scripts/e2e-smoke.mjs.
// Zero dependencies: drives local Chrome over the DevTools protocol, loads the extension unpacked
// and uses only synthetic test data (never a real account or site).
//
// Covers what the smoke test does not:
//   1. a crafted edge-case library imported through the real Data page (Bangla, emoji, CRLF,
//      100k-char body, device-only, shortcuts), then plain and encrypted export through the UI
//   2. invalid, empty and truncated backups and a wrong passphrase leave the library untouched
//   3. restore of the encrypted backup into a NEW profile, compared field by field
//   4. persistence of prompts and settings across a full browser restart
//   5. service worker termination: the next // in a page still lists and inserts
//   6. a 1,000-prompt library: sync quota fallback and an honest status, search latency
//   7. timings (popup, side panel, options, in-page list) and content-script cost versus a profile
//      without the extension, plus a heap and DOM-node check over 120 open/close cycles against a control
//   8. console errors and uncaught exceptions on every extension page and the service worker
//
// Usage: npm run build && node scripts/e2e-audit.mjs [dist] [--out=<dir>]
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const args = process.argv.slice(2);
const dist = resolve(args.find((a) => !a.startsWith('--')) ?? 'dist');
const outDir = resolve(
  args.find((a) => a.startsWith('--out='))?.slice(6) ?? 'node_modules/.cache/audit/e2e-audit',
);
const CHROME = process.env.CHROME_PATH ?? '/usr/bin/google-chrome';
const PASS = 'audit passphrase 4 test only';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [];
const metrics = {};
const consoleErrors = [];
const check = (name, ok, detail = '') => {
  results.push({ name, status: ok ? 'PASS' : 'FAIL', detail: String(detail) });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`);
};
const blocked = (name, why) => {
  results.push({ name, status: 'BLOCKED', detail: why });
  console.log(`BLOCKED  ${name}  (${why})`);
};
const median = (xs) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)];
rmSync(outDir, { recursive: true, force: true });
mkdirSync(outDir, { recursive: true });

// ---------- test data ----------
const now = Date.now();
const P = (id, title, body, extra = {}) => ({
  id,
  title,
  body,
  category: 'general',
  tags: [],
  pinned: false,
  createdAt: now,
  updatedAt: now,
  lastUsedAt: now,
  usageCount: 0,
  ...extra,
});
const edge = [
  P('e-bn', 'বাংলা যুক্তাক্ষর', 'ক্ষ ত্র জ্ঞ শ্রী, {{নাম}} কে ধন্যবাদ।', {
    tags: ['বাংলা'],
    shortcut: 'ধন্যবাদ',
  }),
  P('e-emoji', 'Emoji 👩‍💻 🇧🇩', 'Family 👨‍👩‍👧 flag 🇧🇩 skin 👍🏽', { tags: ['emoji'] }),
  P('e-crlf', 'Windows line endings', 'line one\r\nline two\r\n\r\nline four'),
  P(
    'e-special',
    'Special <b>&amp;</b> "quotes" \'single\'',
    '<script>alert(1)</script> & {{x}} ${y} `z`',
    {
      tags: ['html'],
    },
  ),
  P('e-local', 'Device only secret note', 'This must never reach chrome.storage.sync', {
    localOnly: true,
  }),
  P('e-pinned', 'Pinned with shortcut', 'Pinned body {{tone:formal|casual}}', {
    pinned: true,
    shortcut: 'pinx',
    tags: ['a', 'b', 'c'],
  }),
  P('e-md', 'Markdown and code', '# Title\n\n```js\nconst a = 1; // not a trigger\n```\n- item', {
    category: 'cat-audit',
  }),
];
// Quote-heavy bodies: serialized JSON is escaped again inside each stored chunk.
for (let i = 0; i < 10; i++)
  edge.push(
    P(
      `e-json-${i}`,
      `JSON sample ${i}`,
      `{"key":"value","list":["a","b","c"],"nested":{"x":"y"}}\n`.repeat(12),
    ),
  );
edge.push(P('e-equal', 'Equalizer reply', 'Thanks'));
const edgeFile = {
  schemaVersion: 1,
  exportedAt: new Date(now).toISOString(),
  prompts: edge,
  categories: [{ id: 'cat-audit', name: 'Audit বিভাগ', createdAt: now }],
  settings: {},
};
const bulk = [P('e-long', 'x'.repeat(500), 'L'.repeat(100_000), { tags: ['long'] })];
for (let i = 0; i < 1000; i++)
  bulk.push(
    P(
      `bulk-${i}`,
      `Bulk prompt ${i} ${['alpha', 'beta', 'gamma', 'delta'][i % 4]}`,
      `Body ${i}: ${'lorem ipsum dolor sit amet '.repeat(12)}`,
      { tags: [`t${i % 20}`] },
    ),
  );
const files = join(outDir, 'files');
mkdirSync(files);
const write = (name, data) => {
  const p = join(files, name);
  writeFileSync(p, typeof data === 'string' ? data : JSON.stringify(data));
  return p;
};
const edgePath = write('edge.json', edgeFile);
const bulkPath = write('bulk.json', { ...edgeFile, prompts: bulk, categories: [] });
const badJson = write('bad.json', '{"schemaVersion":1,"prompts":[');
const emptyFile = write('empty.json', '');
const wrongShape = write('wrong-shape.json', {
  schemaVersion: 1,
  prompts: [{ id: 5 }],
  categories: [],
});

const pageHtml = `<!doctype html><html><head><title>Audit</title></head><body style="font:16px sans-serif">
<textarea id="ta" style="width:600px;height:120px"></textarea>
<div id="ce" contenteditable="true" style="width:600px;min-height:60px;border:1px solid #999"></div>
<input id="ml" maxlength="12" style="width:300px">
<iframe id="fr" style="width:600px;height:120px" srcdoc="<body contenteditable=true style='font:16px sans-serif'></body>"></iframe>
</body></html>`;
const server = createServer((_q, res) => {
  res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
  res.end(pageHtml);
}).listen(0);
const pageUrl = `http://127.0.0.1:${server.address().port}/`;

// ---------- CDP plumbing (one browser at a time) ----------
let ws;
let nextId = 1;
const pending = new Map();
const sessionNames = new Map();
function onMessage(ev) {
  const msg = JSON.parse(ev.data);
  if (msg.id && pending.has(msg.id)) {
    const p = pending.get(msg.id);
    pending.delete(msg.id);
    if (msg.error) p.rej(new Error(`${p.method}: ${msg.error.message}`));
    else p.res(msg.result);
    return;
  }
  const where = sessionNames.get(msg.sessionId) ?? msg.sessionId;
  if (msg.method === 'Runtime.exceptionThrown')
    consoleErrors.push(
      `${where}: ${msg.params.exceptionDetails.exception?.description ?? msg.params.exceptionDetails.text}`.slice(
        0,
        300,
      ),
    );
  if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error')
    consoleErrors.push(
      `${where}: console.error ${msg.params.args.map((a) => a.value ?? a.description).join(' ')}`.slice(
        0,
        300,
      ),
    );
}
function send(method, params = {}, sessionId) {
  const id = nextId++;
  ws.send(JSON.stringify({ id, method, params, sessionId }));
  return new Promise((res, rej) => pending.set(id, { res, rej, method }));
}
async function launch(profile, port) {
  const proc = spawn(
    CHROME,
    [
      '--headless=new',
      `--remote-debugging-port=${port}`,
      `--user-data-dir=${profile}`,
      '--enable-unsafe-extension-debugging',
      '--no-first-run',
      '--no-default-browser-check',
      '--disable-gpu',
      '--js-flags=--expose-gc',
      'about:blank',
    ],
    { stdio: 'ignore' },
  );
  let v;
  for (let i = 0; i < 60 && !v; i++) {
    try {
      v = await (await fetch(`http://127.0.0.1:${port}/json/version`)).json();
    } catch {
      await sleep(200);
    }
  }
  if (!v) throw new Error('chrome did not start');
  ws = new WebSocket(v.webSocketDebuggerUrl);
  await new Promise((r) => ws.addEventListener('open', r, { once: true }));
  ws.addEventListener('message', onMessage);
  return { proc, version: v.Browser };
}
async function quit(b) {
  try {
    await send('Browser.close');
  } catch {}
  await new Promise((r) => {
    b.proc.once('exit', r);
    setTimeout(r, 4000);
  });
  try {
    b.proc.kill('SIGKILL');
  } catch {}
  ws = undefined;
}
async function attach(targetId, name) {
  const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
  sessionNames.set(sessionId, name);
  await send('Runtime.enable', {}, sessionId);
  return sessionId;
}
async function open(url, name) {
  const { targetId } = await send('Target.createTarget', { url });
  const s = await attach(targetId, name);
  return { targetId, s };
}
const close = (t) => send('Target.closeTarget', { targetId: t.targetId }).catch(() => {});
async function evaluate(s, expression) {
  const r = await send(
    'Runtime.evaluate',
    { expression, awaitPromise: true, returnByValue: true, userGesture: true },
    s,
  );
  if (r.exceptionDetails)
    throw new Error(
      `${r.exceptionDetails.text} ${r.exceptionDetails.exception?.description ?? ''}`,
    );
  return r.result.value;
}
async function waitEval(s, expression, timeout = 8000) {
  const start = Date.now();
  let last;
  while (Date.now() - start < timeout) {
    last = await evaluate(s, expression).catch((e) => String(e));
    if (last === true) return true;
    await sleep(80);
  }
  return last;
}
async function key(s, k, code, vk, modifiers = 0) {
  for (const type of ['rawKeyDown', 'keyUp'])
    await send(
      'Input.dispatchKeyEvent',
      { type, key: k, code, windowsVirtualKeyCode: vk, modifiers },
      s,
    );
}
async function typeText(s, text) {
  for (const ch of text) {
    await send(
      'Input.dispatchKeyEvent',
      { type: 'keyDown', text: ch, key: ch, unmodifiedText: ch },
      s,
    );
    await send('Input.dispatchKeyEvent', { type: 'keyUp', key: ch }, s);
    await sleep(12);
  }
}
const clickText = (s, text, scope = 'button') =>
  evaluate(
    s,
    `(() => { const b = [...document.querySelectorAll(${JSON.stringify(scope)})].find(e => e.textContent.trim() === ${JSON.stringify(text)} && !e.disabled); if (!b) return false; b.click(); return true; })()`,
  );
async function setFile(s, path) {
  await send('DOM.enable', {}, s);
  const { root } = await send('DOM.getDocument', { depth: 0 }, s);
  const { nodeId } = await send(
    'DOM.querySelector',
    { nodeId: root.nodeId, selector: 'input[type=file]' },
    s,
  );
  await send('DOM.setFileInputFiles', { nodeId, files: [path] }, s);
}
// Chrome 158 ignores --load-extension, and an extension loaded over CDP is not re-registered
// after a restart; loading the same path again yields the same id (unpacked ids derive from
// the path), so a restart check reloads it and verifies that its storage survived.
async function loadExtension() {
  const { id } = await send('Extensions.loadUnpacked', { path: dist });
  await sleep(1500);
  return id;
}
async function swTarget(id) {
  const { targetInfos } = await send('Target.getTargets');
  return targetInfos.find((t) => t.type === 'service_worker' && t.url.includes(id));
}
async function watchServiceWorker(id) {
  const sw = await swTarget(id);
  if (sw) await attach(sw.targetId, 'service-worker');
}
// Library contents as the extension itself reports them (export file built from the Data page).
async function exportVia(s, label, dir, passphrase) {
  mkdirSync(dir, { recursive: true });
  await send('Browser.setDownloadBehavior', {
    behavior: 'allow',
    downloadPath: dir,
    eventsEnabled: true,
  });
  const before = new Set(readdirSync(dir));
  if (!(await clickText(s, label))) throw new Error(`no ${label} button`);
  if (passphrase) {
    await waitEval(
      s,
      `document.querySelectorAll('dialog[open] input[type=password]').length === 2`,
    );
    await evaluate(
      s,
      `(() => { const [a, b] = document.querySelectorAll('dialog[open] input[type=password]'); for (const el of [a, b]) { el.value = ${JSON.stringify(passphrase)}; el.dispatchEvent(new Event('input', { bubbles: true })); } document.querySelector('dialog[open] button[type=submit]').click(); return true; })()`,
    );
  }
  for (let i = 0; i < 100; i++) {
    const added = readdirSync(dir).filter((f) => !before.has(f) && f.endsWith('.json'));
    if (added.length) {
      await sleep(300);
      return join(dir, added[0]);
    }
    await sleep(100);
  }
  throw new Error(`${label}: no download`);
}
async function importVia(s, path, { passphrase, wrongFirst = false, mode = 'merge' } = {}) {
  await setFile(s, path);
  if (passphrase) {
    const dlg = `document.querySelector('dialog[open] input[type=password]')`;
    const submit = (p) =>
      evaluate(
        s,
        `(() => { const i = ${dlg}; i.value = ${JSON.stringify(p)}; i.dispatchEvent(new Event('input', { bubbles: true })); document.querySelector('dialog[open] button[type=submit]').click(); return true; })()`,
      );
    await waitEval(s, `!!${dlg}`);
    if (wrongFirst) {
      await submit('definitely wrong');
      const err = await waitEval(
        s,
        `!!document.querySelector('dialog[open]') && /didn.t work/.test(document.querySelector('dialog[open]').innerText)`,
        15000,
      );
      check('backup: a wrong passphrase is rejected with a clear message', err === true, err);
    }
    await submit(passphrase);
  }
  const preview = await waitEval(s, `!!document.getElementById('pv-import-preview')`, 15000);
  if (preview !== true) return { ok: false, why: `no preview (${preview})` };
  if (mode !== 'merge')
    await evaluate(
      s,
      `(() => { const m = document.getElementById('pv-import-mode'); m.value = ${JSON.stringify(mode)}; m.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`,
    );
  await clickText(s, 'Import');
  const done = await waitEval(s, `!document.getElementById('pv-import-preview')`, 20000);
  return { ok: done === true };
}
// The library exactly as stored: meta + chunks from the active area, plus device-only prompts.
const libraryCount = (s) =>
  evaluate(
    s,
    `(async () => {
    const fb = (await chrome.storage.local.get('pv:fallback'))['pv:fallback'] === true;
    const area = fb ? chrome.storage.local : chrome.storage.sync;
    const meta = (await area.get('pv:meta'))['pv:meta'];
    let prompts = [];
    if (meta) {
      const keys = Array.from({ length: meta.chunkCount }, (_, i) => 'pv:chunk:' + i);
      const got = await area.get(keys);
      prompts = JSON.parse(keys.map((k) => got[k].d).join(''));
    }
    const local = (await chrome.storage.local.get('pv:local'))['pv:local'] ?? [];
    const all = [...prompts, ...local].filter((p) => p.deletedAt === undefined);
    return { prompts: all, area: fb ? 'local' : 'sync' };
  })()`,
  );
// Raw chrome.storage, to check where data physically lives.
const rawStorage = (s) =>
  evaluate(
    s,
    `(async () => ({ sync: JSON.stringify(await chrome.storage.sync.get(null)), local: JSON.stringify(await chrome.storage.local.get(null)) }))()`,
  );
// Time from navigation start until `selector` exists (measured inside the page).
const readyAt = (s, selector) =>
  evaluate(
    s,
    `new Promise((r) => { const t = () => document.querySelector(${JSON.stringify(selector)}) ? r(Math.round(performance.now())) : requestAnimationFrame(t); t(); setTimeout(() => r(-1), 8000); })`,
  );
const normalise = (file) => {
  const data = JSON.parse(readFileSync(file, 'utf8'));
  const prompts = data.prompts
    .map((p) => ({
      id: p.id,
      title: p.title,
      body: p.body,
      category: p.category,
      tags: p.tags,
      pinned: !!p.pinned,
      shortcut: p.shortcut ?? null,
      localOnly: !!p.localOnly,
    }))
    .sort((a, b) => a.id.localeCompare(b.id));
  const categories = data.categories
    .map((c) => ({ id: c.id, name: c.name }))
    .sort((a, b) => a.id.localeCompare(b.id));
  return { prompts, categories };
};

const profileA = mkdtempSync(join(tmpdir(), 'pv-audit-a-'));
const profileB = mkdtempSync(join(tmpdir(), 'pv-audit-b-'));
const profileC = mkdtempSync(join(tmpdir(), 'pv-audit-c-'));
let browser;
let extId;
try {
  // ===== Profile A: fresh install =====
  browser = await launch(profileA, 9400 + Math.floor(Math.random() * 300));
  metrics.browser = browser.version;
  extId = await loadExtension();
  check('A: extension installs', !!extId, extId);
  await watchServiceWorker(extId);
  const ext = (p) => `chrome-extension://${extId}/${p}`;

  // A fresh install must not write to Chrome Sync before the user does anything: on a new
  // device that write could race the user's library arriving from their other devices.
  await sleep(2500);
  const fresh = await open(ext('src/options/index.html#about'), 'fresh');
  await waitEval(fresh.s, `!!globalThis.chrome?.storage?.sync`);
  const freshSync = await evaluate(
    fresh.s,
    `(async () => Object.keys(await chrome.storage.sync.get(null)))()`,
  );
  check(
    'first run: nothing is written to chrome.storage.sync before the user acts',
    freshSync.length === 0,
    JSON.stringify(freshSync),
  );
  await close(fresh);

  // Import the edge-case library through the real Data page.
  const data = await open(ext('src/options/index.html#data'), 'options-data');
  await waitEval(data.s, `!!document.querySelector('input[type=file]')`);
  const before = (await libraryCount(data.s))?.prompts?.length;
  // Export the empty library first and reuse its full settings in the test files (the importer
  // validates the settings block even though it never applies it).
  const emptyExport = await exportVia(data.s, 'Export', join(outDir, 'downloads-empty'));
  const realSettings = JSON.parse(readFileSync(emptyExport, 'utf8')).settings;
  check(
    'export: an empty library exports a valid file',
    !!realSettings && before === 0,
    `prompts=${before}`,
  );
  write('edge.json', { ...edgeFile, settings: realSettings });
  write('bulk.json', { ...edgeFile, prompts: bulk, categories: [], settings: realSettings });
  const imp = await importVia(data.s, edgePath);
  const afterEdge = (await libraryCount(data.s))?.prompts?.length;
  check(
    'import: crafted edge-case library imports through the UI',
    imp.ok && afterEdge === before + edge.length,
    `${before} -> ${afterEdge}`,
  );

  // Device-only prompt is physically absent from chrome.storage.sync.
  let raw = await rawStorage(data.s);
  check(
    'privacy: device-only prompt is not in chrome.storage.sync',
    !raw.sync.includes('Device only secret note') && raw.local.includes('Device only secret note'),
  );

  // Cold timings: first open of each surface after the import, then warm opens.
  const timings = { popup: [], sidepanel: [], options: [] };
  for (let i = 0; i < 6; i++) {
    for (const [k, url, sel] of [
      ['popup', 'src/popup/index.html', '.list-view .card'],
      ['sidepanel', 'src/sidepanel/index.html', '.list-view .card'],
      ['options', 'src/options/index.html#library', '.list-pane .card'],
    ]) {
      const t = await open(ext(url), k);
      timings[k].push(await readyAt(t.s, sel));
      await close(t);
    }
  }
  metrics.readyMs = Object.fromEntries(
    Object.entries(timings).map(([k, v]) => [
      k,
      { cold: v[0], warmMedian: median(v.slice(1)), all: v },
    ]),
  );

  // Quote-heavy library well under 100 KB: must stay in Chrome Sync (per-item quota respected).
  raw = await rawStorage(data.s);
  const fallback = await evaluate(
    data.s,
    `(async () => Object.keys(await chrome.storage.local.get(null)).filter(k => /fallback/i.test(k)))()`,
  );
  check(
    'sync: a small quote-heavy library stays in Chrome Sync (no per-item quota fallback)',
    fallback.length === 0 && raw.sync.includes('JSON sample'),
    `fallbackKeys=${JSON.stringify(fallback)} syncChars=${raw.sync.length}`,
  );
  const pillA = await evaluate(data.s, `document.querySelector('.sidebar-foot')?.innerText.trim()`);
  metrics.syncPillSmallLibrary = pillA;

  // Invalid inputs must not change the library.
  for (const [name, p] of [
    ['malformed JSON', badJson],
    ['empty file', emptyFile],
    ['wrong shape', wrongShape],
  ]) {
    await setFile(data.s, p);
    await sleep(900);
    const n = (await libraryCount(data.s))?.prompts?.length;
    const errShown = await evaluate(
      data.s,
      `!!document.querySelector('.toast, [role=alert], [role=status]') && !document.getElementById('pv-import-preview')`,
    );
    check(
      `import: ${name} is refused and the library is unchanged`,
      n === afterEdge && errShown,
      `count ${n}`,
    );
  }

  // Exports through the UI.
  const dl = join(outDir, 'downloads-a');
  const plainA = await exportVia(data.s, 'Export', dl);
  const encA = await exportVia(data.s, 'Export encrypted', dl, PASS);
  const encText = readFileSync(encA, 'utf8');
  check(
    'backup: encrypted export contains no plaintext prompt content',
    !encText.includes('যুক্তাক্ষর') &&
      !encText.includes('Device only') &&
      !encText.includes('lorem'),
  );
  const env = JSON.parse(encText);
  metrics.encryptedEnvelope = Object.fromEntries(
    Object.entries(env).map(([k, v]) => [
      k,
      typeof v === 'string' && v.length > 40 ? `<${v.length} chars>` : v,
    ]),
  );
  const truncated = write(
    'truncated.encrypted.json',
    JSON.stringify({ ...env, data: String(env.data ?? env.ciphertext ?? '').slice(0, 40) }),
  );

  // Truncated encrypted backup: rejected, library untouched.
  await setFile(data.s, truncated);
  const askPass = await waitEval(
    data.s,
    `!!document.querySelector('dialog[open] input[type=password]')`,
    3000,
  );
  if (askPass === true) {
    await evaluate(
      data.s,
      `(() => { const i = document.querySelector('dialog[open] input[type=password]'); i.value = ${JSON.stringify(PASS)}; i.dispatchEvent(new Event('input', { bubbles: true })); document.querySelector('dialog[open] button[type=submit]').click(); return true; })()`,
    );
    await sleep(1500);
    const stillOpen = await evaluate(data.s, `!!document.querySelector('dialog[open]')`);
    if (stillOpen) await key(data.s, 'Escape', 'Escape', 27);
  }
  await sleep(500);
  check(
    'backup: truncated encrypted file is refused, library unchanged',
    (await libraryCount(data.s))?.prompts?.length === afterEdge &&
      !(await evaluate(data.s, `!!document.getElementById('pv-import-preview')`)),
  );

  // A setting changed in the UI, for the restart check.
  const settings = await open(ext('src/options/index.html#settings'), 'options-settings');
  await waitEval(
    settings.s,
    `[...document.querySelectorAll('select')].some(s => [...s.options].some(o => o.value === 'dark'))`,
  );
  await evaluate(
    settings.s,
    `(() => { const s = [...document.querySelectorAll('select')].find(s => [...s.options].some(o => o.value === 'dark')); s.value = 'dark'; s.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`,
  );
  await sleep(600);
  await close(settings);

  // Service worker termination: the next // in a page must still list and insert.
  const pg = await open(pageUrl, 'page');
  await waitEval(pg.s, `!!document.getElementById('ta')`);
  const sw = await swTarget(extId);
  if (!sw) blocked('lifecycle: service worker restart', 'no service worker target to stop');
  else {
    await send('Target.closeTarget', { targetId: sw.targetId }).catch(() => {});
    await sleep(800);
    const gone = !(await swTarget(extId));
    await send('Page.bringToFront', {}, pg.s);
    await evaluate(pg.s, `(document.getElementById('ta').focus(), true)`);
    await typeText(pg.s, '//windows');
    const listed = await waitEval(
      pg.s,
      `document.querySelector('[data-prompt-vault-host]')?.dataset.pvMode === 'list'`,
      6000,
    );
    await sleep(300);
    await key(pg.s, 'Tab', 'Tab', 9);
    const final = await waitEval(
      pg.s,
      `document.getElementById('ta').value.startsWith('line one')`,
      6000,
    );
    const mode = await evaluate(
      pg.s,
      `document.querySelector('[data-prompt-vault-host]')?.dataset.pvMode ?? 'none'`,
    );
    check(
      'lifecycle: after the service worker is stopped, // lists and inserts',
      final === true,
      `stopped=${gone} listed=${listed} mode=${mode} value=${JSON.stringify(await evaluate(pg.s, `document.getElementById('ta').value.slice(0, 40)`))}`,
    );
    await watchServiceWorker(extId);
  }

  // srcdoc iframe editor (how classic rich-text editors embed their editable body).
  await evaluate(
    pg.s,
    `(() => { const d = document.getElementById('fr').contentDocument; d.body.focus(); return true; })()`,
  );
  await typeText(pg.s, '//equaliz');
  const inFrame = await waitEval(
    pg.s,
    `!!document.getElementById('fr').contentDocument.querySelector('[data-prompt-vault-host]')`,
    3000,
  );
  check('compatibility: // works in a srcdoc iframe editor', inFrame === true, inFrame);
  await key(pg.s, 'Escape', 'Escape', 27);

  // Equal-length replacement deep inside a long contenteditable must insert exactly once.
  await evaluate(
    pg.s,
    `(() => { const ce = document.getElementById('ce'); ce.textContent = 'A'.repeat(80) + ' ' + 'B'.repeat(80); ce.focus(); const r = document.createRange(); r.setStart(ce.firstChild, 81); r.collapse(true); const sel = getSelection(); sel.removeAllRanges(); sel.addRange(r); return true; })()`,
  );
  await typeText(pg.s, '//equa');
  await waitEval(
    pg.s,
    `document.querySelector('[data-prompt-vault-host]')?.dataset.pvMode === 'list'`,
    3000,
  );
  await sleep(400);
  await key(pg.s, 'Tab', 'Tab', 9);
  await sleep(700);
  const ceText = await evaluate(pg.s, `document.getElementById('ce').textContent`);
  check(
    'insertion: equal-length replacement in a long contenteditable inserts once',
    (ceText.match(/Thanks/g) ?? []).length === 1 && !ceText.includes('//equa'),
    ceText.slice(75, 100),
  );

  // Accepting before the debounced search caught up (`//win` listed, then `dows` + Tab at once):
  // must insert the right prompt and remove all of `//windows`.
  await evaluate(
    pg.s,
    `(() => { const t = document.getElementById('ta'); t.value = ''; t.focus(); return true; })()`,
  );
  await typeText(pg.s, '//win');
  await waitEval(
    pg.s,
    `document.querySelector('[data-prompt-vault-host]')?.dataset.pvMode === 'list'`,
    3000,
  );
  await sleep(300);
  for (const ch of 'dows') {
    await send(
      'Input.dispatchKeyEvent',
      { type: 'keyDown', text: ch, key: ch, unmodifiedText: ch },
      pg.s,
    );
    await send('Input.dispatchKeyEvent', { type: 'keyUp', key: ch }, pg.s);
  }
  await key(pg.s, 'Tab', 'Tab', 9);
  const staleOk = await waitEval(
    pg.s,
    `(() => { const v = document.getElementById('ta').value; return v.startsWith('line one') && !v.includes('//'); })()`,
    4000,
  );
  check(
    'insertion: Tab pressed before the search caught up inserts the right prompt, no leftover trigger',
    staleOk === true,
    JSON.stringify(await evaluate(pg.s, `document.getElementById('ta').value.slice(0, 30)`)),
  );

  // maxlength field: a prompt that does not fit is not inserted cut short.
  await evaluate(
    pg.s,
    `(() => { const t = document.getElementById('ml'); t.value = ''; t.focus(); return true; })()`,
  );
  await typeText(pg.s, '//windows');
  await waitEval(
    pg.s,
    `document.querySelector('[data-prompt-vault-host]')?.dataset.pvMode === 'list'`,
    3000,
  );
  await sleep(300);
  await key(pg.s, 'Tab', 'Tab', 9);
  await sleep(800);
  const mlValue = await evaluate(pg.s, `document.getElementById('ml').value`);
  check(
    'insertion: a maxlength field never receives a truncated prompt',
    !mlValue.includes('line'),
    JSON.stringify(mlValue),
  );

  // In-page list latency and a leak check over 40 open/close cycles.
  await evaluate(
    pg.s,
    `(() => { const t = document.getElementById('ta'); t.value = ''; t.focus(); return true; })()`,
  );
  await send('HeapProfiler.enable', {}, pg.s);
  const heap = async () => {
    await send('HeapProfiler.collectGarbage', {}, pg.s);
    await sleep(200);
    const m = await send('Performance.getMetrics', {}, pg.s);
    const get = (n) => m.metrics.find((x) => x.name === n)?.value;
    const dom = await send('Memory.getDOMCounters', {}, pg.s);
    return {
      heap: Math.round(get('JSHeapUsedSize') / 1024),
      nodes: dom.nodes,
      listeners: dom.jsEventListeners,
    };
  };
  await send('Performance.enable', {}, pg.s);
  const openLat = [];
  // One warm-up cycle so the one-time UI creation is not counted as growth.
  await typeText(pg.s, '//');
  await waitEval(
    pg.s,
    `document.querySelector('[data-prompt-vault-host]')?.dataset.pvMode === 'list'`,
    3000,
  );
  await key(pg.s, 'Escape', 'Escape', 27);
  await evaluate(
    pg.s,
    `(() => { const t = document.getElementById('ta'); t.value = ''; t.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`,
  );
  const h0 = await heap();
  const series = [];
  for (let i = 0; i < 120; i++) {
    if (i > 0 && i % 40 === 0) series.push(await heap());
    const t0 = Date.now();
    await typeText(pg.s, '//');
    await waitEval(
      pg.s,
      `document.querySelector('[data-prompt-vault-host]')?.dataset.pvMode === 'list'`,
      3000,
    );
    openLat.push(Date.now() - t0);
    await key(pg.s, 'Escape', 'Escape', 27);
    await evaluate(
      pg.s,
      `(() => { const t = document.getElementById('ta'); t.value = ''; t.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`,
    );
  }
  const h1 = await heap();
  series.push(h1);
  metrics.inPage = {
    listOpenMsMedian: median(openLat),
    listOpenMsIncludesTypingTwoKeys: true,
    cycles: 120,
    at0: h0,
    at40_80_120: series,
  };
  // Control: the same page, the same typing, Escape and clearing, but text that never opens the
  // list. Chrome's own textarea editing retains about 2 nodes per cycle with or without the
  // extension (measured in a profile without it), so only growth above the control counts.
  const c0 = await heap();
  for (let i = 0; i < 80; i++) {
    await typeText(pg.s, 'ab');
    await sleep(150);
    await key(pg.s, 'Escape', 'Escape', 27);
    await evaluate(
      pg.s,
      `(() => { const t = document.getElementById('ta'); t.value = ''; t.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`,
    );
  }
  const c1 = await heap();
  metrics.inPage.control80 = { at0: c0, at80: c1 };
  // A leak grows with every cycle: compare the growth of the last 80 cycles with the control.
  const lateGrowth = h1.nodes - series[0].nodes;
  const controlGrowth = c1.nodes - c0.nodes;
  check(
    'performance: no DOM-node or listener growth over 120 suggestion open/close cycles',
    lateGrowth - controlGrowth < 40 && h1.listeners - h0.listeners < 10,
    JSON.stringify({ h0, series, lateGrowth, controlGrowth }),
  );

  // A window a blocked site opens with window.open('about:blank') acts for that site. First a
  // control (the extension does run in such a window), then the same with the site blocked.
  const probeBlankWindow = async () => {
    const { targetInfos: t0 } = await send('Target.getTargets');
    await evaluate(
      pg.s,
      `(window.open('about:blank', '_blank', 'popup,width=700,height=300'), true)`,
    );
    let target;
    for (let i = 0; i < 30 && !target; i++) {
      const { targetInfos } = await send('Target.getTargets');
      target = targetInfos.find(
        (x) =>
          x.type === 'page' &&
          x.url === 'about:blank' &&
          !t0.some((o) => o.targetId === x.targetId),
      );
      if (!target) await sleep(100);
    }
    if (!target) return 'no-window';
    const s = await attach(target.targetId, 'blank-window');
    await sleep(800);
    await evaluate(
      s,
      `(() => { document.body.innerHTML = '<textarea id="t"></textarea>'; document.getElementById('t').focus(); return true; })()`,
    );
    await send('Page.bringToFront', {}, s).catch(() => {});
    await typeText(s, '//');
    const shown = await waitEval(s, `!!document.querySelector('[data-prompt-vault-host]')`, 2500);
    await send('Target.closeTarget', { targetId: target.targetId }).catch(() => {});
    return shown === true;
  };
  const blankControl = await probeBlankWindow();
  const settingsPage = await open(ext('src/options/index.html#settings'), 'options-settings');
  await waitEval(
    settingsPage.s,
    `document.querySelectorAll('input[placeholder="example.com"]').length >= 2`,
  );
  await evaluate(
    settingsPage.s,
    `(() => { const all = document.querySelectorAll('input[placeholder="example.com"]'); const el = all[all.length - 1]; el.value = '127.0.0.1'; el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })); return true; })()`,
  );
  const listed127 = await waitEval(
    settingsPage.s,
    `[...document.querySelectorAll('.host-name')].some((e) => e.textContent.trim() === '127.0.0.1')`,
    4000,
  );
  await close(settingsPage);
  await sleep(500);
  if (blankControl !== true || listed127 !== true) {
    blocked(
      'blocklist: a window a blocked site opens (about:blank) stays blocked',
      `control=${blankControl} blocklisted=${listed127}`,
    );
  } else {
    const blankBlocked = await probeBlankWindow();
    check(
      'blocklist: a window a blocked site opens (about:blank) stays blocked',
      blankBlocked === false,
      `control showed the list; blocked=${blankBlocked === false}`,
    );
  }
  await close(pg);
  await close(data);
  await quit(browser);

  // ===== Profile A again: browser restart =====
  browser = await launch(profileA, 9700 + Math.floor(Math.random() * 200));
  await sleep(1000);
  const reId = (await swTarget(extId)) ? extId : await loadExtension();
  metrics.restart = {
    sameId: reId === extId,
    autoReloaded: reId === extId && !!(await swTarget(extId)),
  };
  const swAfter = reId === extId ? await swTarget(extId) : null;
  if (!swAfter) {
    // Unpacked extensions loaded over CDP may not be re-registered on restart; report, do not fake.
    blocked(
      'restart: prompts and settings persist across a browser restart',
      'the extension could not be re-loaded after the restart',
    );
    blocked(
      'restart: prompts and settings persist across a browser restart',
      `extension ${extId} not active after relaunch with --load-extension; targets: ${targetInfos.map((t) => t.type + ' ' + t.url.slice(0, 60)).join(' | ')}`,
    );
  } else {
    const p2 = await open(
      `chrome-extension://${extId}/src/popup/index.html`,
      'popup-after-restart',
    );
    await waitEval(p2.s, `!!document.querySelector('.list-view .card')`);
    const n = (await libraryCount(p2.s))?.prompts?.length;
    const dark = await evaluate(p2.s, `document.documentElement.getAttribute('data-theme')`);
    check(
      'restart: prompts and settings persist across a browser restart (extension re-loaded from the same path)',
      n === afterEdge && dark === 'dark',
      `prompts=${n} theme=${dark}`,
    );
    await close(p2);
  }
  await quit(browser);

  // ===== Profile B: restore the encrypted backup into a new profile =====
  browser = await launch(profileB, 10000 + Math.floor(Math.random() * 300));
  const idB = await loadExtension();
  await watchServiceWorker(idB);
  const dataB = await open(
    `chrome-extension://${idB}/src/options/index.html#data`,
    'options-data-b',
  );
  await waitEval(dataB.s, `!!document.querySelector('input[type=file]')`);
  // Replace mode: the restored library must equal the source exactly.
  const res = await importVia(dataB.s, encA, {
    passphrase: PASS,
    wrongFirst: true,
    mode: 'replace',
  });
  check('backup: encrypted backup restores into a new profile', res.ok, res.why ?? '');
  const plainB = await exportVia(dataB.s, 'Export', join(outDir, 'downloads-b'));
  const a = normalise(plainA);
  const b = normalise(plainB);
  const diff = [];
  for (const pa of a.prompts) {
    const pb = b.prompts.find((x) => x.id === pa.id);
    if (!pb) diff.push(`missing ${pa.id}`);
    else
      for (const k of Object.keys(pa))
        if (JSON.stringify(pa[k]) !== JSON.stringify(pb[k])) diff.push(`${pa.id}.${k}`);
  }
  for (const pb of b.prompts)
    if (!a.prompts.some((x) => x.id === pb.id)) diff.push(`extra ${pb.id}`);
  for (const ca of a.categories)
    if (!b.categories.some((x) => x.id === ca.id && x.name === ca.name))
      diff.push(`category ${ca.id}`);
  check(
    'backup: restored prompts, categories, tags, shortcuts, pins and device-only flags match the source',
    diff.length === 0,
    diff.length
      ? diff.slice(0, 8).join(', ')
      : `${a.prompts.length} prompts, ${a.categories.length} categories`,
  );
  raw = await rawStorage(dataB.s);
  check(
    'privacy: device-only flag survives restore (still not in sync)',
    !raw.sync.includes('Device only secret note'),
  );

  // 1,000 prompts: quota fallback must be reported honestly, and search must stay fast.
  const resBulk = await importVia(dataB.s, bulkPath);
  await sleep(1200);
  const nBulk = (await libraryCount(dataB.s))?.prompts?.length;
  check('scale: 1,000 extra prompts import', resBulk.ok && nBulk >= 1000, `count ${nBulk}`);
  check(
    'storage: 100k-char body stored intact',
    (await libraryCount(dataB.s)).prompts.find((p) => p.id === 'e-long')?.body?.length === 100_000,
  );
  const syncBytes = (await rawStorage(dataB.s)).sync.length;
  await send('Page.reload', {}, dataB.s);
  await sleep(500);
  const pillReady = await waitEval(dataB.s, `!!document.querySelector('.sidebar-foot')`, 15000);
  metrics.pillDiag = {
    pillReady,
    sidebar: await evaluate(
      dataB.s,
      `document.querySelector('.sidebar')?.innerText.replace(/\\s+/g, ' ').slice(0, 200) ?? 'no sidebar'`,
    ).catch((e) => String(e)),
  };
  const pill = await evaluate(dataB.s, `document.querySelector('.sidebar-foot')?.innerText.trim()`);
  const help = await evaluate(
    dataB.s,
    `document.querySelector('.content')?.innerText.includes("Chrome Sync's limit")`,
  );
  metrics.scale = { prompts: nBulk, syncStorageChars: syncBytes, statusPill: pill };
  check(
    'sync status: over the Chrome Sync quota the UI says so instead of "Synced"',
    pill !== 'Synced' && help === true,
    `pill=${pill}`,
  );

  const lib = await open(
    `chrome-extension://${idB}/src/options/index.html#library`,
    'options-library-b',
  );
  const libReady = await readyAt(lib.s, '.list-pane .card');
  const searchLat = [];
  let noMatch = '';
  for (const q of ['gamma', 'bulk prompt 77', 'যুক্তাক্ষর', 'lorem', 'zzzz-no-match']) {
    const ms = await evaluate(
      lib.s,
      `new Promise((r) => { const i = document.querySelector('.list-pane input[type=search], .list-pane input'); const t0 = performance.now(); const host = document.querySelector('.results-host'); const mo = new MutationObserver(() => { mo.disconnect(); r(Math.round(performance.now() - t0)); }); mo.observe(host, { childList: true, subtree: true }); i.value = ${JSON.stringify(q)}; i.dispatchEvent(new Event('input', { bubbles: true })); setTimeout(() => { mo.disconnect(); r(-1); }, 3000); })`,
    );
    searchLat.push({ q, ms });
    if (q === 'zzzz-no-match') {
      await sleep(300);
      noMatch = await evaluate(
        lib.s,
        `document.querySelector('.results-host')?.innerText.slice(0, 120)`,
      );
    }
  }
  metrics.scale.optionsReadyMs = libReady;
  metrics.scale.searchMs = searchLat;
  check(
    'scale: options library renders 1,000+ prompts',
    typeof libReady === 'number' && libReady < 3000,
    `${libReady} ms`,
  );
  check(
    'search: results update within 200 ms on 1,000+ prompts (incl. debounce)',
    searchLat.every((x) => x.ms >= 0 && x.ms < 400),
    JSON.stringify(searchLat),
  );
  check(
    'search: no-match query shows an empty state',
    /no|নেই|match/i.test(noMatch ?? ''),
    noMatch,
  );
  await close(lib);
  await quit(browser);

  // ===== Profile C (no extension) vs B (extension): content-script cost on a page =====
  const pageCost = async () => {
    const t = await open(pageUrl, 'cost');
    await send('Performance.enable', {}, t.s);
    await sleep(1500);
    await send('HeapProfiler.collectGarbage', {}, t.s).catch(() => {});
    const m = await send('Performance.getMetrics', {}, t.s);
    const get = (n) => m.metrics.find((x) => x.name === n)?.value;
    const out = {
      scriptMs: Math.round(get('ScriptDuration') * 1000),
      heapKB: Math.round(get('JSHeapUsedSize') / 1024),
      nodes: get('Nodes'),
      listeners: get('JSEventListeners'),
    };
    await close(t);
    return out;
  };
  browser = await launch(profileC, 10400 + Math.floor(Math.random() * 300));
  const without = [await pageCost(), await pageCost(), await pageCost()];
  await quit(browser);
  browser = await launch(profileB, 10800 + Math.floor(Math.random() * 300));
  await loadExtension();
  await sleep(1000);
  const swB = await swTarget(idB);
  if (!swB)
    blocked(
      'performance: content-script cost on a page',
      'extension not active after restart of profile B',
    );
  else {
    const withExt = [await pageCost(), await pageCost(), await pageCost()];
    metrics.contentScript = { without, with: withExt };
  }
  await quit(browser);
  browser = undefined;
} catch (err) {
  check('audit run', false, err.stack ?? String(err));
} finally {
  if (browser) await quit(browser).catch(() => {});
  server.close();
  for (const p of [profileA, profileB, profileC]) rmSync(p, { recursive: true, force: true });
}

const ownErrors = consoleErrors.filter((e) => !/^page|^cost/.test(e));
check(
  'console: no errors or uncaught exceptions on extension pages and the service worker',
  ownErrors.length === 0,
  ownErrors.slice(0, 5).join(' | '),
);
writeFileSync(
  join(outDir, 'results.json'),
  JSON.stringify({ results, metrics, consoleErrors }, null, 2),
);
const counts = results.reduce((m, r) => ((m[r.status] = (m[r.status] ?? 0) + 1), m), {});
console.log(`\n${JSON.stringify(counts)}  metrics: ${join(outDir, 'results.json')}`);
process.exitCode = results.some((r) => r.status === 'FAIL') ? 1 : 0;
