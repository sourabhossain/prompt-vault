// Real-browser accessibility checks beyond an automated scan: keyboard reachability, visible
// focus, the skip link, modal dialog focus (initial focus, containment, Escape, return), reflow
// at 200% and 400% zoom equivalents, reduced motion, and (when axe-core is available) an axe
// scan of every page in light and dark.
//
// Usage: node scripts/e2e-a11y.mjs [distDir]   (AXE_PATH=/path/to/axe.min.js to enable axe)
//
// This does not replace a screen reader or a manual WCAG review; it checks what a script can.
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { launch, sleep } from './lib/cdp.mjs';

const dist = resolve(process.argv[2] ?? 'dist');
const axePath = process.env.AXE_PATH ?? resolve('node_modules/axe-core/axe.min.js');
const axeSrc = existsSync(axePath) ? readFileSync(axePath, 'utf8') : null;
const work = mkdtempSync(join(tmpdir(), 'pv-a11y-'));

const results = [];
const check = (name, pass, detail = '') => {
  results.push({ name, pass: !!pass, detail: String(detail ?? '') });
  console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${detail !== '' ? `  (${detail})` : ''}`);
};

const b = await launch();
try {
  const id = await b.loadExtension(dist);
  await sleep(1500);
  const ext = `chrome-extension://${id}`;
  const optionsUrl = (hash) => `${ext}/src/options/index.html#${hash}`;

  // Seed a small library through the real import UI.
  const now = Date.now();
  const lib = {
    schemaVersion: 1,
    exportedAt: new Date(now).toISOString(),
    prompts: Array.from({ length: 12 }, (_v, i) => ({
      id: `a${i}`,
      title: `Accessible prompt ${i}`,
      body: `Body ${i} for {{topic}}`,
      category: 'general',
      tags: ['a11y'],
      pinned: i === 0,
      createdAt: now - i,
      updatedAt: now - i,
      usageCount: 0,
    })),
    categories: [{ id: 'general', name: 'General', createdAt: now }],
    settings: { triggerSequence: '//', contentEditableEnabled: true, blocklist: [] },
  };
  const file = join(work, 'lib.json');
  writeFileSync(file, JSON.stringify(lib));
  {
    const { sid, targetId } = await b.open(optionsUrl('data'));
    await b.waitEval(sid, `!!document.querySelector('input[type=file]')`, 10000);
    await b.setFile(sid, 'input[type=file]', file);
    await sleep(800);
    await b.evaluate(
      sid,
      `(() => { const x = [...document.querySelectorAll('button')].find(x => x.textContent.trim() === 'Import'); x?.click(); return !!x; })()`,
    );
    const seeded = await b.waitEval(
      sid,
      `chrome.runtime.sendMessage({ type: 'SEARCH', query: '', limit: 50, host: 'x' }).then(r => r.results?.length === 12 || r.prompts?.length === 12)`,
      10000,
    );
    check('setup: 12 prompts imported through the Data page', seeded === true, seeded);
    await b.send('Target.closeTarget', { targetId });
  }

  const focusInfo = `(() => { const a = document.activeElement; if (!a || a === document.body) return null; const cs = getComputedStyle(a); const probe = document.createElement('i'); probe.style.color = 'var(--pv-accent)'; document.body.append(probe); const accent = getComputedStyle(probe).color; probe.remove(); const ring = (cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) > 0) || (cs.boxShadow && cs.boxShadow !== 'none') || cs.borderTopColor === accent; return { tag: a.tagName, cls: String(a.className), label: (a.getAttribute('aria-label') || a.textContent || '').trim().slice(0, 40), ring, inDialog: !!a.closest('dialog[open]') }; })()`;

  // 1. Keyboard walk of the options page: every stop shows a focus indicator, nothing traps.
  {
    const { sid, targetId } = await b.open(optionsUrl('library'));
    await b.waitEval(sid, `!!document.querySelector('.card-title')`, 10000);
    await b.send('Page.bringToFront', {}, sid);
    await b.send('Emulation.setFocusEmulationEnabled', { enabled: true }, sid);
    const stops = [];
    for (let i = 0; i < 60; i++) {
      await b.key(sid, 'Tab', 'Tab', 9);
      await sleep(30);
      stops.push(await b.evaluate(sid, focusInfo));
    }
    const real = stops.filter(Boolean);
    const first = real[0];
    check(
      'options: first Tab stop is the skip link',
      first?.cls.includes('skip-link'),
      first?.label,
    );
    const noRing = real.filter((s) => !s.ring);
    check(
      'options: every Tab stop shows a focus indicator',
      noRing.length === 0,
      noRing.length
        ? noRing
            .map((s) => `${s.tag}.${s.cls} "${s.label}"`)
            .slice(0, 5)
            .join('; ')
        : `${real.length} stops`,
    );
    const distinct = new Set(real.map((s) => `${s.tag}|${s.cls}|${s.label}`)).size;
    check(
      'options: Tab moves through many distinct controls (no trap)',
      distinct >= 20,
      `${distinct} distinct`,
    );
    const reached = (cls) => real.some((s) => s.cls.includes(cls));
    check(
      'options: navigation and list rows are keyboard reachable',
      reached('nav-item') && real.some((s) => /\bcard\b/.test(s.cls)),
      [...new Set(real.map((s) => s.cls.split(' ')[0]))].join(','),
    );
    await b.send('Target.closeTarget', { targetId });
  }

  // 2. Skip link: moves focus to the main region and keeps the current view.
  for (const view of ['library', 'settings', 'data']) {
    const { sid, targetId } = await b.open(optionsUrl(view));
    await b.waitEval(sid, `!!document.querySelector('main h1')`, 10000);
    await b.send('Page.bringToFront', {}, sid);
    await b.key(sid, 'Tab', 'Tab', 9);
    await b.key(sid, 'Enter', 'Enter', 13);
    await sleep(400);
    const r = await b.evaluate(
      sid,
      `({ hash: location.hash, active: document.activeElement?.id || document.activeElement?.tagName, current: document.querySelector('.nav-item[aria-current=page]')?.getAttribute('href') })`,
    );
    check(
      `skip link on #${view}: focus moves to main and the view stays`,
      r.active === 'main' && r.current === `#${view}`,
      JSON.stringify(r),
    );
    await b.send('Target.closeTarget', { targetId });
  }

  // 3. Modal dialog: initial focus on the safe choice, Tab stays inside, Escape closes, focus
  //    returns to the control that opened it.
  {
    const { sid, targetId } = await b.open(optionsUrl('library'));
    await b.waitEval(sid, `!!document.querySelector('.card-title')`, 10000);
    await b.send('Page.bringToFront', {}, sid);
    await b.send('Emulation.setFocusEmulationEnabled', { enabled: true }, sid);
    // Put one prompt in the Trash through the editor's Delete button.
    await b.evaluate(sid, `(document.querySelector('.card-title').click(), true)`);
    await sleep(500);
    const deleted = await b.evaluate(
      sid,
      `(() => { const x = [...document.querySelectorAll('.editor-pane button')].find(x => x.textContent.trim() === 'Delete'); x?.click(); return !!x; })()`,
    );
    await sleep(600);
    await b.evaluate(sid, `(location.hash = '#trash', true)`);
    await b.waitEval(
      sid,
      `[...document.querySelectorAll('button')].some(x => x.textContent.trim() === 'Empty trash')`,
      5000,
    );
    await b.evaluate(
      sid,
      `(() => { const x = [...document.querySelectorAll('button')].find(x => x.textContent.trim() === 'Empty trash'); x.focus(); x.click(); return true; })()`,
    );
    await sleep(400);
    const open = await b.evaluate(sid, focusInfo);
    check(
      'dialog: opens with focus on Cancel (the safe choice)',
      deleted && open?.inDialog && open.label === 'Cancel',
      JSON.stringify(open),
    );
    const inside = [];
    for (let i = 0; i < 6; i++) {
      await b.key(sid, 'Tab', 'Tab', 9);
      await sleep(30);
      inside.push(await b.evaluate(sid, focusInfo));
    }
    check(
      'dialog: Tab never reaches the page behind it',
      inside.every((s) => s === null || s.inDialog),
      inside.map((s) => s?.label ?? '(browser)').join(' > '),
    );
    const labelled = await b.evaluate(
      sid,
      `(() => { const d = document.querySelector('dialog[open]'); const id = d?.getAttribute('aria-labelledby'); return !!(id && document.getElementById(id)?.textContent.trim()); })()`,
    );
    check('dialog: has an accessible name', labelled);
    await b.key(sid, 'Escape', 'Escape', 27);
    await sleep(400);
    const after = await b.evaluate(
      sid,
      `({ open: !!document.querySelector('dialog[open]'), focus: document.activeElement?.textContent?.trim(), trashed: document.querySelectorAll('.card-title').length })`,
    );
    check(
      'dialog: Escape closes it without acting',
      !after.open && after.trashed >= 1,
      JSON.stringify(after),
    );
    check(
      'dialog: focus returns to the control that opened it',
      after.focus === 'Empty trash',
      after.focus,
    );
    await b.send('Target.closeTarget', { targetId });
  }

  // 4. Popup keyboard: search has focus, arrows move the selection, Escape clears.
  {
    const { sid, targetId } = await b.open(`${ext}/src/popup/index.html`);
    await b.waitEval(sid, `!!document.querySelector('.card-title')`, 10000);
    await b.send('Page.bringToFront', {}, sid);
    await b.send('Emulation.setFocusEmulationEnabled', { enabled: true }, sid);
    const f = await b.evaluate(
      sid,
      `document.activeElement?.tagName + '.' + document.activeElement?.className`,
    );
    check('popup: opens with focus in the search field', /INPUT/.test(f) && /search/.test(f), f);
    await b.key(sid, 'ArrowDown', 'ArrowDown', 40);
    await sleep(100);
    const first = await b.evaluate(
      sid,
      `document.activeElement?.classList.contains('card') ? document.activeElement.dataset.id : null`,
    );
    await b.key(sid, 'ArrowDown', 'ArrowDown', 40);
    await sleep(100);
    const second = await b.evaluate(
      sid,
      `document.activeElement?.classList.contains('card') ? document.activeElement.dataset.id : null`,
    );
    check(
      'popup: ArrowDown from search reaches the first row, then the next',
      !!first && !!second && first !== second,
      `${first} > ${second}`,
    );
    await b.key(sid, 'ArrowUp', 'ArrowUp', 38);
    await b.key(sid, 'ArrowUp', 'ArrowUp', 38);
    await sleep(100);
    const back = await b.evaluate(
      sid,
      `document.activeElement?.tagName + '.' + document.activeElement?.className`,
    );
    check('popup: ArrowUp from the first row returns to search', /INPUT/.test(back), back);
    await b.send('Target.closeTarget', { targetId });
  }

  // 5. Reflow: no horizontal scrolling at 200% (640 CSS px) and 400% (320 CSS px) zoom
  //    equivalents of a 1280 px window (WCAG 1.4.10 uses 320 CSS px).
  for (const width of [640, 320]) {
    for (const view of ['library', 'settings', 'data', 'workflows', 'privacy']) {
      const { sid, targetId } = await b.open('about:blank');
      await b.send(
        'Emulation.setDeviceMetricsOverride',
        { width, height: 800, deviceScaleFactor: 1, mobile: false },
        sid,
      );
      await b.send('Page.navigate', { url: optionsUrl(view) }, sid);
      await b.waitEval(sid, `!!document.querySelector('main h1')`, 10000);
      await sleep(400);
      const r = await b.evaluate(
        sid,
        `(() => { const se = document.scrollingElement; const wide = [...document.querySelectorAll('main *')].filter(e => { const r = e.getBoundingClientRect(); return r.width > 0 && r.right > innerWidth + 1 && getComputedStyle(e).position !== 'fixed'; }).slice(0, 3).map(e => e.tagName + '.' + e.className); return { sw: se.scrollWidth, cw: se.clientWidth, wide }; })()`,
      );
      check(
        `reflow ${width}px #${view}: no horizontal scroll`,
        r.sw <= r.cw + 1 && r.wide.length === 0,
        `${r.sw}/${r.cw} ${r.wide.join(', ')}`,
      );
      await b.send('Target.closeTarget', { targetId });
    }
  }

  // 5b. Text size (WCAG 1.4.4): with Chrome's font size at "Very large" (24 px instead of 16 px)
  //     the extension pages' text grows with it, nothing scrolls sideways, and no navigation
  //     label or page title is cut off. Prompt titles and previews are shortened by design.
  const textSizeProbe = `(() => { const se = document.scrollingElement; const wide = [...document.querySelectorAll('main *')].filter(e => { const r = e.getBoundingClientRect(); return r.width > 0 && r.right > innerWidth + 1 && getComputedStyle(e).position !== 'fixed'; }).slice(0, 3).map(e => e.tagName + '.' + e.className); const cut = [...document.querySelectorAll('.nav-label, .app-title, h1')].filter(e => e.getClientRects().length && e.scrollWidth > e.clientWidth + 1).map(e => e.textContent.trim()); return { body: parseFloat(getComputedStyle(document.body).fontSize), sw: se.scrollWidth, cw: se.clientWidth, wide, cut }; })()`;
  for (const [view, url, width] of [
    ['library', optionsUrl('library'), 1280],
    ['settings', optionsUrl('settings'), 1280],
    ['data', optionsUrl('data'), 1280],
    ['privacy', optionsUrl('privacy'), 1280],
    ['popup', `${ext}/src/popup/index.html`, 800],
  ]) {
    const { sid, targetId } = await b.open('about:blank');
    await b.send('Page.enable', {}, sid);
    await b.send('Page.setFontSizes', { fontSizes: { standard: 24, fixed: 20 } }, sid);
    await b.send(
      'Emulation.setDeviceMetricsOverride',
      { width, height: 800, deviceScaleFactor: 1, mobile: false },
      sid,
    );
    await b.send('Page.navigate', { url }, sid);
    await b.waitEval(sid, `!!document.querySelector('main h1, .app-title')`, 10000);
    await sleep(400);
    const r = await b.evaluate(sid, textSizeProbe);
    check(
      `text size Very large ${view}: text follows Chrome's setting, nothing cut off or scrolling sideways`,
      r.body >= 20 && r.sw <= r.cw + 1 && r.wide.length === 0 && r.cut.length === 0,
      `body ${r.body}px, ${r.sw}/${r.cw} ${r.wide.join(', ')}${r.cut.length ? ` cut: ${r.cut.join(' | ')}` : ''}`,
    );
    await b.send('Target.closeTarget', { targetId });
  }

  // 6. Reduced motion: durations collapse to zero.
  {
    const { sid, targetId } = await b.open('about:blank');
    await b.send(
      'Emulation.setEmulatedMedia',
      { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] },
      sid,
    );
    await b.send('Page.navigate', { url: optionsUrl('library') }, sid);
    await b.waitEval(sid, `!!document.querySelector('.card-title')`, 10000);
    const d = await b.evaluate(
      sid,
      `getComputedStyle(document.documentElement).getPropertyValue('--pv-dur').trim() + '|' + getComputedStyle(document.documentElement).getPropertyValue('--pv-dur-fast').trim()`,
    );
    check('reduced motion: transition tokens are 0ms', d === '0ms|0ms', d);
    await b.send('Target.closeTarget', { targetId });
  }

  // 7. Field outlines reach 3:1 against their surroundings (WCAG 1.4.11), both themes.
  for (const scheme of ['light', 'dark']) {
    const { sid, targetId } = await b.open('about:blank');
    await b.send(
      'Emulation.setEmulatedMedia',
      { features: [{ name: 'prefers-color-scheme', value: scheme }] },
      sid,
    );
    await b.send('Page.navigate', { url: optionsUrl('settings') }, sid);
    await b.waitEval(sid, `!!document.querySelector('.input, .control')`, 10000);
    const r = await b.evaluate(
      sid,
      `(() => { const rgb = (s) => s.match(/\\d+(\\.\\d+)?/g).slice(0, 3).map(Number); const lum = (c) => { const [r, g, b] = c.map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; }; const cr = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); }; const bgOf = (e) => { for (let n = e.parentElement; n; n = n.parentElement) { const c = getComputedStyle(n).backgroundColor; if (c && !c.endsWith(', 0)') && c !== 'transparent') return rgb(c); } return [255, 255, 255]; }; let min = 99, worst = ''; for (const e of document.querySelectorAll('input.input, select.input, textarea.input, .control')) { if (!e.getClientRects().length) continue; const cs = getComputedStyle(e); const edge = rgb(cs.borderTopColor); const ratio = Math.min(cr(edge, bgOf(e)), cr(edge, rgb(cs.backgroundColor))); if (ratio < min) { min = ratio; worst = e.tagName + '.' + e.className; } } return { min: Math.round(min * 100) / 100, worst }; })()`,
    );
    check(`field outline contrast >= 3:1 (${scheme})`, r.min >= 3, `${r.min} ${r.worst}`);
    await b.send('Target.closeTarget', { targetId });
  }

  // 8. axe-core scan (optional dependency).
  if (!axeSrc) {
    console.log(`SKIP  axe scan: axe-core not found at ${axePath} (set AXE_PATH)`);
  } else {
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
    const pages = [
      ['popup', `${ext}/src/popup/index.html`],
      ['sidepanel', `${ext}/src/sidepanel/index.html`],
      ['capture', `${ext}/src/capture/index.html`],
      ['onboarding', `${ext}/src/onboarding/index.html`],
      ...views.map((v) => [`options#${v}`, optionsUrl(v)]),
    ];
    for (const scheme of ['light', 'dark']) {
      let total = 0;
      const bad = [];
      for (const [name, url] of pages) {
        const { sid, targetId } = await b.open('about:blank');
        await b.send(
          'Emulation.setEmulatedMedia',
          { features: [{ name: 'prefers-color-scheme', value: scheme }] },
          sid,
        );
        await b.send('Page.navigate', { url }, sid);
        await sleep(1100);
        await b.evaluate(sid, axeSrc);
        const v = await b.evaluate(
          sid,
          `axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] } }).then(r => r.violations.map(x => x.id + ':' + x.nodes.length))`,
        );
        total++;
        if (v.length) bad.push(`${name} ${v.join(',')}`);
        await b.send('Target.closeTarget', { targetId });
      }
      check(
        `axe (${scheme}): no WCAG A/AA violations on ${total} pages`,
        bad.length === 0,
        bad.join(' | '),
      );
    }
  }
} catch (err) {
  check('harness', false, err?.stack ?? err);
} finally {
  await b.close();
  rmSync(work, { recursive: true, force: true });
}
const failed = results.filter((r) => !r.pass);
writeFileSync(
  'node_modules/.cache/e2e-a11y.json',
  JSON.stringify({ at: new Date().toISOString(), results }, null, 2),
);
console.log(`\n${results.length - failed.length}/${results.length} passed`);
process.exit(failed.length ? 1 : 0);
