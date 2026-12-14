/* Small, dependency-free enhancements for Sixie Chen's observatory. */
(() => {
  'use strict';

  const ready = () => {
    const root = document.documentElement;
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const readPreference = (key) => {
      try { return window.localStorage.getItem(key); } catch (_) { return null; }
    };
    const savePreference = (key, value) => {
      try { window.localStorage.setItem(key, value); } catch (_) { /* Private browsing. */ }
    };

    const nav = document.querySelector('.site-nav');
    const menu = document.getElementById('site-links');
    const navToggle = document.querySelector('.nav-toggle');
    if (nav && menu && navToggle) {
      const setMenu = (open, restoreFocus = false) => {
        nav.dataset.open = String(open);
        navToggle.setAttribute('aria-expanded', String(open));
        navToggle.setAttribute('aria-label', open ? 'Close navigation' : 'Open navigation');
        if (restoreFocus) navToggle.focus();
      };
      setMenu(false);
      root.classList.add('nav-ready');
      navToggle.addEventListener('click', () => setMenu(navToggle.getAttribute('aria-expanded') !== 'true'));
      menu.addEventListener('click', (event) => {
        if (event.target.closest('a')) setMenu(false);
      });
      document.addEventListener('click', (event) => {
        if (!nav.contains(event.target)) setMenu(false);
      });
      document.addEventListener('keydown', (event) => {
        if (event.key === 'Escape' && navToggle.getAttribute('aria-expanded') === 'true') {
          setMenu(false, true);
        }
      });
      nav.addEventListener('focusout', (event) => {
        if (event.relatedTarget && !nav.contains(event.relatedTarget)) setMenu(false);
      });
      navToggle.addEventListener('keydown', (event) => {
        if (event.key === 'Tab' && !event.shiftKey && nav.dataset.open === 'true') {
          event.preventDefault();
          menu.querySelector('a').focus();
        }
      });
      const desktop = window.matchMedia('(min-width: 861px)');
      const resetMenu = () => { if (desktop.matches) setMenu(false); };
      if (desktop.addEventListener) desktop.addEventListener('change', resetMenu);
      else if (desktop.addListener) desktop.addListener(resetMenu);
    }

    const themeToggle = document.getElementById('theme-toggle');
    const savedTheme = readPreference('sixie-theme');
    if (savedTheme === 'dark' || savedTheme === 'light') root.dataset.theme = savedTheme;
    const updateThemeControl = () => {
      if (!themeToggle) return;
      themeToggle.hidden = false;
      const light = root.dataset.theme === 'light';
      const themeColor = document.querySelector('meta[name="theme-color"]');
      if (themeColor) themeColor.content = light ? '#fafaf8' : '#101112';
      themeToggle.setAttribute('aria-label', light ? 'Switch to dark theme' : 'Switch to light theme');
      themeToggle.setAttribute('title', light ? 'Switch to dark theme' : 'Switch to light theme');
    };
    updateThemeControl();
    if (themeToggle) themeToggle.addEventListener('click', () => {
      root.dataset.theme = root.dataset.theme === 'light' ? 'dark' : 'light';
      savePreference('sixie-theme', root.dataset.theme);
      updateThemeControl();
    });

    const motionAllowed = () => !reducedMotion.matches && root.dataset.motion !== 'paused';

    const progress = document.getElementById('reading-progress');
    const backToTop = document.getElementById('back-to-top');
    const topics = [...document.querySelectorAll('.note-index a[href^="#"]')].map((link) => ({
      link, heading: document.getElementById(decodeURIComponent(link.hash.slice(1)))
    }));
    const updateScroll = () => {
      const scrollable = Math.max(0, root.scrollHeight - window.innerHeight);
      if (progress) progress.style.transform = `scaleX(${scrollable ? Math.min(1, Math.max(0, window.scrollY / scrollable)) : 0})`;
      if (backToTop) backToTop.hidden = window.scrollY <= 500;
      let current = null;
      topics.forEach((topic) => { if (topic.heading && topic.heading.getBoundingClientRect().top <= 150) current = topic; });
      topics.forEach((topic) => {
        topic.link.classList.toggle('is-current', topic === current);
        if (topic === current) topic.link.setAttribute('aria-current', 'location');
        else topic.link.removeAttribute('aria-current');
      });
    };
    window.addEventListener('scroll', updateScroll, { passive: true });
    window.addEventListener('resize', updateScroll, { passive: true });
    window.addEventListener('load', updateScroll, { once: true });
    if ('ResizeObserver' in window) new ResizeObserver(updateScroll).observe(document.body);
    updateScroll();
    if (backToTop) backToTop.addEventListener('click', (event) => {
      event.preventDefault();
      window.scrollTo({ top: 0, behavior: motionAllowed() ? 'smooth' : 'auto' });
      const target = document.getElementById('top') || document.querySelector('main');
      if (target) {
        if (!target.hasAttribute('tabindex') && target.tabIndex < 0) target.setAttribute('tabindex', '-1');
        target.focus({ preventScroll: true });
      }
    });

    document.querySelectorAll('.content-panel > h2[id]').forEach((heading) => {
      const button = document.createElement('button');
      const label = `Copy link to ${heading.textContent.trim()}`;
      button.type = 'button';
      button.className = 'heading-anchor';
      button.title = label;
      button.setAttribute('aria-label', label);
      const icons = themeToggle.querySelector('use').getAttribute('href').split('#')[0];
      button.innerHTML = `<svg class="icon" aria-hidden="true"><use href="${icons}#link-2"></use></svg>`;
      const glyph = button.querySelector('use');
      button.addEventListener('click', async () => {
        const url = new URL(location.href);
        url.hash = heading.id;
        try {
          await navigator.clipboard.writeText(url.href);
          glyph.setAttribute('href', icons + '#check');
          button.title = 'Link copied';
          window.setTimeout(() => { glyph.setAttribute('href', icons + '#link-2'); button.title = label; }, 1500);
        } catch (_) { location.hash = heading.id; }
      });
      heading.append(button);
    });

    const time = document.getElementById('beijing-time');
    if (time && window.Intl) {
      const format = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Shanghai', hour: '2-digit', minute: '2-digit', hour12: false });
      const updateTime = () => {
        if (document.hidden) return;
        time.textContent = format.format(new Date());
        if (time.tagName === 'TIME') time.dateTime = new Date().toISOString();
      };
      updateTime();
      window.setInterval(updateTime, 60000);
      document.addEventListener('visibilitychange', updateTime);
    }
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', ready, { once: true });
  else ready();
})();
