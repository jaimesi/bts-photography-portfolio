/* Landing page: photo framing and the Enter animations.
   Whether it shows at all is decided by the small script in <head>, before first paint.
   The photo, framing and animation choice live in landing/landing.json (edited in the manager). */
(() => {
  'use strict';

  const root = document.documentElement;
  const el = document.getElementById('landing');
  const state = window.landingState;
  if (!el || !state) return;
  if (!state.show) { el.remove(); return; }
  state.started = true;

  const media = el.querySelector('.landing-media');
  const img = media.querySelector('img');
  const copy = el.querySelector('.landing-copy');
  const button = el.querySelector('.landing-enter');
  const iris = el.querySelector('.landing-iris');
  const main = document.querySelector('main');
  const header = document.querySelector('.site-header');
  const behind = [...document.body.children].filter((n) => n !== el && n.tagName !== 'SCRIPT');

  const EASE = 'cubic-bezier(0.65, 0, 0.25, 1)';
  const clamp = (v, lo, hi) => Math.min(Math.max(v, lo), hi);

  let config = null;
  let focal = { x: 0, y: 0 }; // the focus point, in screen pixels
  let running = [];
  let leaving = false;
  let done = false;

  behind.forEach((n) => { n.inert = true; });
  el.focus({ preventScroll: true });

  /* ---------- Framing ----------
     The photo always covers the screen. Sideways, the focus point is centered as far as the photo allows;
     vertically it keeps its relative height, so a high focus point doesn't chop off the bottom of the shot. */
  function layout() {
    if (!config || leaving) return;
    const { width, height } = config.photo;
    const W = el.clientWidth, H = el.clientHeight;
    const s = Math.max(W / width, H / height);
    const w = width * s, h = height * s;
    const x = clamp(W / 2 - config.focus.x * w, W - w, 0);
    const y = (H - h) * config.focus.y;
    Object.assign(img.style, { width: `${w}px`, height: `${h}px`, left: `${x}px`, top: `${y}px` });
    focal = { x: x + config.focus.x * w, y: y + config.focus.y * h };
    if (img.srcset) img.sizes = `${Math.ceil(w)}px`;
  }

  function setup(data) {
    if (!data || !data.photo || !data.photo.src) { finish(); return; }
    config = { animation: data.animation, photo: data.photo, focus: data.focus || { x: 0.5, y: 0.5 } };
    layout();
    const loaded = () => img.classList.add('is-loaded');
    img.addEventListener('load', loaded);
    img.sizes = img.style.width;
    img.srcset = (config.photo.srcset || []).map((s) => `${encodeURI(s.src)} ${s.w}w`).join(', ');
    img.src = config.photo.src;
    if (img.complete && img.naturalWidth) loaded();
  }

  /* ---------- Animations ---------- */
  function animate(target, frames, duration, options = {}) {
    const a = target.animate(frames, { duration, easing: EASE, fill: 'both', ...options });
    running.push(a);
    return a;
  }

  // Scales the page around the middle of the screen rather than the middle of the whole (tall) page.
  function settlePage(from, duration) {
    main.style.transformOrigin = `50% ${innerHeight / 2}px`;
    animate(main, [{ transform: `scale(${from})` }, { transform: 'scale(1)' }], duration);
  }

  function slide(x, y) {
    const t = (k) => `translate3d(${x * k}%, ${y * k}%, 0)`;
    animate(media, [{ transform: t(0) }, { transform: t(1) }], 1100);
    // The page follows the photo in at a slower rate, for depth.
    const from = `translate3d(${-x * innerWidth * 0.0025}px, ${-y * innerHeight * 0.0025}px, 0)`;
    animate(main, [{ transform: from }, { transform: 'none' }], 1100);
    return 1100;
  }

  // Six aperture blades around a hexagonal opening of radius r.
  function drawBlades(g, W, H, r, turn) {
    const reach = Math.hypot(W, H) * 2;
    g.clearRect(0, 0, W, H);
    for (let i = 0; i < 6; i++) {
      const a = turn + (i * Math.PI) / 3;
      const b = a + Math.PI / 3;
      const p = [W / 2 + r * Math.cos(a), H / 2 + r * Math.sin(a)];
      const q = [W / 2 + r * Math.cos(b), H / 2 + r * Math.sin(b)];
      g.beginPath();
      g.moveTo(...p);
      g.lineTo(...q);
      g.lineTo(q[0] + reach * Math.cos(a + (2 * Math.PI) / 3), q[1] + reach * Math.sin(a + (2 * Math.PI) / 3));
      g.lineTo(p[0] + reach * Math.cos(a + Math.PI / 3), p[1] + reach * Math.sin(a + Math.PI / 3));
      g.closePath();
      g.fillStyle = ['#181716', '#131211', '#1d1b19'][i % 3];
      g.fill();
      g.strokeStyle = '#393530';
      g.lineWidth = 1.2;
      g.stroke();
    }
  }

  function shutter() {
    const duration = 1300;
    const W = el.clientWidth, H = el.clientHeight;
    const dpr = Math.min(devicePixelRatio || 1, 2);
    iris.width = W * dpr;
    iris.height = H * dpr;
    const g = iris.getContext('2d');
    g.scale(dpr, dpr);
    const open = (Math.hypot(W, H) / 2 / Math.cos(Math.PI / 6)) * 1.03;
    const start = performance.now();
    const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
    const tick = (now) => {
      if (done) return;
      const t = clamp((now - start) / duration, 0, 1);
      if (t >= 0.48) media.style.visibility = 'hidden'; // swap while fully closed
      const gap = t < 0.45 ? 1 - ease(t / 0.45) : t < 0.53 ? 0 : ease((t - 0.53) / 0.47);
      drawBlades(g, W, H, open * gap, t * 1.5);
      if (t < 1) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
    return duration;
  }

  // Each returns how long it runs. The names must match ANIMATIONS in manager/server.js.
  const EFFECTS = {
    'rack-focus'() {
      animate(media, [
        { filter: 'blur(0px)', transform: 'scale(1)', opacity: 1 },
        { filter: 'blur(18px)', transform: 'scale(1.07)', opacity: 1, offset: 0.4 },
        { filter: 'blur(28px)', transform: 'scale(1.1)', opacity: 0, offset: 0.78 },
        { filter: 'blur(28px)', transform: 'scale(1.1)', opacity: 0 },
      ], 1400, { easing: 'ease-in-out' });
      // Blurs the page itself, as Safari doesn't reliably draw backdrop-filter here.
      // While it runs the page is trimmed to about one screen, so there's little to blur and it stays smooth.
      root.classList.add('landing-focusing');
      const pull = [{ filter: 'blur(20px)' }, { filter: 'blur(20px)', offset: 0.45 }, { filter: 'blur(0px)' }];
      for (const target of [main, header]) animate(target, pull, 1400, { easing: 'ease-in-out' });
      return 1400;
    },
    'zoom-in'() {
      media.style.transformOrigin = `${focal.x}px ${focal.y}px`;
      animate(media, [
        { transform: 'scale(1)', opacity: 1 },
        { opacity: 1, offset: 0.5 },
        { transform: 'scale(4)', opacity: 0 },
      ], 1300);
      settlePage(0.9, 1300);
      return 1300;
    },
    'pan-out'() {
      animate(media, [
        { transform: 'scale(1)', opacity: 1 },
        { opacity: 1, offset: 0.55 },
        { transform: 'scale(0.35)', opacity: 0 },
      ], 1300);
      settlePage(1.15, 1300);
      return 1300;
    },
    'slide-left': () => slide(-100, 0),
    'slide-right': () => slide(100, 0),
    'slide-up': () => slide(0, -100),
    shutter,
  };

  /* ---------- Leaving ---------- */
  function enter() {
    if (leaving || done) return;
    leaving = true;
    scrollTo({ top: 0, behavior: 'instant' });
    el.classList.add('is-leaving');
    root.classList.add('landing-leaving');

    let duration = 220;
    if (root.classList.contains('reduce-motion') || !config) {
      animate(el, [{ opacity: 1 }, { opacity: 0 }], duration, { easing: 'ease' });
    } else {
      animate(copy, [{ opacity: 1 }, { opacity: 0 }], 280, { easing: 'ease-out' });
      duration = (EFFECTS[config.animation] || EFFECTS['rack-focus'])();
    }
    // A timer rather than animation events, so a backgrounded tab can never get stuck on the landing page.
    setTimeout(finish, duration + 40);
  }

  function finish() {
    if (done) return;
    done = true;
    root.classList.remove('has-landing', 'landing-leaving', 'landing-focusing');
    el.remove();
    running.forEach((a) => a.cancel());
    running = [];
    main.style.transformOrigin = '';
    behind.forEach((n) => { n.inert = false; });
    removeEventListener('resize', layout);
    document.removeEventListener('keydown', onKey);

    // Hand keyboard and screen-reader focus to the page without drawing an outline around it.
    main.tabIndex = -1;
    main.style.outline = 'none';
    main.focus({ preventScroll: true });
    main.addEventListener('blur', () => { main.removeAttribute('tabindex'); main.style.outline = ''; }, { once: true });
  }

  function onKey(e) {
    if (e.key === 'Enter' && !e.repeat && e.target !== button) { e.preventDefault(); enter(); }
  }

  button.addEventListener('click', enter);
  document.addEventListener('keydown', onKey);
  addEventListener('resize', layout, { passive: true });
  addEventListener('landing-skip', finish);

  const ready = state.data.then(setup).catch(finish);
  // The manager's preview uses this to play the animation.
  if (state.preview) window.landingPreview = { ready, enter };
})();
