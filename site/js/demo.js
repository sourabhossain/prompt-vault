// HeroDemo: a small copy of Prompt Vault's in-page flow, in two modes.
//   Guided: plays once when the demo comes into view (type //rep, pick the prompt, customize it,
//   insert it) and stops on the result. Pause, Resume and Replay control it.
//   Manual: the visitor drives the same flow. Taking over cancels every pending playback step.
// Sample prompts only, kept in memory. Nothing is stored or sent anywhere, and nothing is
// generated: the inserted text is the saved prompt with the fields filled in.
(() => {
  'use strict';

  // ---- Language: the page's own. site/index.html is English, site/bn/index.html is Bangla. ----
  // The guided playback types `query` into the box and `value` into the `field` of the first
  // prompt, then moves to its `next` field.
  const toBn = (n) => String(n).replace(/\d/g, (d) => '০১২৩৪৫৬৭৮৯'[d]);
  const TEXT = {
    en: {
      prompts: [
        {
          title: 'Polite email reply',
          shortcut: 'reply',
          body: 'Write a {{tone:friendly|formal|warm}} email reply to {{name}}.\nThank them for their message, answer each of their questions, and keep it under 120 words.',
          order: ['name', 'tone'],
          hints: { name: 'e.g. Rahim' },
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
      ],
      play: { query: 'rep', field: 'name', value: 'Rahim', next: 'tone' },
      count: (n) => (n === 1 ? '1 prompt' : `${n} prompts`),
      opened: (count) => `${count}. Use the arrow keys, then Enter.`,
      filtered: (count) => `${count}.`,
      none: 'No matching prompts.',
      inserted: (title) => `Prompt inserted: ${title}.`,
      yourTurnSay: 'Your turn. Type two slashes to find a prompt.',
      done: ', done',
      playing: 'Playing demo',
      paused: 'Paused',
      yourTurn: 'Your turn',
      pause: 'Pause',
      resume: 'Resume',
      replay: 'Replay',
      playDemo: 'Play demo',
      navigate: 'Navigate',
      customize: 'Customize',
      insert: 'Insert',
      close: 'Close',
      preview: 'Preview',
      cancel: 'Cancel',
      insertPrompt: 'Insert prompt',
      required: (name, label) => `Enter ${name === 'name' ? 'a name' : label}.`,
    },
    bn: {
      // The first and third are the extension's Bangla starter prompts' titles and shortcuts.
      prompts: [
        {
          title: 'ভদ্র ইমেইল উত্তর',
          shortcut: 'uttor',
          body: 'একটি {{ধরন:বন্ধুত্বপূর্ণ|আনুষ্ঠানিক|আন্তরিক}} ইমেইল উত্তর লেখো, প্রাপক {{নাম}}।\nবার্তার জন্য ধন্যবাদ দাও, প্রতিটি প্রশ্নের উত্তর দাও, আর ১২০ শব্দের মধ্যে রাখো।',
          order: ['নাম', 'ধরন'],
          hints: { নাম: 'যেমন রহিম' },
        },
        {
          title: 'লেখাটির সারসংক্ষেপ',
          shortcut: 'sar',
          body: 'নিচের লেখাটি {{দৈর্ঘ্য:৩টি পয়েন্টে|এক অনুচ্ছেদে|এক বাক্যে}} সংক্ষেপ করো। নাম ও সংখ্যা হুবহু রাখো।\n\n',
        },
        {
          title: 'দৈনিক আপডেট',
          shortcut: 'update',
          body: 'গতকাল: {{গতকাল}}\nআজ: {{আজ}}\nবাধা: {{বাধা=নেই}}',
        },
      ],
      play: { query: 'utt', field: 'নাম', value: 'রহিম', next: 'ধরন' },
      count: (n) => `${toBn(n)}টি প্রম্পট`,
      opened: (count) => `${count}। অ্যারো কী দিয়ে বেছে নিয়ে Enter চাপুন।`,
      filtered: (count) => `${count}।`,
      none: 'কোনো প্রম্পট মেলেনি।',
      inserted: (title) => `প্রম্পট বসানো হয়েছে: ${title}।`,
      yourTurnSay: 'এবার আপনার পালা। প্রম্পট খুঁজতে দুটি স্ল্যাশ (//) টাইপ করুন।',
      done: ', সম্পন্ন',
      playing: 'ডেমো চলছে',
      paused: 'থামানো আছে',
      yourTurn: 'এবার আপনার পালা',
      pause: 'থামান',
      resume: 'আবার চালান',
      replay: 'আবার দেখুন',
      playDemo: 'ডেমো চালান',
      navigate: 'চলাচল',
      customize: 'পূরণ করুন',
      insert: 'বসান',
      close: 'বন্ধ',
      preview: 'প্রিভিউ',
      cancel: 'বাতিল',
      insertPrompt: 'প্রম্পট বসান',
      required: (_name, label) => `${label} লিখুন।`,
    },
  }[document.documentElement.lang === 'bn' ? 'bn' : 'en'];
  const PROMPTS = TEXT.prompts;

  const $ = (id) => document.getElementById(id);
  const root = $('demo');
  const el = {
    input: $('demo-input'),
    mirror: $('demo-mirror'),
    picker: $('demo-picker'),
    results: $('demo-results'),
    list: $('demo-list'),
    empty: $('demo-empty'),
    keys: $('demo-keys'),
    form: $('demo-form'),
    note: $('demo-inserted'),
    noteSub: root && root.querySelector('#demo-inserted .note-sub'),
    status: $('demo-status'),
    state: $('demo-state'),
    play: $('demo-play'),
    tryIt: $('demo-try'),
    confirm: $('demo-confirm'),
    confirmYes: $('demo-confirm-yes'),
    confirmNo: $('demo-confirm-no'),
    composer: root && root.querySelector('.composer'),
  };
  if (!root || Object.values(el).some((x) => !x)) return;
  const { input, mirror, picker, results, list, form } = el;

  const STEPS = ['type', 'find', 'customize', 'insert'];
  const TRIGGER = /(?:^|\s)\/\/([^\s/]{0,30})$/;
  const FIELD = /\{\{([^}:=]+?)(?:=([^}:]*))?(?::([^}]*))?\}\}/g;
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

  // ---- State ---------------------------------------------------------------------------------
  // mode: who drives the demo. playback: the guided script. phase: where the flow is.
  const S = {
    mode: 'guided', // guided | manual
    playback: 'idle', // idle | playing | paused | done
    phase: 'searching', // idle | searching | customizing | inserted
    started: false, // guided playback has run at least once
    autoPaused: false, // paused because the demo left the view or the tab was hidden
    dirty: false, // the visitor has typed into the box: Replay must not erase it silently
  };
  let matches = PROMPTS.slice();
  let active = 0;
  let query = '';
  let range = { start: 0, end: 2 }; // the typed //query that an insert replaces
  let current = null; // the prompt being customized
  let lastInsert = null; // { start, end, text, fills: [[start, end]], at }: cleared by any edit
  let shownCount = -1; // how many results the last announcement reported
  let sayTimer = 0;

  // ---- Small helpers -----------------------------------------------------------------------

  /** Live-region message. A newer message replaces one not yet spoken (typing a query fast). */
  function announce(text, delay = 40) {
    window.clearTimeout(sayTimer);
    el.status.textContent = '';
    sayTimer = window.setTimeout(() => (el.status.textContent = text), delay);
  }

  const promptCount = TEXT.count;

  function node(tag, cls, text) {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined) n.textContent = text; // always plain text, never markup
    return n;
  }

  function fieldsOf(prompt) {
    const seen = new Map();
    for (const m of prompt.body.matchAll(FIELD)) {
      const name = m[1].trim();
      if (!seen.has(name))
        seen.set(name, {
          name,
          value: m[2] ?? '',
          options: m[3] ? m[3].split('|') : null,
          required: m[2] === undefined && !m[3],
        });
    }
    const fields = [...seen.values()];
    if (prompt.order)
      fields.sort((a, b) => prompt.order.indexOf(a.name) - prompt.order.indexOf(b.name));
    return fields;
  }

  const label = (name) => name.charAt(0).toUpperCase() + name.slice(1);
  const snippetOf = (body) =>
    body.replace(FIELD, (_m, name) => `{{${name.trim()}}}`).replace(/\s+/g, ' ');

  /** The prompt with its fields filled in, and where each value landed. */
  function fill(prompt, values) {
    let text = '';
    let last = 0;
    const parts = [];
    const fills = [];
    for (const m of prompt.body.matchAll(FIELD)) {
      const lit = prompt.body.slice(last, m.index);
      text += lit;
      parts.push({ text: lit });
      const name = m[1].trim();
      const value = String(values[name] ?? '');
      if (value) fills.push([text.length, text.length + value.length]);
      parts.push({ text: value, field: name });
      text += value;
      last = m.index + m[0].length;
    }
    const tail = prompt.body.slice(last);
    parts.push({ text: tail });
    return { text: text + tail, fills, parts };
  }

  // ---- Steps, status label and controls ----------------------------------------------------

  function setPhase(phase) {
    S.phase = phase;
    const at = { idle: 0, searching: 1, customizing: 2, inserted: 4 }[phase];
    for (const li of root.querySelectorAll('.demo-steps li')) {
      const i = STEPS.indexOf(li.dataset.step);
      const done = i < at;
      li.classList.toggle('is-done', done);
      li.querySelector('.step-state').textContent = done ? TEXT.done : '';
      if (i === at) li.setAttribute('aria-current', 'step');
      else li.removeAttribute('aria-current');
    }
    render();
  }

  function updateChrome() {
    const guided = S.mode === 'guided';
    el.state.textContent =
      guided && S.playback === 'playing'
        ? TEXT.playing
        : guided && S.playback === 'paused'
          ? TEXT.paused
          : TEXT.yourTurn;
    root.classList.toggle('is-playing', guided && S.playback === 'playing');
    root.classList.toggle('is-paused', guided && S.playback === 'paused');
    el.play.textContent =
      guided && S.playback === 'playing'
        ? TEXT.pause
        : guided && S.playback === 'paused'
          ? TEXT.resume
          : S.started
            ? TEXT.replay
            : TEXT.playDemo;
    el.play.hidden = false;
    el.tryIt.hidden = !(guided && S.playback === 'done');
    render();
  }

  // ---- Marks behind the text box -----------------------------------------------------------
  // The mirror repeats the box's text in the same font and wrapping, with transparent glyphs, so
  // its backgrounds land under the real text: the typed trigger while the panel is open, and the
  // inserted prompt with the values that were filled into it. It also anchors the panel.

  function render() {
    // While the note shows, the box keeps room under the last line for it (CSS).
    input.parentElement.classList.toggle('has-note', !el.note.hidden);
    const v = input.value;
    const parts = [];
    let at = 0;
    const plain = (end) => {
      if (end > at) parts.push(v.slice(at, end));
      at = Math.max(at, end);
    };
    let anchor = null;
    const ins = lastInsert && v.slice(lastInsert.start, lastInsert.end) === lastInsert.text;
    if (ins) {
      const { start, end, fills } = lastInsert;
      plain(start);
      const mark = node('mark', 'ins');
      // Re-renders continue the arrival fade where it is instead of starting it again.
      const age = `${-Math.round(performance.now() - lastInsert.at)}ms`;
      mark.style.animationDelay = age;
      for (const [s, e] of fills) {
        if (s > at) mark.append(v.slice(at, s));
        const val = node('span', 'val', v.slice(s, e));
        val.style.animationDelay = age;
        mark.append(val);
        at = e;
      }
      if (end > at) mark.append(v.slice(at, end));
      at = end;
      parts.push(mark);
    } else if (!picker.hidden && v.startsWith('//', range.start)) {
      plain(range.start);
      anchor = node('span', 'trig', v.slice(range.start, range.end));
      parts.push(anchor);
      at = range.end;
    }
    // Playback types without focusing the box, so the box has no caret of its own: draw one.
    const playing = S.mode === 'guided' && (S.playback === 'playing' || S.playback === 'paused');
    const caret = playing && S.phase !== 'customizing' && !ins ? input.selectionEnd : -1;
    if (caret >= at) {
      plain(caret);
      parts.push(node('span', 'caret'));
    }
    plain(v.length);
    const end = node('span', '', '\u200b'); // keeps the line box of a trailing line break
    parts.push(end);
    mirror.replaceChildren(...parts);
    mirror.scrollTop = input.scrollTop;
    placePanel(anchor);
    placeNote(end);
  }

  /** "Prompt inserted" sits just below the last line of text, inside the box. */
  function placeNote(end) {
    if (el.note.hidden || !end) return;
    const below = end.offsetTop + end.offsetHeight - mirror.scrollTop + 8;
    const room = mirror.clientHeight - el.note.offsetHeight - 8;
    // Scrolled so that its line is out of view: the note is not drawn over other text.
    el.note.classList.toggle('is-offscreen', below > room || below < 8);
    el.note.style.setProperty('--note-top', `${Math.max(8, Math.min(below, room))}px`);
  }

  /** After an insert, scroll the box so the inserted prompt and the note under it are seen. */
  function revealInsert() {
    const ins = mirror.querySelector('.ins');
    if (!ins) return;
    // The note goes under the last line (placeNote measures the end marker, which can sit a few
    // pixels lower than the prompt's own box). When that line is the prompt's last line, keep
    // room under the marker, or the note is hidden as off screen.
    const end = mirror.lastElementChild;
    const insBottom = ins.offsetTop + ins.offsetHeight;
    const lineBottom =
      end && end.offsetTop < insBottom
        ? Math.max(insBottom, end.offsetTop + end.offsetHeight)
        : insBottom;
    const bottom = lineBottom + el.note.offsetHeight + 16;
    if (bottom > input.scrollTop + input.clientHeight) {
      input.scrollTop = bottom - input.clientHeight;
      mirror.scrollTop = input.scrollTop;
      placeNote(mirror.lastElementChild);
    }
  }

  /** Open the panel just below the line the trigger is on. */
  function placePanel(anchor) {
    if (picker.hidden || !anchor) return;
    const top = anchor.offsetTop + anchor.offsetHeight - mirror.scrollTop + 8;
    picker.style.setProperty('--panel-top', `${Math.max(top, 40)}px`);
  }

  // ---- Search results ----------------------------------------------------------------------

  /** Text with the matched part marked (plain text nodes only). */
  function marked(text, q, at) {
    const frag = document.createDocumentFragment();
    if (!q || at < 0) {
      frag.append(text);
      return frag;
    }
    frag.append(text.slice(0, at), node('mark', '', text.slice(at, at + q.length)));
    frag.append(text.slice(at + q.length));
    return frag;
  }

  function search(q) {
    const s = q.toLowerCase();
    return PROMPTS.map((p) => ({
      p,
      inShortcut: s !== '' && p.shortcut.startsWith(s),
      inTitle: s === '' ? -1 : p.title.toLowerCase().indexOf(s),
    }))
      .filter((r) => s === '' || r.inShortcut || r.inTitle >= 0)
      .sort((a, b) => Number(b.inShortcut) - Number(a.inShortcut));
  }

  /** Key hints: each key stays on one line with its action. */
  function renderKeys() {
    const group = (keys, text) => {
      const g = node('span', 'key-group');
      for (const k of keys) g.append(node('kbd', '', k));
      g.append(` ${text}`);
      return g;
    };
    const hasFields = matches[active] && fieldsOf(matches[active].p).length > 0;
    const groups = matches.length
      ? [
          group(['↑', '↓'], TEXT.navigate),
          group(['Enter'], hasFields ? TEXT.customize : TEXT.insert),
          group(['Esc'], TEXT.close),
        ]
      : [group(['Esc'], TEXT.close)];
    el.keys.replaceChildren();
    groups.forEach((g, i) => el.keys.append(...(i ? [' · ', g] : [g])));
  }

  function renderList() {
    list.replaceChildren();
    el.empty.hidden = matches.length > 0;
    list.hidden = matches.length === 0;
    matches.forEach((r, i) => {
      const li = node('li');
      li.id = `demo-opt-${i}`;
      li.setAttribute('role', 'option');
      li.setAttribute('aria-selected', String(i === active));
      const title = node('span', 'opt-title');
      title.append(marked(r.p.title, query, r.inTitle));
      const key = node('kbd');
      key.append('//', marked(r.p.shortcut, query, r.inShortcut ? 0 : -1));
      const snippet = node('span', 'opt-snippet', snippetOf(r.p.body));
      li.append(title, key, snippet);
      // Keep focus in the text box when an option is clicked or tapped.
      li.addEventListener('mousedown', (e) => e.preventDefault());
      li.addEventListener('click', () => {
        active = i;
        choose(r.p);
      });
      list.append(li);
    });
    renderKeys();
    if (document.activeElement === input && matches.length)
      input.setAttribute('aria-activedescendant', `demo-opt-${active}`);
    else input.removeAttribute('aria-activedescendant');
  }

  function openPicker(q, { keep } = {}) {
    const wasOpen = !picker.hidden;
    query = q;
    matches = search(q);
    active = keep
      ? Math.max(
          0,
          matches.findIndex((r) => r.p === keep),
        )
      : 0;
    form.hidden = true;
    results.hidden = false;
    picker.hidden = false;
    renderList();
    setPhase('searching');
    const n = matches.length;
    if (!wasOpen && S.mode === 'manual') announce(TEXT.opened(promptCount(n)));
    // Filtering: say the new count once typing pauses, only when it changed.
    else if (wasOpen && n !== shownCount && (n === 0 || S.mode === 'manual'))
      announce(n === 0 ? TEXT.none : TEXT.filtered(promptCount(n)), 300);
    if (wasOpen || S.mode === 'manual') shownCount = n;
  }

  function closePicker() {
    picker.hidden = true;
    picker.classList.remove('is-static');
    form.hidden = true;
    results.hidden = false;
    current = null;
    input.removeAttribute('aria-activedescendant');
    if (S.phase !== 'inserted') setPhase('idle');
    else render();
  }

  /** Re-read the text before the caret: open, filter or close the panel. */
  function sync() {
    if (S.phase === 'customizing') return;
    const caret = input.selectionStart;
    const m = caret === input.selectionEnd ? TRIGGER.exec(input.value.slice(0, caret)) : null;
    if (!m) {
      if (!picker.hidden) closePicker();
      else if (S.phase === 'searching') setPhase('idle');
      return;
    }
    range = { start: caret - m[1].length - 2, end: caret };
    if (picker.hidden || m[1] !== query) openPicker(m[1]);
  }

  // ---- Customize (in the same panel) -------------------------------------------------------

  function choose(prompt) {
    const fields = fieldsOf(prompt);
    if (fields.length === 0) {
      insert(fill(prompt, {}), prompt);
      return;
    }
    openForm(prompt, fields);
  }

  function openForm(prompt, fields) {
    current = prompt;
    form.replaceChildren();
    const head = node('div', 'fill-head');
    // The title names the form (aria-labelledby); it is a label in the mock UI, not a page heading.
    const title = node('p', 'fill-title', prompt.title);
    title.id = 'demo-form-title';
    head.append(title, node('kbd', '', `//${prompt.shortcut}`));
    const grid = node('div', 'fill-fields');
    fields.forEach((f, i) => {
      const id = `demo-field-${i}`;
      const cell = node('div', 'fill-cell');
      const l = node('label', '', label(f.name));
      l.htmlFor = id;
      let control;
      if (f.options) {
        control = document.createElement('select');
        for (const o of f.options) control.append(new Option(o, o));
      } else {
        control = document.createElement('input');
        control.type = 'text';
        control.value = f.value;
        control.autocomplete = 'off';
        control.spellcheck = false;
        if (prompt.hints?.[f.name]) control.placeholder = prompt.hints[f.name];
        if (f.required) control.required = true;
      }
      control.id = id;
      control.name = f.name;
      const err = node('p', 'field-error');
      err.id = `${id}-error`;
      err.hidden = true;
      const labelRow = node('div', 'fill-label-row');
      labelRow.append(l, err);
      cell.append(labelRow, control);
      grid.append(cell);
    });
    const preview = node('div', 'preview');
    const previewText = node('p', 'preview-text');
    preview.append(node('p', 'preview-label', TEXT.preview), previewText);
    const actions = node('div', 'fill-actions');
    const cancel = node('button', 'fill-cancel', TEXT.cancel);
    cancel.type = 'button';
    cancel.addEventListener('click', () => backToResults());
    const ok = node('button', 'fill-insert', TEXT.insertPrompt);
    ok.type = 'submit';
    actions.append(cancel, ok);
    form.append(head, grid, preview, actions);
    results.hidden = true;
    form.hidden = false;
    picker.hidden = false; // a //shortcut + space can open it straight from a closed panel
    input.removeAttribute('aria-activedescendant');
    updatePreview();
    setPhase('customizing');
    if (S.mode === 'manual') form.querySelector('input, select')?.focus();
  }

  function values() {
    return Object.fromEntries(
      [...form.elements].filter((c) => c.name).map((c) => [c.name, c.value]),
    );
  }

  function updatePreview() {
    if (!current) return;
    const out = form.querySelector('.preview-text');
    out.replaceChildren();
    for (const part of fill(current, values()).parts) {
      if (!part.field) out.append(part.text);
      else if (part.text) out.append(node('span', 'pv-var', part.text));
      else out.append(node('span', 'pv-empty', `[${label(part.field)}]`));
    }
  }

  function setError(control, message) {
    const err = $(`${control.id}-error`);
    err.textContent = message;
    err.hidden = !message;
    if (message) {
      control.setAttribute('aria-invalid', 'true');
      control.setAttribute('aria-describedby', err.id);
    } else {
      control.removeAttribute('aria-invalid');
      control.removeAttribute('aria-describedby');
    }
  }

  form.addEventListener('input', (e) => {
    if (e.target.getAttribute('aria-invalid') && e.target.value.trim()) setError(e.target, '');
    updatePreview();
  });
  form.addEventListener('change', updatePreview);

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    if (!current) return;
    const missing = [...form.querySelectorAll('input[required]')].filter((c) => !c.value.trim());
    for (const c of form.querySelectorAll('input[required]'))
      setError(c, missing.includes(c) ? TEXT.required(c.name, label(c.name)) : '');
    if (missing.length) {
      missing[0].focus();
      return;
    }
    insert(fill(current, values()), current);
  });

  /** Cancel: back to the results, with the same query and the same prompt selected. */
  function backToResults() {
    const keep = current;
    current = null;
    form.hidden = true;
    form.replaceChildren();
    openPicker(query, { keep });
    if (S.mode === 'manual') {
      input.focus();
      input.setSelectionRange(range.end, range.end);
      input.setAttribute('aria-activedescendant', `demo-opt-${active}`);
    }
  }

  // ---- Insert ------------------------------------------------------------------------------

  /** Replace only the typed //query; the text around it stays, the caret lands after it. */
  function insert({ text, fills }, prompt) {
    const { start, end } = range;
    picker.hidden = true;
    form.hidden = true;
    form.replaceChildren();
    results.hidden = false;
    current = null;
    if (S.mode === 'manual') {
      input.focus();
      input.setSelectionRange(start, end);
      // execCommand keeps the browser's undo stack, like the extension in plain fields.
      if (!document.execCommand('insertText', false, text)) input.setRangeText(text, start, end);
    } else {
      input.setRangeText(text, start, end); // playback must not move the visitor's focus
    }
    const caret = start + text.length;
    input.setSelectionRange(caret, caret);
    input.removeAttribute('aria-activedescendant');
    lastInsert = {
      start,
      end: caret,
      text,
      fills: fills.map(([s, e]) => [start + s, start + e]),
      at: performance.now(),
    };
    el.noteSub.textContent = prompt.title;
    el.note.hidden = false;
    setPhase('inserted');
    revealInsert();
    announce(TEXT.inserted(prompt.title));
  }

  // ---- Initial state -----------------------------------------------------------------------

  function resetBox(value) {
    lastInsert = null;
    current = null;
    el.note.hidden = true;
    form.hidden = true;
    form.replaceChildren();
    results.hidden = false;
    input.value = value;
    input.setSelectionRange(value.length, value.length);
    input.scrollTop = 0;
    S.dirty = false;
    range = { start: 0, end: value.length };
    if (value === '//') openPicker('');
    else closePicker();
  }

  // ---- Guided playback ---------------------------------------------------------------------
  // One script of small steps run by one timer. Pause keeps the time left on the current step;
  // every pending callback carries a generation number, so after Pause, Replay or a takeover an
  // old callback can never change the text box.

  const player = { steps: [], i: 0, timer: 0, gen: 0, due: 0, left: null };

  function cancelTimer() {
    window.clearTimeout(player.timer);
    player.timer = 0;
    player.gen++;
  }

  function clearCues() {
    for (const n of root.querySelectorAll('.is-typing, .is-pressed'))
      n.classList.remove('is-typing', 'is-pressed');
  }

  function typeBox(text) {
    const at = input.selectionEnd;
    input.setRangeText(text, at, at, 'end');
    sync();
    render();
  }

  function typeField(name, text) {
    const c = form.querySelector(`[name="${name}"]`);
    c.value += text;
    updatePreview();
  }

  function cue(selector, cls, on) {
    const n = root.querySelector(selector);
    if (n) n.classList.toggle(cls, on);
  }

  function script() {
    const R = reduceMotion.matches; // no typewriter and no movement: whole states instead
    const steps = [];
    const at = (wait, run) => steps.push({ wait, run });
    const typeIn = (text, first, each, fn) => {
      if (R) at(first, () => fn(text));
      else [...text].forEach((ch, i) => at(i === 0 ? first : each, () => fn(ch)));
    };
    at(0, () => resetBox(''));
    typeIn('//', R ? 700 : 450, 110, typeBox);
    typeIn(TEXT.play.query, R ? 1200 : 600, 130, typeBox);
    if (!R) at(650, () => cue('#demo-list [aria-selected="true"]', 'is-pressed', true));
    at(R ? 1300 : 180, () => {
      clearCues();
      choose(matches[active].p);
    });
    const { field, value, next } = TEXT.play;
    if (!R) at(450, () => cue(`#demo-form [name="${field}"]`, 'is-typing', true));
    typeIn(value, R ? 1100 : 120, 100, (t) => typeField(field, t));
    if (!R)
      at(300, () => {
        cue(`#demo-form [name="${field}"]`, 'is-typing', false);
        cue(`#demo-form [name="${next}"]`, 'is-typing', true);
      });
    if (!R) at(500, () => (clearCues(), cue('#demo-form .fill-insert', 'is-pressed', true)));
    at(R ? 1300 : 180, () => {
      clearCues();
      insert(fill(current, values()), current);
    });
    return steps;
  }

  function run() {
    if (S.playback !== 'playing') return;
    if (player.i >= player.steps.length) {
      S.playback = 'done';
      updateChrome();
      return;
    }
    const wait = player.left ?? player.steps[player.i].wait;
    player.left = null;
    const gen = player.gen;
    player.due = performance.now() + wait;
    player.timer = window.setTimeout(() => {
      if (gen !== player.gen || S.playback !== 'playing') return;
      player.timer = 0;
      player.steps[player.i++].run();
      run();
    }, wait);
  }

  function startPlayback() {
    cancelTimer();
    clearCues();
    hideConfirm();
    Object.assign(S, { mode: 'guided', playback: 'playing', started: true, autoPaused: false });
    player.steps = script();
    player.i = 0;
    player.left = null;
    updateChrome();
    run();
  }

  function pausePlayback(auto) {
    if (S.playback !== 'playing') return;
    player.left = Math.max(0, player.due - performance.now());
    cancelTimer();
    S.playback = 'paused';
    S.autoPaused = auto;
    updateChrome();
  }

  function resumePlayback() {
    if (S.playback !== 'paused') return;
    S.playback = 'playing';
    S.autoPaused = false;
    updateChrome();
    run();
  }

  /** The visitor takes over: stop the script for good, keep whatever is on screen. */
  function takeOver() {
    if (S.mode === 'manual') return;
    cancelTimer();
    clearCues();
    player.steps = [];
    S.mode = 'manual';
    S.playback = 'idle';
    S.autoPaused = false;
    updateChrome();
  }

  // ---- Controls ------------------------------------------------------------------------------

  function hideConfirm() {
    el.confirm.hidden = true;
    root.classList.remove('is-confirming');
  }

  function requestReplay() {
    if (S.mode === 'manual' && S.dirty && input.value.trim()) {
      el.confirm.hidden = false;
      root.classList.add('is-confirming');
      el.confirmNo.focus();
      return;
    }
    startPlayback();
  }

  el.play.addEventListener('click', () => {
    if (S.mode === 'guided' && S.playback === 'playing') pausePlayback(false);
    else if (S.mode === 'guided' && S.playback === 'paused') resumePlayback();
    else requestReplay();
  });

  el.confirmYes.addEventListener('click', () => {
    startPlayback();
    el.play.focus();
  });
  el.confirmNo.addEventListener('click', () => {
    hideConfirm();
    el.play.focus();
  });

  /** "Try it yourself": stop the playback, clear the sample result, focus the box. */
  function tryIt({ scroll }) {
    takeOver();
    hideConfirm();
    if (!S.dirty) resetBox('');
    if (scroll)
      root.scrollIntoView({ behavior: reduceMotion.matches ? 'auto' : 'smooth', block: 'center' });
    input.focus({ preventScroll: scroll });
    const end = input.value.length;
    input.setSelectionRange(end, end);
    announce(TEXT.yourTurnSay);
  }

  el.tryIt.addEventListener('click', () => tryIt({ scroll: false }));
  for (const link of document.querySelectorAll('[data-try-demo]')) {
    link.addEventListener('click', (e) => {
      e.preventDefault();
      tryIt({ scroll: true });
    });
  }

  // A real click, tap, key press or focus in the workspace hands it to the visitor. The
  // playback controls below the workspace do not.
  // Capture phase: the takeover happens before the event's own handler runs.
  for (const type of ['pointerdown', 'keydown', 'focusin']) {
    el.composer.addEventListener(
      type,
      (e) => {
        if (e.isTrusted) takeOver();
      },
      true,
    );
  }

  // ---- Text box events -----------------------------------------------------------------------

  input.addEventListener('input', (e) => {
    if (e.isTrusted) S.dirty = true;
    lastInsert = null; // an edit ends the marks; offsets would no longer match
    if (S.phase === 'inserted') {
      el.note.hidden = true;
      setPhase('idle');
    }
    if (S.phase === 'customizing') {
      // Editing the query while customizing goes back to the results for the new query.
      current = null;
      form.hidden = true;
      form.replaceChildren();
      results.hidden = false;
      S.phase = 'searching';
      query = null; // forces the results to be read again
    }
    // "//shortcut" followed by a space inserts at once, like the extension.
    if (e.data === ' ') {
      const caret = input.selectionStart;
      const m = /(?:^|\s)\/\/([^\s/]+) $/.exec(input.value.slice(0, caret));
      const hit = m && PROMPTS.find((p) => p.shortcut === m[1].toLowerCase());
      if (hit) {
        range = { start: caret - m[1].length - 3, end: caret };
        query = m[1];
        choose(hit);
        return;
      }
    }
    sync();
    render();
  });

  input.addEventListener('click', () => (sync(), render()));
  // A new width rewraps the text: keep the panel and the note on the lines they belong to.
  if ('ResizeObserver' in window) new ResizeObserver(() => render()).observe(input);

  input.addEventListener('scroll', () => {
    mirror.scrollTop = input.scrollTop;
    placeNote(mirror.lastElementChild);
  });
  input.addEventListener('focus', () => {
    if (!picker.hidden && !results.hidden && matches.length)
      input.setAttribute('aria-activedescendant', `demo-opt-${active}`);
  });
  input.addEventListener('blur', () => input.removeAttribute('aria-activedescendant'));
  input.addEventListener('keyup', (e) => {
    if (['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) sync();
  });

  const composing = (e) => e.isComposing || e.keyCode === 229;

  input.addEventListener('keydown', (e) => {
    if (picker.hidden || composing(e)) return;
    if (S.phase === 'customizing') {
      if (e.key === 'Escape') {
        e.preventDefault();
        backToResults();
      }
      return;
    }
    if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && matches.length > 0) {
      e.preventDefault();
      active = (active + (e.key === 'ArrowDown' ? 1 : -1) + matches.length) % matches.length;
      renderList();
    } else if (e.key === 'Enter' && matches.length > 0) {
      e.preventDefault();
      choose(matches[active].p);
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
    // Enter that only confirms an IME composition (Bangla, for example) must not submit.
    if (e.key === 'Enter' && composing(e)) {
      e.preventDefault();
      return;
    }
    if (e.key === 'Escape' && !inOpenMenu(e.target)) {
      e.preventDefault();
      backToResults();
    }
  });

  // ---- Start: once in view; paused while out of view or in a hidden tab -------------------

  let inView = false;
  function maybeRun() {
    if (!inView || document.hidden || S.mode !== 'guided') return;
    if (!S.started && !reduceMotion.matches) startPlayback();
    else if (S.playback === 'paused' && S.autoPaused) resumePlayback();
  }

  resetBox('//');
  picker.classList.add('is-static'); // the first open list is already on screen: no pop-in
  updateChrome();

  if ('IntersectionObserver' in window) {
    const io = new IntersectionObserver(
      (entries) => {
        const ratio = entries[entries.length - 1].intersectionRatio;
        if (ratio >= 0.6) {
          inView = true;
          maybeRun();
        } else if (ratio < 0.2) {
          inView = false;
          if (S.playback === 'playing') pausePlayback(true);
        }
      },
      { threshold: [0, 0.2, 0.6] },
    );
    io.observe(el.composer);
  }

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      if (S.playback === 'playing') pausePlayback(true);
    } else maybeRun();
  });
})();
