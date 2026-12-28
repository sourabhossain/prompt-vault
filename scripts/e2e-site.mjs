// Real-browser regression checks for the landing page (site/): reload stability, font and layout
// stability, intentional navigation, keyboard use, the demo's playback and the colour theme.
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
    r.ok && label === 'Play demo' && typed === '//',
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

  // Bangla text must be drawn by Anek Bangla, not by a system font. Normal load and scroll only;
  // nothing here asks the page to load a font. The rendered font comes from the browser itself
  // (CSS.getPlatformFontsForNode), so a computed font-family or document.fonts.check() cannot
  // pass for it. Every element checked is Bangla text, whose glyphs the Latin file does not have.
  for (const [width, height] of [
    [1366, 768],
    [390, 844],
  ]) {
    await freshTab({ width, height });
    const fontFiles = [];
    const offFonts = b.onEvent((m) => {
      if (m.sessionId === sid && m.method === 'Network.requestWillBeSent') {
        const name = m.params.request.url.split('/').pop();
        if (name.endsWith('.woff2')) fontFiles.push(name);
      }
    });
    await navigate(HTTP, 2500);
    await evaluate(`document.getElementById('bangla').scrollIntoView(), true`);
    await sleep(1500);
    offFonts();
    await b.send('DOM.enable', {}, sid);
    await b.send('CSS.enable', {}, sid);
    const { root } = await b.send('DOM.getDocument', { depth: -1 }, sid);
    const drawn = {};
    for (const sel of [
      '.hero [lang=bn]',
      '#bangla h2',
      '#bangla p',
      '#preview [data-t=p1]',
      '#preview [data-t=s2]',
    ]) {
      const { nodeId } = await b.send(
        'DOM.querySelector',
        { nodeId: root.nodeId, selector: sel },
        sid,
      );
      const fonts = nodeId
        ? (await b.send('CSS.getPlatformFontsForNode', { nodeId }, sid)).fonts
        : [];
      drawn[sel] = {
        custom: fonts.filter((f) => f.isCustomFont).reduce((n, f) => n + f.glyphCount, 0),
        system: fonts.filter((f) => !f.isCustomFont).map((f) => `${f.familyName}=${f.glyphCount}`),
      };
    }
    const all = Object.values(drawn);
    check(
      `Bangla text (${width}px) is drawn in Anek Bangla, loaded by the page itself`,
      fontFiles.includes('anek-bangla-bengali-wght-normal.woff2') &&
        all.every((d) => d.custom > 0 && d.system.length === 0),
      `fonts ${JSON.stringify(fontFiles)} ${JSON.stringify(drawn)}`,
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
    '"Try it yourself" scrolls once to the demo, focuses the box and stops the walkthrough',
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
    once ===
      'Write a friendly email reply to Rahim.\nThank them for their message, answer each of their questions, and keep it under 120 words.',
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
    theme: getComputedStyle(document.querySelector('.theme-item')).display,
    pick: getComputedStyle(document.getElementById('theme-pick')).display,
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

  // Real (trusted) clicks and keys at real coordinates, as a visitor would tap.
  const clickAt = async (selector, { dx = 0.5, dy = 0.5, scroll = false } = {}) => {
    if (scroll) {
      await evaluate(
        `document.querySelector(${JSON.stringify(selector)}).scrollIntoView({ block: 'center' }), true`,
      );
      await sleep(200);
    }
    const r = JSON.parse(
      await evaluate(
        `JSON.stringify(document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect())`,
      ),
    );
    const at = { x: r.x + r.width * dx, y: r.y + r.height * dy, button: 'left', clickCount: 1 };
    await b.send('Input.dispatchMouseEvent', { type: 'mousePressed', ...at }, sid);
    await b.send('Input.dispatchMouseEvent', { type: 'mouseReleased', ...at }, sid);
    await sleep(200);
  };
  const menu = async () =>
    JSON.parse(
      await evaluate(`JSON.stringify({ open: document.getElementById('nav-links').classList.contains('is-open'),
        shown: getComputedStyle(document.getElementById('nav-links')).display !== 'none',
        expanded: document.querySelector('.menu-btn').getAttribute('aria-expanded'),
        focus: document.activeElement.id || document.activeElement.className || document.activeElement.tagName,
        y: Math.round(scrollY) })`),
    );
  await clickAt('.menu-btn'); // the menu from the check above is open; this closes it
  const m0 = await menu();
  await clickAt('.menu-btn');
  const m1 = await menu();
  await clickAt('.menu-btn');
  const m2 = await menu();
  check(
    'mobile menu: repeated taps on the button toggle it, aria-expanded follows',
    !m0.open &&
      m0.expanded === 'false' &&
      m1.open &&
      m1.shown &&
      m1.expanded === 'true' &&
      !m2.open &&
      !m2.shown &&
      m2.expanded === 'false',
    JSON.stringify([m0, m1, m2]),
  );

  const openMenu = async () => {
    if (!(await menu()).open) await clickAt('.menu-btn');
  };
  await openMenu();
  await clickAt('#nav-links', { dx: 0.5, dy: 0.98 }); // inside the menu, below the last link
  const m3 = await menu();
  await clickAt('.lede'); // outside, on plain text
  const m4 = await menu();
  check(
    'mobile menu: a tap inside keeps it open; a tap outside closes it',
    m3.open && m3.expanded === 'true' && !m4.open && !m4.shown && m4.expanded === 'false',
    JSON.stringify([m3, m4]),
  );

  await openMenu();
  const m5a = await menu();
  await clickAt('#demo-play', { scroll: true }); // outside, on another control
  const m5 = await menu();
  check(
    'mobile menu: tapping another control outside closes it and leaves focus on that control',
    m5a.open && !m5.open && m5.expanded === 'false' && m5.focus === 'demo-play',
    JSON.stringify(m5),
  );

  await evaluate(`scrollTo(0, 0), document.activeElement.blur(), true`);
  await sleep(200);
  await openMenu();
  await b.key(sid, 'Escape', 'Escape', 27);
  await sleep(150);
  const m6 = await menu();
  await openMenu();
  await clickAt('#nav-links a[href="#faq"]');
  await sleep(1200);
  const m7 = await menu();
  check(
    'mobile menu: Escape closes it and returns focus to the button; a link closes it and goes there',
    !m6.open &&
      m6.expanded === 'false' &&
      m6.focus === 'menu-btn' &&
      !m7.open &&
      m7.expanded === 'false' &&
      m7.y > 0 &&
      (await evaluate(`location.hash`)) === '#faq',
    JSON.stringify([m6, m7]),
  );

  await freshTab({ width: 390, height: 844 });
  await b.send('Emulation.setScriptExecutionDisabled', { value: true }, sid);
  await navigate(HTTP, 1500);
  const noJs = JSON.parse(await evaluate(navState));
  await b.send('Emulation.setScriptExecutionDisabled', { value: false }, sid);
  check(
    'without JS the nav links are visible and the JS-only controls are hidden',
    noJs.btn === 'none' &&
      noJs.links !== 'none' &&
      noJs.seg === 'none' &&
      noJs.theme === 'none' &&
      noJs.pick === 'none',
    JSON.stringify(noJs),
  );

  await freshTab();
  await navigate(HTTP, 1500);
  const wide = JSON.parse(await evaluate(navState));
  check(
    'desktop shows the nav links and no menu button',
    wide.btn === 'none' &&
      wide.links !== 'none' &&
      wide.seg !== 'none' &&
      wide.theme !== 'none' &&
      wide.pick !== 'none',
    JSON.stringify(wide),
  );

  // --- 9. Demo: guided playback controls and the hand-over to the visitor ------------------
  const FINAL =
    'Write a friendly email reply to Rahim.\nThank them for their message, answer each of their questions, and keep it under 120 words.';
  const demo = `JSON.stringify({ v: document.getElementById('demo-input').value,
    play: document.getElementById('demo-play').textContent.trim(),
    state: document.getElementById('demo-state').textContent,
    focus: document.activeElement.name || document.activeElement.id || document.activeElement.tagName,
    caret: document.getElementById('demo-input').selectionEnd,
    picker: !document.getElementById('demo-picker').hidden,
    form: !document.getElementById('demo-form').hidden,
    empty: !document.getElementById('demo-empty').hidden,
    note: !document.getElementById('demo-inserted').hidden,
    confirm: !document.getElementById('demo-confirm').hidden })`;
  const D = async () => JSON.parse(await evaluate(demo));
  const enter = async () => {
    await b.send(
      'Input.dispatchKeyEvent',
      { type: 'keyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, text: '\r' },
      sid,
    );
    await b.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter' }, sid);
    await sleep(150);
  };
  const press = async (k, code, kc, n = 1) => {
    for (let i = 0; i < n; i++) await b.key(sid, k, code, kc);
    await sleep(120);
  };
  const clickBox = async () => {
    const r = JSON.parse(
      await evaluate(
        `JSON.stringify(document.getElementById('demo-input').getBoundingClientRect())`,
      ),
    );
    const at = { x: r.x + r.width - 24, y: r.y + r.height - 16, button: 'left', clickCount: 1 };
    await b.send('Input.dispatchMouseEvent', { type: 'mousePressed', ...at }, sid);
    await b.send('Input.dispatchMouseEvent', { type: 'mouseReleased', ...at }, sid);
    await sleep(150);
  };
  const playBtn = `document.getElementById('demo-play').click(), true`;

  // Pause holds the playback exactly where it is; Resume finishes it.
  await freshTab();
  await navigate(HTTP, 600);
  await b.waitEval(sid, `document.getElementById('demo-input').value.startsWith('//r')`);
  await evaluate(playBtn); // Pause, mid-way through typing //rep
  const p1 = await D();
  await sleep(1800);
  const p2 = await D();
  await evaluate(
    `window.__after = []; window.__tick = setInterval(() => __after.push(document.getElementById('demo-input').value), 20); true`,
  );
  await evaluate(playBtn); // Resume
  await sleep(5000);
  const p3 = await D();
  const afterResume = JSON.parse(await evaluate(`clearInterval(__tick), JSON.stringify(__after)`));
  await sleep(4500); // the highlight fades over 4.2 s after the insert
  const marks = JSON.parse(
    await evaluate(
      `JSON.stringify([...document.querySelectorAll('#demo-mirror .val')].map((v) => [v.textContent, getComputedStyle(v).textDecorationStyle, getComputedStyle(v).backgroundColor]))`,
    ),
  );
  check(
    'after the walkthrough the filled-in values stay quietly marked (dotted line, no tint)',
    marks.length === 2 &&
      marks.every(([, line, bg]) => line === 'dotted' && /rgba\(.*, 0\)$/.test(bg)) &&
      marks.some(([t]) => t === 'Rahim'),
    JSON.stringify(marks),
  );
  const restarted = afterResume.filter((v) => v.length < p1.v.length && p1.v.startsWith(v));
  check(
    'Resume continues from where the playback paused, not from the start',
    p1.v.length > 2 && afterResume.length > 0 && afterResume[0] === p1.v && restarted.length === 0,
    `paused at "${p1.v}", first after Resume "${afterResume[0]}", shorter states ${JSON.stringify(restarted)}`,
  );
  check(
    'Pause stops the playback where it is; Resume finishes it',
    p1.play === 'Resume' &&
      p1.state === 'Paused' &&
      p2.v === p1.v &&
      p2.play === 'Resume' &&
      p3.v === FINAL &&
      p3.play === 'Replay',
    `paused "${p1.v}" then "${p2.v}", resumed to "${p3.v}"`,
  );

  // Leaving the view pauses; coming back resumes. A hidden tab does the same.
  await evaluate(playBtn); // Replay
  await sleep(700);
  await evaluate(`scrollTo(0, document.body.scrollHeight), true`);
  await sleep(400);
  const o1 = await D();
  await sleep(1500);
  const o2 = await D();
  await evaluate(`scrollTo(0, 0), true`);
  await sleep(5200);
  const o3 = await D();
  check(
    'the playback pauses while the demo is out of view and resumes when it is back',
    o1.state === 'Paused' && o2.v === o1.v && o3.v === FINAL,
    `out of view "${o1.v}" (${o1.state}), back "${o3.v}"`,
  );

  // (Simulated: CDP cannot hide a headless tab, so document.hidden is overridden in the page.)
  const setHidden = (h) =>
    evaluate(
      `Object.defineProperty(document, 'hidden', { value: ${h}, configurable: true }), document.dispatchEvent(new Event('visibilitychange')), true`,
    );
  await evaluate(playBtn);
  await sleep(700);
  await setHidden(true);
  const h1 = await D();
  await sleep(1500);
  const h2 = await D();
  await setHidden(false);
  await sleep(5200);
  const h3 = await D();
  await evaluate(playBtn); // Replay, then a Pause by the visitor
  await sleep(700);
  await evaluate(playBtn);
  await setHidden(true);
  await setHidden(false);
  await sleep(1500);
  const h4 = await D();
  check(
    'a hidden tab pauses the playback; showing it again resumes, but not after a Pause',
    h1.state === 'Paused' && h2.v === h1.v && h3.v === FINAL && h4.play === 'Resume',
    `hidden "${h1.v}", shown "${h3.v}", after a Pause: ${h4.play}`,
  );

  // Taking over mid-typing: no old callback may change the box afterwards.
  await evaluate(playBtn); // Resume what was paused, then Replay from the start
  await sleep(5000);
  await evaluate(playBtn);
  await sleep(1150);
  await clickBox();
  await b.typeText(sid, 'x');
  const t1 = await D();
  await sleep(6000);
  const t2 = await D();
  check(
    'clicking into the box mid-playback hands it over; 6 s later nothing has changed it',
    t1.state === 'Your turn' &&
      t1.focus === 'demo-input' &&
      t2.v === t1.v &&
      t1.v.endsWith('x') &&
      t2.play === 'Replay',
    `"${t1.v}" then "${t2.v}", state ${t1.state}`,
  );

  // Replay must not erase the visitor's text without asking.
  await evaluate(playBtn);
  const c1 = await D();
  await evaluate(`document.getElementById('demo-confirm-no').click(), true`);
  const c2 = await D();
  await evaluate(playBtn);
  await evaluate(`document.getElementById('demo-confirm-yes').click(), true`);
  await sleep(5200);
  const c3 = await D();
  check(
    'Replay over the visitor\'s text asks first; "Keep my text" keeps it, "Clear and replay" replays',
    c1.confirm &&
      c1.v === t2.v &&
      !c2.confirm &&
      c2.v === t2.v &&
      c2.state === 'Your turn' &&
      c3.v === FINAL,
    `asked ${c1.confirm}, kept "${c2.v}", replayed "${c3.v}"`,
  );

  // The whole flow by keyboard, in the middle of the visitor's own text.
  await freshTab();
  await navigate(HTTP, 600);
  await evaluate(`document.querySelector('[data-try-demo]').click(), true`);
  await sleep(600);
  await b.typeText(sid, 'Hi  bye');
  await press('ArrowLeft', 'ArrowLeft', 37, 4);
  await b.typeText(sid, '//rep');
  await sleep(150);
  const k1 = JSON.parse(
    await evaluate(
      `JSON.stringify({ n: document.querySelectorAll('#demo-list [role=option]').length, mark: [...document.querySelectorAll('#demo-list mark')].map((m) => m.textContent), keys: document.getElementById('demo-keys').textContent.replace(/\\s+/g, ' ').trim() })`,
    ),
  );
  await enter(); // Customize
  const k2 = await D();
  // The form's title names the form; it is not a section of the page, so not a heading.
  await b.send('DOM.enable', {}, sid);
  await b.send('Accessibility.enable', {}, sid);
  const { root: doc } = await b.send('DOM.getDocument', { depth: -1 }, sid);
  const { nodeId: formNode } = await b.send(
    'DOM.querySelector',
    { nodeId: doc.nodeId, selector: '#demo-form' },
    sid,
  );
  const ax = await b.send(
    'Accessibility.getPartialAXTree',
    { nodeId: formNode, fetchRelatives: false },
    sid,
  );
  const order = JSON.parse(
    await evaluate(
      `JSON.stringify({ inDemo: document.querySelectorAll('#demo :is(h1,h2,h3,h4,h5,h6)').length, levels: [...document.querySelectorAll('h1,h2,h3,h4,h5,h6')].map((h) => +h.tagName[1]) })`,
    ),
  );
  const skips = order.levels.filter((l, i) => i > 0 && l > order.levels[i - 1] + 1);
  check(
    'with the form open: no heading inside the demo, no skipped heading level, the form is named by its title',
    order.inDemo === 0 &&
      order.levels[0] === 1 &&
      skips.length === 0 &&
      ax.nodes[0]?.name?.value === 'Polite email reply' &&
      ax.nodes[0]?.role?.value === 'form',
    `in demo ${order.inDemo}, levels ${order.levels.join('')}, form ${ax.nodes[0]?.role?.value} "${ax.nodes[0]?.name?.value}"`,
  );
  await enter(); // Insert prompt with an empty Name: inline error, focus stays on Name
  const k3 = JSON.parse(
    await evaluate(
      `JSON.stringify({ focus: document.activeElement.name, invalid: document.activeElement.getAttribute('aria-invalid'), err: document.getElementById(document.activeElement.getAttribute('aria-describedby') || 'x')?.textContent, preview: document.querySelector('.preview-text').textContent })`,
    ),
  );
  await b.typeText(sid, '   '); // whitespace only is still no name
  await enter();
  const k3b = JSON.parse(
    await evaluate(
      `JSON.stringify({ focus: document.activeElement.name, invalid: document.activeElement.getAttribute('aria-invalid'), form: !document.getElementById('demo-form').hidden, v: document.getElementById('demo-input').value })`,
    ),
  );
  await press('Escape', 'Escape', 27); // back to the results, query kept
  const k4 = await D();
  await enter();
  // Bangla through an IME: the Enter that confirms the composition must not submit.
  await b.send('Input.imeSetComposition', { text: 'রহি', selectionStart: 3, selectionEnd: 3 }, sid);
  await b.send(
    'Input.dispatchKeyEvent',
    { type: 'rawKeyDown', key: 'Process', code: 'Enter', windowsVirtualKeyCode: 229 },
    sid,
  );
  await b.send('Input.insertText', { text: 'রহিম' }, sid);
  await b.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter' }, sid);
  await sleep(200);
  const k5 = JSON.parse(
    await evaluate(
      `JSON.stringify({ form: !document.getElementById('demo-form').hidden, preview: document.querySelector('.preview-text').textContent, err: document.querySelector('.field-error:not([hidden])') !== null })`,
    ),
  );
  await enter(); // Insert prompt
  const k6 = await D();
  const want =
    'Hi Write a friendly email reply to রহিম.\nThank them for their message, answer each of their questions, and keep it under 120 words. bye';
  check(
    'keyboard: //rep finds the prompt and marks why it matched; Enter customizes',
    k1.n === 1 &&
      k1.mark.includes('rep') &&
      k1.keys === '↑↓ Navigate · Enter Customize · Esc Close' &&
      k2.form &&
      k2.focus === 'name',
    JSON.stringify(k1),
  );
  check(
    'empty Name: an inline error, focus on Name, a placeholder in the preview, nothing inserted',
    k3.focus === 'name' &&
      k3.invalid === 'true' &&
      /name/i.test(k3.err ?? '') &&
      k3.preview.includes('[Name]') &&
      k2.v === 'Hi //rep bye',
    JSON.stringify(k3),
  );
  check(
    'Esc in the form goes back to the results with the query kept',
    k4.picker && !k4.form && k4.v === 'Hi //rep bye' && k4.focus === 'demo-input',
    JSON.stringify(k4),
  );
  check(
    'Bangla by IME: the composing Enter does not submit; the preview updates as typed',
    k5.form && k5.preview.includes('রহিম') && !k5.err,
    JSON.stringify(k5),
  );
  check(
    'insert replaces only //rep, keeps the text around it and puts the caret after the prompt',
    k6.v === want && k6.caret === want.length - ' bye'.length && k6.note && !k6.picker,
    `"${k6.v}", caret ${k6.caret}`,
  );
  check(
    'whitespace-only Name: still an error, focus on Name, nothing inserted',
    k3b.focus === 'name' && k3b.invalid === 'true' && k3b.form && k3b.v === 'Hi //rep bye',
    JSON.stringify(k3b),
  );
  const words = JSON.parse(
    await evaluate(
      `JSON.stringify({ note: document.getElementById('demo-inserted').textContent.replace(/\\s+/g, ' ').trim(), said: document.getElementById('demo-status').textContent, all: document.getElementById('demo').textContent })`,
    ),
  );
  // The confirmation sits under the last line of text (" bye" here), inside the box, on no text.
  const notePlace = JSON.parse(
    await evaluate(`JSON.stringify((() => {
      const r = (e) => e.getBoundingClientRect();
      const note = r(document.getElementById('demo-inserted'));
      const end = r(document.getElementById('demo-mirror').lastElementChild);
      const box = r(document.querySelector('#demo .field'));
      return { gap: Math.round(note.top - end.bottom), inside: note.left >= box.left && note.right <= box.right + 1 && note.bottom <= box.bottom + 1 };
    })())`),
  );
  check(
    'the confirmation sits just under the text it is about, inside the box, and names the prompt',
    notePlace.gap >= 0 &&
      notePlace.gap <= 16 &&
      notePlace.inside &&
      /Polite email reply/.test(words.note),
    JSON.stringify(notePlace),
  );
  check(
    'the result says "Prompt inserted", never that a message was sent or an answer generated',
    /^Prompt inserted\b/.test(words.note) &&
      /Prompt inserted/.test(words.said) &&
      !/ready to send|message sent|sending|generat/i.test(words.note + words.said + words.all),
    `note "${words.note}", status "${words.said}"`,
  );

  // No results: a message, and Enter inserts nothing.
  await b.key(sid, 'End', 'End', 35, 2); // Ctrl+End: the end of the text, not of the line
  await sleep(120);
  await b.typeText(sid, ' //zzz');
  const n1 = await D();
  await enter();
  const n2 = await D();
  check(
    'no matching prompts: "No matching prompts" shows and Enter inserts no prompt',
    n1.picker && n1.empty && !n2.v.slice(want.length).includes('Write') && !n2.form,
    `"${n2.v.slice(want.length).replace('\n', '\\n')}"`,
  );
  await sleep(5500);
  check(
    'after the visitor took over, no playback step ever changes the box',
    (await D()).v === n2.v,
  );

  // Replay with nothing typed asks nothing; Cancel keeps the query; fast repeats insert once.
  await freshTab();
  await navigate(HTTP, 600);
  await evaluate(`document.querySelector('[data-try-demo]').click(), true`);
  await sleep(600);
  await evaluate(playBtn);
  await sleep(100);
  const r1 = await D();
  check(
    'Replay with an empty box plays at once, with no question',
    !r1.confirm && r1.state === 'Playing demo',
    JSON.stringify(r1),
  );
  await evaluate(`document.querySelector('[data-try-demo]').click(), true`);
  await sleep(600);
  await b.typeText(sid, '//rep');
  await enter(); // Customize
  await b.typeText(sid, 'Ana');
  await clickAt('#demo-form button:not([type=submit])'); // Cancel
  const r2 = await D();
  await enter(); // Customize again
  await b.typeText(sid, 'Ana');
  const insertAt = JSON.parse(
    await evaluate(
      `JSON.stringify(document.querySelector('#demo-form button[type=submit]').getBoundingClientRect())`,
    ),
  );
  const at = {
    x: insertAt.x + insertAt.width / 2,
    y: insertAt.y + insertAt.height / 2,
    button: 'left',
    clickCount: 1,
  };
  for (let i = 0; i < 2; i++) {
    await b.send('Input.dispatchMouseEvent', { type: 'mousePressed', ...at }, sid);
    await b.send('Input.dispatchMouseEvent', { type: 'mouseReleased', ...at }, sid);
  }
  await sleep(300);
  await b.key(sid, 'End', 'End', 35, 2);
  await b.typeText(sid, ' //rep');
  await enter(); // Customize
  await b.typeText(sid, 'Bo');
  for (let i = 0; i < 2; i++)
    await b.send(
      'Input.dispatchKeyEvent',
      { type: 'keyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, text: '\r' },
      sid,
    );
  await b.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter' }, sid);
  await sleep(300);
  const r3 = await D();
  const count = (s) => r3.v.split(s).length - 1;
  check(
    'Cancel goes back to the results with the query kept',
    r2.picker && !r2.form && r2.v === '//rep' && r2.focus === 'demo-input',
    JSON.stringify(r2),
  );
  check(
    'a double click on Insert prompt, or a double Enter, inserts the prompt once',
    count('reply to Ana.') === 1 && count('reply to Bo.') === 1 && !r3.v.includes('//rep'),
    JSON.stringify(r3.v),
  );

  // A long draft: after the insert the box scrolls to the prompt, and the note never covers text.
  await freshTab({ width: 390, height: 844 });
  await navigate(HTTP, 600);
  await evaluate(`document.querySelector('[data-try-demo]').click(), true`);
  await sleep(800);
  const draft = Array.from({ length: 14 }, (_, i) => `Line ${i + 1} of a long draft`).join('\n');
  await b.send('Input.insertText', { text: `${draft}\n//rep` }, sid);
  await sleep(200);
  await enter(); // Customize
  await b.typeText(sid, 'Ana');
  await enter(); // Insert prompt
  const long = JSON.parse(
    await evaluate(`JSON.stringify((() => {
      const R = (e) => e.getBoundingClientRect();
      const box = R(document.getElementById('demo-input'));
      const ins = R(document.querySelector('#demo-mirror .ins'));
      const noteEl = document.getElementById('demo-inserted');
      const note = R(noteEl);
      return { insSeen: ins.top >= box.top && ins.bottom <= box.bottom, noteBelow: note.top >= ins.bottom - 1,
        noteSeen: getComputedStyle(noteEl).visibility === 'visible' && note.bottom <= box.bottom + 1,
        scrolled: document.getElementById('demo-input').scrollTop,
        sameWrap: document.getElementById('demo-mirror').scrollHeight === document.getElementById('demo-input').scrollHeight };
    })())`),
  );
  check(
    'a long draft: the box scrolls to the inserted prompt and the note sits under it, on no text; the marks wrap exactly like the text',
    long.insSeen && long.noteBelow && long.noteSeen && long.scrolled > 0 && long.sameWrap,
    JSON.stringify(long),
  );

  // Reduced motion: Play shows whole states, never a half-typed one.
  await freshTab({ reduce: true });
  await navigate(HTTP, 800);
  await evaluate(
    `window.__seen = new Set(); setInterval(() => { __seen.add(document.getElementById('demo-input').value); const n = document.querySelector('#demo-form [name=name]'); if (n) __seen.add('name:' + n.value); }, 30); true`,
  );
  await evaluate(playBtn);
  await sleep(7500);
  const shown = JSON.parse(await evaluate(`JSON.stringify([...__seen])`));
  const partial = shown.filter((v) => ['/', '//r', '//re', 'name:R', 'name:Rah'].includes(v));
  check(
    'reduced motion: the walkthrough shows whole states, no typewriter, and ends on the result',
    partial.length === 0 && shown.includes(FINAL),
    JSON.stringify(shown),
  );

  // --- 10. Colour theme: Auto by the hour, the visitor's choice kept --------------------------
  // The page's clock is set per tab (a running clock from the given time), so these checks do
  // not depend on when the suite runs. Tabs share this browser's storage, so it is cleared first
  // and last.
  const atClock = (h, m = 30, s = 0) =>
    `(() => { const R = Date; const off = new R(2026, 5, 1, ${h}, ${m}, ${s}).getTime() - R.now();
      class D extends R { constructor(...a) { if (a.length) super(...a); else super(R.now() + off); } static now() { return R.now() + off; } }
      window.Date = D;
      new MutationObserver((_, o) => { if (document.body) { window.__themeAtBody = document.documentElement.dataset.theme || 'none'; o.disconnect(); } }).observe(document, { childList: true, subtree: true });
    })();`;
  const themeTab = async (clock, { width = 1366, height = 768 } = {}) => {
    await freshTab({ width, height });
    await b.send('Page.addScriptToEvaluateOnNewDocument', { source: clock }, sid);
    await navigate(HTTP, 1200);
  };
  const theme = async () =>
    JSON.parse(
      await evaluate(`JSON.stringify({
        theme: document.documentElement.dataset.theme,
        pref: document.documentElement.dataset.themePref,
        atBody: window.__themeAtBody,
        stored: localStorage.getItem('pv-theme'),
        page: getComputedStyle(document.body).backgroundColor,
        hero: getComputedStyle(document.querySelector('.hero')).backgroundColor,
        scheme: getComputedStyle(document.documentElement).colorScheme,
        btn: document.querySelector('#theme-toggle .theme-label').textContent.trim(),
        pick: [...document.querySelectorAll('#theme-pick [aria-pressed=true]')].map((e) => e.dataset.themePref).join(),
      })`),
    );
  const FOREST = 'rgb(18, 61, 49)';

  await themeTab(atClock(10));
  await evaluate(`localStorage.removeItem('pv-theme'), true`);
  await navigate(HTTP, 1200);
  const day = await theme();
  check(
    'theme: Auto at 10:30 is light from the first paint, nothing stored',
    day.theme === 'light' &&
      day.atBody === 'light' &&
      day.pref === 'auto' &&
      day.stored === null &&
      day.page === 'rgb(247, 249, 246)' &&
      day.scheme === 'light' &&
      day.btn === 'Switch to dark theme' &&
      day.pick === 'auto',
    JSON.stringify(day),
  );

  await themeTab(atClock(22));
  const night = await theme();
  check(
    'theme: Auto at 22:30 is dark from the first paint; the forest hero stays',
    night.theme === 'dark' &&
      night.atBody === 'dark' &&
      night.pref === 'auto' &&
      night.page === 'rgb(11, 24, 20)' &&
      night.hero === FOREST &&
      night.scheme === 'dark' &&
      night.btn === 'Switch to light theme' &&
      night.pick === 'auto',
    JSON.stringify(night),
  );

  await clickAt('#theme-toggle');
  await sleep(500);
  const flipped = await theme();
  await navigate(HTTP, 1200);
  const kept = await theme();
  check(
    'theme: the header button switches to light at night, and the choice survives a reload',
    flipped.theme === 'light' &&
      flipped.stored === 'light' &&
      flipped.btn === 'Switch to dark theme' &&
      flipped.pick === 'light' &&
      kept.theme === 'light' &&
      kept.atBody === 'light' &&
      kept.pref === 'light',
    JSON.stringify({ flipped, kept }),
  );

  await evaluate(`document.getElementById('theme-toggle').focus(), true`);
  await b.send(
    'Input.dispatchKeyEvent',
    { type: 'keyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, text: '\r' },
    sid,
  );
  await b.send(
    'Input.dispatchKeyEvent',
    { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 },
    sid,
  );
  await sleep(500);
  const byKey = await theme();
  check(
    'theme: the header button works from the keyboard; its label names the theme it switches to',
    byKey.theme === 'dark' &&
      byKey.stored === 'dark' &&
      byKey.btn === 'Switch to light theme' &&
      (await evaluate(`document.getElementById('theme-toggle').title`)) === byKey.btn,
    JSON.stringify(byKey),
  );

  await clickAt('#theme-pick [data-theme-pref=light]', { scroll: true });
  await sleep(500);
  const pickedLight = await theme();
  await clickAt('#theme-pick [data-theme-pref=auto]');
  await sleep(500);
  const backToAuto = await theme();
  check(
    'theme: the footer picker sets Light, and Auto clears the choice and follows the hour again',
    pickedLight.theme === 'light' &&
      pickedLight.stored === 'light' &&
      pickedLight.pick === 'light' &&
      backToAuto.theme === 'dark' &&
      backToAuto.stored === null &&
      backToAuto.pick === 'auto' &&
      backToAuto.btn === 'Switch to light theme',
    JSON.stringify({ pickedLight, backToAuto }),
  );

  await themeTab(atClock(17, 59, 57));
  const before6pm = await theme();
  await sleep(4000);
  await evaluate(`document.dispatchEvent(new Event('visibilitychange')), true`);
  await sleep(300);
  const after6pm = await theme();
  check(
    'theme: Auto turns dark at 18:00 while the page is open (on return to the tab)',
    before6pm.theme === 'light' && after6pm.theme === 'dark' && after6pm.stored === null,
    `${before6pm.theme} -> ${after6pm.theme}`,
  );

  // Wide screens: a square icon in the header row. Small screens: a labelled row in the menu.
  const themePlace = `JSON.stringify((() => {
    const mid = (s) => { const q = document.querySelector(s).getBoundingClientRect(); return Math.round(q.top + q.height / 2); };
    const r = document.getElementById('theme-toggle').getBoundingClientRect();
    return { mids: [mid('.brand'), mid('.nav-cta'), mid('#theme-toggle')], size: [Math.round(r.width), Math.round(r.height)],
      label: getComputedStyle(document.querySelector('#theme-toggle .theme-label')).clipPath,
      over: document.documentElement.scrollWidth - innerWidth };
  })())`;
  await themeTab(atClock(10));
  const wideTheme = JSON.parse(await evaluate(themePlace));
  check(
    'theme: on desktop the theme button is a 44px icon in the header row',
    Math.max(...wideTheme.mids) - Math.min(...wideTheme.mids) <= 4 &&
      wideTheme.size.join() === '44,44' &&
      wideTheme.label !== 'none' &&
      wideTheme.over <= 0,
    JSON.stringify(wideTheme),
  );
  for (const width of [320, 390]) {
    await themeTab(atClock(22), { width, height: 740 });
    const header = JSON.parse(
      await evaluate(`JSON.stringify((() => {
        const mids = ['.brand', '.nav-cta', '.menu-btn'].map((s) => { const q = document.querySelector(s).getBoundingClientRect(); return Math.round(q.top + q.height / 2); });
        return { mids, hidden: document.getElementById('theme-toggle').getClientRects().length === 0 };
      })())`),
    );
    await clickAt('.menu-btn');
    const inMenu = JSON.parse(await evaluate(themePlace));
    await clickAt('#theme-toggle');
    await sleep(500);
    const after = await theme();
    const open = await evaluate(
      `document.getElementById('nav-links').classList.contains('is-open')`,
    );
    check(
      `theme: at ${width}px the header keeps one row and the menu has a labelled theme row that works`,
      Math.max(...header.mids) - Math.min(...header.mids) <= 4 &&
        header.hidden &&
        inMenu.size[1] >= 44 &&
        inMenu.label === 'none' &&
        inMenu.over <= 0 &&
        after.theme === 'light' &&
        after.btn === 'Switch to dark theme' &&
        open === true,
      JSON.stringify({ header, inMenu, theme: after.theme, open }),
    );
    await evaluate(`localStorage.removeItem('pv-theme'), true`); // the next width starts in Auto
  }
  await evaluate(`localStorage.removeItem('pv-theme'), true`);

  // --- 11. Landing review (2026-12-28) -----------------------------------------------------
  // In-page links stop each section right under the sticky nav: no strip of the section above.
  await freshTab();
  await navigate(HTTP, 1500);
  const stops = [];
  for (const id of ['how', 'bangla', 'faq']) {
    await evaluate(`scrollTo(0, 0), true`);
    await sleep(200);
    await evaluate(`document.querySelector('.nav-links a[href="#${id}"]').click(), true`);
    await sleep(1400);
    stops.push(
      JSON.parse(
        await evaluate(
          `JSON.stringify({ id: '${id}', gap: Math.round(document.getElementById('${id}').getBoundingClientRect().top - document.getElementById('nav').getBoundingClientRect().bottom) })`,
        ),
      ),
    );
  }
  check(
    'nav links stop each section right under the nav, with no strip of the section above',
    stops.every((x) => x.gap >= 0 && x.gap <= 1),
    JSON.stringify(stops),
  );

  // The words the review asked for, and nothing it asked to leave out.
  const copy = JSON.parse(
    await evaluate(`JSON.stringify({
      lede: document.querySelector('.lede').textContent.replace(/\\s+/g, ' '),
      trust: document.querySelector('.trust').textContent.replace(/\\s+/g, ' '),
      nav: document.querySelector('.nav-links a[href="#bangla"]').textContent.trim(),
      faq: [...document.querySelectorAll('.faq summary')].map((x) => x.textContent.trim()),
      features: [...document.querySelectorAll('.bento h3')].map((x) => x.textContent.trim()),
      templates: document.querySelector('.mock-templates')?.closest('.panel')?.textContent ?? '',
      names: /ChatGPT|Claude|Gemini|Copilot/.test(document.body.textContent),
      counts: /\\b\\d+\\s+(users|ratings|reviews)\\b/i.test(document.body.textContent) })`),
  );
  check(
    'copy: AI prompts and Chrome on desktop in the hero, "Bangla support" in the nav, templates and the secret warning in the features, the permission in the FAQ; no account question, AI product names or user counts',
    /AI prompts/.test(copy.lede) &&
      /Chrome on desktop/.test(copy.trust) &&
      /Open source/.test(copy.trust) &&
      copy.nav === 'Bangla support' &&
      copy.features.length === 5 &&
      /68 ready-made prompts in English and Bangla/.test(copy.templates) &&
      copy.features.some((x) => /secrets/i.test(x)) &&
      copy.faq.some((x) => /read and change data on all websites/.test(x)) &&
      !copy.faq.some((x) => /account/i.test(x)) &&
      !copy.names &&
      !copy.counts,
    JSON.stringify({ ...copy, templates: copy.templates.slice(0, 60) }),
  );

  // Small bold text is drawn without hinting, so the dot of i stays off the stem at 1x.
  const rendering = JSON.parse(
    await evaluate(
      `JSON.stringify(['.opt-title', '.composer-title', '#demo-input', '#demo-play', '.tpl-title'].map((x) => getComputedStyle(document.querySelector(x)).textRendering))`,
    ),
  );
  check(
    'text, buttons and the demo box use geometricPrecision rendering (no "Pollte" at 1x)',
    rendering.every((x) => x === 'geometricprecision'),
    rendering.join(),
  );

  // Screen readers hear the new count when the visitor filters the list.
  await freshTab();
  await navigate(HTTP, 800);
  await evaluate(`document.querySelector('[data-try-demo]').click(), true`);
  await sleep(700);
  await b.typeText(sid, '//');
  await sleep(500);
  const said1 = await evaluate(`document.getElementById('demo-status').textContent`);
  await b.typeText(sid, 'rep');
  await sleep(800);
  const said2 = await evaluate(`document.getElementById('demo-status').textContent`);
  await b.typeText(sid, 'zz');
  await sleep(800);
  const said3 = await evaluate(`document.getElementById('demo-status').textContent`);
  check(
    'filtering announces the new count, in the singular for one, and "No matching prompts" for none',
    /^3 prompts\./.test(said1) && said2 === '1 prompt.' && said3 === 'No matching prompts.',
    JSON.stringify([said1, said2, said3]),
  );

  // The headline next to the demo never moves: result, list, form, validation error, insert.
  for (const width of [1366, 1024]) {
    await freshTab({ width, height: 800 });
    await navigate(HTTP, 9500); // the walkthrough has finished
    // The headline's page position, or -1 when the page is wider than the window.
    const top = `document.documentElement.scrollWidth > document.documentElement.clientWidth ? -1 : Math.round(document.getElementById('hero-title').getBoundingClientRect().top + scrollY)`;
    const tops = [await evaluate(top)];
    await evaluate(`document.querySelector('[data-try-demo]').click(), true`);
    await sleep(700);
    await b.typeText(sid, '//rep');
    await sleep(400);
    tops.push(await evaluate(top));
    await enter(); // Customize
    await sleep(400);
    tops.push(await evaluate(top));
    await enter(); // Insert with an empty Name: the error shows
    await sleep(300);
    const err = JSON.parse(
      await evaluate(
        `JSON.stringify({ shown: !!document.querySelector('.field-error:not([hidden])'), text: document.querySelector('.field-error:not([hidden])')?.textContent, rows: [...document.querySelectorAll('.fill-label-row')].map((r) => Math.round(r.getBoundingClientRect().height)) })`,
      ),
    );
    tops.push(await evaluate(top));
    await b.typeText(sid, 'Ana');
    await enter(); // Insert
    await sleep(500);
    tops.push(await evaluate(top));
    const end = JSON.parse(
      await evaluate(
        `JSON.stringify({ v: document.getElementById('demo-input').value, note: !document.getElementById('demo-inserted').hidden })`,
      ),
    );
    check(
      `at ${width}px the hero headline stays put through the demo, including the validation error, and the page never gets wider than the window`,
      new Set(tops).size === 1 &&
        tops[0] > 0 &&
        err.shown &&
        err.text === 'Enter a name.' &&
        new Set(err.rows).size === 1 &&
        end.note &&
        end.v.startsWith('Write a friendly email reply to Ana.'),
      `tops ${tops.join(',')}, error ${JSON.stringify(err)}`,
    );
  }

  // Phones: the hero says where it installs and offers to send the link to a computer.
  await freshTab();
  await navigate(HTTP, 1000);
  const deskNote = await evaluate(`document.getElementById('phone-note').hidden`);
  await freshTab({ width: 390, height: 844 });
  await b.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 }, sid);
  await b.send('Browser.grantPermissions', {
    origin: HTTP.replace(/\/$/, ''),
    permissions: ['clipboardReadWrite', 'clipboardSanitizedWrite'],
  });
  await navigate(HTTP, 1200);
  const phone = JSON.parse(
    await evaluate(
      `JSON.stringify({ media: matchMedia('(hover: none) and (pointer: coarse)').matches, hidden: document.getElementById('phone-note').hidden, share: typeof navigator.share })`,
    ),
  );
  await clickAt('#share-link', { scroll: true });
  await sleep(400);
  const shared = JSON.parse(
    await evaluate(
      `(async () => JSON.stringify({ label: document.querySelector('#share-link .share-label').textContent, said: document.getElementById('share-status').textContent, clip: await navigator.clipboard.readText().catch((e) => 'error: ' + e.name) }))()`,
    ),
  );
  check(
    'phones: the hero offers to send the link to a computer and copies the site address; desktops do not see it',
    deskNote === true &&
      phone.media &&
      !phone.hidden &&
      (phone.share === 'function' ||
        (shared.label === 'Link copied' &&
          shared.clip === 'https://sourabhossain.github.io/prompt-vault/' &&
          /Link copied/.test(shared.said))),
    JSON.stringify({ deskNote, phone, shared }),
  );

  // --- 12. The Bangla page (bn/) ---------------------------------------------------------------
  const BN = `${HTTP}bn/`;
  const SITE = 'https://sourabhossain.github.io/prompt-vault/';
  const headOf = `JSON.stringify({
    lang: document.documentElement.lang,
    canonical: document.querySelector('link[rel="canonical"]')?.href,
    alt: Object.fromEntries([...document.querySelectorAll('link[rel="alternate"][hreflang]')].map((l) => [l.hreflang, l.href])),
    ogImage: document.querySelector('meta[property="og:image"]')?.content,
    ogUrl: document.querySelector('meta[property="og:url"]')?.content,
    langLink: (() => { const a = document.querySelector('.nav-links a.lang-link'); return a && { href: a.href, hreflang: a.hreflang, lang: a.lang, text: a.textContent.trim() }; })() })`;
  await freshTab();
  await navigate(HTTP, 800);
  const enHead = JSON.parse(await evaluate(headOf));
  await navigate(BN, 1500);
  const bnHead = JSON.parse(await evaluate(headOf));
  const alts = { en: SITE, bn: `${SITE}bn/`, 'x-default': SITE };
  check(
    'bn/: lang="bn", its own canonical and og:url, the Bangla social image, and hreflang en, bn and x-default on both pages pointing at each other',
    bnHead.lang === 'bn' &&
      bnHead.canonical === `${SITE}bn/` &&
      bnHead.ogUrl === `${SITE}bn/` &&
      bnHead.ogImage === `${SITE}img/og-bn.png` &&
      enHead.ogImage === `${SITE}img/og.png` &&
      JSON.stringify(bnHead.alt) === JSON.stringify(alts) &&
      JSON.stringify(enHead.alt) === JSON.stringify(alts),
    JSON.stringify({ en: enHead.alt, bn: bnHead }),
  );
  check(
    'each page links to the other language in the nav, marked with its language',
    enHead.langLink?.href === BN &&
      enHead.langLink.hreflang === 'bn' &&
      enHead.langLink.lang === 'bn' &&
      bnHead.langLink?.href === HTTP &&
      bnHead.langLink.hreflang === 'en' &&
      bnHead.langLink.lang === 'en' &&
      bnHead.langLink.text === 'English',
    JSON.stringify([enHead.langLink, bnHead.langLink]),
  );

  // Everything the Bangla page asks for exists (it lives one folder down) and the fonts load.
  const files = JSON.parse(
    await evaluate(`JSON.stringify([...new Set([
      ...[...document.querySelectorAll('link[href], script[src], img[src]')].map((e) => e.href || e.src),
      document.querySelector('meta[property="og:image"]').content.replace('${SITE}', '${HTTP}'),
    ])].filter((u) => u.startsWith('${HTTP}')))`),
  );
  const missing = [];
  for (const u of files) if ((await fetch(u)).status !== 200) missing.push(u);
  const bnFonts = JSON.parse(
    await evaluate(
      `document.fonts.ready.then(() => JSON.stringify({ bengali: document.fonts.check('700 40px "PV Anek Bengali"', 'আপনার'), latin: document.fonts.check('700 40px "PV Anek"', 'Prompt'), sheet: document.styleSheets[0].cssRules.length > 100, h1: getComputedStyle(document.getElementById('hero-title')).letterSpacing }))`,
    ),
  );
  check(
    'bn/: every stylesheet, script, image and the social image it names load, the Bangla and Latin fonts load, and the headline keeps natural letter spacing',
    files.length >= 8 &&
      missing.length === 0 &&
      bnFonts.bengali &&
      bnFonts.latin &&
      bnFonts.sheet &&
      bnFonts.h1 === 'normal',
    JSON.stringify({ files: files.length, missing, bnFonts }),
  );

  // The guided demo plays the Bangla prompt, and nothing on the page is left in English.
  await freshTab();
  await navigate(BN, 9500);
  const bnPlayed = await evaluate(`document.getElementById('demo-input').value`);
  const latin = JSON.parse(
    await evaluate(
      `JSON.stringify([...new Set((document.body.innerText.match(/[A-Za-z]+(?:['-][A-Za-z]+)*/g) || []))])`,
    ),
  );
  const allowed = new Set([
    'Prompt',
    'Vault',
    'Chrome',
    'GitHub',
    'English',
    'AI',
    'API',
    'key',
    'CSV',
    'Markdown',
    'MIT',
    'Google',
    'Code',
    'review',
    'password',
    'Enter',
    'Esc',
    'uttor',
    'sar',
    'update',
  ]);
  const english = latin.filter((w) => !allowed.has(w));
  check(
    'bn/: the guided demo fills the Bangla prompt, and the page shows no English words beyond names, keys and shortcuts',
    bnPlayed ===
      'একটি বন্ধুত্বপূর্ণ ইমেইল উত্তর লেখো, প্রাপক রহিম।\nবার্তার জন্য ধন্যবাদ দাও, প্রতিটি প্রশ্নের উত্তর দাও, আর ১২০ শব্দের মধ্যে রাখো।' &&
      english.length === 0,
    JSON.stringify({ bnPlayed: bnPlayed.slice(0, 40), english }),
  );

  // The visitor's own turn, in Bangla: counts, no match, the required field and the insert.
  await freshTab();
  await navigate(BN, 800);
  await evaluate(`document.querySelector('[data-try-demo]').click(), true`);
  await sleep(700);
  await b.typeText(sid, '//');
  await sleep(500);
  const bnSaid1 = await evaluate(`document.getElementById('demo-status').textContent`);
  await b.typeText(sid, 'utt');
  await sleep(800);
  const bnSaid2 = await evaluate(`document.getElementById('demo-status').textContent`);
  await b.typeText(sid, 'zz');
  await sleep(800);
  const bnSaid3 = await evaluate(`document.getElementById('demo-status').textContent`);
  const bnEmpty = await evaluate(
    `document.getElementById('demo-empty').textContent.replace(/\\s+/g, ' ').trim()`,
  );
  for (let i = 0; i < 2; i++) await b.key(sid, 'Backspace', 'Backspace', 8);
  await sleep(400);
  await enter(); // পূরণ করুন
  await sleep(400);
  await enter(); // বসান with an empty নাম: the error shows
  await sleep(300);
  const bnErr = await evaluate(
    `document.querySelector('.field-error:not([hidden])')?.textContent ?? ''`,
  );
  await b.typeText(sid, 'রহিম');
  await enter();
  await sleep(500);
  const bnEnd = JSON.parse(
    await evaluate(
      `JSON.stringify({ v: document.getElementById('demo-input').value, said: document.getElementById('demo-status').textContent, note: document.querySelector('#demo-inserted .note-main').textContent.trim() })`,
    ),
  );
  check(
    'bn/: the demo announces counts in Bangla digits, says when nothing matches, asks for the name in Bangla and inserts the filled Bangla prompt',
    /^৩টি প্রম্পট।/.test(bnSaid1) &&
      bnSaid2 === '১টি প্রম্পট।' &&
      bnSaid3 === 'কোনো প্রম্পট মেলেনি।' &&
      /“uttor”, “sar” বা “update”/.test(bnEmpty) &&
      bnErr === 'নাম লিখুন।' &&
      bnEnd.v.startsWith('একটি বন্ধুত্বপূর্ণ ইমেইল উত্তর লেখো, প্রাপক রহিম।') &&
      bnEnd.said === 'প্রম্পট বসানো হয়েছে: ভদ্র ইমেইল উত্তর।' &&
      bnEnd.note === 'প্রম্পট বসানো হয়েছে',
    JSON.stringify({
      bnSaid1,
      bnSaid2,
      bnSaid3,
      bnEmpty,
      bnErr,
      bnEnd: { ...bnEnd, v: bnEnd.v.slice(0, 40) },
    }),
  );

  // The nav keeps one row wherever its links show, and folds them into the menu below that.
  const navAt = `JSON.stringify((() => {
    const row = document.querySelector('.nav-row');
    const shown = [...row.children].filter((e) => getComputedStyle(e).display !== 'none');
    const tops = new Set(shown.map((e) => Math.round(e.getBoundingClientRect().top)));
    const tall = shown.some((e) => e.getBoundingClientRect().height > 46);
    const cta = document.querySelector('.nav-cta');
    // innerText keeps visually hidden (clipped) text, so leave out the part that is clipped to 1px.
    const where = cta.querySelector('.cta-where');
    const clipped = !!where && where.getBoundingClientRect().width <= 1 && getComputedStyle(where).clipPath !== 'none';
    const seen = (clipped ? cta.textContent.replace(where.textContent, '') : cta.textContent).replace(/\\s+/g, ' ').trim();
    return { links: getComputedStyle(document.getElementById('nav-links')).display !== 'none', oneRow: tops.size === 1 && !tall,
      wide: document.documentElement.scrollWidth > document.documentElement.clientWidth,
      cta: cta.getBoundingClientRect().width > 0 && seen, name: cta.textContent.replace(/\\s+/g, ' ').trim() };
  })())`;
  const navs = [];
  for (const [url, width] of [
    [HTTP, 1366],
    [HTTP, 1061],
    [HTTP, 1060],
    [HTTP, 800],
    [HTTP, 375],
    [BN, 1366],
    [BN, 1061],
    [BN, 1060],
    [BN, 800],
    [BN, 481],
    [BN, 412],
    [BN, 375],
  ]) {
    await freshTab({ width, height: 800 });
    await navigate(url, 900);
    navs.push({ page: url === BN ? 'bn' : 'en', width, ...JSON.parse(await evaluate(navAt)) });
  }
  check(
    'both pages: the nav stays on one row at every width (links shown above 1060px, folded below), and the page is never wider than the window',
    navs.every((n) => n.oneRow && !n.wide && n.links === n.width > 1060),
    JSON.stringify(navs.filter((n) => !n.oneRow || n.wide || n.links !== n.width > 1060)),
  );
  check(
    'bn/ on phones: the nav button reads "যোগ করুন" and keeps "Chrome-এ যোগ করুন" as its name; wider screens show the full label',
    navs
      .filter((n) => n.page === 'bn')
      .every(
        (n) =>
          n.name === 'Chrome-এ যোগ করুন' &&
          n.cta === (n.width <= 480 ? 'যোগ করুন' : 'Chrome-এ যোগ করুন'),
      ),
    JSON.stringify(navs.filter((n) => n.page === 'bn').map((n) => [n.width, n.cta, n.name])),
  );

  // The walkthrough's end (Try it yourself and Replay appear, longer in Bangla) and the script's
  // start never move the page: the bar under the demo keeps its height and the list its place.
  const still = [];
  for (const [url, width, height] of [
    [HTTP, 1366, 800],
    [HTTP, 1024, 800],
    [HTTP, 390, 844],
    [BN, 1366, 800],
    [BN, 1024, 800],
    [BN, 390, 844],
  ]) {
    await freshTab({ width, height });
    await b.send('Page.navigate', { url }, sid);
    await b.waitEval(sid, `document.readyState === 'complete'`);
    const at = `JSON.stringify({ how: Math.round(document.getElementById('how').getBoundingClientRect().top + scrollY), h1: Math.round(document.getElementById('hero-title').getBoundingClientRect().top + scrollY), bar: Math.round(document.querySelector('.demo-bar').getBoundingClientRect().height), list: Math.round(document.getElementById('demo-picker').getBoundingClientRect().top + scrollY), end: !document.getElementById('demo-try').hidden })`;
    await sleep(150);
    const start = JSON.parse(await evaluate(at));
    if (width < 600)
      await evaluate(`document.getElementById('demo').scrollIntoView({ block: 'center' }), true`);
    await sleep(9500);
    const end = JSON.parse(await evaluate(at));
    still.push({ page: url === BN ? 'bn' : 'en', width, start, end });
  }
  check(
    'both pages at 1366, 1024 and 390px: from the first frame to the end of the walkthrough the headline, the next section and the bar under the demo stay put',
    still.every(
      (x) =>
        x.end.end &&
        x.start.how === x.end.how &&
        x.start.h1 === x.end.h1 &&
        x.start.bar === x.end.bar,
    ),
    JSON.stringify(
      still.filter(
        (x) =>
          !x.end.end ||
          x.start.how !== x.end.how ||
          x.start.h1 !== x.end.h1 ||
          x.start.bar !== x.end.bar,
      ),
    ),
  );

  // Reloads on the Bangla page stay at the top, as on the English page.
  await freshTab();
  await navigate(BN, 1500);
  r = await reloads(6);
  check('6 reloads of bn/ never leave the top', r.ok, r.detail);

  // Theme label and the phone share link speak Bangla and point at the Bangla page.
  await freshTab({ width: 390, height: 844 });
  await b.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 }, sid);
  await b.send('Browser.grantPermissions', {
    origin: HTTP.replace(/\/$/, ''),
    permissions: ['clipboardReadWrite', 'clipboardSanitizedWrite'],
  });
  await navigate(BN, 1200);
  const bnTheme = await evaluate(
    `document.querySelector('#theme-toggle .theme-label').textContent`,
  );
  await clickAt('#share-link', { scroll: true });
  await sleep(400);
  const bnShared = JSON.parse(
    await evaluate(
      `(async () => JSON.stringify({ share: typeof navigator.share, label: document.querySelector('#share-link .share-label').textContent, said: document.getElementById('share-status').textContent, clip: await navigator.clipboard.readText().catch((e) => 'error: ' + e.name) }))()`,
    ),
  );
  check(
    'bn/: the theme button and the phone share link speak Bangla, and the copied link is the Bangla page',
    /^(গাঢ়|হালকা) থিমে যান$/.test(bnTheme) &&
      (bnShared.share === 'function' ||
        (bnShared.label === 'লিংক কপি হয়েছে' &&
          bnShared.clip === `${SITE}bn/` &&
          /লিংক কপি হয়েছে/.test(bnShared.said))),
    JSON.stringify({ bnTheme, bnShared }),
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
