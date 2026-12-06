// Real-browser end-to-end smoke test for the BUILT extension (dist/). Zero dependencies: it
// drives a local Chrome over the DevTools protocol with Node's global WebSocket, loads the
// extension unpacked (Extensions.loadUnpacked), creates a prompt through the real popup UI and
// exercises the content script on a local page (textarea, contenteditable, password field,
// expander, undo), then checks the side panel and options pages — once in English and once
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
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  — ${detail}` : ''}`);
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const page = `<!doctype html><html><head><title>Smoke</title></head><body style="font:16px sans-serif">
<textarea id="ta" style="width:600px;height:120px"></textarea>
<div id="ce" contenteditable="true" style="width:600px;min-height:60px;border:1px solid #999"></div>
<input id="pw" type="password">
<textarea id="chat" style="width:600px;height:60px"></textarea>
<script>
  // Mimics chat apps (e.g. ChatGPT) that redirect typing to their composer whenever
  // document.activeElement is not an input — which is how a closed-shadow UI looks to them.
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
    const { id } = await send('Extensions.loadUnpacked', { path: dist });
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
  await evaluate(
    ps,
    `(() => {
      const set = (el, v) => { el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); };
      set(document.querySelector('.editor-view input.input'), 'Smoke greeting');
      set(document.querySelector('.editor-view textarea.body-input'), 'Hello from Prompt Vault — নমস্কার 👋');
      const sc = [...document.querySelectorAll('.editor-view input')].find(i => /shortcut/i.test(i.closest('.form-row, label, div')?.textContent ?? '') && i !== document.querySelector('.editor-view input.input'));
      if (sc) set(sc, 'smk');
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
    `document.getElementById('ta').value === 'Note: Hello from Prompt Vault — নমস্কার 👋'`,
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
    `document.getElementById('ce').textContent.replace(/\\u00a0/g,' ') === 'আমি Hello from Prompt Vault — নমস্কার 👋'`,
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
    `document.getElementById('ta').value === 'Hello from Prompt Vault — নমস্কার 👋'`,
    3000,
  );
  check(
    'text expander (//shortcut + space)',
    expanded === true,
    String(await evaluate(pg, `document.getElementById('ta').value`)),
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

  // Usage recorded (popup shows "used 3 times" for the first prompt after a refresh).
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

  // Options page renders every view without errors.
  const { targetId: opTarget } = await send('Target.createTarget', {
    url: `chrome-extension://${extId}/src/options/index.html`,
  });
  const op = await attach(opTarget);
  await waitEval(op, `document.readyState === 'complete'`);
  const views = ['library', 'pinned', 'unused', 'trash', 'categories', 'settings', 'data', 'about'];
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
