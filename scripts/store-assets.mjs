// Chrome Web Store assets from the BUILT extension (dist/): five 1280x800 screenshots, the
// 440x280 small promo tile and the 1400x560 marquee, in English or Bangla. Every product
// surface in them is the real extension running in Chrome: the in-page UI opens on a neutral
// demo page served here, and extension pages are captured, then framed with a headline.
//
// Usage: npm run build && node scripts/store-assets.mjs [outDir] [--lang=en|bn]
// Needs Chrome (CHROME_PATH to override) and python3 with Pillow (drops the alpha channel the
// store rejects).
import { spawn, spawnSync } from 'node:child_process';
import { createServer } from 'node:http';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const args = process.argv.slice(2);
const lang = (args.find((a) => a.startsWith('--lang=')) ?? '--lang=en').slice(7);
const outDir = resolve(args.find((a) => !a.startsWith('--')) ?? `store-assets/${lang}`);
const rawDir = mkdtempSync(join(tmpdir(), 'pv-store-raw-')); // intermediate captures
const dist = resolve('dist');
const CHROME = process.env.CHROME_PATH ?? '/usr/bin/google-chrome';
const port = 9800 + Math.floor(Math.random() * 400);
const profile = mkdtempSync(join(tmpdir(), 'pv-store-'));
mkdirSync(outDir, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const bn = lang === 'bn';

// ---- Copy ----------------------------------------------------------------------------------
const COPY = bn
  ? {
      hero: [
        'আপনার সেরা প্রম্পট, যেকোনো টেক্সট বক্সে',
        'যেখানে লেখেন সেখানে // টাইপ করুন, তারপর পছন্দেরটি বেছে Tab চাপুন।',
      ],
      form: [
        'ফাঁকা ঘর পূরণ করুন, তারপর বসিয়ে দিন',
        '{{নাম}}-এর মতো ঘরগুলো একটি ছোট ফর্ম হয়ে আসে, ডিফল্ট মান আর বিকল্পসহ।',
      ],
      browse: [
        'এক শর্টকাটে পুরো লাইব্রেরি',
        'Alt+Shift+P চাপলে যেকোনো পেজে সব প্রম্পট খুঁজে বসাতে পারবেন।',
      ],
      popup: [
        'টুলবার থেকেই খুঁজুন আর পিন করুন',
        'টুলবার বা সাইড প্যানেল থেকে খুঁজুন, পিন করুন, কপি করুন। ভুল করে মুছলে Undo আছে।',
      ],
      editor: [
        'প্রম্পটের জন্যই বানানো এডিটর',
        'ফাঁকা ঘরগুলো রঙে আলাদা দেখায়, টোকেন গোনা হয়, আর আগের সংস্করণ ফিরিয়ে আনা যায়।',
      ],
      tile: 'যেকোনো বক্সে // টাইপ করে প্রম্পট বসান',
      marquee: [
        'আপনার সেরা প্রম্পট, যেকোনো টেক্সট বক্সে',
        'অ্যাকাউন্ট লাগে না, সার্ভার নেই। Chrome Sync দিয়ে আপনার ডিভাইসগুলোতে থাকে।',
      ],
      to: 'প্রাপক',
      subject: 'বিষয়',
      subjectText: 'আজকের মিটিং',
      window: 'নতুন বার্তা',
    }
  : {
      hero: [
        'Your best prompts, in any text box',
        'Type // wherever you write. Pick one with the arrow keys and press Tab.',
      ],
      form: [
        'Fill in the blanks, then insert',
        'Placeholders like {{name}} become a small form, with defaults and choices.',
      ],
      browse: [
        'Your whole library, one shortcut away',
        'Press Alt+Shift+P on any page to search every prompt and insert it.',
      ],
      popup: [
        'Search and pin from the toolbar',
        'The same library lives in the popup and the side panel, with Undo for every delete.',
      ],
      editor: [
        'An editor made for prompts',
        'Placeholders stand out, tokens are counted, and earlier versions are kept so you can go back.',
      ],
      tile: 'Type // to reuse your prompts anywhere',
      marquee: [
        'Your best prompts, in any text box',
        'No account and no server. Your library syncs through Chrome.',
      ],
      to: 'To',
      subject: 'Subject',
      subjectText: 'Notes from today',
      window: 'New message',
    };

// ---- Design tokens for the frames (the product's own palette and type) ----------------------
const fonts = readdirSync(join(dist, 'assets')).filter((f) => f.endsWith('.woff2'));
const fontFace = fonts
  .map(
    (f) =>
      `@font-face{font-family:'PV Anek';font-weight:100 800;font-display:block;src:url('/font/${f}') format('woff2');${
        f.includes('bengali')
          ? 'unicode-range:U+0951-0952,U+0964-0965,U+0980-09FE,U+1CD0,U+1CD5-1CD6,U+1CD8,U+1CE1,U+1CEA,U+1CED,U+1CF2,U+1CF5-1CF7,U+200C-200D,U+20B9,U+25CC,U+A8F1;'
          : ''
      }}`,
  )
  .join('\n');
const BASE_CSS = `${fontFace}
*{box-sizing:border-box}
html,body{margin:0;height:100%}
body{background:#f4f6f5;color:#142019;font-family:'PV Anek',system-ui,sans-serif;overflow:hidden;
  -webkit-font-smoothing:antialiased;font-variation-settings:'wdth' 100}
.copy{position:absolute;left:72px;top:0;bottom:0;width:388px;display:flex;flex-direction:column;justify-content:center}
.brand{position:absolute;left:72px;bottom:56px;display:flex;align-items:center;gap:10px;font-weight:600;font-size:17px;color:#142019}
.brand img{width:28px;height:28px;border-radius:7px}
h1{font-weight:620;font-size:${bn ? 44 : 46}px;line-height:${bn ? 1.22 : 1.08};letter-spacing:${bn ? 0 : -0.012}em;margin:0 0 20px;text-wrap:balance}
p.sub{font-size:19px;line-height:${bn ? 1.6 : 1.5};color:#4f5b55;margin:0;max-width:360px;text-wrap:pretty}
code,kbd{font-family:inherit;font-weight:600;color:#00684a;background:#e3f1eb;border-radius:6px;padding:1px 7px;white-space:nowrap}
.stage{position:absolute;top:0;bottom:0;right:0;left:520px}
.window{position:absolute;background:#fff;border:1px solid #dce2df;border-radius:14px;
  box-shadow:0 1px 2px rgba(16,32,25,.06),0 24px 60px -24px rgba(16,32,25,.22);overflow:hidden}
.shot{display:block}
`;
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
// Headline and subline; `//`, `{{...}}` and key names render as the product's own key chips.
const rich = (s) =>
  esc(s).replace(/(\/\/|\{\{[^}]+\}\}|Alt\+Shift\+P|\bTab\b)/g, (m) =>
    m === 'Tab' || m.startsWith('Alt') ? `<kbd>${m}</kbd>` : `<code>${m}</code>`,
  );
const copyBlock = ([title, sub]) =>
  `<div class="copy"><h1>${esc(title)}</h1><p class="sub">${rich(sub)}</p></div>
   <div class="brand"><img src="/icon.png" alt="">Prompt Vault</div>`;

// A neutral composer (no real product's look) where the real in-page UI opens.
const composer = (
  key,
  { width = 1280, compact = false } = {},
) => `<!doctype html><html lang="${lang}"><head><meta charset="utf-8"><title>Compose</title>
<style>${BASE_CSS}
.window{left:560px;top:${compact ? 56 : 96}px;width:${width - 560 + 40}px;bottom:-40px}
.bar{height:52px;display:flex;align-items:center;padding:0 22px;border-bottom:1px solid #e6ebe8;font-weight:600;font-size:15px;color:#142019}
.row{display:flex;gap:14px;padding:13px 22px;border-bottom:1px solid #eef1ef;font-size:15px;color:#4f5b55}
.row b{font-weight:500;color:#8a948f;min-width:64px}
textarea{display:block;width:100%;height:520px;border:0;outline:0;resize:none;padding:18px 22px;
  font:16px/1.6 system-ui,'Noto Sans Bengali',sans-serif;color:#142019;background:#fff}
</style></head><body>
${copyBlock(COPY[key])}
<div class="window"><div class="bar">${esc(COPY.window)}</div>
${
  compact
    ? ''
    : `<div class="row"><b>${esc(COPY.to)}</b>team@example.com</div>
<div class="row"><b>${esc(COPY.subject)}</b>${esc(COPY.subjectText)}</div>`
}
<textarea id="ta" spellcheck="false"></textarea></div>
</body></html>`;

// A frame around a captured extension page.
const framed = (
  key,
  img,
  { left, top, width, height, radius = 14 },
) => `<!doctype html><html lang="${lang}"><head><meta charset="utf-8">
<style>${BASE_CSS}</style></head><body>${copyBlock(COPY[key])}
<div class="window" style="left:${left}px;top:${top}px;width:${width}px;height:${height}px;border-radius:${radius}px">
<img class="shot" src="/raw/${img}" style="width:${width}px"></div></body></html>`;

// The tile sits in a grid of other tiles on white, so it is the one place the green fills the
// field; the // mark is drawn as the logo's two strokes.
const tile = () => `<!doctype html><html><head><meta charset="utf-8"><style>${BASE_CSS}
body{background:#00684a;color:#fff}
.t{position:absolute;inset:0;padding:38px 40px 34px;display:flex;flex-direction:column;justify-content:space-between}
.mark{display:flex;gap:16px;height:84px;align-items:flex-end}
.mark i{display:block;width:13px;height:92px;background:#fff;border-radius:3px;transform:skewX(-28deg);transform-origin:bottom}
.n{font-weight:650;font-size:40px;letter-spacing:-.01em;line-height:1}
.s{font-size:${bn ? 18 : 19}px;line-height:1.4;color:#cfe6dc;margin-top:10px;max-width:340px}
.s code{background:rgba(255,255,255,.14);color:#fff}
</style></head><body><div class="t"><div class="mark" style="padding-left:22px"><i></i><i></i></div><div><div class="n">Prompt Vault</div><div class="s">${rich(COPY.tile)}</div></div></div></body></html>`;

// ---- Server --------------------------------------------------------------------------------
const pages = {
  '/hero': () => composer('hero'),
  '/form': () => composer('form'),
  '/browse': () => composer('browse'),
  '/marquee': () => composer('marquee', { width: 1400, compact: true }),
  '/popup': () => framed('popup', 'popup.png', { left: 660, top: 100, width: 380, height: 600 }),
  '/editor': () => {
    // The editor pane, cropped by the frame's bottom edge, at its real size.
    const { width } = JSON.parse(readFileSync(join(rawDir, 'editor.json'), 'utf8'));
    return framed('editor', 'editor.png', {
      left: Math.max(520, 520 + Math.round((760 - width) / 2)),
      top: 72,
      width,
      height: 800,
    });
  },
  '/tile': () => tile(),
};
const server = createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  const type = { '.png': 'image/png', '.woff2': 'font/woff2' };
  try {
    if (url.pathname.startsWith('/raw/')) {
      res.writeHead(200, { 'content-type': 'image/png' });
      return res.end(readFileSync(join(rawDir, url.pathname.slice(5))));
    }
    if (url.pathname.startsWith('/font/')) {
      res.writeHead(200, { 'content-type': type['.woff2'] });
      return res.end(readFileSync(join(dist, 'assets', url.pathname.slice(6))));
    }
    if (url.pathname === '/icon.png') {
      res.writeHead(200, { 'content-type': type['.png'] });
      return res.end(readFileSync(join(dist, 'icons', 'icon-128.png')));
    }
    const page = pages[url.pathname];
    res.writeHead(page ? 200 : 404, { 'content-type': 'text/html; charset=utf-8' });
    res.end(page ? page() : 'not found');
  } catch (e) {
    res.writeHead(500);
    res.end(String(e));
  }
}).listen(0);
const host = `http://127.0.0.1:${server.address().port}`;

// ---- Chrome over CDP -----------------------------------------------------------------------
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
    '--font-render-hinting=none',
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

async function open(url, { width, height, scale = 1 }) {
  const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
  await send('Runtime.enable', {}, sessionId);
  await send('Page.enable', {}, sessionId);
  await send(
    'Emulation.setDeviceMetricsOverride',
    { width, height, deviceScaleFactor: scale, mobile: false },
    sessionId,
  );
  await send(
    'Emulation.setEmulatedMedia',
    { features: [{ name: 'prefers-color-scheme', value: 'light' }] },
    sessionId,
  );
  await send('Page.navigate', { url }, sessionId);
  await sleep(1000);
  await evaluate(sessionId, `document.fonts.ready.then(() => true)`);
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

async function waitFor(sessionId, expression, timeout = 6000) {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    if ((await evaluate(sessionId, expression).catch(() => false)) === true) return true;
    await sleep(100);
  }
  throw new Error(`timed out waiting for ${expression}`);
}

/** Capture; `final` assets are flattened to 24-bit RGB PNG at the exact store size. */
async function capture(sessionId, file, final) {
  const { data } = await send('Page.captureScreenshot', { format: 'png' }, sessionId);
  writeFileSync(file, Buffer.from(data, 'base64'));
  if (final) {
    const py = spawnSync('python3', [
      '-c',
      `import sys;from PIL import Image;i=Image.open(sys.argv[1]);assert i.size==(int(sys.argv[2]),int(sys.argv[3])),i.size;i.convert('RGB').save(sys.argv[1],optimize=True)`,
      file,
      String(final[0]),
      String(final[1]),
    ]);
    if (py.status !== 0) throw new Error(`flatten failed: ${py.stderr}`);
  }
  console.log('wrote', file);
}

async function typeText(sessionId, text) {
  for (const ch of text) {
    await send('Input.dispatchKeyEvent', { type: 'keyDown', text: ch, key: ch }, sessionId);
    await send('Input.dispatchKeyEvent', { type: 'keyUp', key: ch }, sessionId);
    await sleep(25);
  }
}

async function key(sessionId, k, code, vk) {
  for (const type of ['rawKeyDown', 'keyUp'])
    await send(
      'Input.dispatchKeyEvent',
      { type, key: k, code, windowsVirtualKeyCode: vk },
      sessionId,
    );
}

/** The curated samples, minus one that duplicates a starter prompt. */
function seedFile() {
  const data = JSON.parse(readFileSync(resolve('scripts/seed-prompts.json'), 'utf8'));
  data.prompts = data.prompts.filter((p) => p.title !== 'Code Review Request');
  const file = join(rawDir, 'seed.json');
  writeFileSync(file, JSON.stringify(data));
  return file;
}

const close = (targetId) => send('Target.closeTarget', { targetId }).catch(() => undefined);
const hostMode = `(() => { const h = document.querySelector('[data-pv-mode]'); return h ? h.dataset.pvMode : 'none'; })()`;

try {
  await connect();
  const { id } = await send('Extensions.loadUnpacked', { path: dist });
  const ext = (p) => `chrome-extension://${id}/${p}`;
  await sleep(1500);
  // Close the onboarding tab the install opens.
  for (const t of (await send('Target.getTargets')).targetInfos)
    if (t.url.includes('onboarding')) await close(t.targetId);

  // Seed a believable library through the real UI: the starter pack(s), then (English) the
  // curated sample file through Data > Import.
  const seed = await open(ext('src/options/index.html#data'), { width: 1280, height: 900 });
  await waitFor(seed.sessionId, `document.querySelectorAll('.pack button').length > 0`);
  await evaluate(
    seed.sessionId,
    `(async () => { const b = [...document.querySelectorAll('.pack button')]; for (const x of ${bn ? 'b' : 'b.slice(0, 1)'}) { x.click(); await new Promise(r => setTimeout(r, 700)); } return true; })()`,
  );
  if (!bn) {
    await send('DOM.enable', {}, seed.sessionId);
    const { root } = await send('DOM.getDocument', {}, seed.sessionId);
    const { nodeId } = await send(
      'DOM.querySelector',
      { nodeId: root.nodeId, selector: 'input[type=file]' },
      seed.sessionId,
    );
    await send('DOM.setFileInputFiles', { nodeId, files: [seedFile()] }, seed.sessionId);
    await waitFor(seed.sessionId, `!!document.querySelector('.import-summary')`);
    await evaluate(
      seed.sessionId,
      `(() => { document.querySelector('.import-summary').parentElement.querySelector('button.primary').click(); return true; })()`,
    );
    await sleep(1200);
  }
  await close(seed.targetId);

  // Pin two prompts so the lists show the pinned state, through the popup.
  const pin = await open(ext('src/popup/index.html'), { width: 380, height: 760 });
  await waitFor(pin.sessionId, `document.querySelectorAll('.card').length > 3`);
  await evaluate(
    pin.sessionId,
    `(async () => { const want = ${JSON.stringify(bn ? ['ভদ্র ইমেইল উত্তর', 'লেখাটির সারসংক্ষেপ'] : ['Polite email reply', 'Summarize this text'])};
      for (const title of want) { const card = [...document.querySelectorAll('.card')].find(c => c.textContent.includes(title));
        const btn = card && [...card.querySelectorAll('.row-actions button')].find(b => b.getAttribute('aria-pressed') === 'false');
        if (btn) { btn.click(); await new Promise(r => setTimeout(r, 600)); } } return true; })()`,
  );
  await sleep(600);
  await close(pin.targetId);

  // Helper extension page: sends the keyboard-shortcut message (commands are not dispatchable
  // headless) to the demo tab.
  const helper = await open(ext('src/options/index.html#about'), { width: 800, height: 600 });

  // 1. Hero: the suggestion list on a composer.
  const shots = [];
  {
    const s = await open(`${host}/hero`, { width: 1280, height: 800 });
    // Text already in the field (a script may set it; only the trigger must be real typing).
    await evaluate(
      s.sessionId,
      `(() => { const t = document.getElementById('ta'); t.value = ${JSON.stringify(bn ? 'নমস্কার,\n\n' : 'Hi team,\n\n')}; t.focus(); t.setSelectionRange(t.value.length, t.value.length); return true; })()`,
    );
    await typeText(s.sessionId, '//');
    await waitFor(s.sessionId, `${hostMode} === 'list'`);
    await sleep(500);
    await key(s.sessionId, 'ArrowDown', 'ArrowDown', 40);
    await sleep(400);
    await capture(s.sessionId, join(outDir, '1-suggestions.png'), [1280, 800]);
    shots.push('1-suggestions.png');
    await close(s.targetId);
  }

  // 2. Fill-in form.
  {
    const s = await open(`${host}/form`, { width: 1280, height: 800 });
    await evaluate(s.sessionId, `document.getElementById('ta').focus(), true`);
    await typeText(s.sessionId, bn ? '//মিটিং' : '//stand');
    await waitFor(s.sessionId, `${hostMode} === 'list'`);
    await sleep(400);
    await key(s.sessionId, 'Tab', 'Tab', 9);
    await waitFor(s.sessionId, `${hostMode} === 'form'`);
    await sleep(400);
    await typeText(s.sessionId, bn ? 'রহিম ভাই' : 'Shipped the new sign-up flow');
    await sleep(300);
    await capture(s.sessionId, join(outDir, '2-fill-in-form.png'), [1280, 800]);
    shots.push('2-fill-in-form.png');
    await close(s.targetId);
  }

  // 3. Browse (the keyboard shortcut).
  {
    const s = await open(`${host}/browse`, { width: 1280, height: 800 });
    await evaluate(s.sessionId, `document.getElementById('ta').focus(), true`);
    await send('Page.bringToFront', {}, s.sessionId);
    await evaluate(
      helper.sessionId,
      `(async () => { const tabs = await chrome.tabs.query({}); const tab = tabs.find(t => (t.url || '').endsWith('/browse')); await chrome.tabs.sendMessage(tab.id, { type: 'OPEN_BROWSE' }); return true; })()`,
    );
    await waitFor(s.sessionId, `${hostMode} === 'browse'`);
    await sleep(400);
    if (!bn) await typeText(s.sessionId, 're'); // Bangla: the whole library, unfiltered
    await sleep(500);
    await capture(s.sessionId, join(outDir, '3-browse-shortcut.png'), [1280, 800]);
    shots.push('3-browse-shortcut.png');
    await close(s.targetId);
  }

  // 4. Toolbar popup (captured at 2x, framed at 1x).
  {
    const p = await open(ext('src/popup/index.html'), { width: 380, height: 600, scale: 2 });
    await waitFor(p.sessionId, `document.querySelectorAll('.card').length > 3`);
    // Dismiss the one-time backup hint so the shot shows the library itself.
    await evaluate(
      p.sessionId,
      `(() => { document.querySelector('.card-note .btn.ghost')?.click(); return true; })()`,
    );
    await sleep(500);
    await evaluate(p.sessionId, `document.activeElement && document.activeElement.blur(), true`);
    const box = await evaluate(
      p.sessionId,
      `(() => { const r = document.querySelectorAll('.card')[2].getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`,
    );
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: box.x, y: box.y }, p.sessionId);
    await sleep(300);
    await capture(p.sessionId, join(rawDir, 'popup.png'));
    await close(p.targetId);
    const f = await open(`${host}/popup`, { width: 1280, height: 800 });
    await capture(f.sessionId, join(outDir, '4-popup-library.png'), [1280, 800]);
    shots.push('4-popup-library.png');
    await close(f.targetId);
  }

  // 5. Options editor with a prompt selected (captured at 2x, framed at 1x, cropped by the
  //    frame so the text stays at its real size).
  {
    const o = await open(ext('src/options/index.html#library'), {
      width: 1440,
      height: 1100,
      scale: 2,
    });
    await waitFor(o.sessionId, `document.querySelectorAll('.card').length > 3`);
    await evaluate(
      o.sessionId,
      `(() => { const want = ${JSON.stringify(bn ? 'মিটিং ফলো-আপ' : 'Follow-up after a meeting')}; const c = [...document.querySelectorAll('.card')].find(x => x.textContent.includes(want)) || document.querySelector('.card'); c.click(); return true; })()`,
    );
    await sleep(800);
    const rect = await evaluate(
      o.sessionId,
      `(() => { window.scrollTo(0, 0); const r = document.querySelector('.editor-pane').getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: Math.min(r.height, 1100 - r.y) }; })()`,
    );
    const { data } = await send(
      'Page.captureScreenshot',
      { format: 'png', clip: { ...rect, scale: 1 } },
      o.sessionId,
    );
    writeFileSync(join(rawDir, 'editor.png'), Buffer.from(data, 'base64'));
    writeFileSync(join(rawDir, 'editor.json'), JSON.stringify({ width: Math.round(rect.width) }));
    await close(o.targetId);
    const f = await open(`${host}/editor`, { width: 1280, height: 800 });
    await capture(f.sessionId, join(outDir, '5-editor.png'), [1280, 800]);
    shots.push('5-editor.png');
    await close(f.targetId);
  }

  // Small promo tile and marquee.
  {
    const t = await open(`${host}/tile`, { width: 440, height: 280 });
    await capture(t.sessionId, join(outDir, 'promo-small-440x280.png'), [440, 280]);
    await close(t.targetId);
    const m = await open(`${host}/marquee`, { width: 1400, height: 560 });
    await evaluate(m.sessionId, `document.getElementById('ta').focus(), true`);
    await typeText(m.sessionId, '//');
    await waitFor(m.sessionId, `${hostMode} === 'list'`);
    await sleep(500);
    await capture(m.sessionId, join(outDir, 'promo-marquee-1400x560.png'), [1400, 560]);
    await close(m.targetId);
  }
  console.log(`done: ${shots.length} screenshots + 2 promo images in ${outDir}`);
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
  rmSync(rawDir, { recursive: true, force: true });
}
