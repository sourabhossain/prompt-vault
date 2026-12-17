// Real-browser regression checks for the landing page (site/): reload stability, font and layout
// stability, intentional navigation, keyboard use and the demo's playback.
// Usage: node scripts/e2e-site.mjs [siteDir]
//
// Every no-scroll check watches scrollY on every animation frame, from the first frame of the load
// until the demo's playback has finished, and never sends wheel, touch or key scrolling input.
// The instrumentation is injected by this script only; nothing of it ships with the site.
import { createServer } from 'node:http';
import { readFileSync, statSync } from 'node:fs';
import { extname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { launch, sleep } from './lib/cdp.mjs';

const siteDir = resolve(process.argv[2] ?? 'site');
const results = [];
const check = (name, ok, detail = '') => {
  results.push({ name, ok });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`);
};

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css',
  '.js': 'text/javascript',
  '.png': 'image/png',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain',
  '.xml': 'application/xml',
};
const server = createServer((req, res) => {
  const path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  const file = join(siteDir, path.endsWith('/') ? `${path}index.html` : path);
  try {
    if (!file.startsWith(siteDir) || !statSync(file).isFile()) throw new Error('missing');
    res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' });
    res.end(readFileSync(file));
  } catch {
    res.writeHead(404).end();
  }
}).listen(0, '127.0.0.1');
await new Promise((r) => server.once('listening', r));
const HTTP = `http://127.0.0.1:${server.address().port}/`;
const FILE = pathToFileURL(join(siteDir, 'index.html')).href;

// Records scrollY on every frame, plus any script call that can move the viewport or focus.
const INSTRUMENT = `(() => {
  const d = (window.__pv = { ys: [], calls: [], visibleAtStart: null });
  const note = (fn) => function (...a) { d.calls.push(fn + ':' + (this.id || this.tagName || 'window')); return note.orig.get(fn).apply(this, a); };
  note.orig = new Map();
  for (const [obj, fn] of [[HTMLElement.prototype, 'focus'], [Element.prototype, 'scrollIntoView'], [window, 'scrollTo'], [window, 'scrollBy']]) {
    note.orig.set(fn, obj[fn]); obj[fn] = note(fn);
  }
  const frame = () => { d.ys.push(Math.round(scrollY)); requestAnimationFrame(frame); };
  requestAnimationFrame(frame);
  addEventListener('DOMContentLoaded', () => {
    const ids = ['hero-title', 'demo'];
    const els = ids.map((id) => document.getElementById(id)).concat([...document.querySelectorAll('.lede, .actions')]);
    d.visibleAtStart = els.every((e) => getComputedStyle(e).opacity === '1') && document.getAnimations().length === 0;
  });
})();`;

const b = await launch();
let sid;

async function freshTab({ width = 1366, height = 768, reduce = false } = {}) {
  ({ sid } = await b.open('about:blank'));
  await b.send('Page.enable', {}, sid);
  await b.send('Network.enable', {}, sid);
  await b.send(
    'Emulation.setDeviceMetricsOverride',
    { width, height, deviceScaleFactor: 1, mobile: width < 600 },
    sid,
  );
  await b.send(
    'Emulation.setEmulatedMedia',
    { features: [{ name: 'prefers-reduced-motion', value: reduce ? 'reduce' : 'no-preference' }] },
    sid,
  );
  await b.send('Page.addScriptToEvaluateOnNewDocument', { source: INSTRUMENT }, sid);
}

const diag = async () => JSON.parse(await b.evaluate(sid, 'JSON.stringify(window.__pv)'));
const evaluate = (expr) => b.evaluate(sid, expr);

async function navigate(url, settle = 5500) {
  await b.send('Page.navigate', { url }, sid);
  await sleep(settle);
}

/** Reload `n` times without touching the page; every frame of every load must stay at `y`. */
async function reloads(n, { hard = false, settle = 5500, y = 0, tolerance = 0 } = {}) {
  const bad = [];
  let calls = 0;
  for (let i = 0; i < n; i++) {
    await b.send('Page.reload', { ignoreCache: hard }, sid);
    await sleep(settle);
    const d = await diag();
    calls += d.calls.length;
    const off = d.ys.filter((v) => Math.abs(v - y) > tolerance);
    if (off.length > 0) bad.push(`load ${i + 1}: ${Math.min(...d.ys)}..${Math.max(...d.ys)}`);
  }
  return {
    ok: bad.length === 0 && calls === 0,
    detail: bad.slice(0, 3).join('; ') || `${n} loads, ${calls} script scroll/focus calls`,
  };
}

async function main() {
  // --- 1. Reload from the hero: no movement, ever -----------------------------------------
  await freshTab();
  await navigate(HTTP);
  let r = await reloads(20);
  check(
    '20 normal reloads from the hero never leave the top (desktop, local server)',
    r.ok,
    r.detail,
  );
  r = await reloads(10, { hard: true });
  check('10 hard reloads from the hero never leave the top', r.ok, r.detail);
  for (let i = 0; i < 5; i++) {
    await b.send('Page.reload', {}, sid);
    await sleep(120 + i * 60); // reload again before the previous load finished
  }
  r = await reloads(1);
  check('quick repeated reloads, then a full load, stay at the top', r.ok, r.detail);
  check(
    'hero content is visible from the first frame, with no entrance animation',
    (await diag()).visibleAtStart === true,
  );

  await freshTab({ width: 390, height: 844 });
  await navigate(HTTP);
  r = await reloads(10);
  check('10 reloads from the hero never leave the top (mobile, local server)', r.ok, r.detail);

  // The page as a local file was where the reload scroll showed up.
  await freshTab({ width: 390, height: 844 });
  await navigate(FILE);
  r = await reloads(12);
  check('12 reloads from the hero never leave the top (mobile, file://)', r.ok, r.detail);
  await freshTab();
  await navigate(FILE);
  r = await reloads(8);
  check('8 reloads from the hero never leave the top (desktop, file://)', r.ok, r.detail);

  await freshTab({ width: 1366, height: 768 });
  await b.send('Network.setCacheDisabled', { cacheDisabled: true }, sid);
  await b.send('Emulation.setCPUThrottlingRate', { rate: 4 }, sid);
  await b.send(
    'Network.emulateNetworkConditions',
    { offline: false, latency: 300, downloadThroughput: 80_000, uploadThroughput: 40_000 },
    sid,
  );
  await navigate(HTTP, 9000);
  r = await reloads(5, { settle: 9000 });
  check(
    '5 cold-cache reloads on a slow network with 4x CPU throttling stay at the top',
    r.ok,
    r.detail,
  );

  // --- 2. Reduced motion: no autoplay, content and interaction intact ----------------------
  await freshTab({ reduce: true });
  await navigate(HTTP);
  r = await reloads(5, { settle: 3000 });
  const label = await evaluate(`document.getElementById('demo-play').textContent`);
  const typed = await evaluate(`document.getElementById('demo-input').value`);
  check(
    'reduced motion: 5 reloads stay at the top, the demo does not play by itself',
    r.ok && label === 'Play walkthrough' && typed === '//',
    `${r.detail}; ${label}; "${typed}"`,
  );

  // --- 3. Fonts: the first render wraps like the final one --------------------------------
  for (const [mode, width, height] of [
    ['late', 1366, 768],
    ['late', 390, 844],
    ['failed', 1366, 768],
    ['failed', 390, 844],
  ]) {
    await freshTab({ width, height });
    await b.send('Network.setCacheDisabled', { cacheDisabled: true }, sid);
    await b.send('Fetch.enable', { patterns: [{ urlPattern: '*.woff2' }] }, sid);
    const held = [];
    const off = b.onEvent((m) => {
      if (m.sessionId === sid && m.method === 'Fetch.requestPaused') held.push(m.params.requestId);
    });
    await navigate(HTTP, 1500);
    const geometry = `JSON.stringify(['hero-title', 'faq-title', 'final-title'].map((id) => Math.round(document.getElementById(id).getBoundingClientRect().height)).concat([Math.round(document.querySelector('.actions').getBoundingClientRect().top), document.documentElement.scrollHeight]))`;
    const before = JSON.parse(await evaluate(geometry));
    for (const id of held) {
      if (mode === 'failed')
        await b.send('Fetch.failRequest', { requestId: id, errorReason: 'Failed' }, sid);
      else await b.send('Fetch.continueRequest', { requestId: id }, sid);
    }
    off();
    await sleep(2000);
    const after = JSON.parse(await evaluate(geometry));
    const worst = Math.max(...before.map((v, i) => Math.abs(v - after[i])));
    check(
      `font ${mode} (${width}px): headings, CTA and page height match the first render within 2px`,
      held.length > 0 && worst <= 2,
      `first ${JSON.stringify(before)} final ${JSON.stringify(after)}`,
    );
  }

  // --- 4. Intentional positions are kept -----------------------------------------------------
  await freshTab();
  await navigate(HTTP);
  const faqY = await evaluate(
    `(scrollTo(0, document.getElementById('faq').offsetTop - 80), Math.round(scrollY))`,
  );
  await sleep(300);
  // Frames before the browser restores the position may read 0; after that the place must hold,
  // and no load may overshoot it or end anywhere else (no drift from one reload to the next).
  const ends = [];
  let overshoot = 0;
  for (let i = 0; i < 6; i++) {
    await b.send('Page.reload', {}, sid);
    await sleep(3000);
    const ys = (await diag()).ys;
    ends.push(ys.at(-1));
    overshoot = Math.max(overshoot, Math.max(...ys) - faqY);
  }
  check(
    'reload after scrolling to the FAQ keeps that place and does not drift',
    ends.every((y) => Math.abs(y - faqY) <= 2) && overshoot <= 2,
    `target ${faqY}, ends ${ends.join(',')}, overshoot ${overshoot}`,
  );

  await freshTab();
  await navigate(`${HTTP}#faq`, 2500);
  const faqTop = await evaluate(
    `Math.round(document.getElementById('faq').getBoundingClientRect().top)`,
  );
  const hold = (await diag()).ys;
  check(
    'a direct #faq link opens at the FAQ and stays there',
    faqTop >= 0 && faqTop <= 100 && hold.at(-1) === Math.max(...hold.slice(-30)),
    `FAQ top ${faqTop}px`,
  );

  await freshTab();
  await navigate(HTTP, 2000);
  await evaluate(`document.querySelector('.nav-links a[href="#how"]').click(), true`);
  await sleep(1500);
  const howY = await evaluate('Math.round(scrollY)');
  const smoothOff = await evaluate(
    `!document.documentElement.classList.contains('is-following-link')`,
  );
  await evaluate('history.back(), true');
  await sleep(1200);
  const backY = await evaluate('Math.round(scrollY)');
  await evaluate('history.forward(), true');
  await sleep(1200);
  const fwdY = await evaluate('Math.round(scrollY)');
  check(
    'nav link scrolls to its section; back and forward return to each place',
    howY > 300 && backY === 0 && Math.abs(fwdY - howY) <= 2 && smoothOff,
    `how ${howY}, back ${backY}, forward ${fwdY}`,
  );

  // --- 5. Keyboard and "Try the demo" ------------------------------------------------------
  await freshTab({ width: 390, height: 844 });
  await navigate(HTTP, 2000);
  await evaluate(`window.__pv.ys.length = 0, true`);
  await evaluate(`document.querySelector('[data-try-demo]').click(), true`);
  await sleep(1500);
  const trail = (await diag()).ys;
  let reversals = 0;
  for (let i = 2; i < trail.length; i++)
    if (Math.sign(trail[i] - trail[i - 1]) * Math.sign(trail[i - 1] - trail[i - 2]) < 0)
      reversals++;
  const focused = await evaluate(`document.activeElement.id`);
  const playing = await evaluate(`document.getElementById('demo-play').textContent`);
  check(
    '"Try the demo" scrolls once to the demo, focuses the box and stops the walkthrough',
    focused === 'demo-input' && reversals === 0 && trail.at(-1) > 0 && playing !== 'Pause',
    `focus ${focused}, final y ${trail.at(-1)}, reversals ${reversals}, button "${playing}"`,
  );

  await freshTab();
  await navigate(HTTP, 1500);
  await b.key(sid, 'Tab', 'Tab', 9);
  const first = await evaluate(`document.activeElement.className`);
  // A real Enter press, with the keypress ("\r") that activates a link.
  await b.send(
    'Input.dispatchKeyEvent',
    { type: 'keyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, text: '\r' },
    sid,
  );
  await b.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter' }, sid);
  await sleep(800);
  check(
    'keyboard: the first Tab reaches "Skip to content", Enter follows it',
    first === 'skip' && (await evaluate('location.hash')) === '#main',
  );

  // --- 6. The passive demo never takes focus or moves the page ------------------------------
  await freshTab();
  await b.send('Page.navigate', { url: HTTP }, sid);
  const seen = new Set();
  const heights = new Set();
  await b.waitEval(sid, `document.readyState === 'complete'`);
  for (let i = 0; i < 60; i++) {
    seen.add(await evaluate(`document.activeElement.tagName`));
    heights.add(
      await evaluate(
        `Math.round(document.getElementById('how').getBoundingClientRect().top + scrollY)`,
      ),
    );
    await sleep(100);
  }
  const inserted = await evaluate(`document.getElementById('demo-input').value`);
  check(
    'demo playback finishes without taking focus or moving the sections below',
    [...seen].join() === 'BODY' &&
      heights.size === 1 &&
      inserted.startsWith('Write a friendly email reply to Rahim'),
    `focus ${[...seen]}, section tops ${[...heights]}`,
  );

  await evaluate(
    `(() => { const b = document.getElementById('demo-play'); b.click(); b.click(); b.click(); return true; })()`,
  );
  await sleep(6500);
  const once = await evaluate(`document.getElementById('demo-input').value`);
  check(
    'Replay clicked repeatedly runs one playback, not several',
    once === 'Write a friendly email reply to Rahim. Keep it clear and concise.',
    `"${once}"`,
  );

  // --- 7. Back to the page from another page (bfcache): content still visible ---------------
  await navigate(`${HTTP}robots.txt`, 800);
  await evaluate('history.back(), true');
  await sleep(1200);
  check(
    'returning with back/forward shows the hero, not a hidden state',
    await evaluate(
      `getComputedStyle(document.getElementById('hero-title')).opacity === '1' && scrollY === 0`,
    ),
  );

  // --- 8. Small-screen menu: works with JS, links stay reachable without it ----------------
  const navState = `JSON.stringify({ btn: getComputedStyle(document.querySelector('.menu-btn')).display,
    links: getComputedStyle(document.getElementById('nav-links')).display,
    seg: getComputedStyle(document.getElementById('preview-lang')).display,
    navH: Math.round(document.getElementById('nav').getBoundingClientRect().height) })`;
  await freshTab({ width: 390, height: 844 });
  await navigate(HTTP, 1500);
  const closed = JSON.parse(await evaluate(navState));
  await evaluate(`document.querySelector('.menu-btn').click(), true`);
  await sleep(200);
  const opened = JSON.parse(await evaluate(navState));
  const expanded = await evaluate(
    `document.querySelector('.menu-btn').getAttribute('aria-expanded')`,
  );
  check(
    'mobile menu starts folded and opens from the menu button',
    closed.btn !== 'none' &&
      closed.links === 'none' &&
      opened.links === 'block' &&
      expanded === 'true',
    `closed ${JSON.stringify(closed)}, opened links ${opened.links}, aria-expanded ${expanded}`,
  );

  await freshTab({ width: 390, height: 844 });
  await b.send('Emulation.setScriptExecutionDisabled', { value: true }, sid);
  await navigate(HTTP, 1500);
  const noJs = JSON.parse(await evaluate(navState));
  await b.send('Emulation.setScriptExecutionDisabled', { value: false }, sid);
  check(
    'without JS the nav links are visible and the JS-only controls are hidden',
    noJs.btn === 'none' && noJs.links !== 'none' && noJs.seg === 'none',
    JSON.stringify(noJs),
  );

  await freshTab();
  await navigate(HTTP, 1500);
  const wide = JSON.parse(await evaluate(navState));
  check(
    'desktop shows the nav links and no menu button',
    wide.btn === 'none' && wide.links !== 'none' && wide.seg !== 'none',
    JSON.stringify(wide),
  );
}

try {
  await main();
} catch (e) {
  check('site checks ran to the end', false, String(e));
} finally {
  await b.close();
  server.close();
}
const failed = results.filter((x) => !x.ok).length;
console.log(`\n${results.length - failed}/${results.length} checks passed`);
process.exit(failed ? 1 : 0);
