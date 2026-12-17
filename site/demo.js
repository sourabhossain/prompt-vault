// A small, self-contained copy of Prompt Vault's in-page flow for the landing page:
// type // to open the list, pick a prompt, fill in its blanks, and the text is inserted.
// Sample prompts only. Nothing is stored or sent anywhere.
(() => {
  'use strict';

  const PROMPTS = [
    {
      title: 'Daily stand-up',
      shortcut: 'standup',
      body: 'Yesterday: {{yesterday}}\nToday: {{today}}\nBlockers: {{blockers=None}}',
    },
    {
      title: 'Polite follow-up',
      shortcut: 'fu',
      body: 'Hi {{name}},\n\nJust following up on {{topic}}. Is there anything you need from me to move it forward?\n\nThanks!',
    },
    {
      title: 'Explain it simply',
      shortcut: 'eli5',
      body: 'Explain {{topic}} to a complete beginner in {{length:three sentences|one short paragraph|five bullet points}}. Use one everyday example and avoid jargon.',
    },
    {
      title: 'Review my writing',
      shortcut: 'review',
      body: 'Review the text below for clarity, tone and grammar. Keep my voice, list the changes you made, then give the improved version.\n\n',
    },
    {
      title: 'ধন্যবাদ বার্তা',
      shortcut: 'dhonnobad',
      lang: 'bn',
      body: 'প্রিয় {{নাম}},\nআপনার সহযোগিতার জন্য আন্তরিক ধন্যবাদ। আবার কথা হবে।',
    },
  ];

  const input = document.getElementById('demo-input');
  const pop = document.getElementById('demo-pop');
  const list = document.getElementById('demo-list');
  const form = document.getElementById('demo-form');
  const status = document.getElementById('demo-status');
  if (!input || !pop || !list || !form || !status) return;

  const TRIGGER = /(?:^|\s)\/\/([^\s/]{0,30})$/;
  const FIELD = /\{\{([^}:=]+?)(?:=([^}:]*))?(?::([^}]*))?\}\}/g;

  let matches = [];
  let active = 0;
  let range = null; // { start, end } of the typed //query

  input.setAttribute('aria-controls', 'demo-list');

  function announce(text) {
    status.textContent = '';
    window.setTimeout(() => (status.textContent = text), 30);
  }

  function triggerAtCaret() {
    const caret = input.selectionStart;
    if (caret !== input.selectionEnd) return null;
    const before = input.value.slice(0, caret);
    const m = TRIGGER.exec(before);
    if (!m) return null;
    return { query: m[1], start: caret - m[1].length - 2, end: caret };
  }

  function filter(query) {
    const q = query.toLowerCase();
    return PROMPTS.filter(
      (p) => q === '' || p.title.toLowerCase().includes(q) || p.shortcut.startsWith(q),
    );
  }

  function closeList() {
    pop.hidden = true;
    input.removeAttribute('aria-activedescendant');
    matches = [];
  }

  function renderList() {
    list.replaceChildren();
    if (matches.length === 0) {
      const empty = document.createElement('li');
      empty.className = 'pv-empty';
      empty.textContent = 'No prompt matches. Try "stand" or "fu".';
      list.append(empty);
      input.removeAttribute('aria-activedescendant');
      return;
    }
    matches.forEach((p, i) => {
      const li = document.createElement('li');
      li.id = `demo-opt-${i}`;
      li.setAttribute('role', 'option');
      li.setAttribute('aria-selected', String(i === active));
      if (p.lang) li.lang = p.lang;
      const title = document.createElement('span');
      title.className = 'pv-title';
      title.textContent = p.title;
      const key = document.createElement('kbd');
      key.textContent = `//${p.shortcut}`;
      key.lang = 'en';
      const snippet = document.createElement('span');
      snippet.className = 'pv-snippet';
      snippet.textContent = p.body.replace(/\s+/g, ' ');
      li.append(title, key, snippet);
      li.addEventListener('mousedown', (e) => e.preventDefault());
      li.addEventListener('click', () => choose(p));
      list.append(li);
    });
    input.setAttribute('aria-activedescendant', `demo-opt-${active}`);
  }

  function update() {
    if (!form.hidden) return;
    const t = triggerAtCaret();
    if (!t) {
      closeList();
      return;
    }
    const wasOpen = !pop.hidden;
    range = { start: t.start, end: t.end };
    matches = filter(t.query);
    active = 0;
    pop.hidden = false;
    renderList();
    if (!wasOpen) announce(`${matches.length} prompts. Use the arrow keys, then Tab to insert.`);
  }

  function fieldsOf(body) {
    const seen = new Map();
    for (const m of body.matchAll(FIELD)) {
      const name = m[1].trim();
      if (seen.has(name)) continue;
      seen.set(name, {
        name,
        value: m[2] ?? '',
        options: m[3] ? m[3].split('|') : null,
      });
    }
    return [...seen.values()];
  }

  function label(name) {
    const text = name.replace(/[_-]+/g, ' ');
    return text.charAt(0).toUpperCase() + text.slice(1);
  }

  function insert(text, title) {
    const { start, end } = range;
    input.focus();
    input.setSelectionRange(start, end);
    // execCommand keeps the browser's undo stack, like the extension does in plain fields.
    const ok = document.execCommand && document.execCommand('insertText', false, text);
    if (!ok) {
      input.setRangeText(text, start, end, 'end');
    }
    const caret = start + text.length;
    input.setSelectionRange(caret, caret);
    range = null;
    announce(`Inserted "${title}". Press Ctrl+Z to undo.`);
  }

  function choose(prompt) {
    closeList();
    const fields = fieldsOf(prompt.body);
    if (fields.length === 0) {
      insert(prompt.body, prompt.title);
      return;
    }
    openForm(prompt, fields);
  }

  function openForm(prompt, fields) {
    form.replaceChildren();
    if (prompt.lang) form.lang = prompt.lang;
    else form.removeAttribute('lang');
    const heading = document.createElement('h3');
    heading.textContent = prompt.title;
    form.append(heading);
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
      form.append(l, control);
    });
    const actions = document.createElement('div');
    actions.className = 'pv-form-actions';
    const cancel = document.createElement('button');
    cancel.type = 'button';
    cancel.className = 'pv-cancel';
    cancel.textContent = 'Cancel';
    cancel.lang = 'en';
    cancel.addEventListener('click', closeForm);
    const ok = document.createElement('button');
    ok.type = 'submit';
    ok.className = 'pv-insert';
    ok.textContent = 'Insert';
    ok.lang = 'en';
    actions.append(cancel, ok);
    form.append(actions);
    form.onsubmit = (e) => {
      e.preventDefault();
      const values = Object.fromEntries(new FormData(form));
      const text = prompt.body.replace(FIELD, (_m, name) => values[name.trim()] ?? '');
      form.hidden = true;
      insert(text, prompt.title);
    };
    form.hidden = false;
    form.querySelector('input, select')?.focus();
  }

  function closeForm() {
    form.hidden = true;
    input.focus();
    if (range) input.setSelectionRange(range.end, range.end);
  }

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
      closeForm();
    }
  });

  input.addEventListener('input', (e) => {
    // //shortcut followed by a space expands at once, like the extension.
    if (e.data === ' ') {
      const caret = input.selectionStart;
      const m = /(?:^|\s)\/\/([^\s/]+) $/.exec(input.value.slice(0, caret));
      const hit = m && PROMPTS.find((p) => p.shortcut === m[1].toLowerCase());
      if (hit) {
        range = { start: caret - m[1].length - 3, end: caret };
        choose(hit);
        return;
      }
    }
    update();
  });

  input.addEventListener('click', update);
  input.addEventListener('keyup', (e) => {
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight' || e.key === 'Home' || e.key === 'End') {
      update();
    }
  });

  input.addEventListener('keydown', (e) => {
    if (pop.hidden || e.isComposing) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      if (matches.length === 0) return;
      e.preventDefault();
      const step = e.key === 'ArrowDown' ? 1 : -1;
      active = (active + step + matches.length) % matches.length;
      renderList();
    } else if ((e.key === 'Tab' || e.key === 'Enter') && matches.length > 0) {
      e.preventDefault();
      choose(matches[active]);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      closeList();
    }
  });

  input.addEventListener('blur', () =>
    window.setTimeout(() => {
      if (document.activeElement !== input) closeList();
    }, 100),
  );
})();
