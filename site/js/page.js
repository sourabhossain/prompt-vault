// Page behaviour: sticky nav state, the small-screen menu, one-time section reveals and the
// Bangla preview's language switch. The page is fully readable without this script.
(() => {
  'use strict';

  // ---- Navbar: a slightly raised background once the page scrolls ---------------------------
  const nav = document.getElementById('nav');
  if (nav) {
    const onScroll = () => nav.classList.toggle('is-scrolled', window.scrollY > 8);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
  }

  // ---- Small screens: fold the links into a menu button -------------------------------------
  const menuBtn = document.querySelector('.menu-btn');
  const links = document.getElementById('nav-links');
  if (nav && menuBtn && links) {
    const narrow = window.matchMedia('(max-width: 760px)');
    const close = () => {
      links.classList.remove('is-open');
      menuBtn.setAttribute('aria-expanded', 'false');
    };
    const apply = () => {
      menuBtn.hidden = !narrow.matches;
      if (!narrow.matches) close();
    };
    nav.classList.add('has-menu');
    apply();
    narrow.addEventListener('change', apply);
    menuBtn.addEventListener('click', () => {
      const open = !links.classList.contains('is-open');
      links.classList.toggle('is-open', open);
      menuBtn.setAttribute('aria-expanded', String(open));
    });
    links.addEventListener('click', (e) => {
      if (e.target instanceof HTMLAnchorElement) close();
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && links.classList.contains('is-open')) {
        close();
        menuBtn.focus();
      }
    });
  }

  // ---- Reveal: each group fades in once, the first time it is seen --------------------------
  const groups = document.querySelectorAll('.reveal');
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (!reduce && 'IntersectionObserver' in window && groups.length) {
    const io = new IntersectionObserver(
      (entries) => {
        for (const en of entries) {
          if (!en.isIntersecting) continue;
          en.target.classList.add('is-in');
          io.unobserve(en.target);
        }
      },
      { rootMargin: '0px 0px -8% 0px', threshold: 0.12 },
    );
    for (const g of groups) io.observe(g);
    // Only now may CSS hide not-yet-seen groups, so a failed script never leaves text hidden.
    document.documentElement.classList.add('reveal-ready');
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
      c2: 'এআই সহকারী',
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
    seg.hidden = false;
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
      if (reduce) apply();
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
})();
