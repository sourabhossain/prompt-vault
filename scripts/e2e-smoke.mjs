// Real-browser end-to-end smoke test for the BUILT extension (dist/). Zero dependencies: it
// drives a local Chrome over the DevTools protocol with Node's global WebSocket, loads the
// extension unpacked (Extensions.loadUnpacked), creates a prompt through the real popup UI and
// exercises the content script on a local page (textarea, contenteditable, password field,
// expander, undo), then checks the side panel and options pages, once in English and once
// with a Bangla browser UI.
//
// Usage: npm run build && npm run test:e2e        (CHROME_PATH=/path/to/chrome to override)
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const dist = resolve(process.argv[2] ?? 'dist');
const CHROME =
  process.env.CHROME_PATH ??
  (process.platform === 'darwin'
    ? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
    : process.platform === 'win32'
      ? 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'
      : '/usr/bin/google-chrome');
const port = 9333 + Math.floor(Math.random() * 500);
const profile = mkdtempSync(join(tmpdir(), 'pv-smoke-'));
const results = [];
const check = (name, ok, detail = '') => {
  results.push({ name, ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`);
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const page = `<!doctype html><html><head><title>Smoke</title></head><body style="font:16px sans-serif">
<textarea id="ta" style="width:600px;height:120px"></textarea>
<div id="ce" contenteditable="true" style="width:600px;min-height:60px;border:1px solid #999"></div>
<input id="pw" type="password">
<textarea id="chat" style="width:600px;height:60px"></textarea>
<script>
  // Mimics chat apps (e.g. ChatGPT) that redirect typing to their composer whenever
  // document.activeElement is not an input, which is how a closed-shadow UI looks to them.
  document.addEventListener('keydown', (e) => {
    const a = document.activeElement;
    const editable = a && (a.tagName === 'INPUT' || a.tagName === 'TEXTAREA' || a.isContentEditable);
    if (!editable && e.key.length === 1 && !e.ctrlKey && !e.metaKey) document.getElementById('chat').focus();
  }, true);
</script>
</body></html>`;
const server = createServer((_req, res) => {
  res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
  res.end(page);
}).listen(0);
const pagePort = server.address().port;

const chrome = spawn(
  CHROME,
  [
    '--headless=new',
    `--remote-debugging-port=${port}`,
    `--user-data-dir=${profile}`,
    '--enable-unsafe-extension-debugging',
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-gpu',
    'about:blank',
  ],
  { stdio: 'ignore' },
);

async function json(path) {
  for (let i = 0; i < 50; i++) {
    try {
      return await (await fetch(`http://127.0.0.1:${port}${path}`)).json();
    } catch {
      await sleep(200);
    }
  }
  throw new Error('chrome did not start');
}

let ws;
let nextId = 1;
const pending = new Map();
function send(method, params = {}, sessionId) {
  const id = nextId++;
  ws.send(JSON.stringify({ id, method, params, sessionId }));
  return new Promise((res, rej) => pending.set(id, { res, rej, method }));
}

async function attach(targetId) {
  const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
  await send('Runtime.enable', {}, sessionId);
  return sessionId;
}

async function evaluate(sessionId, expression) {
  const r = await send(
    'Runtime.evaluate',
    { expression, awaitPromise: true, returnByValue: true, userGesture: true },
    sessionId,
  );
  if (r.exceptionDetails)
    throw new Error(
      `${r.exceptionDetails.text} ${r.exceptionDetails.exception?.description ?? ''}`,
    );
  return r.result.value;
}

async function waitEval(sessionId, expression, timeout = 5000) {
  const start = Date.now();
  let last;
  while (Date.now() - start < timeout) {
    last = await evaluate(sessionId, expression).catch((e) => String(e));
    if (last === true) return true;
    await sleep(100);
  }
  return last;
}

async function key(sessionId, keyName, code, keyCode) {
  for (const type of ['rawKeyDown', 'keyUp']) {
    await send(
      'Input.dispatchKeyEvent',
      { type, key: keyName, code, windowsVirtualKeyCode: keyCode },
      sessionId,
    );
  }
}

async function typeText(sessionId, text) {
  for (const ch of text) {
    await send(
      'Input.dispatchKeyEvent',
      { type: 'keyDown', text: ch, key: ch, unmodifiedText: ch },
      sessionId,
    );
    await send('Input.dispatchKeyEvent', { type: 'keyUp', key: ch }, sessionId);
    await sleep(15);
  }
}

async function runBangla() {
  const bnPort = port + 1;
  const bnProfile = mkdtempSync(join(tmpdir(), 'pv-smoke-bn-'));
  const bn = spawn(
    CHROME,
    [
      '--headless=new',
      `--remote-debugging-port=${bnPort}`,
      `--user-data-dir=${bnProfile}`,
      '--enable-unsafe-extension-debugging',
      '--lang=bn',
      '--no-first-run',
      '--disable-gpu',
      'about:blank',
    ],
    { stdio: 'ignore', env: { ...process.env, LANGUAGE: 'bn', LANG: 'bn_BD.UTF-8' } },
  );
  const saved = { ws, port };
  try {
    let v;
    for (let i = 0; i < 50 && !v; i++) {
      try {
        v = await (await fetch(`http://127.0.0.1:${bnPort}/json/version`)).json();
      } catch {
        await sleep(200);
      }
    }
    ws = new WebSocket(v.webSocketDebuggerUrl);
    await new Promise((r) => ws.addEventListener('open', r, { once: true }));
    ws.addEventListener('message', onMessage);
    // A tab that is already open when the extension is installed.
    const { targetId: openTab } = await send('Target.createTarget', {
      url: `http://127.0.0.1:${pagePort}/`,
    });
    const pre = await attach(openTab);
    await waitEval(pre, `!!document.getElementById('ta')`);
    const { id } = await send('Extensions.loadUnpacked', { path: dist });
    await sleep(2000);
    await send('Page.bringToFront', {}, pre);
    await evaluate(pre, `(document.getElementById('ta').focus(), true)`);
    await typeText(pre, '//');
    const live = await waitEval(
      pre,
      `!!document.querySelector('[data-prompt-vault-host]') && document.querySelector('[data-prompt-vault-host]').dataset.pvMode !== 'closed'`,
      4000,
    );
    check('lifecycle: right after install the trigger works in an already open tab', live === true);
    const { targetId } = await send('Target.createTarget', {
      url: `chrome-extension://${id}/src/popup/index.html`,
    });
    const s = await attach(targetId);
    await waitEval(s, `!!document.querySelector('.list-view')`);
    const lang = await evaluate(s, `document.documentElement.lang`);
    const text = await evaluate(s, `document.body.innerText`);
    check('Bangla UI: popup renders in Bangla', /[\u0980-\u09FF]{3}/.test(text), `lang=${lang}`);
    check(
      'Bangla UI: no untranslated message keys',
      !/\b(action|toast|empty|editor|nav)[A-Z]\w+/.test(text),
    );
  } catch (err) {
    check('Bangla UI pass', false, String(err));
  } finally {
    try {
      ws.close();
    } catch {}
    ws = saved.ws;
    bn.kill('SIGKILL');
    await sleep(300);
    rmSync(bnProfile, { recursive: true, force: true });
  }
}

const mode = (sid) =>
  evaluate(sid, `document.querySelector('[data-prompt-vault-host]')?.dataset.pvMode ?? 'none'`);
const clickButton = (sid, label, scope = 'document') =>
  evaluate(
    sid,
    `(() => { const b = [...${scope}.querySelectorAll('button')].find(b => b.textContent.trim() === ${JSON.stringify(label)} || b.getAttribute('aria-label') === ${JSON.stringify(label)}); if (!b) return false; b.click(); return true; })()`,
  );
const resetField = (sid, id = 'ta') =>
  evaluate(
    sid,
    `(() => { const t = document.getElementById('${id}'); t.value=''; t.focus(); return true; })()`,
  );
/** Send a tab message the way the keyboard command does (commands can't be pressed headless). */
const openBrowse = (fromSid, pageSid) =>
  send('Page.bringToFront', {}, pageSid).then(() =>
    evaluate(
      fromSid,
      `(async () => { const tabs = await chrome.tabs.query({}); const tab = tabs.find(t => (t.url || '').startsWith('http://127.0.0.1:${pagePort}')); return (await chrome.tabs.sendMessage(tab.id, { type: 'OPEN_BROWSE' }))?.ok === true; })()`,
    ),
  );
async function flows({ extId, ps, pg, op }) {
  // 1. After Escape, a page that clears the field (chat send) and a quick "//" must reopen.
  await send('Page.bringToFront', {}, pg);
  await resetField(pg);
  await typeText(pg, '//');
  await waitEval(
    pg,
    `document.querySelector('[data-prompt-vault-host]')?.dataset.pvMode === 'list'`,
  );
  await key(pg, 'Escape', 'Escape', 27);
  await evaluate(pg, `document.getElementById('ta').value = '', true`);
  await send('Input.dispatchKeyEvent', { type: 'keyDown', text: '/', key: '/' }, pg);
  await send('Input.dispatchKeyEvent', { type: 'keyDown', text: '/', key: '/' }, pg);
  const reopened = await waitEval(
    pg,
    `document.querySelector('[data-prompt-vault-host]')?.dataset.pvMode === 'list'`,
    3000,
  );
  check(
    'trigger reopens after Escape and a page-cleared field',
    reopened === true,
    String(await mode(pg)),
  );
  await key(pg, 'Escape', 'Escape', 27);

  // 2. Browse (keyboard-shortcut surface): search, pick a template, fill the form, insert.
  await resetField(pg);
  const delivered = await openBrowse(ps, pg);
  const inBrowse = await waitEval(
    pg,
    `document.querySelector('[data-prompt-vault-host]')?.dataset.pvMode === 'browse'`,
  );
  check('shortcut command opens browse on the page', delivered === true && inBrowse === true);
  await typeText(pg, 'mail');
  await sleep(300);
  await key(pg, 'Enter', 'Enter', 13);
  const formOpen = await waitEval(
    pg,
    `document.querySelector('[data-prompt-vault-host]')?.dataset.pvMode === 'form'`,
  );
  await typeText(pg, 'Rahim');
  await key(pg, 'Enter', 'Enter', 13);
  const browseInserted = await waitEval(
    pg,
    `document.getElementById('ta').value === 'Dear Rahim, thanks!'`,
  );
  check(
    'browse: search, fill-in form and insert',
    formOpen === true && browseInserted === true,
    String(await evaluate(pg, `document.getElementById('ta').value`)),
  );

  // 3. Browse: Alt+Enter pins the highlighted prompt (persists through the service worker).
  await resetField(pg);
  await openBrowse(ps, pg);
  await waitEval(
    pg,
    `document.querySelector('[data-prompt-vault-host]')?.dataset.pvMode === 'browse'`,
  );
  await typeText(pg, 'smoke');
  await sleep(300);
  await send(
    'Input.dispatchKeyEvent',
    { type: 'rawKeyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, modifiers: 1 },
    pg,
  );
  await send(
    'Input.dispatchKeyEvent',
    { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, modifiers: 1 },
    pg,
  );
  await sleep(500);
  // First Escape clears the query, the second closes browse.
  await key(pg, 'Escape', 'Escape', 27);
  const stillOpen = (await mode(pg)) === 'browse';
  await key(pg, 'Escape', 'Escape', 27);
  const closed = await waitEval(
    pg,
    `document.querySelector('[data-prompt-vault-host]')?.dataset.pvMode === 'closed'`,
  );
  check('browse: Escape clears the query, then closes', stillOpen && closed === true);
  await evaluate(ps, `location.reload(), true`);
  const pinned = await waitEval(
    ps,
    `[...document.querySelectorAll('.card')].some(c => c.querySelector('.card-title')?.textContent === 'Smoke greeting' && c.querySelector('.pin-indicator'))`,
  );
  check('browse: Alt+Enter pins the prompt', pinned === true);

  // 4. Popup: delete moves to the Trash with Undo; Undo restores.
  const delClicked = await evaluate(
    ps,
    `(() => { const c = [...document.querySelectorAll('.card')].find(c => c.querySelector('.card-title')?.textContent === 'Mail reply'); const b = c?.querySelector('button[aria-label="Delete"]'); if (!b) return false; b.click(); return true; })()`,
  );
  const gone = await waitEval(
    ps,
    `![...document.querySelectorAll('.card-title')].some(e => e.textContent === 'Mail reply') && !!document.querySelector('.toast')`,
  );
  await evaluate(
    ps,
    `(() => { const b = document.querySelector('.toast .toast-action'); b && b.click(); return true; })()`,
  );
  const back = await waitEval(
    ps,
    `[...document.querySelectorAll('.card-title')].some(e => e.textContent === 'Mail reply')`,
  );
  check(
    'popup: delete shows Undo, and Undo restores',
    delClicked === true && gone === true && back === true,
  );

  // 5. Delete again, then restore from Options → Trash.
  await evaluate(
    ps,
    `(() => { const c = [...document.querySelectorAll('.card')].find(c => c.querySelector('.card-title')?.textContent === 'Mail reply'); c.querySelector('button[aria-label="Delete"]').click(); return true; })()`,
  );
  await sleep(600);
  await evaluate(op, `location.hash = '#trash', true`);
  const inTrash = await waitEval(
    op,
    `[...document.querySelectorAll('.card-title')].some(e => e.textContent === 'Mail reply')`,
  );
  await clickButton(op, 'Restore');
  await sleep(500);
  await evaluate(op, `location.hash = '#library', true`);
  const restored = await waitEval(
    op,
    `[...document.querySelectorAll('.card-title')].some(e => e.textContent === 'Mail reply')`,
  );
  check(
    'options: Trash lists the prompt and Restore brings it back',
    inTrash === true && restored === true,
  );

  // 6. Popup editor: a duplicate shortcut is flagged inline and nothing is saved.
  await clickButton(ps, 'New prompt');
  await waitEval(ps, `!!document.getElementById('pv-shortcut')`);
  await evaluate(
    ps,
    `(() => {
      const set = (el, v) => { el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); };
      set(document.querySelector('.editor-view input.input'), 'Dup');
      set(document.querySelector('.editor-view textarea.body-input'), 'dup body');
      set(document.getElementById('pv-shortcut'), 'smk');
      [...document.querySelectorAll('button')].find(b => b.textContent.trim() === 'Create prompt').click();
      return true;
    })()`,
  );
  const dupFlagged = await waitEval(
    ps,
    `document.getElementById('pv-shortcut').getAttribute('aria-invalid') === 'true' && !!document.querySelector('.editor-view')`,
  );
  check('editor: duplicate shortcut is flagged and blocks saving', dupFlagged === true);
  await clickButton(ps, 'Cancel');
  await sleep(300);

  // 7. Long content (20,000 characters) inserts intact.
  await clickButton(ps, 'New prompt');
  await waitEval(ps, `!!document.getElementById('pv-shortcut')`);
  await evaluate(
    ps,
    `(() => {
      const set = (el, v) => { el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); };
      set(document.querySelector('.editor-view input.input'), 'Long one');
      set(document.querySelector('.editor-view textarea.body-input'), 'x'.repeat(19990) + ' end-mark');
      [...document.querySelectorAll('button')].find(b => b.textContent.trim() === 'Create prompt').click();
      return true;
    })()`,
  );
  await waitEval(
    ps,
    `[...document.querySelectorAll('.card-title')].some(e => e.textContent === 'Long one')`,
  );
  await send('Page.bringToFront', {}, pg);
  await resetField(pg);
  await typeText(pg, '//long');
  await sleep(500);
  await key(pg, 'Tab', 'Tab', 9);
  const longOk = await waitEval(
    pg,
    `document.getElementById('ta').value.length === 19999 && document.getElementById('ta').value.endsWith(' end-mark')`,
  );
  check(
    'long prompt (20k chars) inserts intact',
    longOk === true,
    `${await evaluate(pg, `document.getElementById('ta').value.length`)} chars, ${await mode(pg)}`,
  );

  // 7b. Escape stays in force with more than 256 characters before the caret (PV-108).
  await resetField(pg);
  await evaluate(
    pg,
    `(() => { const t = document.getElementById('ta'); t.value = 'x'.repeat(300) + ' '; t.setSelectionRange(301, 301); return true; })()`,
  );
  await typeText(pg, '//lo');
  await waitEval(
    pg,
    `document.querySelector('[data-prompt-vault-host]')?.dataset.pvMode === 'list'`,
  );
  await key(pg, 'Escape', 'Escape', 27);
  await typeText(pg, 'n');
  await sleep(400);
  const stayedClosed = (await mode(pg)) !== 'list';
  check('Escape holds with 300 characters before the caret', stayedClosed, String(await mode(pg)));

  // 7c. A prompt whose only variable is {{clipboard}} stops at the form first (PV-105).
  await send('Browser.grantPermissions', {
    origin: `http://127.0.0.1:${pagePort}`,
    permissions: ['clipboardReadWrite', 'clipboardSanitizedWrite'],
  });
  await clickButton(ps, 'New prompt');
  await waitEval(ps, `!!document.getElementById('pv-shortcut')`);
  await evaluate(
    ps,
    `(() => {
      const set = (el, v) => { el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); };
      set(document.querySelector('.editor-view input.input'), 'Clip explain');
      set(document.querySelector('.editor-view textarea.body-input'), 'Explain: {{clipboard}}');
      [...document.querySelectorAll('button')].find(b => b.textContent.trim() === 'Create prompt').click();
      return true;
    })()`,
  );
  await waitEval(
    ps,
    `[...document.querySelectorAll('.card-title')].some(e => e.textContent === 'Clip explain')`,
  );
  await send('Page.bringToFront', {}, pg);
  await resetField(pg);
  await evaluate(pg, `navigator.clipboard.writeText('synthetic clip text').then(() => true)`);
  await typeText(pg, '//clip');
  await sleep(500);
  await key(pg, 'Tab', 'Tab', 9);
  const formFirst = await waitEval(
    pg,
    `document.querySelector('[data-prompt-vault-host]')?.dataset.pvMode === 'form'`,
  );
  const untouched = await evaluate(pg, `document.getElementById('ta').value`);
  // Focus is on Insert (no fields to fill): a real Enter press, with its "\r" keypress.
  await send(
    'Input.dispatchKeyEvent',
    { type: 'keyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, text: '\r' },
    pg,
  );
  await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter' }, pg);
  const inserted = await waitEval(
    pg,
    `document.getElementById('ta').value === 'Explain: synthetic clip text'`,
  );
  check(
    'clipboard-only prompt opens the form first, then inserts',
    formFirst === true && untouched === '//clip' && inserted === true,
    `${untouched} -> ${await evaluate(pg, `document.getElementById('ta').value`)}`,
  );
  await key(pg, 'Escape', 'Escape', 27);

  // 8. Settings: a new trigger works on an open page without reloading it.
  await evaluate(op, `location.hash = '#settings', true`);
  await waitEval(op, `!!document.querySelector('.trigger-input')`);
  await evaluate(
    op,
    `(() => { const i = document.querySelector('.trigger-input'); i.value = ';;'; i.dispatchEvent(new Event('input', { bubbles: true })); i.closest('.row').querySelector('button').click(); return true; })()`,
  );
  await sleep(800);
  await send('Page.bringToFront', {}, pg);
  await resetField(pg);
  await typeText(pg, ';;smo');
  await sleep(400);
  await key(pg, 'Tab', 'Tab', 9);
  const newTrigger = await waitEval(
    pg,
    `document.getElementById('ta').value === 'Hello from Prompt Vault, নমস্কার 👋'`,
  );
  check(
    'settings: a new trigger applies to open pages immediately',
    newTrigger === true,
    String(await evaluate(pg, `document.getElementById('ta').value`)),
  );
  await evaluate(
    op,
    `(() => { const i = document.querySelector('.trigger-input'); i.value = '//'; i.dispatchEvent(new Event('input', { bubbles: true })); i.closest('.row').querySelector('button').click(); return true; })()`,
  );
  await sleep(800);

  // 9. Blocklist: the site goes quiet immediately; removing it brings the trigger back.
  const addBlock = await evaluate(
    op,
    `(() => { const sec = [...document.querySelectorAll('section.panel')].find(s => /Turned off on these sites/.test(s.querySelector('h2')?.textContent ?? '')); const i = sec.querySelector('input'); i.value = 'http://127.0.0.1:${pagePort}/x'; i.dispatchEvent(new Event('input', { bubbles: true })); [...sec.querySelectorAll('button')].find(b => b.textContent.trim() === 'Add').click(); return true; })()`,
  );
  await sleep(900);
  await send('Page.bringToFront', {}, pg);
  await resetField(pg);
  await typeText(pg, '//smo');
  await sleep(600);
  const quiet = (await mode(pg)) !== 'list';
  check(
    'blocklist: a blocked site ignores the trigger',
    addBlock === true && quiet,
    String(await mode(pg)),
  );
  await evaluate(
    op,
    `(() => { const sec = [...document.querySelectorAll('section.panel')].find(s => /Turned off on these sites/.test(s.querySelector('h2')?.textContent ?? '')); const b = [...sec.querySelectorAll('.host-row button')].find(b => b.textContent.trim() === 'Remove'); b && b.click(); return !!b; })()`,
  );
  await sleep(900);
  await send('Page.bringToFront', {}, pg);
  await resetField(pg);
  await typeText(pg, '//smo');
  const unblocked = await waitEval(
    pg,
    `document.querySelector('[data-prompt-vault-host]')?.dataset.pvMode === 'list'`,
    3000,
  );
  check(
    'blocklist: removing the site restores the trigger',
    unblocked === true,
    String(await mode(pg)),
  );
  await key(pg, 'Escape', 'Escape', 27);

  // 9b. Per-site pause (Sites view): adding the site pauses inline suggestions there at once;
  // clearing the checkbox brings them back. Only the hostname is stored.
  await evaluate(op, `location.hash = '#sites', true`);
  await waitEval(op, `!!document.querySelector('.sites input[type="text"]')`);
  await evaluate(
    op,
    `(() => { const i = document.querySelector('.sites input[type="text"]'); i.value = '127.0.0.1'; i.dispatchEvent(new Event('input', { bubbles: true })); [...document.querySelectorAll('.sites button')].find(b => b.textContent.trim() === 'Add site').click(); return true; })()`,
  );
  const ruleShown = await waitEval(
    op,
    `!!document.querySelector('.sites input[type="checkbox"][aria-label="Pause suggestions on 127.0.0.1"]')`,
  );
  await sleep(700);
  await send('Page.bringToFront', {}, pg);
  await resetField(pg);
  await typeText(pg, '//smo');
  await sleep(600);
  const sitePaused = (await mode(pg)) !== 'list';
  check(
    'sites: pausing a site silences the trigger there',
    ruleShown === true && sitePaused,
    String(await mode(pg)),
  );
  await evaluate(
    op,
    `(() => { const c = document.querySelector('.sites input[type="checkbox"][aria-label="Pause suggestions on 127.0.0.1"]'); c.click(); return true; })()`,
  );
  await sleep(900);
  await send('Page.bringToFront', {}, pg);
  await resetField(pg);
  await typeText(pg, '//smo');
  const siteBack = await waitEval(
    pg,
    `document.querySelector('[data-prompt-vault-host]')?.dataset.pvMode === 'list'`,
    3000,
  );
  check('sites: un-pausing brings the trigger back', siteBack === true, String(await mode(pg)));
  await key(pg, 'Escape', 'Escape', 27);
  await evaluate(op, `location.hash = '#settings', true`);
  await waitEval(op, `!!document.querySelector('.trigger-input')`);

  // 10. Appearance: forcing the dark theme applies to the popup.
  await evaluate(
    op,
    `(() => { const sec = [...document.querySelectorAll('section.panel')].find(s => /Appearance/.test(s.querySelector('h2')?.textContent ?? '')); const sel = sec.querySelector('select'); sel.value = 'dark'; sel.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`,
  );
  await sleep(600);
  await evaluate(ps, `location.reload(), true`);
  const dark = await waitEval(
    ps,
    `document.documentElement.dataset.theme === 'dark' && getComputedStyle(document.body).backgroundColor !== 'rgb(244, 246, 245)'`,
  );
  check('settings: dark theme applies to the popup', dark === true);

  // 11. Security: a page script cannot drive the content script with synthetic events. If it
  // could, any site could type "//", press Tab and read prompt bodies out of its own field.
  await send('Page.bringToFront', {}, pg);
  const forged = await evaluate(
    pg,
    `(async () => {
      const wait = (ms) => new Promise((r) => setTimeout(r, ms));
      const t = document.getElementById('ta');
      t.focus(); t.value = '//smo'; t.setSelectionRange(5, 5);
      t.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: 'o' }));
      await wait(500);
      const opened = document.querySelector('[data-prompt-vault-host]')?.dataset.pvMode === 'list';
      t.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', code: 'Tab', bubbles: true, cancelable: true }));
      await wait(500);
      return JSON.stringify({ opened, value: t.value });
    })()`,
  );
  const forgedResult = JSON.parse(forged);
  check(
    'security: synthetic input and Tab from a page do nothing',
    !forgedResult.opened && forgedResult.value === '//smo',
    forged,
  );

  // While browse is open, events the page dispatches at our host must not reach it either.
  await resetField(pg);
  await openBrowse(ps, pg);
  await waitEval(
    pg,
    `document.querySelector('[data-prompt-vault-host]')?.dataset.pvMode === 'browse'`,
  );
  const hostForge = await evaluate(
    pg,
    `(async () => {
      const host = document.querySelector('[data-prompt-vault-host]');
      for (const key of ['Enter', 'Escape', 'Escape'])
        host.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, composed: true, cancelable: true }));
      await new Promise((r) => setTimeout(r, 500));
      return JSON.stringify({ mode: host.dataset.pvMode, value: document.getElementById('ta').value });
    })()`,
  );
  const hf = JSON.parse(hostForge);
  check(
    'security: keys a page dispatches at the in-page UI are ignored',
    hf.mode === 'browse' && hf.value === '',
    hostForge,
  );
  await key(pg, 'Escape', 'Escape', 27);
  await key(pg, 'Escape', 'Escape', 27);

  // 12. Lifecycle: after an update, the trigger works in a tab that was already open, without
  // reloading it, and only one copy is active. Loading the same unpacked path again is how
  // Chrome applies an update to a developer extension (same id, onInstalled "update").
  const { id: reloadedId } = await send('Extensions.loadUnpacked', { path: dist });
  await sleep(2500);
  const { targetInfos: afterReload } = await send('Target.getTargets');
  const swBack = afterReload.some((t) => t.type === 'service_worker' && t.url.includes(extId));
  await send('Page.bringToFront', {}, pg);
  await resetField(pg);
  await typeText(pg, '//smo');
  const afterUpdate = await waitEval(
    pg,
    `document.querySelector('[data-prompt-vault-host]')?.dataset.pvMode === 'list'`,
    4000,
  );
  await key(pg, 'Tab', 'Tab', 9);
  const insertedAfterUpdate = await waitEval(
    pg,
    `document.getElementById('ta').value === 'Hello from Prompt Vault, নমস্কার 👋'`,
  );
  const hosts = await evaluate(pg, `document.querySelectorAll('[data-prompt-vault-host]').length`);
  check(
    'lifecycle: after an update the trigger works in an already open tab',
    reloadedId === extId &&
      swBack &&
      afterUpdate === true &&
      insertedAfterUpdate === true &&
      hosts === 1,
    `same id ${reloadedId === extId}, worker ${swBack}, mode ${await mode(pg)}, hosts ${hosts}`,
  );
  void extId;
}

function onMessage(ev) {
  const msg = JSON.parse(ev.data);
  if (msg.id && pending.has(msg.id)) {
    const p = pending.get(msg.id);
    pending.delete(msg.id);
    if (msg.error) p.rej(new Error(`${p.method}: ${msg.error.message}`));
    else p.res(msg.result);
  }
}

try {
  const version = await json('/json/version');
  ws = new WebSocket(version.webSocketDebuggerUrl);
  await new Promise((r) => ws.addEventListener('open', r, { once: true }));
  ws.addEventListener('message', onMessage);

  const { id: extId } = await send('Extensions.loadUnpacked', { path: dist });
  check('extension loads unpacked', !!extId, extId);

  // Service worker comes up and onboarding opens on install.
  await sleep(1500);
  const { targetInfos } = await send('Target.getTargets');
  const sw = targetInfos.find((t) => t.type === 'service_worker' && t.url.includes(extId));
  check('service worker running', !!sw);
  const onboarding = targetInfos.find((t) => t.url.includes(`${extId}/src/onboarding/index.html`));
  check('onboarding opens on fresh install', !!onboarding);

  // Create a prompt through the real popup UI (opened as a tab).
  const { targetId: popupTarget } = await send('Target.createTarget', {
    url: `chrome-extension://${extId}/src/popup/index.html`,
  });
  const ps = await attach(popupTarget);
  check('popup renders', await waitEval(ps, `!!document.querySelector('.list-view')`));
  check(
    'popup is localized (no raw keys)',
    await evaluate(
      ps,
      `!/\\b[a-z]+[A-Z][a-zA-Z]+\\b/.test(document.querySelector('.list-view').innerText.replace(/Prompt Vault/g,''))`,
    ),
  );
  await evaluate(
    ps,
    `(() => { [...document.querySelectorAll('button')].find(b => b.textContent.trim() === 'New prompt').click(); return true; })()`,
  );
  await waitEval(ps, `!!document.querySelector('.editor-view')`);
  // The highlight layer sits behind the text box: both must use one line height, or each line
  // drifts a little further from its highlight (line 40 was about 25px off).
  await evaluate(
    ps,
    `(() => {
      const ta = document.querySelector('.editor-view textarea.body-input');
      ta.value = Array.from({ length: 40 }, (_v, i) => '{{v' + i + '}} line ' + (i + 1)).join('\\n');
      ta.dispatchEvent(new Event('input', { bubbles: true }));
      return true;
    })()`,
  );
  await waitEval(ps, `document.querySelectorAll('.editor-view .body-backdrop .tok').length === 40`);
  const metrics = await evaluate(
    ps,
    `(() => {
      const ta = document.querySelector('.editor-view textarea.body-input');
      const bd = document.querySelector('.editor-view .body-backdrop');
      const marks = bd.querySelectorAll('.tok');
      const taLH = parseFloat(getComputedStyle(ta).lineHeight);
      const bdLH = parseFloat(getComputedStyle(bd).lineHeight);
      const span = marks[marks.length - 1].getBoundingClientRect().top - marks[0].getBoundingClientRect().top;
      const probe = document.createElement('i');
      probe.style.color = 'var(--pv-border)';
      document.body.append(probe);
      const borderToken = getComputedStyle(probe).color;
      probe.remove();
      return {
        taLH,
        bdLH,
        marks: marks.length,
        drift: Math.round((span - 39 * taLH) * 10) / 10,
        border: getComputedStyle(ta).borderTopColor,
        borderToken,
      };
    })()`,
  );
  check(
    'editor: the text box and its highlight layer have the same computed line height',
    metrics.taLH === metrics.bdLH,
    `${metrics.taLH}px / ${metrics.bdLH}px`,
  );
  check(
    "editor: the text box keeps its visible border (not the highlight layer's transparent one)",
    metrics.border === metrics.borderToken,
    `${metrics.border} / ${metrics.borderToken}`,
  );
  check(
    'editor: the highlight of line 40 sits on line 40 of the text',
    metrics.marks === 40 && Math.abs(metrics.drift) < 1,
    `drift ${metrics.drift}px`,
  );
  await evaluate(
    ps,
    `(() => {
      const set = (el, v) => { el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); };
      set(document.querySelector('.editor-view input.input'), 'Smoke greeting');
      set(document.querySelector('.editor-view textarea.body-input'), 'Hello from Prompt Vault, নমস্কার 👋');
      set(document.getElementById('pv-shortcut'), 'smk');
      [...document.querySelectorAll('button')].find(b => b.textContent.trim() === 'Create prompt').click();
      return true;
    })()`,
  );
  check(
    'prompt created via popup editor',
    await waitEval(
      ps,
      `[...document.querySelectorAll('.card-title')].some(e => e.textContent === 'Smoke greeting')`,
    ),
  );

  // A second prompt with a fill-in variable.
  await evaluate(
    ps,
    `(() => { [...document.querySelectorAll('button')].find(b => b.textContent.trim() === 'New prompt').click(); return true; })()`,
  );
  await waitEval(ps, `!!document.querySelector('.editor-view')`);
  await evaluate(
    ps,
    `(() => {
      const set = (el, v) => { el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); };
      set(document.querySelector('.editor-view input.input'), 'Mail reply');
      set(document.querySelector('.editor-view textarea.body-input'), 'Dear {{name}}, thanks!');
      [...document.querySelectorAll('button')].find(b => b.textContent.trim() === 'Create prompt').click();
      return true;
    })()`,
  );
  await waitEval(
    ps,
    `[...document.querySelectorAll('.card-title')].some(e => e.textContent === 'Mail reply')`,
  );

  // Open the test page and use the trigger.
  const { targetId: pageTarget } = await send('Target.createTarget', {
    url: `http://127.0.0.1:${pagePort}/`,
  });
  const pg = await attach(pageTarget);
  await waitEval(pg, `document.readyState === 'complete'`);
  await send('Page.enable', {}, pg);
  await send('Page.bringToFront', {}, pg);
  await evaluate(pg, `document.getElementById('ta').focus(), true`);
  await typeText(pg, 'Note: //smo');
  const popupShown = await waitEval(pg, `!!document.querySelector('[data-prompt-vault-host]')`);
  check(
    'typing // opens the in-page popup (shadow host present)',
    popupShown === true,
    String(popupShown),
  );
  check(
    'shadow root is closed to the page',
    await evaluate(pg, `document.querySelector('[data-prompt-vault-host]')?.shadowRoot === null`),
  );
  await key(pg, 'Tab', 'Tab', 9);
  const inserted = await waitEval(
    pg,
    `document.getElementById('ta').value === 'Note: Hello from Prompt Vault, নমস্কার 👋'`,
  );
  check(
    'Tab inserts the prompt into a textarea',
    inserted === true,
    String(await evaluate(pg, `document.getElementById('ta').value`)),
  );

  // Native undo restores the typed trigger (execCommand path).
  await send(
    'Input.dispatchKeyEvent',
    { type: 'rawKeyDown', key: 'z', code: 'KeyZ', windowsVirtualKeyCode: 90, modifiers: 2 },
    pg,
  );
  await send(
    'Input.dispatchKeyEvent',
    { type: 'keyUp', key: 'z', code: 'KeyZ', windowsVirtualKeyCode: 90, modifiers: 2 },
    pg,
  );
  const undone = await waitEval(pg, `document.getElementById('ta').value === 'Note: //smo'`, 2000);
  check(
    'Ctrl+Z undoes the insertion (lands on the undo stack)',
    undone === true,
    String(await evaluate(pg, `document.getElementById('ta').value`)),
  );

  // contenteditable + Bangla text before the trigger.
  await evaluate(pg, `document.getElementById('ce').focus(), true`);
  await typeText(pg, 'আমি //smo');
  await sleep(400);
  await key(pg, 'Tab', 'Tab', 9);
  const ceOk = await waitEval(
    pg,
    `document.getElementById('ce').textContent.replace(/\\u00a0/g,' ') === 'আমি Hello from Prompt Vault, নমস্কার 👋'`,
  );
  check(
    'Tab inserts into contenteditable after Bangla text',
    ceOk === true,
    String(await evaluate(pg, `document.getElementById('ce').textContent`)),
  );

  // Password fields are never touched.
  await evaluate(pg, `document.getElementById('pw').focus(), true`);
  await typeText(pg, '//smo');
  await sleep(400);
  await key(pg, 'Tab', 'Tab', 9);
  await sleep(200);
  check(
    'password field is ignored',
    (await evaluate(pg, `document.getElementById('pw').value`)) === '//smo',
  );

  // Expander: //smk + space.
  await evaluate(
    pg,
    `(() => { const t = document.getElementById('ta'); t.value=''; t.focus(); return true; })()`,
  );
  await typeText(pg, '//smk ');
  const expanded = await waitEval(
    pg,
    `document.getElementById('ta').value === 'Hello from Prompt Vault, নমস্কার 👋'`,
    3000,
  );
  check(
    'text expander (//shortcut + space)',
    expanded === true,
    String(await evaluate(pg, `document.getElementById('ta').value`)),
  );

  // SEC-01: the page's own script types the trigger with execCommand (trusted input events, no
  // key press, no user gesture). Neither the expander nor the list may react, or the page could
  // read prompt bodies back out of its own field. Waits out the window after the real typing.
  await sleep(1500);
  await send(
    'Runtime.evaluate',
    {
      expression: `(() => { const t = document.getElementById('ta'); t.value=''; t.focus(); document.execCommand('insertText', false, '//smk '); return true; })()`,
      userGesture: false,
    },
    pg,
  );
  await sleep(1500);
  const pageTyped = await evaluate(pg, `document.getElementById('ta').value`);
  const pageMode = await mode(pg);
  check(
    'page script typing the trigger with execCommand expands nothing and opens no list',
    pageTyped === '//smk ' && pageMode !== 'list',
    `value ${JSON.stringify(pageTyped)}, mode ${pageMode}`,
  );

  // Fill-in form on a page that steals typing ("type to focus composer"), like ChatGPT.
  await evaluate(
    pg,
    `(() => { const c = document.getElementById('chat'); c.value=''; c.focus(); return true; })()`,
  );
  await typeText(pg, '//mail');
  await sleep(400);
  await key(pg, 'Tab', 'Tab', 9);
  await sleep(500);
  await typeText(pg, 'Karim');
  const stolen = await evaluate(pg, `document.getElementById('chat').value`);
  check(
    'form typing is not stolen by a page "type to focus" handler',
    stolen === '//mail',
    JSON.stringify(stolen),
  );
  await key(pg, 'Enter', 'Enter', 13);
  const filled = await waitEval(
    pg,
    `document.getElementById('chat').value === 'Dear Karim, thanks!'`,
  );
  check(
    'form value inserted on that page',
    filled === true,
    String(await evaluate(pg, `document.getElementById('chat').value`)),
  );

  // Usage recorded (popup shows "used 3 times" for the first prompt after a refresh). The popup
  // tab is brought to the front first: a background tab renders nothing, and list rows outside
  // the rendered area (content-visibility: auto) have no innerText until they are painted.
  await send('Page.bringToFront', {}, ps);
  await evaluate(ps, `location.reload(), true`);
  await sleep(800);
  const used = await waitEval(ps, `/used 3 times/i.test(document.body.innerText)`, 3000);
  check('usage recorded through the service worker', used === true);

  // Side panel page renders.
  const { targetId: spTarget } = await send('Target.createTarget', {
    url: `chrome-extension://${extId}/src/sidepanel/index.html`,
  });
  const sp = await attach(spTarget);
  check(
    'side panel renders',
    await waitEval(
      sp,
      `document.body.dataset.surface === 'sidepanel' && !!document.querySelector('.list-view')`,
    ),
  );

  // Copy on a prompt with a fill-in opens the "Fill in and copy" form (a real modal <dialog>):
  // Escape closes it with focus back on Copy, and the filled text reaches the clipboard.
  await send('Browser.grantPermissions', {
    origin: `chrome-extension://${extId}`,
    permissions: ['clipboardReadWrite', 'clipboardSanitizedWrite'],
  });
  await send('Page.bringToFront', {}, sp);
  await send('Emulation.setFocusEmulationEnabled', { enabled: true }, sp);
  await clickButton(sp, 'New prompt');
  await waitEval(sp, `!!document.querySelector('.editor-view')`);
  await evaluate(
    sp,
    `(() => {
      const set = (el, v) => { el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); };
      set(document.querySelector('.editor-view input.input'), 'Fill copy check');
      set(document.querySelector('.editor-view textarea.body-input'), 'Dear {{name}}, thanks!');
      [...document.querySelectorAll('button')].find(b => b.textContent.trim() === 'Create prompt').click();
      return true;
    })()`,
  );
  const mailCopy = `[...document.querySelectorAll('.card')].find(c => c.querySelector('.card-title')?.textContent === 'Fill copy check')?.querySelector('button[aria-label="Copy text"]')`;
  await waitEval(sp, `!!${mailCopy}`);
  await evaluate(sp, `navigator.clipboard.writeText('pv-before').then(() => true)`);
  await evaluate(sp, `${mailCopy}.click(), true`);
  const formOpen = await waitEval(
    sp,
    `(() => { const d = document.querySelector('dialog.fill-dialog'); return !!d && d.open && d.matches(':modal') && d.contains(document.activeElement) && document.activeElement.matches('input'); })()`,
  );
  check('side panel: Copy on a prompt with {{name}} opens the fill-in form', formOpen === true);
  await key(sp, 'Escape', 'Escape', 27);
  const escaped = await waitEval(
    sp,
    `!document.querySelector('dialog.fill-dialog') && document.activeElement === ${mailCopy}`,
  );
  const clipAfterEsc = await evaluate(sp, `navigator.clipboard.readText()`);
  check(
    'side panel: Escape closes the form, focus returns to Copy, nothing is copied',
    escaped === true && clipAfterEsc === 'pv-before',
    JSON.stringify([escaped, clipAfterEsc]),
  );
  await evaluate(sp, `${mailCopy}.click(), true`);
  await waitEval(sp, `!!document.querySelector('dialog.fill-dialog input')`);
  await typeText(sp, 'Rahim');
  await evaluate(
    sp,
    `[...document.querySelectorAll('dialog.fill-dialog button')].find(b => b.textContent.trim() === 'Fill in and copy').click(), true`,
  );
  await waitEval(sp, `!document.querySelector('dialog.fill-dialog')`);
  const filledClip = await evaluate(sp, `navigator.clipboard.readText()`);
  check(
    'side panel: "Fill in and copy" puts the filled text on the clipboard',
    filledClip === 'Dear Rahim, thanks!',
    JSON.stringify(filledClip),
  );

  // Options page renders every view without errors.
  const { targetId: opTarget } = await send('Target.createTarget', {
    url: `chrome-extension://${extId}/src/options/index.html`,
  });
  const op = await attach(opTarget);
  await waitEval(op, `document.readyState === 'complete'`);
  const views = [
    'library',
    'pinned',
    'unused',
    'trash',
    'templates',
    'blocks',
    'variables',
    'workflows',
    'playground',
    'health',
    'insights',
    'categories',
    'sites',
    'settings',
    'data',
    'privacy',
    'about',
  ];
  const errors = [];
  for (const v of views) {
    await evaluate(op, `location.hash = '#${v}', true`);
    await sleep(250);
    const ok = await evaluate(
      op,
      `document.body.innerText.length > 50 && !/undefined|NaN|\\[object/.test(document.body.innerText)`,
    );
    if (!ok) errors.push(v);
  }
  check('options: all views render cleanly', errors.length === 0, errors.join(','));

  await flows({ extId, ps, pg, op });

  // Bangla UI: chrome.i18n follows the browser UI language, so load the extension into a
  // second browser started with a Bangla UI and check the pages render the bn catalogue.
  await runBangla();
} catch (err) {
  check('smoke run', false, err.stack ?? String(err));
} finally {
  try {
    ws?.close();
  } catch {}
  chrome.kill('SIGKILL');
  server.close();
  await sleep(300);
  rmSync(profile, { recursive: true, force: true });
  const failed = results.filter((r) => !r.ok).length;
  console.log(`\n${results.length - failed}/${results.length} checks passed`);
  process.exit(failed ? 1 : 0);
}
