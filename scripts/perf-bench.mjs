// Repeatable performance benchmark for one or more BUILT extensions, so two versions can be
// compared on the same machine, browser and dataset. For each library size it seeds a fresh
// profile through the real import UI, then measures each surface many times and reports the
// median and p95 (milliseconds), plus memory and bundle size.
//
// Usage:
//   node scripts/perf-bench.mjs --build=1.2:dist --build=1.1:/path/to/1.1/dist \
//     [--sizes=10,100,1000,5000] [--runs=15] [--out=node_modules/.cache/perf.json]
//
// Headless Chrome on one machine: absolute numbers are indicative; compare builds side by side.
import { createServer } from 'node:http';
import { mkdtempSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { launch, sleep } from './lib/cdp.mjs';

const arg = (name, fallback) => {
  const all = process.argv.filter((a) => a.startsWith(`--${name}=`)).map((a) => a.split('=')[1]);
  return all.length ? all : fallback;
};
const builds = arg('build', ['current:dist']).map((b) => {
  const [label, path] = b.split(':');
  return { label, path: resolve(path) };
});
const sizes = arg('sizes', ['10,100,1000,5000'])[0].split(',').map(Number);
const RUNS = Number(arg('runs', ['15'])[0]);
const out = resolve(arg('out', ['node_modules/.cache/perf.json'])[0]);

const work = mkdtempSync(join(tmpdir(), 'pv-perf-'));
const page = `<!doctype html><html><head><meta charset="utf-8"><title>Bench</title></head><body>
<textarea id="ta" style="width:600px;height:120px"></textarea>
<script>
  window.__t = {};
  const ta = document.getElementById('ta');
  ta.addEventListener('input', () => { window.__t.input = performance.now(); });
</script></body></html>`;
const server = createServer((_q, r) => {
  r.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
  r.end(page);
}).listen(0);
const origin = `http://127.0.0.1:${server.address().port}`;

const stats = (xs) => {
  const v = xs.filter((x) => typeof x === 'number' && x >= 0).sort((a, b) => a - b);
  if (!v.length) return { n: 0, median: null, p95: null, min: null, max: null };
  const q = (p) => v[Math.min(v.length - 1, Math.ceil(p * v.length) - 1)];
  return { n: v.length, median: q(0.5), p95: q(0.95), min: v[0], max: v[v.length - 1] };
};

function library(n) {
  const now = Date.now();
  const words = ['report', 'email', 'summary', 'review', 'বাংলা', 'outline', 'meeting', 'draft'];
  return {
    schemaVersion: 1,
    exportedAt: new Date(now).toISOString(),
    prompts: Array.from({ length: n }, (_v, i) => ({
      id: `p${i}`,
      title: `Prompt ${i} ${words[i % words.length]}`,
      body: `Write a ${words[(i + 3) % words.length]} for the team about ${words[(i + 5) % words.length]}. ${'Context sentence. '.repeat(12)}`,
      category: 'general',
      tags: [words[i % words.length]],
      pinned: i % 50 === 0,
      createdAt: now - i * 1000,
      updatedAt: now - i * 1000,
      lastUsedAt: now - i * 1000,
      usageCount: i % 7,
    })),
    categories: [{ id: 'general', name: 'General', createdAt: now }],
    settings: { triggerSequence: '//', contentEditableEnabled: true, blocklist: [] },
  };
}

function bundleBytes(dir) {
  let total = 0;
  const walk = (d) => {
    for (const e of readdirSync(d, { withFileTypes: true })) {
      const p = join(d, e.name);
      if (e.isDirectory()) walk(p);
      else if (!p.endsWith('.map')) total += statSync(p).size;
    }
  };
  walk(dir);
  let content = 0;
  try {
    content = statSync(join(dir, 'content-script.js')).size;
  } catch {
    // absent
  }
  return { distBytes: total, contentScriptBytes: content };
}

async function heap(b, sid) {
  const { metrics } = await b.send('Performance.getMetrics', {}, sid);
  const get = (n) => metrics.find((m) => m.name === n)?.value ?? null;
  return { jsHeapUsed: get('JSHeapUsedSize'), taskDuration: get('TaskDuration') };
}

async function readyTime(b, url, expr, timeout = 15000) {
  const { sid, targetId } = await b.open(url);
  const v = await b
    .evaluate(
      sid,
      // Polled with a 2 ms timer: animation frames are paused or delayed in a background
      // target, which made a page that was not ready at the first check look up to 100 ms slower.
      `new Promise((r) => { const t = () => (${expr}) ? r(Math.round(performance.now())) : setTimeout(t, 2); t(); setTimeout(() => r(-1), ${timeout}); })`,
    )
    .catch(() => -1);
  return { ms: v, sid, targetId };
}

async function benchOne(build, n) {
  const b = await launch();
  const result = { build: build.label, size: n };
  try {
    const id = await b.loadExtension(build.path);
    await sleep(1500);
    const ext = `chrome-extension://${id}`;
    // Seed through the real import UI.
    const file = join(work, `lib-${n}.json`);
    writeFileSync(file, JSON.stringify(library(n)));
    const { sid: op } = await b.open(`${ext}/src/options/index.html#data`);
    await b.waitEval(op, `!!document.querySelector('input[type=file]')`, 10000);
    await b.setFile(op, 'input[type=file]', file);
    await sleep(800);
    await b.evaluate(
      op,
      `(() => { const btn = [...document.querySelectorAll('button')].find(x => x.textContent.trim() === 'Import'); btn?.click(); return !!btn; })()`,
    );
    const seeded = await b.waitEval(
      op,
      `(async () => { const s = await chrome.storage.sync.get('pv:meta'); const l = await chrome.storage.local.get('pv:meta'); const m = l['pv:meta'] ?? s['pv:meta']; return !!m; })()`,
      20000,
    );
    await sleep(1500);
    result.seeded = seeded === true;
    await b
      .send('Target.closeTarget', {
        targetId: (await b.targets()).find((t) => t.url.includes('#data'))?.targetId,
      })
      .catch(() => undefined);

    const rowReady = n > 0 ? `document.querySelector('.card-title')` : `document.body`;
    // Popup and side panel: first open (cold) and repeated opens (warm).
    for (const [name, path] of [
      ['popup', 'src/popup/index.html'],
      ['sidePanel', 'src/sidepanel/index.html'],
    ]) {
      const times = [];
      for (let i = 0; i < RUNS; i++) {
        const r = await readyTime(b, `${ext}/${path}`, rowReady);
        times.push(r.ms);
        await b.send('Target.closeTarget', { targetId: r.targetId });
      }
      result[`${name}Cold`] = times[0];
      result[`${name}Warm`] = stats(times.slice(1));
    }
    // Every row built (PV-067: 1.2 shows the first rows, then appends the rest in batches; 1.1
    // builds all of them before showing any). Same target for both builds: n rows in the list.
    const allRows = n > 0 ? `document.querySelectorAll('.results .card').length >= ${n}` : 'true';
    for (const [name, path] of [
      ['popupAllRows', 'src/popup/index.html'],
      ['optionsAllRows', 'src/options/index.html#library'],
    ]) {
      const times = [];
      for (let i = 0; i < 5; i++) {
        const r = await readyTime(b, `${ext}/${path}`, allRows, 30000);
        times.push(r.ms);
        await b.send('Target.closeTarget', { targetId: r.targetId });
      }
      result[name] = stats(times);
    }
    // Options page (library view, the dashboard of the extension).
    const optTimes = [];
    for (let i = 0; i < Math.max(5, Math.ceil(RUNS / 2)); i++) {
      const r = await readyTime(b, `${ext}/src/options/index.html#library`, rowReady);
      optTimes.push(r.ms);
      await b.send('Target.closeTarget', { targetId: r.targetId });
    }
    result.optionsLoad = stats(optTimes);

    // Library search (debounce included), measured in the page.
    const lib = await readyTime(b, `${ext}/src/options/index.html#library`, rowReady);
    await b.send('Performance.enable', {}, lib.sid);
    const searchTimes = [];
    const queries = ['prompt 1', 'বাংলা', 'review email', 'zzzz', 'summary'];
    for (let i = 0; i < RUNS; i++) {
      const q = queries[i % queries.length] + (i >= queries.length ? ` ${i}` : '');
      const ms = await b
        .evaluate(
          lib.sid,
          `new Promise((r) => { const i = document.querySelector('.list-pane input[type=search], .list-pane input'); const host = document.querySelector('.results-host'); const t0 = performance.now(); const mo = new MutationObserver(() => { mo.disconnect(); r(Math.round(performance.now() - t0)); }); mo.observe(host, { childList: true, subtree: true }); i.value = ${JSON.stringify(q)}; i.dispatchEvent(new Event('input', { bubbles: true })); setTimeout(() => { mo.disconnect(); r(-1); }, 4000); })`,
        )
        .catch(() => -1);
      searchTimes.push(ms);
      await sleep(150);
    }
    result.librarySearch = stats(searchTimes);
    result.optionsHeap = await heap(b, lib.sid);

    // Service worker SEARCH round trip (what the in-page list and browse use).
    const rpc = [];
    for (let i = 0; i < RUNS * 2; i++) {
      rpc.push(
        await b.evaluate(
          lib.sid,
          `(async () => { const t0 = performance.now(); await chrome.runtime.sendMessage({ type: 'SEARCH', query: ${JSON.stringify(queries[i % queries.length])}, limit: 8, host: '127.0.0.1' }); return Math.round((performance.now() - t0) * 10) / 10; })()`,
        ),
      );
    }
    result.searchRpc = stats(rpc);

    // In-page: trigger to list, and insertion, on a plain page.
    const pg = await b.open(`${origin}/`);
    await b.waitEval(pg.sid, `!!document.getElementById('ta')`);
    await b.send('Page.bringToFront', {}, pg.sid);
    await b.send('Performance.enable', {}, pg.sid);
    const trig = [];
    const ins = [];
    for (let i = 0; i < RUNS; i++) {
      await b.evaluate(
        pg.sid,
        `(() => { const t = document.getElementById('ta'); t.value = ''; t.focus(); return true; })()`,
      );
      await b.typeText(pg.sid, '/');
      const t0 = await b.evaluate(pg.sid, `performance.now()`);
      await b.typeText(pg.sid, '/');
      const listAt = await b.evaluate(
        pg.sid,
        `new Promise((r) => { const t = () => { const h = document.querySelector('[data-prompt-vault-host]'); return h && h.dataset.pvMode === 'list' ? r(performance.now()) : requestAnimationFrame(t); }; t(); setTimeout(() => r(-1), 4000); })`,
      );
      trig.push(listAt > 0 ? Math.round(listAt - t0) : -1);
      await b.typeText(pg.sid, 'prompt');
      await sleep(250);
      await b.evaluate(pg.sid, `(window.__t = { key: performance.now() }, true)`);
      await b.key(pg.sid, 'Tab', 'Tab', 9);
      const insMs = await b.evaluate(
        pg.sid,
        `new Promise((r) => { const t = () => window.__t.input && window.__t.key ? r(Math.round(window.__t.input - window.__t.key)) : requestAnimationFrame(t); t(); setTimeout(() => r(-1), 4000); })`,
      );
      ins.push(insMs);
      await b.key(pg.sid, 'Escape', 'Escape', 27);
      await sleep(100);
    }
    result.inlineTrigger = stats(trig);
    result.insertion = stats(ins);
    result.pageHeapWithContentScript = await heap(b, pg.sid);

    // Browse list (Alt+Shift+P sends OPEN_BROWSE to the tab; a keyboard command cannot be sent
    // through CDP, so the extension page sends the same message). Measured from the send until
    // the in-page panel is in browse mode, on one clock (timeOrigin + now in both contexts).
    const tabId = await b.evaluate(
      lib.sid,
      `chrome.tabs.query({}).then((ts) => ts.find((t) => (t.url || '').startsWith(${JSON.stringify(origin)}))?.id ?? null)`,
    );
    const browse = [];
    for (let i = 0; tabId !== null && i < RUNS; i++) {
      await b.evaluate(
        pg.sid,
        `(() => { document.getElementById('ta').focus(); window.__browseAt = 0; const t = () => { const h = document.querySelector('[data-prompt-vault-host]'); if (h && h.dataset.pvMode === 'browse') window.__browseAt = performance.timeOrigin + performance.now(); else requestAnimationFrame(t); }; t(); return true; })()`,
      );
      const sentAt = await b.evaluate(
        lib.sid,
        `(() => { const at = performance.timeOrigin + performance.now(); chrome.tabs.sendMessage(${tabId}, { type: 'OPEN_BROWSE' }).catch(() => undefined); return at; })()`,
      );
      const openedAt = await b.evaluate(
        pg.sid,
        `new Promise((r) => { const t = () => window.__browseAt ? r(window.__browseAt) : setTimeout(t, 5); t(); setTimeout(() => r(-1), 4000); })`,
      );
      browse.push(openedAt > 0 ? Math.round(openedAt - sentAt) : -1);
      await b.key(pg.sid, 'Escape', 'Escape', 27);
      await sleep(150);
    }
    result.browseOpen = stats(browse);

    // CPU while idle: main-thread task time of a page with the content script, over 10 s with
    // nothing happening. A content script that polls or observes the page would show here.
    const idle0 = await heap(b, pg.sid);
    await sleep(10000);
    const idle1 = await heap(b, pg.sid);
    result.pageIdleTaskMsPer10s = Math.round((idle1.taskDuration - idle0.taskDuration) * 1000);

    // Quick Capture window (1.2 only) and the workflows view.
    const hasCapture = await b.evaluate(
      lib.sid,
      `fetch(chrome.runtime.getURL('src/capture/index.html')).then(r => r.ok, () => false)`,
    );
    if (hasCapture) {
      const cap = [];
      for (let i = 0; i < Math.max(5, Math.ceil(RUNS / 2)); i++) {
        await b.evaluate(
          lib.sid,
          `chrome.storage.local.set({ 'pv:capture': { text: 'Captured text ${i}', at: Date.now() } }).then(() => true)`,
        );
        const r = await readyTime(
          b,
          `${ext}/src/capture/index.html`,
          `document.querySelector('textarea.body-input')?.value.length > 0`,
        );
        cap.push(r.ms);
        await b.send('Target.closeTarget', { targetId: r.targetId });
      }
      result.quickCapture = stats(cap);
      const wf = [];
      for (let i = 0; i < 5; i++) {
        const r = await readyTime(
          b,
          `${ext}/src/options/index.html#workflows`,
          `document.querySelector('main h1')`,
        );
        wf.push(r.ms);
        await b.send('Target.closeTarget', { targetId: r.targetId });
      }
      result.workflowsView = stats(wf);
    }

    // Service worker memory.
    const sw = (await b.targets()).find((t) => t.type === 'service_worker' && t.url.includes(id));
    if (sw) {
      const swSid = await b.attach(sw.targetId);
      await b.send('Performance.enable', {}, swSid).catch(() => undefined);
      result.serviceWorkerHeap = await heap(b, swSid).catch(() => null);
      // Service worker activity while idle (no messages, no alarms expected): task time over 10 s.
      const w0 = await heap(b, swSid).catch(() => null);
      await sleep(10000);
      const w1 = await heap(b, swSid).catch(() => null);
      result.serviceWorkerIdleTaskMsPer10s =
        w0 && w1 ? Math.round((w1.taskDuration - w0.taskDuration) * 1000) : null;
    }
  } catch (err) {
    result.error = String(err?.stack ?? err).slice(0, 300);
  } finally {
    await b.close();
  }
  return result;
}

const report = { at: new Date().toISOString(), runs: RUNS, builds: {}, results: [] };
for (const build of builds) report.builds[build.label] = bundleBytes(build.path);
for (const n of sizes) {
  for (const build of builds) {
    const r = await benchOne(build, n);
    report.results.push(r);
    const fmt = (x) => (x && typeof x === 'object' ? `${x.median}/${x.p95}` : x);
    console.log(
      `${build.label.padEnd(8)} n=${String(n).padEnd(5)} seeded=${r.seeded} popup cold ${r.popupCold} warm ${fmt(r.popupWarm)} | side ${fmt(r.sidePanelWarm)} | options ${fmt(r.optionsLoad)} | search ${fmt(r.librarySearch)} | rpc ${fmt(r.searchRpc)} | trigger ${fmt(r.inlineTrigger)} | insert ${fmt(r.insertion)} | capture ${fmt(r.quickCapture)} | allRows popup ${fmt(r.popupAllRows)} options ${fmt(r.optionsAllRows)} | browse ${fmt(r.browseOpen)} | idle page ${r.pageIdleTaskMsPer10s} sw ${r.serviceWorkerIdleTaskMsPer10s}${r.error ? ` | ERROR ${r.error}` : ''}`,
    );
  }
}
writeFileSync(out, JSON.stringify(report, null, 2));
server.close();
rmSync(work, { recursive: true, force: true });
console.log(`written ${out}`);
