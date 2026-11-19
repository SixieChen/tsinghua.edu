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
      const desktop = window.matchMedia('(min-width: 701px)');
      const resetMenu = () => { if (desktop.matches) setMenu(false); };
      if (desktop.addEventListener) desktop.addEventListener('change', resetMenu);
      else if (desktop.addListener) desktop.addListener(resetMenu);
    }

    const themeToggle = document.getElementById('theme-toggle');
    const savedTheme = readPreference('sixie-theme');
    if (savedTheme === 'dark' || savedTheme === 'light') root.dataset.theme = savedTheme;
    const updateThemeControl = () => {
      if (!themeToggle) return;
      const light = root.dataset.theme === 'light';
      const themeColor = document.querySelector('meta[name="theme-color"]');
      if (themeColor) themeColor.content = light ? '#f5f7fa' : '#090d14';
      themeToggle.setAttribute('aria-label', light ? 'Switch to dark theme' : 'Switch to light theme');
      themeToggle.setAttribute('title', light ? 'Switch to dark theme' : 'Switch to light theme');
      themeToggle.setAttribute('aria-pressed', String(light));
      const label = themeToggle.querySelector('[data-theme-label]');
      if (label) label.textContent = light ? 'Dark mode' : 'Light mode';
    };
    updateThemeControl();
    if (themeToggle) themeToggle.addEventListener('click', () => {
      root.dataset.theme = root.dataset.theme === 'light' ? 'dark' : 'light';
      savePreference('sixie-theme', root.dataset.theme);
      updateThemeControl();
    });

    const motionToggle = document.getElementById('motion-toggle');
    let userPaused = ['paused', 'off'].includes(readPreference('sixie-motion'));
    const motionAllowed = () => !reducedMotion.matches && !userPaused;
    const motionSubscribers = new Set();
    const revealAnimations = new Set();
    const updateMotion = () => {
      const allowed = motionAllowed();
      root.dataset.motion = allowed ? 'running' : 'paused';
      if (motionToggle) {
        const label = reducedMotion.matches ? 'Animation paused by system preference' : userPaused ? 'Resume animation' : 'Pause animation';
        motionToggle.setAttribute('aria-pressed', String(!allowed));
        motionToggle.setAttribute('aria-label', label);
        motionToggle.setAttribute('title', label);
        motionToggle.disabled = reducedMotion.matches;
        motionToggle.querySelector('path')?.setAttribute('d', allowed ? 'M8 5v14M16 5v14' : 'm8 5 10 7-10 7Z');
        const text = motionToggle.querySelector('[data-motion-label]');
        if (text) text.textContent = allowed ? 'Pause motion' : 'Motion paused';
      }
      if (!allowed) revealAnimations.forEach((animation) => animation.cancel());
      motionSubscribers.forEach((update) => update());
    };
    if (motionToggle) motionToggle.addEventListener('click', () => {
      userPaused = !userPaused;
      savePreference('sixie-motion', userPaused ? 'paused' : 'running');
      updateMotion();
    });
    if (reducedMotion.addEventListener) reducedMotion.addEventListener('change', updateMotion);
    else if (reducedMotion.addListener) reducedMotion.addListener(updateMotion);
    updateMotion();

    const canvas = document.getElementById('crystal-canvas');
    if (canvas) {
      const context = canvas.getContext('2d');
      if (context) {
        let width = 460;
        let height = 460;
        let yaw = -0.48;
        let pitch = 0.32;
        let frame = null;
        let previousTime = null;
        let inView = !('IntersectionObserver' in window);
        let drag = null;
        let migrationPhase = 0.38;
        const corners = [];
        for (const x of [-0.82, 0.82]) for (const y of [-0.82, 0.82]) for (const z of [-0.82, 0.82]) {
          // Four K and four Na corner sites illustrate mixed A-site occupancy.
          const positiveAxes = [x, y, z].filter((value) => value > 0).length;
          corners.push({ x, y, z, kind: positiveAxes % 2 ? 'K' : 'Na' });
        }
        const oxygen = [
          { x: 0.82, y: 0, z: 0 }, { x: -0.82, y: 0, z: 0 },
          { x: 0, y: 0.82, z: 0 }, { x: 0, y: -0.82, z: 0 },
          { x: 0, y: 0, z: 0.82 }, { x: 0, y: 0, z: -0.82 }
        ].map((point, index) => ({ ...point, kind: 'O', vacancy: index === 0 }));
        const vacancy = oxygen[0];
        const center = { x: 0, y: 0, z: 0, kind: 'Nb' };
        const atoms = [...corners, ...oxygen.filter((point) => !point.vacancy), center];
        const facets = [];
        for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) {
          facets.push([
            { x: sx * 0.82, y: 0, z: 0 },
            { x: 0, y: sy * 0.82, z: 0 },
            { x: 0, y: 0, z: sz * 0.82 }
          ]);
        }
        // A representative O-site hop, drawn as a schematic path, not a trajectory.
        const migrationPoint = (t) => {
          const source = oxygen[3];
          const controlA = { x: 0.12, y: -1.12, z: 0.08 };
          const controlB = { x: 1.08, y: -0.72, z: 0.08 };
          const u = 1 - t;
          return Object.fromEntries(['x', 'y', 'z'].map((axis) => [axis,
            u * u * u * source[axis] + 3 * u * u * t * controlA[axis] + 3 * u * t * t * controlB[axis] + t * t * t * vacancy[axis]
          ]));
        };

        const project = (point) => {
          const x = point.x * Math.cos(yaw) + point.z * Math.sin(yaw);
          const z = -point.x * Math.sin(yaw) + point.z * Math.cos(yaw);
          const y = point.y * Math.cos(pitch) - z * Math.sin(pitch);
          const depth = point.y * Math.sin(pitch) + z * Math.cos(pitch);
          const perspective = 1 / (1 + depth * 0.13);
          const scale = Math.min(width, height) * 0.27 * perspective;
          return { x: width / 2 + x * scale, y: height * 0.46 + y * scale, depth, perspective };
        };
        const line = (a, b, color, thickness = 1) => {
          const start = project(a);
          const end = project(b);
          context.beginPath();
          context.moveTo(start.x, start.y);
          context.lineTo(end.x, end.y);
          context.strokeStyle = color;
          context.lineWidth = thickness;
          context.stroke();
        };
        const draw = () => {
          const light = root.dataset.theme === 'light';
          context.clearRect(0, 0, width, height);
          const palette = light ? {
            K: { rgb: '27, 140, 129', shade: '#155f59' },
            Na: { rgb: '119, 85, 185', shade: '#593b91' },
            Nb: { rgb: '182, 138, 50', shade: '#86621c' },
            O: { rgb: '196, 95, 86', shade: '#8d403d' }
          } : {
            K: { rgb: '131, 232, 220', shade: '#21675f' },
            Na: { rgb: '179, 160, 255', shade: '#5a428d' },
            Nb: { rgb: '244, 215, 145', shade: '#8c6c28' },
            O: { rgb: '239, 156, 145', shade: '#8e4849' }
          };
          const boundaryColor = light ? '57, 83, 103' : '149, 174, 199';
          const vacancyColor = light ? '167, 107, 22' : '248, 195, 107';
          const glow = context.createRadialGradient(width / 2, height / 2, 0, width / 2, height / 2, width * 0.45);
          glow.addColorStop(0, `rgba(${palette.K.rgb}, ${light ? '0.045' : '0.065'})`);
          glow.addColorStop(1, `rgba(${palette.K.rgb}, 0)`);
          context.fillStyle = glow;
          context.fillRect(0, 0, width, height);

          // Quiet ceramic grain boundaries give the unit-cell schematic context.
          const grains = [
            [[0.10, 0.19], [0.29, 0.12], [0.38, 0.29], [0.25, 0.43], [0.08, 0.36]],
            [[0.29, 0.12], [0.51, 0.10], [0.59, 0.24], [0.49, 0.40], [0.38, 0.29]],
            [[0.51, 0.10], [0.74, 0.14], [0.81, 0.31], [0.67, 0.43], [0.59, 0.24]],
            [[0.08, 0.36], [0.25, 0.43], [0.29, 0.65], [0.14, 0.78], [0.06, 0.59]],
            [[0.25, 0.43], [0.38, 0.29], [0.49, 0.40], [0.56, 0.59], [0.43, 0.73], [0.29, 0.65]],
            [[0.49, 0.40], [0.59, 0.24], [0.67, 0.43], [0.84, 0.53], [0.73, 0.72], [0.56, 0.59]],
            [[0.74, 0.14], [0.90, 0.24], [0.94, 0.44], [0.84, 0.53], [0.67, 0.43], [0.81, 0.31]],
            [[0.14, 0.78], [0.29, 0.65], [0.43, 0.73], [0.47, 0.89], [0.25, 0.90]],
            [[0.43, 0.73], [0.56, 0.59], [0.73, 0.72], [0.79, 0.87], [0.62, 0.92], [0.47, 0.89]],
            [[0.84, 0.53], [0.94, 0.44], [0.93, 0.73], [0.79, 0.87], [0.73, 0.72]]
          ];
          grains.forEach((polygon, index) => {
            context.beginPath();
            polygon.forEach(([x, y], vertex) => {
              if (vertex === 0) context.moveTo(x * width, y * height);
              else context.lineTo(x * width, y * height);
            });
            context.closePath();
            context.fillStyle = `rgba(${boundaryColor}, ${index % 2 ? '0.011' : '0.018'})`;
            context.fill();
            context.strokeStyle = `rgba(${boundaryColor}, ${light ? '0.085' : '0.065'})`;
            context.lineWidth = 0.6;
            context.stroke();
          });

          // Thin cube edges mark the A-site framework; O sites define NbO6.
          corners.forEach((a, index) => corners.slice(index + 1).forEach((b) => {
            const differingAxes = ['x', 'y', 'z'].filter((axis) => a[axis] !== b[axis]).length;
            if (differingAxes === 1) line(a, b, `rgba(${boundaryColor}, ${light ? '0.36' : '0.34'})`, 1.05);
          }));
          facets.map((facet) => ({ facet, depth: facet.reduce((sum, point) => sum + project(point).depth, 0) / 3 }))
            .sort((a, b) => b.depth - a.depth).forEach(({ facet }) => {
              context.beginPath();
              facet.forEach((point, index) => {
                const projected = project(point);
                if (index === 0) context.moveTo(projected.x, projected.y);
                else context.lineTo(projected.x, projected.y);
              });
              context.closePath();
              context.fillStyle = `rgba(${palette.O.rgb}, ${light ? '0.055' : '0.045'})`;
              context.fill();
            });
          oxygen.forEach((a, index) => {
            context.setLineDash(a.vacancy ? [3, 5] : []);
            line(center, a, `rgba(${a.vacancy ? vacancyColor : palette.Nb.rgb}, ${a.vacancy ? '0.23' : '0.45'})`, 1.25);
            context.setLineDash([]);
            oxygen.slice(index + 1).forEach((b) => {
              if (a.x * b.x + a.y * b.y + a.z * b.z === 0) {
                if (a.vacancy || b.vacancy) context.setLineDash([2, 4]);
                line(a, b, `rgba(${palette.O.rgb}, ${a.vacancy || b.vacancy ? '0.16' : '0.30'})`, 0.9);
                context.setLineDash([]);
              }
            });
          });

          // A dashed path with an explicit arrow suggests oxygen-vacancy hopping.
          context.beginPath();
          for (let step = 0; step <= 40; step++) {
            const point = project(migrationPoint(step / 40));
            if (step === 0) context.moveTo(point.x, point.y);
            else context.lineTo(point.x, point.y);
          }
          context.strokeStyle = `rgba(${vacancyColor}, ${light ? '0.68' : '0.58'})`;
          context.lineWidth = 1;
          context.setLineDash([3, 5]);
          context.stroke();
          context.setLineDash([]);
          const arrowTip = project(migrationPoint(0.91));
          const arrowBack = project(migrationPoint(0.84));
          const arrowAngle = Math.atan2(arrowTip.y - arrowBack.y, arrowTip.x - arrowBack.x);
          context.beginPath();
          context.moveTo(arrowTip.x - 6 * Math.cos(arrowAngle - 0.5), arrowTip.y - 6 * Math.sin(arrowAngle - 0.5));
          context.lineTo(arrowTip.x, arrowTip.y);
          context.lineTo(arrowTip.x - 6 * Math.cos(arrowAngle + 0.5), arrowTip.y - 6 * Math.sin(arrowAngle + 0.5));
          context.stroke();

          atoms.map((atom) => ({ atom, point: project(atom) })).sort((a, b) => b.point.depth - a.point.depth).forEach(({ atom, point }) => {
            const color = palette[atom.kind];
            const radius = ({ K: 11.2, Na: 10.0, Nb: 12.8, O: 7.4 }[atom.kind]) * point.perspective * Math.min(width, height) / 460;
            const halo = context.createRadialGradient(point.x, point.y, 0, point.x, point.y, radius * 3.1);
            halo.addColorStop(0, `rgba(${color.rgb}, ${light ? '0.09' : '0.19'})`);
            halo.addColorStop(1, `rgba(${color.rgb}, 0)`);
            context.fillStyle = halo;
            context.beginPath();
            context.arc(point.x, point.y, radius * 3.1, 0, Math.PI * 2);
            context.fill();
            const sphere = context.createRadialGradient(point.x - radius * 0.3, point.y - radius * 0.4, 0, point.x, point.y, radius);
            sphere.addColorStop(0, light ? '#ffffff' : '#f0fdff');
            sphere.addColorStop(0.33, `rgba(${color.rgb}, 0.98)`);
            sphere.addColorStop(1, color.shade);
            context.fillStyle = sphere;
            context.beginPath();
            context.arc(point.x, point.y, radius, 0, Math.PI * 2);
            context.fill();
            context.strokeStyle = `rgba(${color.rgb}, 0.72)`;
            context.lineWidth = 0.8;
            context.stroke();
          });

          const missingSite = project(vacancy);
          const markerRadius = Math.max(7, Math.min(width, height) * 0.021);
          context.beginPath();
          context.arc(missingSite.x, missingSite.y, markerRadius, 0, Math.PI * 2);
          context.strokeStyle = `rgba(${vacancyColor}, 0.95)`;
          context.lineWidth = 1.5;
          context.setLineDash([2, 3]);
          context.stroke();
          context.setLineDash([]);
          context.beginPath();
          context.arc(missingSite.x, missingSite.y, markerRadius * 0.38, 0, Math.PI * 2);
          context.lineWidth = 0.65;
          context.strokeStyle = `rgba(${vacancyColor}, 0.45)`;
          context.stroke();

          // The small moving dot is a schematic hop indicator, never another atom.
          if (motionAllowed()) {
            const carrier = project(migrationPoint(migrationPhase));
            context.fillStyle = `rgba(${vacancyColor}, 0.95)`;
            context.beginPath();
            context.arc(carrier.x, carrier.y, Math.max(1.7, width * 0.004), 0, Math.PI * 2);
            context.fill();
          }

          // A short leader keeps the vacancy annotation separate from atom labels.
          const side = missingSite.x >= width / 2 ? 1 : -1;
          const labelX = Math.max(38, Math.min(width - 44, missingSite.x + side * 41));
          const labelY = Math.max(68, Math.min(height - 66, missingSite.y - 34));
          context.beginPath();
          context.moveTo(missingSite.x + side * markerRadius, missingSite.y - 3);
          context.lineTo(labelX - side * 5, labelY + 5);
          context.strokeStyle = `rgba(${vacancyColor}, 0.65)`;
          context.lineWidth = 0.7;
          context.stroke();
          context.fillStyle = light ? '#9b6215' : '#f8c36b';
          const labelLeft = side > 0 ? labelX : labelX - 25;
          context.textAlign = 'left';
          context.textBaseline = 'alphabetic';
          context.font = 'italic 15px Georgia, serif';
          context.fillText('V', labelLeft, labelY + 4);
          context.font = '9px "Segoe UI", sans-serif';
          context.fillText('O', labelLeft + 9, labelY + 7);
          context.font = '10px "Segoe UI", sans-serif';
          context.fillText('••', labelLeft + 10, labelY - 4);
        };
        const shouldAnimate = () => motionAllowed() && inView && !document.hidden && !drag;
        const tick = (time) => {
          frame = null;
          if (!shouldAnimate()) { previousTime = null; return; }
          const delta = previousTime === null ? 0 : Math.min(time - previousTime, 50);
          previousTime = time;
          yaw += delta * 0.00013;
          migrationPhase = (migrationPhase + delta * 0.00022) % 1;
          draw();
          frame = window.requestAnimationFrame(tick);
        };
        const updateAnimation = () => {
          if (shouldAnimate()) {
            if (frame === null) { previousTime = null; frame = window.requestAnimationFrame(tick); }
          } else {
            if (frame !== null) window.cancelAnimationFrame(frame);
            frame = null;
            previousTime = null;
            draw();
          }
        };
        const resize = () => {
          const bounds = canvas.getBoundingClientRect();
          width = Math.max(1, bounds.width || 460);
          height = Math.max(1, bounds.height || 460);
          const dpr = Math.min(window.devicePixelRatio || 1, 2);
          canvas.width = Math.round(width * dpr);
          canvas.height = Math.round(height * dpr);
          context.setTransform(dpr, 0, 0, dpr, 0, 0);
          draw();
        };
        if ('ResizeObserver' in window) new ResizeObserver(resize).observe(canvas);
        else window.addEventListener('resize', resize, { passive: true });
        resize();
        canvas.dataset.ready = 'true';
        if ('IntersectionObserver' in window) {
          new IntersectionObserver((entries) => {
            inView = entries[0].isIntersecting;
            updateAnimation();
          }, { threshold: 0 }).observe(canvas);
        }
        motionSubscribers.add(updateAnimation);
        document.addEventListener('visibilitychange', updateAnimation);
        new MutationObserver(draw).observe(root, { attributes: true, attributeFilter: ['data-theme'] });
        canvas.addEventListener('pointerdown', (event) => {
          if (!event.isPrimary || (event.pointerType === 'mouse' && event.button !== 0)) return;
          drag = { id: event.pointerId, x: event.clientX, y: event.clientY };
          if (canvas.setPointerCapture) canvas.setPointerCapture(event.pointerId);
          canvas.dataset.dragging = 'true';
          updateAnimation();
        });
        canvas.addEventListener('pointermove', (event) => {
          if (!drag || drag.id !== event.pointerId) return;
          yaw += (event.clientX - drag.x) * 0.009;
          pitch = Math.max(-1.25, Math.min(1.25, pitch + (event.clientY - drag.y) * 0.007));
          drag.x = event.clientX;
          drag.y = event.clientY;
          draw();
        });
        const releaseDrag = (event) => {
          if (!drag || drag.id !== event.pointerId) return;
          drag = null;
          delete canvas.dataset.dragging;
          updateAnimation();
        };
        canvas.addEventListener('pointerup', releaseDrag);
        canvas.addEventListener('pointercancel', releaseDrag);
        canvas.addEventListener('lostpointercapture', releaseDrag);
        canvas.addEventListener('keydown', (event) => {
          if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home'].includes(event.key)) return;
          event.preventDefault();
          if (event.key === 'ArrowLeft') yaw -= 0.12;
          if (event.key === 'ArrowRight') yaw += 0.12;
          if (event.key === 'ArrowUp') pitch = Math.max(-1.25, pitch - 0.12);
          if (event.key === 'ArrowDown') pitch = Math.min(1.25, pitch + 0.12);
          if (event.key === 'Home') { yaw = -0.48; pitch = 0.32; }
          draw();
        });
        updateAnimation();
      }
    }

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
      button.textContent = '#';
      button.addEventListener('click', async () => {
        const url = new URL(location.href);
        url.hash = heading.id;
        try {
          await navigator.clipboard.writeText(url.href);
          button.textContent = '✓';
          button.title = 'Link copied';
          window.setTimeout(() => { button.textContent = '#'; button.title = label; }, 1500);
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

    if ('IntersectionObserver' in window && Element.prototype.animate) {
      const revealObserver = new IntersectionObserver((entries) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return;
          revealObserver.unobserve(entry.target);
          if (!motionAllowed()) return;
          const animation = entry.target.animate(
            [{ opacity: 0.65, transform: 'translateY(14px)' }, { opacity: 1, transform: 'translateY(0)' }],
            { duration: 560, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' }
          );
          revealAnimations.add(animation);
          animation.finished.then(() => revealAnimations.delete(animation), () => revealAnimations.delete(animation));
        });
      }, { threshold: 0.08 });
      document.querySelectorAll('.reveal').forEach((element) => revealObserver.observe(element));
    }
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', ready, { once: true });
  else ready();
})();
