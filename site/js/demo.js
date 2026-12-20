// HeroDemo: a small copy of Prompt Vault's in-page flow.
// Type // to open the picker, choose a prompt, fill its fields, and the saved prompt is inserted.
// Sample prompts only, kept in memory. Nothing is stored or sent anywhere, and nothing is
// generated: the inserted text is the saved prompt with the fields filled in.
(() => {
  'use strict';

  const PROMPTS = [
    {
      title: 'Polite email reply',
      shortcut: 'reply',
      body: 'Write a {{tone:friendly|formal|warm}} email reply to {{name}}. Keep it clear and concise.',
      order: ['name', 'tone'],
    },
    {
      title: 'Summarize this',
      shortcut: 'sum',
      body: 'Summarize the text below in {{length:three bullet points|one short paragraph|one sentence}}. Keep names and numbers exact.\n\n',
    },
    {
      title: 'Daily stand-up',
      shortcut: 'standup',
      body: 'Yesterday: {{yesterday}}\nToday: {{today}}\nBlockers: {{blockers=None}}',
    },
  ];

  const $ = (id) => document.getElementById(id);
  const root = $('demo');
  const input = $('demo-input');
  const picker = $('demo-picker');
  const list = $('demo-list');
  const form = $('demo-form');
  const note = $('demo-inserted');
  const status = $('demo-status');
  const playBtn = $('demo-play');
  const mirror = $('demo-mirror'); // optional: the marks drawn behind the text box
  if (!root || !input || !picker || !list || !form || !note || !status || !playBtn) return;

  const STEPS = ['type', 'find', 'fill', 'insert'];
  const TRIGGER = /(?:^|\s)\/\/([^\s/]{0,30})$/;
  const FIELD = /\{\{([^}:=]+?)(?:=([^}:]*))?(?::([^}]*))?\}\}/g;
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

  let matches = PROMPTS.slice();
  let active = 0;
  let range = { start: 0, end: 2 }; // the typed //query that an insert replaces
  let lastInsert = null; // { start, end, text, fills: [[start, end]], at }: cleared by any edit
  let playing = false;

  // ---- Marks behind the text box -----------------------------------------------------------
  // The mirror repeats the box's text in the same font and wrapping, with transparent glyphs, so
  // its backgrounds and underlines land under the real text: the typed trigger while the list
  // is open, and the inserted prompt with the values that were filled into it.

  function span(cls, text = '') {
    const s = document.createElement('span');
    s.className = cls;
    s.textContent = text;
    return s;
  }

  function render() {
    if (!mirror) return;
    const v = input.value;
    const parts = [];
    let at = 0;
    const plain = (end) => {
      if (end > at) parts.push(v.slice(at, end));
      at = Math.max(at, end);
    };
    const ins = lastInsert && v.slice(lastInsert.start, lastInsert.end) === lastInsert.text;
    if (ins) {
      const { start, end, fills } = lastInsert;
      plain(start);
      const mark = document.createElement('mark');
      mark.className = 'ins';
      // Re-renders continue the arrival sweep where it is instead of starting it again.
      mark.style.animationDelay = `${-Math.round(performance.now() - lastInsert.at)}ms`;
      for (const [s, e] of fills) {
        if (s > at) mark.append(v.slice(at, s));
        mark.append(span('val', v.slice(s, e)));
        at = e;
      }
      if (end > at) mark.append(v.slice(at, end));
      at = end;
      parts.push(mark);
    } else if (!picker.hidden && v.startsWith('//', range.start)) {
      plain(range.start);
      parts.push(span('trig', v.slice(range.start, range.end)));
      at = range.end;
    }
    // During playback the box is not focused, so it has no caret of its own: draw one.
    const caret = playing && form.hidden && !ins ? input.selectionEnd : -1;
    if (caret >= at) {
      plain(caret);
      parts.push(span('caret'));
    }
    plain(v.length);
    parts.push('​'); // keeps the line box of a trailing line break
    mirror.replaceChildren(...parts);
    mirror.scrollTop = input.scrollTop;
  }

  // ---- Small helpers -----------------------------------------------------------------------

  function announce(text) {
    status.textContent = '';
    window.setTimeout(() => (status.textContent = text), 40);
  }

  function setStep(name, allDone = false) {
    const at = STEPS.indexOf(name);
    for (const li of root.querySelectorAll('.demo-steps li')) {
      const i = STEPS.indexOf(li.dataset.step);
      li.classList.toggle('is-done', i < at || (allDone && i === at));
      if (i === at) li.setAttribute('aria-current', 'step');
      else li.removeAttribute('aria-current');
    }
    render();
  }

  const snippetOf = (body) =>
    body.replace(FIELD, (_m, name) => `{{${name.trim()}}}`).replace(/\s+/g, ' ');

  function fieldsOf(prompt) {
    const seen = new Map();
    for (const m of prompt.body.matchAll(FIELD)) {
      const name = m[1].trim();
      if (!seen.has(name))
        seen.set(name, { name, value: m[2] ?? '', options: m[3] ? m[3].split('|') : null });
    }
    const fields = [...seen.values()];
    if (prompt.order)
      fields.sort((a, b) => prompt.order.indexOf(a.name) - prompt.order.indexOf(b.name));
    return fields;
  }

  const label = (name) => name.charAt(0).toUpperCase() + name.slice(1);

  // ---- Picker ------------------------------------------------------------------------------

  function renderList() {
    list.replaceChildren();
    if (matches.length === 0) {
      const empty = document.createElement('li');
      empty.className = 'picker-empty';
      empty.textContent = 'No prompt matches. Try "reply" or "sum".';
      list.append(empty);
      input.removeAttribute('aria-activedescendant');
      return;
    }
    matches.forEach((p, i) => {
      const li = document.createElement('li');
      li.id = `demo-opt-${i}`;
      li.setAttribute('role', 'option');
      li.setAttribute('aria-selected', String(i === active));
      const title = document.createElement('span');
      title.className = 'opt-title';
      title.textContent = p.title;
      const key = document.createElement('kbd');
      key.textContent = `//${p.shortcut}`;
      const snippet = document.createElement('span');
      snippet.className = 'opt-snippet';
      snippet.textContent = snippetOf(p.body);
      li.append(title, key, snippet);
      // Keep focus in the message box when an option is clicked.
      li.addEventListener('mousedown', (e) => e.preventDefault());
      li.addEventListener('click', () => {
        stopPlayback();
        choose(p, { focus: true });
      });
      list.append(li);
    });
    if (document.activeElement === input)
      input.setAttribute('aria-activedescendant', `demo-opt-${active}`);
  }

  function openPicker(query) {
    const q = query.toLowerCase();
    matches = PROMPTS.filter(
      (p) => q === '' || p.title.toLowerCase().includes(q) || p.shortcut.startsWith(q),
    );
    active = 0;
    picker.hidden = false;
    renderList();
    setStep('find');
  }

  function closePicker() {
    picker.hidden = true;
    picker.classList.remove('is-static');
    input.removeAttribute('aria-activedescendant');
    render();
  }

  /** Re-read the text before the caret: open, filter or close the picker. */
  function sync() {
    if (!form.hidden) return;
    const caret = input.selectionStart;
    const m = caret === input.selectionEnd ? TRIGGER.exec(input.value.slice(0, caret)) : null;
    if (!m) {
      closePicker();
      setStep('type');
      return;
    }
    const wasOpen = !picker.hidden;
    range = { start: caret - m[1].length - 2, end: caret };
    openPicker(m[1]);
    if (!wasOpen) announce(`${matches.length} prompts. Use the arrow keys, then Enter to insert.`);
  }

  // ---- Fill-in form ------------------------------------------------------------------------

  function choose(prompt, { focus }) {
    closePicker();
    const fields = fieldsOf(prompt);
    if (fields.length === 0) insert(prompt.body, prompt.title, { focus });
    else openForm(prompt, fields, { focus });
  }

  function openForm(prompt, fields, { focus }) {
    form.replaceChildren();
    const heading = document.createElement('h3');
    heading.textContent = prompt.title;
    // Fields sit side by side where there is room, so the form stays short.
    const grid = document.createElement('div');
    grid.className = 'fill-fields';
    form.append(heading, grid);
    fields.forEach((f, i) => {
      const id = `demo-field-${i}`;
      const l = document.createElement('label');
      l.htmlFor = id;
      l.textContent = label(f.name);
      let control;
      if (f.options) {
        control = document.createElement('select');
        for (const o of f.options) control.append(new Option(o, o));
      } else {
        control = document.createElement('input');
        control.type = 'text';
        control.value = f.value;
        control.autocomplete = 'off';
      }
      control.id = id;
      control.name = f.name;
      const cell = document.createElement('div');
      cell.append(l, control);
      grid.append(cell);
    });
    const actions = document.createElement('div');
    actions.className = 'fill-actions';
    const cancel = document.createElement('button');
    cancel.type = 'button';
    cancel.className = 'fill-cancel';
    cancel.textContent = 'Cancel';
    cancel.addEventListener('click', () => closeForm({ focus: true }));
    const ok = document.createElement('button');
    ok.type = 'submit';
    ok.className = 'fill-insert';
    ok.textContent = 'Insert';
    actions.append(cancel, ok);
    form.append(actions);
    form.onsubmit = (e) => {
      e.preventDefault();
      const values = Object.fromEntries(new FormData(form));
      // Fill the fields in, noting where each value lands so the mirror can underline it.
      let text = '';
      let last = 0;
      const fills = [];
      for (const m of prompt.body.matchAll(FIELD)) {
        text += prompt.body.slice(last, m.index);
        const value = String(values[m[1].trim()] ?? '');
        if (value) fills.push([text.length, text.length + value.length]);
        text += value;
        last = m.index + m[0].length;
      }
      text += prompt.body.slice(last);
      form.hidden = true;
      insert(text, prompt.title, { focus: e.isTrusted !== false && !playing, fills });
    };
    form.hidden = false;
    setStep('fill');
    if (focus) form.querySelector('input, select')?.focus();
  }

  function closeForm({ focus }) {
    form.hidden = true;
    setStep('type');
    if (focus) {
      input.focus();
      input.setSelectionRange(range.end, range.end);
    }
  }

  // ---- Insert ------------------------------------------------------------------------------

  function insert(text, title, { focus, fills = [] }) {
    const { start, end } = range;
    if (focus) {
      input.focus();
      input.setSelectionRange(start, end);
      // execCommand keeps the browser's undo stack, like the extension in plain fields.
      if (!document.execCommand('insertText', false, text))
        input.setRangeText(text, start, end, 'end');
    } else {
      input.setRangeText(text, start, end, 'end'); // playback must not move the user's focus
    }
    const caret = start + text.length;
    input.setSelectionRange(caret, caret);
    lastInsert = {
      start,
      end: caret,
      text,
      fills: fills.map(([s, e]) => [start + s, start + e]),
      at: performance.now(),
    };
    note.hidden = false;
    setStep('insert', true);
    announce(`Inserted the saved prompt "${title}".`);
  }

  // ---- Initial state -----------------------------------------------------------------------

  function reset() {
    form.hidden = true;
    note.hidden = true;
    lastInsert = null;
    input.value = '//';
    range = { start: 0, end: 2 };
    openPicker('');
  }

  // ---- Guided playback: once, when first seen. Any interaction stops it. ------------------

  let token = 0;
  let userTookOver = false;

  const wait = (ms, t) =>
    new Promise((resolve, reject) =>
      window.setTimeout(() => (t === token ? resolve() : reject(new Error('stopped'))), ms),
    );

  function setPlayLabel(text) {
    playBtn.textContent = text;
    playBtn.hidden = false;
  }

  async function typeInto(el, text, t, speed) {
    for (const ch of text) {
      await wait(speed, t);
      if (el === input) {
        input.setRangeText(ch, input.value.length, input.value.length, 'end');
        input.setSelectionRange(input.value.length, input.value.length);
        sync();
      } else {
        el.value += ch;
      }
    }
  }

  async function play() {
    const t = ++token;
    playing = true;
    setPlayLabel('Pause');
    reset();
    try {
      await wait(900, t);
      await typeInto(input, 'po', t, 180); // filters the picker to "Polite email reply"
      await wait(650, t);
      choose(matches[active], { focus: false });
      const name = form.querySelector('input[name="name"]');
      const tone = form.querySelector('select[name="tone"]');
      await wait(450, t);
      name.classList.add('is-typing');
      await typeInto(name, 'Rahim', t, 120);
      await wait(350, t);
      name.classList.remove('is-typing');
      tone.classList.add('is-typing');
      tone.value = 'friendly';
      await wait(650, t);
      tone.classList.remove('is-typing');
      const ok = form.querySelector('.fill-insert');
      ok.classList.add('is-pressed');
      await wait(200, t);
      ok.classList.remove('is-pressed');
      form.requestSubmit();
      playing = false;
      setPlayLabel('Replay');
    } catch {
      // Stopped by the user; the demo stays usable from wherever it is.
    }
  }

  function stopPlayback() {
    if (!playing) return;
    token++;
    playing = false;
    for (const el of form.querySelectorAll('.is-typing, .is-pressed'))
      el.classList.remove('is-typing', 'is-pressed');
    setPlayLabel('Replay');
    render(); // drops the drawn caret
  }

  playBtn.addEventListener('click', () => {
    userTookOver = true;
    if (playing) stopPlayback();
    else play();
  });

  // Any real interaction inside the demo (except the playback button) stops the playback.
  for (const type of ['pointerdown', 'keydown', 'focusin']) {
    root.addEventListener(type, (e) => {
      if (e.target === playBtn || !e.isTrusted) return;
      userTookOver = true;
      stopPlayback();
    });
  }

  // ---- Message box events (only while the box has focus) ----------------------------------

  input.addEventListener('input', (e) => {
    note.hidden = true;
    lastInsert = null; // an edit ends the marks; offsets would no longer match
    // (an insert sets them again right after its own input event)
    // "//shortcut" followed by a space inserts at once, like the extension.
    if (e.data === ' ') {
      const caret = input.selectionStart;
      const m = /(?:^|\s)\/\/([^\s/]+) $/.exec(input.value.slice(0, caret));
      const hit = m && PROMPTS.find((p) => p.shortcut === m[1].toLowerCase());
      if (hit) {
        range = { start: caret - m[1].length - 3, end: caret };
        choose(hit, { focus: true });
        return;
      }
    }
    sync();
  });

  input.addEventListener('click', sync);
  input.addEventListener('scroll', () => {
    if (mirror) mirror.scrollTop = input.scrollTop;
  });
  input.addEventListener('focus', () => {
    if (!picker.hidden) input.setAttribute('aria-activedescendant', `demo-opt-${active}`);
  });
  input.addEventListener('blur', () => input.removeAttribute('aria-activedescendant'));
  input.addEventListener('keyup', (e) => {
    if (['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) sync();
  });

  input.addEventListener('keydown', (e) => {
    if (picker.hidden || e.isComposing) return;
    if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && matches.length > 0) {
      e.preventDefault();
      active = (active + (e.key === 'ArrowDown' ? 1 : -1) + matches.length) % matches.length;
      renderList();
    } else if (e.key === 'Enter' && matches.length > 0) {
      e.preventDefault();
      choose(matches[active], { focus: true });
    } else if (e.key === 'Escape') {
      e.preventDefault();
      closePicker();
    }
  });

  /** An open dropdown list owns Escape (customizable select, Chrome 135+). */
  function inOpenMenu(target) {
    if (!(target instanceof Element)) return false;
    if (target.closest('option')) return true;
    const select = target.closest('select');
    try {
      return !!select && select.matches(':open');
    } catch {
      return false;
    }
  }

  form.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !inOpenMenu(e.target)) {
      e.preventDefault();
      closeForm({ focus: true });
    }
  });

  // ---- "Try the demo": bring the demo into view and put the caret after // ----------------

  for (const link of document.querySelectorAll('[data-try-demo]')) {
    link.addEventListener('click', (e) => {
      e.preventDefault();
      userTookOver = true;
      stopPlayback();
      reset();
      root.scrollIntoView({ behavior: reduceMotion.matches ? 'auto' : 'smooth', block: 'center' });
      input.focus({ preventScroll: true });
      input.setSelectionRange(2, 2);
      input.setAttribute('aria-activedescendant', 'demo-opt-0');
      announce('Demo ready. Use the arrow keys to choose a prompt, then Enter.');
    });
  }

  // ---- Start -------------------------------------------------------------------------------

  reset();
  setPlayLabel('Play walkthrough');

  if (!reduceMotion.matches && 'IntersectionObserver' in window) {
    const io = new IntersectionObserver(
      (entries) => {
        if (!entries.some((en) => en.isIntersecting)) return;
        io.disconnect();
        if (!userTookOver) play();
      },
      { threshold: 0.6 },
    );
    io.observe(root.querySelector('.composer'));
  }
})();
