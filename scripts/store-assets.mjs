// Chrome Web Store assets from the BUILT extension (dist/): five 1280x800 screenshots, the
// 440x280 small promo tile, the 1400x560 marquee and the 128x128 store icon, in English or
// Bangla, plus a half-size review sheet (the store shows screenshots at 640x400).
//
// Every product surface is the real extension running in Chrome. The in-page UI is captured on
// a transparent demo page (so its own shadows survive), extension pages are captured by
// element, all at 3x, then placed on branded frames rendered from HTML. Nothing is redrawn.
//
// Usage: npm run build && node scripts/store-assets.mjs [outDir] [--lang=en|bn]
// Needs Chrome (CHROME_PATH to override) and python3 with Pillow.
import { spawn, spawnSync } from 'node:child_process';
import { createServer } from 'node:http';
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const args = process.argv.slice(2);
const lang = (args.find((a) => a.startsWith('--lang=')) ?? '--lang=en').slice(7);
const bn = lang === 'bn';
const outDir = resolve(args.find((a) => !a.startsWith('--')) ?? `store-assets/${lang}`);
const rawDir = mkdtempSync(join(tmpdir(), 'pv-store-raw-'));
const dist = resolve('dist');
const CHROME = process.env.CHROME_PATH ?? '/usr/bin/google-chrome';
const port = 9800 + Math.floor(Math.random() * 400);
const profile = mkdtempSync(join(tmpdir(), 'pv-store-'));
mkdirSync(outDir, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const RAW_SCALE = 3;

// ---- Copy: benefits first, every claim true of the current build --------------------------
const COPY = bn
  ? {
      hero: [
        'প্রিয় প্রম্পট আর বারবার লিখতে হবে না',
        'যেখানে লিখছেন সেখানেই // টাইপ করে সংরক্ষিত প্রম্পট বেছে নিন, পেজ না ছেড়েই।',
      ],
      form: [
        'প্রতিটি প্রম্পট নিজের মতো করে নিন',
        '{{নাম}}-এর মতো ঘরগুলো ছোট একটি ফর্ম হয়ে আসে। পূরণ করলেই পুরো লেখা বসে যায়।',
      ],
      browse: [
        'এক শর্টকাটে যেকোনো প্রম্পট',
        'Alt+Shift+P চাপুন, পুরো লাইব্রেরিতে খুঁজুন, প্রিভিউ দেখে বসিয়ে দিন।',
      ],
      popup: [
        'লাইব্রেরি থাকে এক ক্লিক দূরে',
        'টুলবার বা সাইড প্যানেল থেকে খুঁজুন, পিন করুন, কপি করুন। ভুলে মুছলে Undo আছে।',
      ],
      trust: [
        'আপনার প্রম্পট শুধু আপনার',
        'অ্যাকাউন্ট লাগে না, কোনো সার্ভার নেই। লাইব্রেরি থাকে আপনার Chrome-এ।',
      ],
      facts: [
        ['Chrome দিয়েই সিঙ্ক', 'যে কম্পিউটারে Chrome-এ সাইন ইন করা আছে, সেখানেই লাইব্রেরি পাবেন।'],
        ['দরকারে শুধু এই ডিভাইসে', 'সংবেদনশীল প্রম্পট সিঙ্ক না করে শুধু এই ডিভাইসে রাখুন।'],
        ['ব্যাকআপ আপনার হাতে', 'যখন খুশি ফাইল এক্সপোর্ট করুন, নিজের পাসফ্রেজে এনক্রিপ্ট করে।'],
      ],
      before: 'পূরণ করুন',
      after: 'বসে গেল',
      marquee: 'যেখানে লেখেন, সেখানেই আপনার প্রম্পট',
      demo: {
        window: 'নতুন বার্তা',
        greet: 'নমস্কার,\n\n',
        form: '//update',
        fields: ['নতুন সাইন-আপ চালু হলো', 'চেকআউটের বাগ ঠিক করা'],
      },
    }
  : {
      hero: [
        'Stop retyping your best prompts',
        'Type // where you write and pick a saved prompt, without leaving the page.',
      ],
      form: [
        'Personalize every prompt in seconds',
        'Placeholders like {{name}} become a quick form. Fill it in and the finished text drops in place.',
      ],
      browse: [
        'Find any prompt with one shortcut',
        'Press Alt+Shift+P to search your whole library, preview a prompt and insert it.',
      ],
      popup: [
        'Your library, one click away',
        'Search, pin and copy from the toolbar or the side panel. Deleted by mistake? Undo brings it back.',
      ],
      trust: [
        'Your prompts stay yours',
        'No account and no servers. Your library lives in Chrome.',
      ],
      facts: [
        [
          'Synced by Chrome',
          'Your library follows you to every computer where you are signed in to Chrome.',
        ],
        ['Private when it matters', 'Keep sensitive prompts on this device only, never synced.'],
        ['Backups you control', 'Export a file any time, encrypted with your own passphrase.'],
      ],
      before: 'Fill in',
      after: 'Done',
      marquee: 'Your best prompts, wherever you write',
      demo: {
        window: 'New message',
        greet: 'Hi Rahim,\n\n',
        form: '//stand',
        fields: ['Shipped the new sign-up flow', 'Fix the checkout bug'],
      },
    };

// ---- Brand system -------------------------------------------------------------------------
const C = {
  stage: '#0a3f30', // deep Jamdani green: the field every screenshot sits on
  brand: '#00684a', // the product accent: tile, marquee, icon
  paper: '#f4f6f5',
  mint: '#8fe0bd', // `//` and key chips on the dark field
  sub: '#b9d9cc', // secondary text on the dark field
};
const fonts = readdirSync(join(dist, 'assets')).filter((f) => f.endsWith('.woff2'));
const fontFace = fonts
  .map(
    (f) =>
      `@font-face{font-family:'PV Anek';font-weight:100 800;font-display:block;src:url('/font/${f}') format('woff2');${
        f.includes('bengali')
          ? 'unicode-range:U+0951-0952,U+0964-0965,U+0980-09FE,U+1CD0-1CF9,U+200C-200D,U+20B9,U+25CC,U+A8F1;'
          : ''
      }}`,
  )
  .join('\n');
const CSS = `${fontFace}
*{box-sizing:border-box}
html,body{margin:0;height:100%}
body{background:${C.stage};color:${C.paper};font-family:'PV Anek',system-ui,sans-serif;overflow:hidden;
  -webkit-font-smoothing:antialiased;position:relative}
.lockup{position:absolute;left:64px;top:52px;display:flex;align-items:center;gap:12px;font-weight:600;font-size:21px;letter-spacing:.005em}
.lockup img{width:34px;height:34px}
h1{font-weight:640;font-size:${bn ? 54 : 60}px;line-height:${bn ? 1.24 : 1.04};letter-spacing:${bn ? 0 : -0.018}em;margin:0;text-wrap:balance}
.sub{font-size:${bn ? 24 : 25}px;line-height:${bn ? 1.55 : 1.42};color:${C.sub};margin:22px 0 0;text-wrap:pretty}
code,kbd{font-family:inherit;font-weight:620;color:${C.mint};background:rgba(143,224,189,.12);border-radius:7px;padding:0 8px;white-space:nowrap}
.box{position:absolute;display:flex}
.box img{max-width:100%;max-height:100%;filter:drop-shadow(0 22px 44px rgba(0,20,14,.45)) drop-shadow(0 2px 4px rgba(0,20,14,.25))}
.win{border-radius:14px}
`;
// The // mark as two rounded strokes (same geometry as the icon).
const MARK_CSS = `.mark{position:absolute}
.mark::before,.mark::after{content:'';position:absolute;bottom:0;width:15%;height:100%;background:#fff;border-radius:999px;transform-origin:bottom center;transform:rotate(23deg)}
.mark::before{left:18%}.mark::after{left:52%}`;
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
// `//`, {{...}} and the shortcut render as chips, the way the product shows them.
const rich = (s) =>
  esc(s).replace(/(\/\/|\{\{[^}]+\}\}|Alt\+Shift\+P)/g, (m) =>
    m.startsWith('Alt') ? `<kbd>${m}</kbd>` : `<code>${m}</code>`,
  );
const lockup = `<div class="lockup"><img src="/icon48.png" alt="">Prompt Vault</div>`;
const page = (body, extraCss = '') =>
  `<!doctype html><html lang="${lang}"><head><meta charset="utf-8"><style>${CSS}${extraCss}</style></head><body>${body}${SIZE_SCRIPT}</body></html>`;
// An image of a raw capture shown at `scale` times its real CSS size (raws are 3x bitmaps).
const img = (name, cls = '', scale) =>
  `<img class="${cls}" src="/raw/${name}.png" alt=""${scale ? ` data-s="${scale}"` : ''}>`;
const SIZE_SCRIPT = `<script>for (const i of document.images) if (i.dataset.s) { const f = () => {
  i.style.width = (i.naturalWidth / ${RAW_SCALE}) * i.dataset.s + 'px'; i.style.maxWidth = 'none'; i.style.maxHeight = 'none'; };
  i.complete ? f() : (i.onload = f); }</script>`;

const frames = {
  // 1. Text left, the live suggestion list right.
  hero: () =>
    page(`${lockup}
      <div style="position:absolute;left:64px;top:0;bottom:0;width:470px;display:flex;flex-direction:column;justify-content:center">
        <h1>${esc(COPY.hero[0])}</h1><p class="sub">${rich(COPY.hero[1])}</p></div>
      <div class="box" style="left:580px;right:56px;top:56px;bottom:56px;align-items:center;justify-content:center">${img('hero')}</div>`),
  // 2. Before and after: the same composer, the form, then the finished text, at one scale.
  form: () =>
    page(
      `${lockup}
      <div style="position:absolute;left:64px;top:122px;right:64px"><h1>${esc(COPY.form[0])}</h1><p class="sub">${rich(COPY.form[1])}</p></div>
      <div class="box" style="left:64px;width:560px;top:${bn ? 318 : 300}px;bottom:40px;flex-direction:column;align-items:flex-start">
        <div class="step">${esc(COPY.before)}</div>${img('form', '', 1)}</div>
      <div class="arrow" style="top:${bn ? 470 : 452}px"></div>
      <div class="box" style="left:700px;right:64px;top:${bn ? 318 : 300}px;bottom:40px;flex-direction:column;align-items:flex-start">
        <div class="step">${esc(COPY.after)}</div>${img('result', '', 1)}</div>`,
      `.step{font-size:20px;font-weight:620;color:${C.mint};margin:0 0 14px 2px}
       .arrow{position:absolute;left:618px;width:58px;height:2px;background:${C.mint}}
       .arrow::after{content:'';position:absolute;right:-2px;top:-6px;border:7px solid transparent;border-left:11px solid ${C.mint};border-right:0}`,
    ),
  // 3. Centred: one wide surface, the whole library.
  browse: () =>
    page(`${lockup}
      <div style="position:absolute;left:0;right:0;top:118px;text-align:center;padding:0 120px"><h1>${esc(COPY.browse[0])}</h1>
        <p class="sub" style="margin-left:auto;margin-right:auto;max-width:840px">${rich(COPY.browse[1])}</p></div>
      <div class="box" style="left:80px;right:80px;top:${bn ? 330 : 312}px;bottom:48px;align-items:flex-start;justify-content:center">${img('browse')}</div>`),
  // 4. Mirrored: the popup left, text (and the lockup) right.
  popup: () =>
    page(`<div class="lockup" style="left:720px"><img src="/icon48.png" alt="">Prompt Vault</div>
      <div class="box" style="left:110px;width:540px;top:40px;bottom:40px;align-items:center;justify-content:center">${img('popup', 'win', 1.25)}</div>
      <div style="position:absolute;left:720px;right:72px;top:0;bottom:0;display:flex;flex-direction:column;justify-content:center">
        <h1>${esc(COPY.popup[0])}</h1><p class="sub">${rich(COPY.popup[1])}</p></div>`),
  // 5. Trust: the claims on the left, the real controls behind them on the right.
  trust: () =>
    page(
      `${lockup}
      <div style="position:absolute;left:64px;top:104px;bottom:24px;width:560px;display:flex;flex-direction:column;justify-content:center"><h1>${esc(COPY.trust[0])}</h1><p class="sub">${rich(COPY.trust[1])}</p>
        <div class="facts">${COPY.facts.map(([t, d]) => `<div class="fact"><div class="ft">${esc(t)}</div><div class="fd">${esc(d)}</div></div>`).join('')}</div></div>
      <div class="box" style="left:690px;right:64px;top:60px;bottom:60px;flex-direction:column;justify-content:center;align-items:center;gap:28px">
        <div class="paper">${img('sync', '', 1.12)}</div>${img('local', 'win', 1.12)}</div>`,
      `.paper{background:${C.paper};border-radius:14px;padding:22px 26px 14px;filter:drop-shadow(0 22px 44px rgba(0,20,14,.45))}
       .paper img{filter:none;display:block}
       .facts{margin-top:40px;display:grid;gap:22px}
       .fact{border-left:3px solid ${C.mint};padding-left:18px}
       .ft{font-size:${bn ? 23 : 24}px;font-weight:630;line-height:1.25;margin-bottom:4px}
       .fd{font-size:${bn ? 18 : 19}px;line-height:1.45;color:${C.sub}}`,
    ),
  // Small promo tile: brand, not a screenshot; no copy beyond the name.
  tile: () =>
    page(
      `<div class="mark" style="right:40px;top:34px;width:170px;height:170px"></div>
       <div style="position:absolute;left:40px;bottom:38px;font-weight:660;font-size:48px;letter-spacing:-.014em;line-height:.96">Prompt<br>Vault</div>`,
      `body{background:${C.brand}} ${MARK_CSS}`,
    ),
  // Marquee: the mark, the name, one line, and the product moment it promises.
  marquee: () =>
    page(
      `<div class="mark" style="left:88px;top:132px;width:112px;height:112px"></div>
       <div style="position:absolute;left:88px;top:292px;width:560px">
         <div style="font-weight:660;font-size:68px;letter-spacing:-.016em;line-height:1">Prompt Vault</div>
         <div class="sub" style="font-size:${bn ? 28 : 30}px;color:#d4ece2;margin-top:18px">${esc(COPY.marquee)}</div></div>
       <div class="box" style="left:660px;right:56px;top:28px;bottom:28px;align-items:center;justify-content:center">${img('hero')}</div>`,
      `body{background:${C.brand}} ${MARK_CSS}`,
    ),
};

// ---- Demo page for the in-page UI (transparent, so only real UI ends up in the capture) -----
const demo = (q) => {
  const hide = q.get('card') === 'hide';
  const w = Number(q.get('w') ?? 470);
  const h = Number(q.get('h') ?? 150);
  return `<!doctype html><html lang="${lang}"><head><meta charset="utf-8"><style>
  html,body{margin:0;background:transparent}
  .card{position:absolute;left:24px;top:24px;width:${w}px;background:#fff;border:1px solid #dfe5e2;border-radius:14px;overflow:hidden;${hide ? 'opacity:0;' : ''}}
  .bar{height:46px;display:flex;align-items:center;padding:0 18px;border-bottom:1px solid #edf0ee;font:600 15px system-ui,'Noto Sans Bengali',sans-serif;color:#142019}
  textarea{display:block;width:100%;height:${h}px;border:0;outline:0;resize:none;padding:16px 18px;font:16px/1.6 system-ui,'Noto Sans Bengali',sans-serif;color:#142019;background:#fff}
  </style></head><body><div class="card"><div class="bar">${esc(COPY.demo.window)}</div><textarea id="ta" spellcheck="false"></textarea></div></body></html>`;
};

// ---- Server --------------------------------------------------------------------------------
const server = createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  const reply = (type, body) => {
    res.writeHead(200, { 'content-type': type });
    res.end(body);
  };
  try {
    if (url.pathname.startsWith('/raw/'))
      return reply('image/png', readFileSync(join(rawDir, url.pathname.slice(5))));
    if (url.pathname.startsWith('/font/'))
      return reply('font/woff2', readFileSync(join(dist, 'assets', url.pathname.slice(6))));
    if (url.pathname === '/icon48.png')
      return reply('image/png', readFileSync(join(dist, 'icons', 'icon-48.png')));
    if (url.pathname === '/demo') return reply('text/html; charset=utf-8', demo(url.searchParams));
    const frame = frames[url.pathname.slice(1)];
    if (frame) return reply('text/html; charset=utf-8', frame());
    res.writeHead(404);
    res.end();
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

async function open(url, { width, height, scale = 1, transparent = false }) {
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
  if (transparent)
    await send(
      'Emulation.setDefaultBackgroundColorOverride',
      { color: { r: 0, g: 0, b: 0, a: 0 } },
      sessionId,
    );
  await send('Page.navigate', { url }, sessionId);
  await sleep(1000);
  // fonts.ready can settle before a face is even requested, so load every declared face.
  await evaluate(
    sessionId,
    `Promise.all([...document.fonts].map((f) => f.load().catch(() => null))).then(() => document.fonts.ready).then(() => true)`,
  );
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

function python(code, ...argv) {
  const r = spawnSync('python3', ['-c', code, ...argv.map(String)]);
  if (r.status !== 0) throw new Error(`python failed: ${r.stderr}`);
  return r.stdout.toString();
}

/** Raw capture, optionally clipped (CSS px); transparent margins are trimmed. */
async function raw(sessionId, name, clip) {
  const params = { format: 'png' };
  if (clip) params.clip = { ...clip, scale: 1 };
  const { data } = await send('Page.captureScreenshot', params, sessionId);
  const file = join(rawDir, `${name}.png`);
  writeFileSync(file, Buffer.from(data, 'base64'));
  // Keep soft shadows (alpha above 3), drop the empty canvas around them.
  python(
    `import sys;from PIL import Image;i=Image.open(sys.argv[1]).convert('RGBA');b=i.getchannel('A').point(lambda a:255 if a>3 else 0).getbbox();(i.crop(b) if b else i).save(sys.argv[1])`,
    file,
  );
}

/** Final asset: exact size, flattened to 24-bit RGB PNG. */
async function final(sessionId, file, w, h) {
  const loaded = await evaluate(
    sessionId,
    `[...document.fonts].some((f) => f.family.includes('PV Anek') && f.status === 'loaded')`,
  );
  if (!loaded) throw new Error(`brand font not loaded for ${file}`);
  const { data } = await send('Page.captureScreenshot', { format: 'png' }, sessionId);
  writeFileSync(file, Buffer.from(data, 'base64'));
  python(
    `import sys;from PIL import Image;i=Image.open(sys.argv[1]);assert i.size==(int(sys.argv[2]),int(sys.argv[3])),i.size;i.convert('RGB').save(sys.argv[1],optimize=True)`,
    file,
    w,
    h,
  );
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
const close = (targetId) => send('Target.closeTarget', { targetId }).catch(() => undefined);
const mode = `(() => { const h = document.querySelector('[data-pv-mode]'); return h ? h.dataset.pvMode : 'none'; })()`;
// Text already in the field may be set by script; only the trigger must be real typing.
const setText = (sessionId, text) =>
  evaluate(
    sessionId,
    `(() => { const t = document.getElementById('ta'); t.value = ${JSON.stringify(text)}; t.focus(); t.setSelectionRange(t.value.length, t.value.length); return true; })()`,
  );

/**
 * English: the curated samples, minus one that duplicates a starter prompt. Bangla: one short
 * prompt a user would write, so the fill-in frame shows a complete form and a complete result.
 */
function seedFile() {
  const data = JSON.parse(readFileSync(resolve('scripts/seed-prompts.json'), 'utf8'));
  data.prompts = bn
    ? [
        {
          id: 'b1f2a3c4-0101-4a10-9c11-0a1b2c3d4e99',
          title: 'দৈনিক আপডেট',
          body: 'গতকাল: {{গতকাল}}\nআজ: {{আজ}}\nবাধা: {{বাধা=নেই}}',
          category: 'productivity',
          tags: ['আপডেট'],
          shortcut: 'update',
          pinned: false,
          createdAt: Date.now(),
          updatedAt: Date.now(),
          usageCount: 0,
        },
      ]
    : data.prompts.filter((p) => p.title !== 'Code Review Request');
  if (bn) data.categories = [{ id: 'productivity', name: 'দৈনন্দিন', createdAt: Date.now() }];
  const file = join(rawDir, 'seed.json');
  writeFileSync(file, JSON.stringify(data));
  return file;
}

try {
  await connect();
  const { id } = await send('Extensions.loadUnpacked', { path: dist });
  const ext = (p) => `chrome-extension://${id}/${p}`;
  await sleep(1500);
  for (const t of (await send('Target.getTargets')).targetInfos)
    if (t.url.includes('onboarding')) await close(t.targetId);

  // Seed a believable library through the real UI.
  const seed = await open(ext('src/options/index.html#data'), { width: 1280, height: 900 });
  await waitFor(seed.sessionId, `document.querySelectorAll('.pack button').length > 0`);
  await evaluate(
    seed.sessionId,
    `(async () => { const b = [...document.querySelectorAll('.pack button')]; for (const x of ${bn ? 'b' : 'b.slice(0, 1)'}) { x.click(); await new Promise(r => setTimeout(r, 700)); } return true; })()`,
  );
  {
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

  // Pin two prompts and dismiss the one-time backup hint, through the popup.
  {
    const p = await open(ext('src/popup/index.html'), { width: 380, height: 600 });
    await waitFor(p.sessionId, `document.querySelectorAll('.card').length > 3`);
    await evaluate(
      p.sessionId,
      `(async () => { for (const title of ${JSON.stringify(bn ? ['ভদ্র ইমেইল উত্তর', 'লেখাটির সারসংক্ষেপ'] : ['Polite email reply', 'Summarize this text'])}) {
        const card = [...document.querySelectorAll('.card')].find(c => c.textContent.includes(title));
        const btn = card && [...card.querySelectorAll('.row-actions button')].find(b => b.getAttribute('aria-pressed') === 'false');
        if (btn) { btn.click(); await new Promise(r => setTimeout(r, 600)); } }
        document.querySelector('.card-note .btn.ghost')?.click(); return true; })()`,
    );
    await sleep(700);
    await close(p.targetId);
  }
  const helper = await open(ext('src/options/index.html#about'), { width: 800, height: 600 });

  // In-page: suggestion list.
  {
    const s = await open(`${host}/demo?w=440&h=120`, {
      width: 760,
      height: 620,
      scale: RAW_SCALE,
      transparent: true,
    });
    await setText(s.sessionId, COPY.demo.greet);
    await typeText(s.sessionId, '//');
    await waitFor(s.sessionId, `${mode} === 'list'`);
    await key(s.sessionId, 'ArrowDown', 'ArrowDown', 40);
    await sleep(500);
    await raw(s.sessionId, 'hero');
    await close(s.targetId);
  }
  // In-page: fill-in form, then the inserted result.
  {
    const s = await open(`${host}/demo?w=440&h=112`, {
      width: 760,
      height: 620,
      scale: RAW_SCALE,
      transparent: true,
    });
    await setText(s.sessionId, '');
    await typeText(s.sessionId, COPY.demo.form);
    await waitFor(s.sessionId, `${mode} === 'list'`);
    await sleep(300);
    await key(s.sessionId, 'Tab', 'Tab', 9);
    await waitFor(s.sessionId, `${mode} === 'form'`);
    await sleep(300);
    // Fill each listed field in order; Enter below submits from the last (single-line) one.
    for (const [i, value] of COPY.demo.fields.entries()) {
      if (i) await key(s.sessionId, 'Tab', 'Tab', 9);
      await typeText(s.sessionId, value);
    }
    await sleep(300);
    await raw(s.sessionId, 'form');
    await key(s.sessionId, 'Enter', 'Enter', 13);
    await waitFor(s.sessionId, `${mode} === 'closed' || ${mode} === 'none'`);
    await evaluate(s.sessionId, `document.getElementById('ta').blur(), true`);
    await sleep(400);
    await raw(s.sessionId, 'result');
    await close(s.targetId);
  }
  // In-page: browse (keyboard shortcut), on an invisible field so only the panel is captured.
  {
    const s = await open(`${host}/demo?card=hide&w=600&h=60`, {
      width: 1000,
      height: 560,
      scale: RAW_SCALE,
      transparent: true,
    });
    await setText(s.sessionId, '');
    await send('Page.bringToFront', {}, s.sessionId);
    await evaluate(
      helper.sessionId,
      `(async () => { const tabs = await chrome.tabs.query({}); const tab = tabs.find(t => (t.url || '').includes('card=hide')); await chrome.tabs.sendMessage(tab.id, { type: 'OPEN_BROWSE' }); return true; })()`,
    );
    await waitFor(s.sessionId, `${mode} === 'browse'`);
    await sleep(500);
    await sleep(400);
    await raw(s.sessionId, 'browse');
    await close(s.targetId);
  }
  // Toolbar popup at its real size, cropped just below the fourth card so no row is cut.
  {
    const p = await open(ext('src/popup/index.html'), {
      width: 380,
      height: 580,
      scale: RAW_SCALE,
    });
    await waitFor(p.sessionId, `document.querySelectorAll('.card').length > 3`);
    await evaluate(p.sessionId, `document.activeElement && document.activeElement.blur(), true`);
    const box = await evaluate(
      p.sessionId,
      `(() => { const r = document.querySelectorAll('.card')[2].getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`,
    );
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: box.x, y: box.y }, p.sessionId);
    await sleep(300);
    const bottom = await evaluate(
      p.sessionId,
      `Math.ceil(document.querySelectorAll('.card')[3].getBoundingClientRect().bottom + 12)`,
    );
    await raw(p.sessionId, 'popup', { x: 0, y: 0, width: 380, height: bottom });
    await close(p.targetId);
  }
  // Evidence for the trust frame: the real sync status and the device-only switch.
  {
    const o = await open(ext('src/options/index.html#data'), {
      width: 520,
      height: 900,
      scale: RAW_SCALE,
    });
    await waitFor(o.sessionId, `!!document.querySelector('.panel')`);
    const rect = await evaluate(
      o.sessionId,
      `(() => { const p = document.querySelector('.panel'); p.style.borderTop = '0'; const r = p.getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height }; })()`,
    );
    await raw(o.sessionId, 'sync', rect);
    await close(o.targetId);
    const e = await open(ext('src/options/index.html#library'), {
      width: 1100,
      height: 1400,
      scale: RAW_SCALE,
    });
    await waitFor(e.sessionId, `document.querySelectorAll('.card').length > 3`);
    await evaluate(
      e.sessionId,
      `(() => { document.querySelector('.card').click(); return true; })()`,
    );
    await sleep(700);
    const t = await evaluate(
      e.sessionId,
      `(() => { const label = [...document.querySelectorAll('.editor-pane label.toggle')].find(l => l.querySelector('input[role=switch]'));
        const input = label.querySelector('input'); if (!input.checked) input.click();
        const r = label.getBoundingClientRect(); const pad = 18;
        return { x: r.x - pad, y: r.y - pad, width: r.width + pad * 2, height: r.height + pad * 2 }; })()`,
    );
    await sleep(300);
    await raw(e.sessionId, 'local', t);
    await close(e.targetId);
  }

  // Frames.
  const shots = [
    ['hero', '1-stop-retyping'],
    ['form', '2-fill-in-the-blanks'],
    ['browse', '3-one-shortcut'],
    ['popup', '4-toolbar-library'],
    ['trust', '5-private-by-design'],
  ];
  for (const [frame, file] of shots) {
    const f = await open(`${host}/${frame}`, { width: 1280, height: 800 });
    await final(f.sessionId, join(outDir, `${file}.png`), 1280, 800);
    await close(f.targetId);
  }
  {
    const t = await open(`${host}/tile`, { width: 440, height: 280 });
    await final(t.sessionId, join(outDir, 'promo-small-440x280.png'), 440, 280);
    await close(t.targetId);
    const m = await open(`${host}/marquee`, { width: 1400, height: 560 });
    await final(m.sessionId, join(outDir, 'promo-marquee-1400x560.png'), 1400, 560);
    await close(m.targetId);
  }
  copyFileSync(join(dist, 'icons', 'icon-128.png'), join(outDir, 'store-icon-128.png'));

  // Half-size review sheet: how the store actually shows screenshots (640x400).
  python(
    `import sys,glob,os
from PIL import Image
d=sys.argv[1];fs=sorted(glob.glob(os.path.join(d,'[0-9]-*.png')))
s=Image.new('RGB',(640*2+30,(420)*((len(fs)+1)//2)+10),(214,219,216))
for k,f in enumerate(fs):
  s.paste(Image.open(f).resize((640,400),Image.LANCZOS),(10+(k%2)*650,10+(k//2)*420))
s.save(os.path.join(d,'review-half-size.png'))`,
    outDir,
  );
  console.log(`done: ${shots.length} screenshots, tile, marquee, icon in ${outDir}`);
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
