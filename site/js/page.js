// Page behaviour: sticky nav state, smooth in-page links, the small-screen menu, the Bangla
// preview's language switch, and the colour theme controls. The page is fully readable without it.
(() => {
  'use strict';

  // ---- Navbar: a slightly raised background once the page scrolls ---------------------------
  const nav = document.getElementById('nav');
  if (nav) {
    const onScroll = () => nav.classList.toggle('is-scrolled', window.scrollY > 8);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
  }

  // ---- In-page links: smooth scrolling only while following a link the user chose ----------
  // A global `scroll-behavior: smooth` also animates the browser's own scroll restoration on
  // reload, which looked like the page scrolling by itself. The browser still follows the link
  // natively (hash, focus start point, history); this only turns smoothing on for that scroll.
  const html = document.documentElement;
  let followTimer = 0;

  // The page's own language (site/index.html is English, site/bn/index.html Bangla).
  const T =
    html.lang === 'bn'
      ? {
          shareText:
            'AI প্রম্পট সংরক্ষণ করুন আর // টাইপ করে বসান। কম্পিউটারের Chrome-এ ইনস্টল করুন।',
          copied: 'লিংক কপি হয়েছে',
          copiedSay: 'লিংক কপি হয়েছে। কম্পিউটারে খুলুন।',
          copyThis: (url) => `এই লিংকটি কপি করুন: ${url}`,
          switchTo: (theme) => (theme === 'dark' ? 'গাঢ় থিমে যান' : 'হালকা থিমে যান'),
        }
      : {
          shareText:
            'Save your AI prompts and type // to insert them. Install it in Chrome on a computer.',
          copied: 'Link copied',
          copiedSay: 'Link copied. Open it on your computer.',
          copyThis: (url) => `Copy this link: ${url}`,
          switchTo: (theme) => `Switch to ${theme} theme`,
        };
  const stopFollowing = () => {
    window.clearTimeout(followTimer);
    html.classList.remove('is-following-link');
  };
  document.addEventListener('click', (e) => {
    const link = e.target instanceof Element ? e.target.closest('a[href^="#"]') : null;
    if (!link || e.defaultPrevented) return;
    html.classList.add('is-following-link');
    window.clearTimeout(followTimer);
    // No scroll happens when the target is already in place, so scrollend may never come.
    followTimer = window.setTimeout(stopFollowing, 1200);
    window.addEventListener('scrollend', stopFollowing, { once: true });
  });

  // ---- Small screens: fold the links into a menu button -------------------------------------
  const menuBtn = document.querySelector('.menu-btn');
  const links = document.getElementById('nav-links');
  if (nav && menuBtn && links) {
    const narrow = window.matchMedia('(max-width: 1060px)');
    const close = () => {
      links.classList.remove('is-open');
      menuBtn.setAttribute('aria-expanded', 'false');
    };
    // js/boot.js has already folded the links (CSS); this only closes the menu when widening.
    narrow.addEventListener('change', () => {
      if (!narrow.matches) close();
    });
    menuBtn.addEventListener('click', () => {
      const open = !links.classList.contains('is-open');
      links.classList.toggle('is-open', open);
      menuBtn.setAttribute('aria-expanded', String(open));
    });
    links.addEventListener('click', (e) => {
      if (e.target instanceof HTMLAnchorElement) close();
    });
    // A tap anywhere outside the menu and its button closes it. Focus stays where the visitor
    // put it, so a tap on another control keeps that control focused.
    document.addEventListener('click', (e) => {
      if (!links.classList.contains('is-open')) return;
      const t = e.target;
      if (t instanceof Node && (links.contains(t) || menuBtn.contains(t))) return;
      close();
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && links.classList.contains('is-open')) {
        close();
        menuBtn.focus();
      }
    });
  }

  // ---- Bangla preview: switch the preview's language only ------------------------------------
  // Strings are the extension's own UI text and its sample prompts, in both languages.
  const STRINGS = {
    bn: {
      label: 'বাংলা ইন্টারফেসে Prompt Vault-এর প্রম্পট তালিকা',
      new: '+ নতুন প্রম্পট',
      search: 'প্রম্পট খুঁজুন',
      sort: 'সম্প্রতি ব্যবহৃত',
      cat: 'সব ক্যাটাগরি',
      p1: 'ভদ্র ইমেইল উত্তর',
      k1: '//uttor',
      s1: 'প্রিয় {{নাম}},',
      c1: 'লেখা',
      p2: 'লেখাটির সারসংক্ষেপ',
      s2: 'নিচের লেখাটি {{দৈর্ঘ্য:৩টি পয়েন্টে|এক অনুচ্ছেদে}} সংক্ষেপ করো।',
      c2: 'AI সহকারী',
      p3: 'দৈনিক আপডেট',
      k3: '//update',
      s3: 'গতকাল: {{গতকাল}}',
      c3: 'দৈনন্দিন',
    },
    en: {
      label: 'The Prompt Vault prompt list in the English interface',
      new: '+ New prompt',
      search: 'Search prompts',
      sort: 'Recently used',
      cat: 'All categories',
      p1: 'Polite email reply',
      k1: '//reply',
      s1: 'Hi {{name}},',
      c1: 'Writing',
      p2: 'Summarize this text',
      s2: 'Summarize the text below in {{length:3 bullet points|one paragraph}}.',
      c2: 'AI assistant',
      p3: 'Daily stand-up',
      k3: '//standup',
      s3: 'Yesterday: {{yesterday}}',
      c3: 'Daily',
    },
  };

  const seg = document.getElementById('preview-lang');
  const preview = document.getElementById('preview');
  if (seg && preview) {
    const setLang = (lang) => {
      const t = STRINGS[lang];
      const apply = () => {
        preview.lang = lang;
        preview.setAttribute('aria-label', t.label);
        for (const el of preview.querySelectorAll('[data-t]')) el.textContent = t[el.dataset.t];
        preview.classList.remove('is-switching');
      };
      for (const b of seg.querySelectorAll('button'))
        b.setAttribute('aria-pressed', String(b.dataset.lang === lang));
      if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) apply();
      else {
        // A short fade so the change of language reads as a change, not a jump.
        preview.classList.add('is-switching');
        window.setTimeout(apply, 140);
      }
    };
    seg.addEventListener('click', (e) => {
      const b = e.target instanceof Element ? e.target.closest('button[data-lang]') : null;
      if (b && b.getAttribute('aria-pressed') !== 'true') setLang(b.dataset.lang);
    });
  }

  // ---- Phones and tablets: send the link to a computer -------------------------------------
  // Chrome extensions install only on a computer. On a touch-only device the hero says so and
  // offers the system share sheet, or copies the link where sharing is not available. Nothing is
  // sent by the page itself.
  const phoneNote = document.getElementById('phone-note');
  const shareBtn = document.getElementById('share-link');
  const shareStatus = document.getElementById('share-status');
  const touchOnly = window.matchMedia('(hover: none) and (pointer: coarse)');
  const canShare = typeof navigator.share === 'function';
  const canCopy = !!navigator.clipboard && window.isSecureContext;
  if (phoneNote && shareBtn && shareStatus && (canShare || canCopy)) {
    const canonical = document.querySelector('link[rel="canonical"]');
    const url = canonical ? canonical.href : location.href.split('#')[0];
    const label = shareBtn.querySelector('.share-label');
    const idle = label.textContent;
    let resetTimer = 0;
    const say = (text) => {
      shareStatus.textContent = '';
      window.setTimeout(() => (shareStatus.textContent = text), 40);
    };
    const showNote = () => (phoneNote.hidden = !touchOnly.matches);
    showNote();
    touchOnly.addEventListener('change', showNote);
    shareBtn.addEventListener('click', async () => {
      if (canShare) {
        try {
          await navigator.share({
            title: 'Prompt Vault',
            text: T.shareText,
            url,
          });
          return;
        } catch (err) {
          if (err && err.name === 'AbortError') return; // the visitor closed the share sheet
        }
      }
      try {
        await navigator.clipboard.writeText(url);
        label.textContent = T.copied;
        say(T.copiedSay);
      } catch {
        label.textContent = url.replace(/^https:\/\//, '');
        say(T.copyThis(url));
      }
      window.clearTimeout(resetTimer);
      resetTimer = window.setTimeout(() => (label.textContent = idle), 4000);
    });
  }

  // ---- Colour theme: Auto by the hour, or the visitor's own choice ---------------------------
  // js/boot.js already set the theme before the first paint; this runs the controls. A choice of
  // Light or Dark is kept in localStorage on this site only. Auto keeps nothing.
  const THEME_KEY = 'pv-theme';
  const themeBtn = document.getElementById('theme-toggle');
  const themePick = document.getElementById('theme-pick');
  const byHour = () => {
    const h = new Date().getHours();
    return h >= 6 && h < 18 ? 'light' : 'dark';
  };
  const showTheme = () => {
    if (themeBtn) {
      const label = T.switchTo(html.dataset.theme === 'dark' ? 'light' : 'dark');
      themeBtn.title = label;
      themeBtn.querySelector('.theme-label').textContent = label;
    }
    if (themePick)
      for (const b of themePick.querySelectorAll('button[data-theme-pref]'))
        b.setAttribute('aria-pressed', String(b.dataset.themePref === html.dataset.themePref));
  };
  const setTheme = (pref, { animate = false } = {}) => {
    const theme = pref === 'auto' ? byHour() : pref;
    const change = () => {
      html.dataset.themePref = pref;
      html.dataset.theme = theme;
      showTheme();
    };
    // A short cross-fade when the visitor changes it, so the switch reads as one change.
    const fade =
      animate &&
      theme !== html.dataset.theme &&
      typeof document.startViewTransition === 'function' &&
      !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (fade) document.startViewTransition(change);
    else change();
  };
  const keepTheme = (pref) => {
    try {
      if (pref === 'auto') window.localStorage.removeItem(THEME_KEY);
      else window.localStorage.setItem(THEME_KEY, pref);
    } catch {
      // Storage blocked: the choice holds for this visit only.
    }
  };
  const choose = (pref) => {
    keepTheme(pref);
    setTheme(pref, { animate: true });
  };
  showTheme();
  if (themeBtn)
    themeBtn.addEventListener('click', () =>
      choose(html.dataset.theme === 'dark' ? 'light' : 'dark'),
    );
  if (themePick)
    themePick.addEventListener('click', (e) => {
      const b = e.target instanceof Element ? e.target.closest('button[data-theme-pref]') : null;
      if (b) choose(b.dataset.themePref);
    });
  // Auto follows the clock while the page stays open, and on return to the tab.
  const followClock = () => {
    if (html.dataset.themePref === 'auto' && html.dataset.theme !== byHour()) setTheme('auto');
  };
  window.setInterval(followClock, 60000);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') followClock();
  });
  // A choice made in another tab of this site applies here too.
  window.addEventListener('storage', (e) => {
    if (e.key !== THEME_KEY && e.key !== null) return;
    setTheme(e.newValue === 'light' || e.newValue === 'dark' ? e.newValue : 'auto');
  });
})();
