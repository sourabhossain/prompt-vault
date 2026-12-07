// Minimal Chrome DevTools Protocol driver for the real-browser tests. Zero dependencies: Node's
// global WebSocket and fetch. Launches Chrome with a throwaway (or given) profile, loads the
// built extension unpacked, and exposes small helpers to drive pages and read storage.
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export const CHROME =
  process.env.CHROME_PATH ??
  (process.platform === 'darwin'
    ? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
    : process.platform === 'win32'
      ? 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'
      : '/usr/bin/google-chrome');

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * Start Chrome. `profile` keeps a profile across launches (browser-restart tests); without it a
 * temporary profile is created and removed on close.
 */
export async function launch({ profile, lang, extraArgs = [] } = {}) {
  const ownProfile = !profile;
  const dir = profile ?? mkdtempSync(join(tmpdir(), 'pv-e2e-'));
  const port = 9400 + Math.floor(Math.random() * 500);
  const args = [
    '--headless=new',
    `--remote-debugging-port=${port}`,
    `--user-data-dir=${dir}`,
    '--enable-unsafe-extension-debugging',
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-gpu',
    ...(lang ? [`--lang=${lang}`] : []),
    ...extraArgs,
    'about:blank',
  ];
  const env = lang ? { ...process.env, LANGUAGE: lang, LANG: `${lang}.UTF-8` } : process.env;
  const proc = spawn(CHROME, args, { stdio: 'ignore', env });

  let version;
  for (let i = 0; i < 75 && !version; i++) {
    try {
      version = await (await fetch(`http://127.0.0.1:${port}/json/version`)).json();
    } catch {
      await sleep(200);
    }
  }
  if (!version) throw new Error('Chrome did not start');
  const ws = new WebSocket(version.webSocketDebuggerUrl);
  await new Promise((r, j) => {
    ws.addEventListener('open', r, { once: true });
    ws.addEventListener('error', j, { once: true });
  });

  let nextId = 1;
  const pending = new Map();
  const listeners = new Set();
  ws.addEventListener('message', (ev) => {
    const msg = JSON.parse(typeof ev.data === 'string' ? ev.data : ev.data.toString());
    if (msg.id && pending.has(msg.id)) {
      const { res, rej, method } = pending.get(msg.id);
      pending.delete(msg.id);
      if (msg.error) rej(new Error(`${method}: ${msg.error.message}`));
      else res(msg.result);
    } else if (msg.method) {
      for (const l of listeners) l(msg);
    }
  });

  function send(method, params = {}, sessionId) {
    const id = nextId++;
    ws.send(JSON.stringify({ id, method, params, sessionId }));
    return new Promise((res, rej) => pending.set(id, { res, rej, method }));
  }
  const onEvent = (fn) => {
    listeners.add(fn);
    return () => listeners.delete(fn);
  };

  async function attach(targetId) {
    const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
    await send('Runtime.enable', {}, sessionId).catch(() => undefined);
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
        `${r.exceptionDetails.text} ${r.exceptionDetails.exception?.description ?? ''}`.trim(),
      );
    return r.result.value;
  }

  async function waitEval(sessionId, expression, timeout = 6000) {
    const start = Date.now();
    let last;
    while (Date.now() - start < timeout) {
      last = await evaluate(sessionId, expression).catch((e) => String(e));
      if (last === true) return true;
      await sleep(100);
    }
    return last;
  }

  async function targets() {
    return (await send('Target.getTargets')).targetInfos;
  }

  async function waitTarget(predicate, timeout = 8000) {
    const start = Date.now();
    while (Date.now() - start < timeout) {
      const t = (await targets()).find(predicate);
      if (t) return t;
      await sleep(150);
    }
    return null;
  }

  async function open(url) {
    const { targetId } = await send('Target.createTarget', { url });
    const sid = await attach(targetId);
    return { targetId, sid };
  }

  async function key(sessionId, keyName, code, keyCode, modifiers = 0) {
    for (const type of ['rawKeyDown', 'keyUp'])
      await send(
        'Input.dispatchKeyEvent',
        { type, key: keyName, code, windowsVirtualKeyCode: keyCode, modifiers },
        sessionId,
      );
  }

  async function typeText(sessionId, text) {
    for (const ch of text) {
      await send(
        'Input.dispatchKeyEvent',
        { type: 'keyDown', text: ch, key: ch, unmodifiedText: ch },
        sessionId,
      );
      await send('Input.dispatchKeyEvent', { type: 'keyUp', key: ch }, sessionId);
      await sleep(10);
    }
  }

  /** Put a file into the first <input type=file> matching `selector` (fires change). */
  async function setFile(sessionId, selector, path) {
    await send('DOM.enable', {}, sessionId);
    const { root } = await send('DOM.getDocument', { depth: -1, pierce: true }, sessionId);
    const { nodeId } = await send(
      'DOM.querySelector',
      { nodeId: root.nodeId, selector },
      sessionId,
    );
    if (!nodeId) throw new Error(`no element for ${selector}`);
    await send('DOM.setFileInputFiles', { files: [path], nodeId }, sessionId);
  }

  async function loadExtension(path) {
    const { id } = await send('Extensions.loadUnpacked', { path });
    return id;
  }

  /**
   * Close Chrome and wait until the process has exited. `keepProfile` (browser-restart tests)
   * keeps even a temporary profile and waits longer for a graceful shutdown, so everything
   * Chrome had pending is on disk before the next launch reuses the profile.
   */
  async function close({ keepProfile = false } = {}) {
    if (proc.exitCode !== null) {
      if (ownProfile && !keepProfile) rmSync(dir, { recursive: true, force: true });
      return;
    }
    try {
      await send('Browser.close');
    } catch {
      // already gone
    }
    try {
      ws.close();
    } catch {
      // ignore
    }
    await new Promise((r) => {
      const timer = setTimeout(
        () => {
          proc.kill('SIGKILL');
          r();
        },
        keepProfile ? 15000 : 4000,
      );
      proc.once('exit', () => {
        clearTimeout(timer);
        r();
      });
    });
    if (ownProfile && !keepProfile) rmSync(dir, { recursive: true, force: true });
  }

  return {
    send,
    onEvent,
    attach,
    evaluate,
    waitEval,
    targets,
    waitTarget,
    open,
    key,
    typeText,
    setFile,
    loadExtension,
    close,
    profile: dir,
  };
}

/**
 * In-page expression (run in any extension page) that reads the stored state the way the
 * extension does: the library (sync, or local after a quota fallback) reassembled from its
 * chunks, device-only prompts, the extras record and its device-only layer, and pending state.
 */
export const READ_STATE = `(async () => {
  const s = await chrome.storage.sync.get(null);
  const l = await chrome.storage.local.get(null);
  const asm = (area, metaKey, prefix) => {
    const m = area[metaKey];
    if (!m) return null;
    let d = '';
    for (let i = 0; i < m.chunkCount; i++) d += area[prefix + i].d;
    return { meta: m, data: JSON.parse(d) };
  };
  const v = asm(l['pv:fallback'] === true ? l : s, 'pv:meta', 'pv:chunk:');
  const x = asm(l['pv:x:fallback'] === true ? l : s, 'pv:x:meta', 'pv:x:chunk:');
  const session = await chrome.storage.session.get(null);
  return {
    prompts: [...(v ? v.data : []), ...((l['pv:local'] ?? []).map((p) => ({ ...p, localOnly: true })))],
    syncedPromptIds: (v ? v.data : []).map((p) => p.id),
    categories: v ? v.meta.categories : [],
    settings: v ? v.meta.settings : null,
    extras: x ? x.data : null,
    extrasLocal: l['pv:x:local'] ?? null,
    capture: l['pv:capture'] ?? null,
    runs: l['pv:x:runs'] ?? null,
    editorDraft: l['pv:editor-draft'] ?? null,
    syncText: JSON.stringify(s),
    sessionKeys: Object.keys(session),
  };
})()`;
