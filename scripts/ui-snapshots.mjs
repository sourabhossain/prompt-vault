// Visual snapshots of every surface of the BUILT extension (dist/), for design review and
// visual QA. Zero dependencies: drives a local Chrome over the DevTools protocol.
//
// Usage: npm run build && node scripts/ui-snapshots.mjs [outDir] [--lang=bn]
// Writes PNGs for: popup (empty, list, editor), side panel, every options view, onboarding,
// and the in-page UI (list, browse, form, toast) on light and dark pages, each in light and
// dark color schemes.
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const args = process.argv.slice(2);
const lang = (args.find((a) => a.startsWith('--lang=')) ?? '--lang=en').slice(7);
const outDir = resolve(args.find((a) => !a.startsWith('--')) ?? 'snapshots');
const dist = resolve('dist');
const CHROME = process.env.CHROME_PATH ?? '/usr/bin/google-chrome';
const port = 9800 + Math.floor(Math.random() * 400);
const profile = mkdtempSync(join(tmpdir(), 'pv-shots-'));
mkdirSync(outDir, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const pageHtml = (dark) => `<!doctype html><html><head><meta charset="utf-8"><title>Compose</title>
<style>
  body { margin: 0; font: 15px/1.5 system-ui, sans-serif; background: ${dark ? '#202124' : '#ffffff'}; color: ${dark ? '#e8eaed' : '#1f1f1f'}; }
  main { max-width: 760px; margin: 120px auto; padding: 0 24px; }
  h1 { font-weight: 500; font-size: 26px; text-align: center; margin-bottom: 28px; }
  .composer { border: 1px solid ${dark ? '#3c4043' : '#d9d9d9'}; border-radius: 24px; padding: 14px 18px; background: ${dark ? '#2b2c2f' : '#fff'}; }
  textarea { width: 100%; border: 0; outline: 0; resize: none; font: inherit; background: transparent; color: inherit; height: 52px; }
</style></head><body><main><h1>What should we write today?</h1>
<div class="composer"><textarea id="ta" placeholder="Message"></textarea></div></main></body></html>`;

const server = createServer((req, res) => {
  res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
  res.end(pageHtml(req.url?.includes('dark')));
}).listen(0);
const pagePort = server.address().port;

const chrome = spawn(
  CHROME,
  [
    '--headless=new',
    `--remote-debugging-port=${port}`,
    `--user-data-dir=${profile}`,
    '--enable-unsafe-extension-debugging',
    `--lang=${lang}`,
    '--no-first-run',
    '--disable-gpu',
    '--hide-scrollbars',
    '--force-device-scale-factor=2',
    'about:blank',
  ],
  { stdio: 'ignore', env: { ...process.env, LANGUAGE: lang } },
);

let ws;
let nextId = 1;
const pending = new Map();
const send = (method, params = {}, sessionId) =>
  new Promise((res, rej) => {
    const id = nextId++;
    pending.set(id, { res, rej, method });
    ws.send(JSON.stringify({ id, method, params, sessionId }));
  });

async function connect() {
  for (let i = 0; i < 60; i++) {
    try {
      const v = await (await fetch(`http://127.0.0.1:${port}/json/version`)).json();
      ws = new WebSocket(v.webSocketDebuggerUrl);
      await new Promise((r) => ws.addEventListener('open', r, { once: true }));
      ws.addEventListener('message', (ev) => {
        const msg = JSON.parse(ev.data);
        const p = msg.id && pending.get(msg.id);
        if (!p) return;
        pending.delete(msg.id);
        if (msg.error) p.rej(new Error(`${p.method}: ${msg.error.message}`));
        else p.res(msg.result);
      });
      return;
    } catch {
      await sleep(200);
    }
  }
  throw new Error('chrome did not start');
}

async function open(url, { width, height, scheme = 'light' }) {
  const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
  await send('Runtime.enable', {}, sessionId);
  await send('Page.enable', {}, sessionId);
  await send(
    'Emulation.setDeviceMetricsOverride',
    { width, height, deviceScaleFactor: 2, mobile: false },
    sessionId,
  );
  await send(
    'Emulation.setEmulatedMedia',
    { features: [{ name: 'prefers-color-scheme', value: scheme }] },
    sessionId,
  );
  await send('Page.navigate', { url }, sessionId);
  await sleep(900);
  return { sessionId, targetId };
}

async function evaluate(sessionId, expression) {
  const r = await send(
    'Runtime.evaluate',
    { expression, awaitPromise: true, returnByValue: true, userGesture: true },
    sessionId,
  );
  if (r.exceptionDetails)
    throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
  return r.result.value;
}

async function waitFor(sessionId, expression, timeout = 5000) {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    if ((await evaluate(sessionId, expression).catch(() => false)) === true) return true;
    await sleep(100);
  }
  return false;
}

async function shot(sessionId, name) {
  const { data } = await send('Page.captureScreenshot', { format: 'png' }, sessionId);
  writeFileSync(join(outDir, `${name}.png`), Buffer.from(data, 'base64'));
  console.log('wrote', name);
}

async function typeText(sessionId, text) {
  for (const ch of text) {
    await send('Input.dispatchKeyEvent', { type: 'keyDown', text: ch, key: ch }, sessionId);
    await send('Input.dispatchKeyEvent', { type: 'keyUp', key: ch }, sessionId);
    await sleep(20);
  }
}

async function key(sessionId, k, code, vk) {
  await send(
    'Input.dispatchKeyEvent',
    { type: 'rawKeyDown', key: k, code, windowsVirtualKeyCode: vk },
    sessionId,
  );
  await send(
    'Input.dispatchKeyEvent',
    { type: 'keyUp', key: k, code, windowsVirtualKeyCode: vk },
    sessionId,
  );
}

const close = (targetId) => send('Target.closeTarget', { targetId }).catch(() => undefined);

try {
  await connect();
  const { id } = await send('Extensions.loadUnpacked', { path: dist });
  const ext = (p) => `chrome-extension://${id}/${p}`;
  await sleep(1200);

  // Onboarding (fresh install) before seeding.
  for (const scheme of ['light', 'dark']) {
    const o = await open(ext('src/onboarding/index.html'), { width: 1280, height: 900, scheme });
    await shot(o.sessionId, `onboarding-${scheme}`);
    await close(o.targetId);
  }
  const empty = await open(ext('src/popup/index.html'), { width: 380, height: 600 });
  await shot(empty.sessionId, 'popup-empty-light');
  await close(empty.targetId);

  // Seed: install both starter packs from Options → Data, plus a variable prompt.
  const seed = await open(ext('src/options/index.html#data'), { width: 1280, height: 900 });
  await waitFor(seed.sessionId, `document.querySelectorAll('.pack button').length > 0`);
  await evaluate(
    seed.sessionId,
    `(async () => { for (const b of [...document.querySelectorAll('.pack button')]) { b.click(); await new Promise(r => setTimeout(r, 600)); } return true; })()`,
  );
  await sleep(800);
  await close(seed.targetId);

  // An extension page used to message tabs (the command path is not dispatchable headless).
  const helper = await open(ext('src/options/index.html#about'), { width: 800, height: 600 });

  for (const scheme of ['light', 'dark']) {
    const p = await open(ext('src/popup/index.html'), { width: 380, height: 600, scheme });
    await waitFor(p.sessionId, `document.querySelectorAll('.card').length > 2`);
    await shot(p.sessionId, `popup-list-${scheme}`);
    const box = await evaluate(
      p.sessionId,
      `(() => { const r = document.querySelectorAll('.card')[1].getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`,
    );
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: box.x, y: box.y }, p.sessionId);
    await sleep(250);
    await shot(p.sessionId, `popup-hover-${scheme}`);
    await evaluate(
      p.sessionId,
      `(() => { document.querySelector('.header-actions .btn.primary').click(); return true; })()`,
    );
    await sleep(500);
    await shot(p.sessionId, `popup-editor-${scheme}`);
    await close(p.targetId);

    const sp = await open(ext('src/sidepanel/index.html'), { width: 400, height: 860, scheme });
    await shot(sp.sessionId, `sidepanel-${scheme}`);
    await close(sp.targetId);

    for (const view of [
      'library',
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
    ]) {
      const o = await open(ext(`src/options/index.html#${view}`), {
        width: 1280,
        height: 860,
        scheme,
      });
      if (view === 'library') {
        await evaluate(
          o.sessionId,
          `(() => { const c = document.querySelector('.card'); c && c.click(); return true; })()`,
        );
        await sleep(400);
      }
      await shot(o.sessionId, `options-${view}-${scheme}`);
      await close(o.targetId);
    }

    // In-page UI on a light and a dark page.
    for (const page of ['light', 'dark']) {
      const pg = await open(`http://127.0.0.1:${pagePort}/${page}`, {
        width: 1100,
        height: 760,
        scheme,
      });
      await evaluate(pg.sessionId, `document.getElementById('ta').focus(), true`);
      await sleep(300);
      await typeText(pg.sessionId, '//');
      await sleep(600);
      await shot(pg.sessionId, `inpage-list-${page}page-${scheme}`);
      await typeText(pg.sessionId, 'rev');
      await sleep(500);
      await shot(pg.sessionId, `inpage-filtered-${page}page-${scheme}`);
      await key(pg.sessionId, 'Escape', 'Escape', 27);
      await evaluate(
        pg.sessionId,
        `(() => { const t = document.getElementById('ta'); t.value=''; t.focus(); return true; })()`,
      );
      // Fill-in form: pick "Daily stand-up" (three fields, one with a default).
      await typeText(pg.sessionId, '//stand');
      await sleep(500);
      await key(pg.sessionId, 'Tab', 'Tab', 9);
      await sleep(700);
      await typeText(pg.sessionId, 'Shipped the redesign');
      await sleep(200);
      await shot(pg.sessionId, `inpage-form-${page}page-${scheme}`);
      await key(pg.sessionId, 'Escape', 'Escape', 27);
      await sleep(200);
      // Browse (the keyboard-shortcut surface) via the same message the command sends.
      await evaluate(
        pg.sessionId,
        `(() => { const t = document.getElementById('ta'); t.value=''; t.focus(); return true; })()`,
      );
      await send('Page.bringToFront', {}, pg.sessionId);
      await evaluate(
        helper.sessionId,
        `(async () => { const tabs = await chrome.tabs.query({}); const tab = tabs.find(t => (t.url || '').includes('127.0.0.1:${pagePort}/${page}')); await chrome.tabs.sendMessage(tab.id, { type: 'OPEN_BROWSE' }); return true; })()`,
      );
      await sleep(700);
      await key(pg.sessionId, 'ArrowDown', 'ArrowDown', 40);
      await sleep(300);
      await shot(pg.sessionId, `inpage-browse-${page}page-${scheme}`);
      await close(pg.targetId);
    }
  }

  // Responsive set (light): narrow and wide side panel, the options library on a small laptop and
  // below the 900px breakpoint. Each capture also reports horizontal overflow and whether the page
  // itself scrolls (a second scrollbar next to the list's own).
  const layout = `(() => { const d = document.documentElement; const clip = Math.max(0, ...[...document.querySelectorAll('.panes > *, #app > *, .header > *')].map((e) => Math.round(e.getBoundingClientRect().right - innerWidth))); return JSON.stringify({ hOverflow: d.scrollWidth - d.clientWidth, clip, pageScroll: d.scrollHeight - d.clientHeight }); })()`;
  const responsive = [
    ['sidepanel-320', 'src/sidepanel/index.html', 320, 800],
    ['sidepanel-560', 'src/sidepanel/index.html', 560, 800],
    ['options-library-1024', 'src/options/index.html#library', 1024, 700],
    ['options-library-760', 'src/options/index.html#library', 760, 900],
  ];
  for (const [name, url, width, height] of responsive) {
    const o = await open(ext(url), { width, height });
    await waitFor(o.sessionId, `document.querySelectorAll('.card').length > 2`);
    if (name.startsWith('options')) {
      await evaluate(
        o.sessionId,
        `(() => { document.querySelector('.card')?.click(); return true; })()`,
      );
      await sleep(400);
    }
    console.log('layout', name, await evaluate(o.sessionId, layout));
    await shot(o.sessionId, `responsive-${name}`);
    await close(o.targetId);
  }
} catch (err) {
  console.error('ERR', err.stack ?? err);
  process.exitCode = 1;
} finally {
  try {
    ws?.close();
  } catch {}
  chrome.kill('SIGKILL');
  server.close();
  await sleep(300);
  rmSync(profile, { recursive: true, force: true });
}
