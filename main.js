/* Jaime Si — BTS Photography
   Reads photos.json, lays out an editorial gallery, and runs the lightbox. */
(() => {
  'use strict';

  const root = document.documentElement;
  root.classList.add('js');

  const $ = (sel, el = document) => el.querySelector(sel);
  const gallery = $('#gallery');
  const header = $('.site-header');
  const GALLERY_MAX = 1280; // matches --max in styles.css

  /* ---------- Header background on scroll ---------- */
  let ticking = false;
  const onScroll = () => {
    if (ticking) return;
    ticking = true;
    requestAnimationFrame(() => {
      header.classList.toggle('is-scrolled', window.scrollY > 12);
      ticking = false;
    });
  };
  addEventListener('scroll', onScroll, { passive: true });
  onScroll();

  /* ---------- Motion switch ---------- */
  const motionBtn = $('.motion-toggle');
  const osReduce = matchMedia('(prefers-reduced-motion: reduce)');
  const savedMotion = () => { try { return localStorage.getItem('motion'); } catch { return null; } };
  function setMotion(on, remember) {
    root.classList.toggle('reduce-motion', !on);
    if (motionBtn) motionBtn.setAttribute('aria-checked', String(on));
    if (remember) { try { localStorage.setItem('motion', on ? 'on' : 'off'); } catch {} }
  }
  setMotion(!root.classList.contains('reduce-motion'), false);
  if (motionBtn) motionBtn.addEventListener('click', () => setMotion(root.classList.contains('reduce-motion'), true));
  // Until the visitor chooses, follow their device setting.
  osReduce.addEventListener('change', () => { if (savedMotion() === null) setMotion(!osReduce.matches, false); });

  const year = $('#year');
  if (year) year.textContent = new Date().getFullYear();

  /* ---------- Gentle reveal on scroll ---------- */
  const io = 'IntersectionObserver' in window
    ? new IntersectionObserver((entries) => {
        for (const e of entries) {
          if (e.isIntersecting) { e.target.classList.add('is-in'); io.unobserve(e.target); }
        }
      }, { rootMargin: '0px 0px -6% 0px', threshold: 0.04 })
    : null;
  const reveal = (el) => {
    el.classList.add('reveal');
    if (io) io.observe(el); else el.classList.add('is-in');
  };
  document.querySelectorAll('[data-reveal]').forEach(reveal);

  /* ---------- Editorial layout ----------
     Photos keep the order from photos.json and are grouped into blocks:
     "feat" = one large photo with two smaller ones stacked beside it,
     "row"  = 1–5 photos side by side at their natural proportions.
     The cycle sets the rhythm; each row then adds or drops photos based on
     their actual shapes, so every row fills the full width without odd
     heights or heavy cropping. */
  const LAYOUTS = {
    desktop: { cycle: ['feat', 3, 4, 'feat', 3, 2], row: [2.6, 5.2], single: [1.6, 2.6], feat: [2.0, 2.6] },
    tablet:  { cycle: ['feat', 2, 3, 'feat', 2],    row: [2.2, 4.4], single: [1.3, 2.2], feat: [1.6, 2.4] },
    mobile:  { cycle: [1, 2, 2],                    row: [1.2, 2.6], single: [0.75, 1.8], feat: [1.3, 2.0] },
  };
  const MAX_ROW = 5;
  const mqMobile = matchMedia('(max-width: 639px)');
  const mqTablet = matchMedia('(max-width: 1023px)');
  const currentMode = () => (mqMobile.matches ? 'mobile' : mqTablet.matches ? 'tablet' : 'desktop');
  const clamp = (v, lo, hi) => Math.min(Math.max(v, lo), hi);
  const ratioOf = (p) => (p.width > 0 && p.height > 0 ? p.width / p.height : 1.5);

  // Big photo beside two stacked ones; each stacked photo gets a height that
  // matches its own shape, so the column reads as one clean unit.
  function featShape(r0, r1, r2) {
    const rb = clamp(r0, 0.75, 1.8);
    const a = clamp(r1, 0.95, 2.4), b = clamp(r2, 0.95, 2.4);
    const col = 1 / (1 / a + 1 / b); // width/height of the stacked column
    return { ratio: rb + col, big: rb / (rb + col), rows: [1 / a, 1 / b] };
  }

  function plan(list, mode) {
    const cfg = LAYOUTS[mode];
    const r = list.map((p) => clamp(ratioOf(p), 0.5, 2.6));
    const n = r.length;
    const sumOf = (from, to) => { let t = 0; for (let j = from; j < to; j++) t += r[j]; return t; };
    const blocks = [];
    let i = 0, c = 0, flip = false;
    while (i < n) {
      const step = cfg.cycle[c++ % cfg.cycle.length];
      const left = n - i;

      // Feature block only when the two small slots get landscape or square photos
      // (tall photos would be cut off in those short slots).
      if (step === 'feat') {
        const rest = left - 3;
        const restOk = rest === 0 || rest >= 3 || mode === 'mobile' || sumOf(i + 3, n) >= cfg.row[0];
        const natural = left >= 3 ? featShape(r[i], r[i + 1], r[i + 2]).ratio : 0;
        if (left >= 3 && restOk && r[i + 1] >= 0.95 && r[i + 2] >= 0.95 && natural >= cfg.feat[0] * 0.9) {
          blocks.push({ type: 'feat', flipped: flip, start: i, count: 3 });
          flip = !flip; i += 3;
          continue;
        }
      }

      let k = Math.min(step === 'feat' ? 3 : step, left);
      let sum = 0;
      for (let j = 0; j < k; j++) sum += r[i + j];
      const [lo, hi] = cfg.row;
      while (sum < lo && k < MAX_ROW && k < left) sum += r[i + k++]; // too tall: add a photo
      while (sum > hi && k > 1) sum -= r[i + --k];                    // too thin: drop one
      // Near the end: fold a short leftover into this row rather than leaving
      // a lone photo or a too-tall last row.
      const rest = left - k;
      if (mode !== 'mobile' && rest > 0 && k + rest <= MAX_ROW + 1 && (rest === 1 || sumOf(i + k, n) < lo)) k = left;
      blocks.push({ type: 'row', start: i, count: k, last: i + k === n });
      i += k;
    }
    return blocks;
  }

  const srcsetOf = (p) =>
    Array.isArray(p.srcset) && p.srcset.length ? p.srcset.map((s) => `${encodeURI(s.src)} ${s.w}w`).join(', ') : '';

  const sizesFor = (frac) =>
    `(min-width: ${GALLERY_MAX + 140}px) ${Math.ceil(GALLERY_MAX * frac)}px, ${Math.ceil(frac * 100)}vw`;

  const bust = (u) => u + (u.includes('?') ? '&' : '?') + 'r=' + Date.now();

  // Fade in on load; retry on errors so an image never stays stuck.
  function watch(img, p, eager) {
    let tries = 0;
    const done = () => img.classList.add('is-loaded');
    img.addEventListener('load', done);
    img.addEventListener('error', () => {
      tries++;
      if (tries === 1) {
        setTimeout(() => { img.removeAttribute('srcset'); img.src = bust(p.src); }, 700);
      } else if (tries === 2 && p.srcset && p.srcset.length) {
        img.src = bust(p.srcset[0].src);
      } else {
        img.classList.add('is-loaded', 'is-failed');
      }
    });
    if (img.complete && img.naturalWidth) done();
    if (eager) setTimeout(done, 8000); // slow connection: show progressive pixels rather than nothing
  }

  function makeTile(p, index, frac) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'tile';
    btn.dataset.index = index;
    if (p.color) btn.style.setProperty('--c', p.color);

    const img = document.createElement('img');
    img.alt = p.caption || `Behind-the-scenes photo ${index + 1}`;
    img.decoding = 'async';
    const eager = index < 4;
    img.loading = eager ? 'eager' : 'lazy';
    if (index < 2) img.fetchPriority = 'high';
    const set = srcsetOf(p);
    if (set) { img.sizes = sizesFor(frac); img.srcset = set; }
    img.src = p.src;
    watch(img, p, eager);

    btn.append(img);

    // Hover caption (desktop only, via CSS). Hidden from screen readers: the alt text already says it.
    if (p.caption || p.location) {
      const cap = document.createElement('span');
      cap.className = 'tile-cap';
      cap.setAttribute('aria-hidden', 'true');
      if (p.caption) cap.append(Object.assign(document.createElement('span'), { className: 'tc-caption', textContent: p.caption }));
      if (p.location) cap.append(Object.assign(document.createElement('span'), { className: 'tc-loc', textContent: p.location }));
      btn.append(cap);
    }
    return btn;
  }

  let photos = [];
  let mode = null;

  function render() {
    mode = currentMode();
    const cfg = LAYOUTS[mode];
    const frag = document.createDocumentFragment();

    for (const b of plan(photos, mode)) {
      const items = photos.slice(b.start, b.start + b.count);
      const el = document.createElement('div');

      if (b.type === 'feat') {
        const [big, s1, s2] = items;
        const shape = featShape(ratioOf(big), ratioOf(s1), ratioOf(s2));
        const fb = shape.big;
        el.className = 'block block-feat' + (b.flipped ? ' is-flipped' : '');
        el.style.aspectRatio = clamp(shape.ratio, ...cfg.feat).toFixed(4);
        el.style.gridTemplateRows = shape.rows.map((h) => h.toFixed(4) + 'fr').join(' ');
        el.style.gridTemplateColumns = b.flipped
          ? `${(1 - fb).toFixed(4)}fr ${fb.toFixed(4)}fr`
          : `${fb.toFixed(4)}fr ${(1 - fb).toFixed(4)}fr`;
        const bigTile = makeTile(big, b.start, fb);
        bigTile.classList.add('is-big');
        el.append(bigTile, makeTile(s1, b.start + 1, 1 - fb), makeTile(s2, b.start + 2, 1 - fb));
      } else {
        const rs = items.map((p) => clamp(ratioOf(p), 0.5, 2.6));
        const sum = rs.reduce((a, r) => a + r, 0);
        el.className = 'block block-row';
        let [lo, hi] = items.length === 1 ? cfg.single : cfg.row;
        if (b.last) lo = Math.min(lo, Math.max(sum, lo * 0.6)); // a final row of tall photos may stand a bit taller
        el.style.aspectRatio = clamp(sum, lo, hi).toFixed(4);
        items.forEach((p, k) => {
          const t = makeTile(p, b.start + k, rs[k] / sum);
          // Share of the row as a percentage, so the row is always filled edge to edge
          // (flex-grow values that add up to less than 1 would leave a gap).
          t.style.flexGrow = ((rs[k] / sum) * 100).toFixed(3);
          el.append(t);
        });
      }
      frag.append(el);
    }

    gallery.replaceChildren(frag);
    // Rows on the first screen show immediately; later rows ease in as you scroll.
    const firstScreen = window.innerHeight * 1.05;
    gallery.querySelectorAll('.block').forEach((b) => {
      if (b.getBoundingClientRect().top > firstScreen) reveal(b);
    });
  }

  const onModeChange = () => { if (photos.length && currentMode() !== mode) render(); };
  mqMobile.addEventListener('change', onModeChange);
  mqTablet.addEventListener('change', onModeChange);

  function note(text) {
    const p = document.createElement('p');
    p.className = 'gallery-note';
    p.textContent = text;
    gallery.replaceChildren(p);
  }

  async function loadPhotos() {
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const res = await fetch('photos.json');
        if (!res.ok) throw new Error(res.status);
        return await res.json();
      } catch (e) {
        if (attempt === 1) throw e;
        await new Promise((r) => setTimeout(r, 600));
      }
    }
  }

  loadPhotos()
    .then((data) => {
      photos = (Array.isArray(data) ? data : data.photos || []).filter((p) => p && p.src);
      if (photos.length) render(); else note('New work coming soon.');
    })
    .catch(() => {
      note(location.protocol === 'file:'
        ? 'To preview the gallery on your computer, double-click “Open Manager.command” and choose “View site”.'
        : 'The gallery couldn’t load. Please refresh the page.');
    });

  /* ---------- Lightbox ---------- */
  const lb = $('#lightbox');
  const lbFigure = $('.lb-figure', lb);
  const lbFrame = $('.lb-frame', lb);
  const lbLow = $('.lb-low', lb);
  const lbHi = $('.lb-hi', lb);
  const lbCaption = $('.lb-caption', lb);
  const lbLocation = $('.lb-location', lb);
  const lbCount = $('.lb-count', lb);
  const btnClose = $('.lb-close', lb);
  const btnPrev = $('.lb-prev', lb);
  const btnNext = $('.lb-next', lb);

  let current = -1;
  let token = 0;
  let closeTimer = 0;
  let lastFocus = null;
  const pad2 = (n) => String(n).padStart(2, '0');

  function frameWidth(r) {
    const vw = window.innerWidth, vh = window.innerHeight;
    const small = vw < 640;
    const maxW = small ? vw : vw - 176;
    const maxH = vh - (small ? 220 : 170);
    return Math.max(160, Math.min(maxW, maxH * r));
  }

  // Frame matches the photo; the caption row stays readable even for tall portraits.
  function sizeFigure(w) {
    lbFrame.style.width = w + 'px';
    lbFigure.style.width = Math.max(w, Math.min(560, window.innerWidth - 32)) + 'px';
  }

  function preload(i) {
    const n = photos.length;
    if (n < 2) return;
    const p = photos[(i + n) % n];
    const im = new Image();
    im.decoding = 'async';
    const set = srcsetOf(p);
    if (set) { im.sizes = Math.round(frameWidth(ratioOf(p))) + 'px'; im.srcset = set; }
    im.src = p.src;
  }

  const EASE = 'cubic-bezier(0.2, 0.8, 0.2, 1)';
  const reduced = () => root.classList.contains('reduce-motion');
  let closing = false;

  const tileEl = (i) => gallery.querySelector(`.tile[data-index="${i}"]`);
  const onScreen = (el) => {
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return r.bottom > 0 && r.top < window.innerHeight && r.width > 0 ? r : null;
  };
  const stopFrame = () => lbFrame.getAnimations().forEach((a) => a.cancel());

  // Zoom the frame between a thumbnail's spot on the page and its place in the viewer.
  // The thumbnail is cropped, so the frame is scaled to cover it and clipped to its edges.
  function zoom(rect, toTile) {
    stopFrame();
    const f = lbFrame.getBoundingClientRect();
    const s = Math.max(rect.width / f.width, rect.height / f.height);
    const dx = rect.left + rect.width / 2 - (f.left + f.width / 2);
    const dy = rect.top + rect.height / 2 - (f.top + f.height / 2);
    const ix = Math.max(0, (f.width - rect.width / s) / 2);
    const iy = Math.max(0, (f.height - rect.height / s) / 2);
    const atTile = { transform: `translate(${dx}px, ${dy}px) scale(${s})`, clipPath: `inset(${iy}px ${ix}px)` };
    const atViewer = { transform: 'translate(0px, 0px) scale(1)', clipPath: 'inset(0px 0px)' };
    return lbFrame.animate(toTile ? [atViewer, atTile] : [atTile, atViewer],
      { duration: toTile ? 440 : 560, easing: EASE, fill: toTile ? 'forwards' : 'none' });
  }

  function show(i, dissolve) {
    const n = photos.length;
    if (dissolve && reduced()) {
      // Motion off: a quick fade only, no overlapping dissolve.
      lb.querySelectorAll('.lb-ghost').forEach((g) => g.remove());
      stopFrame();
      lbFrame.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 200, easing: 'ease-out' });
    } else if (dissolve) {
      // Cross-dissolve: the outgoing photo fades away on top while the next one fades in.
      lb.querySelectorAll('.lb-ghost').forEach((g) => g.remove());
      const r = lbFrame.getBoundingClientRect();
      const ghost = lbFrame.cloneNode(true);
      ghost.classList.add('lb-ghost');
      Object.assign(ghost.style, { left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px' });
      lb.append(ghost);
      ghost.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 520, easing: 'ease-in-out', fill: 'forwards' })
        .finished.then(() => ghost.remove(), () => ghost.remove());
      stopFrame();
      lbFrame.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 520, easing: 'ease-in-out' });
      $('figcaption', lb).animate([{ opacity: 0 }, { opacity: 1 }], { duration: 420, delay: 120, easing: 'ease-out', fill: 'backwards' });
    }

    current = (i + n) % n;
    const p = photos[current];
    const my = ++token;
    const r = ratioOf(p);
    const w = frameWidth(r);

    sizeFigure(w);
    lbFrame.style.aspectRatio = r;
    lbFrame.style.setProperty('--c', p.color || '');

    // Show the gallery's already-loaded version instantly, then fade in the sharp one.
    const tileImg = gallery.querySelector(`.tile[data-index="${current}"] img`);
    const low = tileImg && tileImg.complete && tileImg.naturalWidth ? tileImg.currentSrc : '';
    if (low) lbLow.src = low; else lbLow.removeAttribute('src');

    lbHi.classList.remove('is-loaded');
    lbHi.onload = () => { if (my === token) lbHi.classList.add('is-loaded'); };
    lbHi.onerror = null; // if the large file fails, the preview stays visible
    lbHi.removeAttribute('srcset');
    lbHi.alt = p.caption || '';
    const set = srcsetOf(p);
    if (set) { lbHi.sizes = Math.round(w) + 'px'; lbHi.srcset = set; }
    lbHi.src = p.src;
    if (lbHi.complete && lbHi.naturalWidth) lbHi.classList.add('is-loaded');

    lbCaption.textContent = p.caption || '';
    lbCaption.hidden = !p.caption;
    lbLocation.textContent = p.location || '';
    lbCount.textContent = `${pad2(current + 1)} / ${pad2(n)}`;

    preload(current + 1);
    preload(current - 1);
  }

  const go = (d) => show(current + d, true);

  function open(i) {
    clearTimeout(closeTimer);
    closing = false;
    stopFrame();
    lb.querySelectorAll('.lb-ghost').forEach((g) => g.remove());
    lastFocus = document.activeElement;
    const single = photos.length < 2;
    btnPrev.hidden = single;
    btnNext.hidden = single;

    const tile = tileEl(i);
    const rect = onScreen(tile);
    lb.hidden = false;
    root.classList.add('lb-open');
    show(i);
    void lb.offsetWidth; // start the backdrop fade from transparent
    lb.classList.add('is-open');

    if (reduced()) {
      // no movement
    } else if (rect) {
      tile.style.visibility = 'hidden';
      const restore = () => { tile.style.visibility = ''; };
      zoom(rect, false).finished.then(restore, restore);
      setTimeout(restore, 900); // safety net if the animation is paused (e.g. tab in background)
    } else {
      lbFrame.animate([{ opacity: 0, transform: 'scale(0.97)' }, { opacity: 1, transform: 'none' }], { duration: 380, easing: EASE });
    }
    btnClose.focus({ preventScroll: true });
  }

  function close() {
    if (lb.hidden || closing) return;
    closing = true;
    lb.querySelectorAll('.lb-ghost').forEach((g) => g.remove());
    lb.classList.remove('is-open');
    root.classList.remove('lb-open');

    const tile = tileEl(current) || null;
    if (tile) tile.scrollIntoView({ block: 'nearest', behavior: 'instant' });
    const rect = onScreen(tile);

    let anim = null;
    if (!reduced()) {
      if (rect) { tile.style.visibility = 'hidden'; anim = zoom(rect, true); }
      else { stopFrame(); anim = lbFrame.animate([{ opacity: 1 }, { opacity: 0, transform: 'scale(0.97)' }], { duration: 260, easing: EASE, fill: 'forwards' }); }
    }
    const finish = () => {
      if (!closing) return; // reopened meanwhile
      lb.hidden = true;
      stopFrame();
      if (tile) tile.style.visibility = '';
      closing = false;
    };
    if (anim) anim.finished.then(finish, finish);
    closeTimer = setTimeout(finish, anim ? 700 : 300); // safety net: never leave the viewer half-closed

    const focusTarget = tile || lastFocus;
    if (focusTarget && focusTarget.focus) focusTarget.focus({ preventScroll: true });
  }

  gallery.addEventListener('click', (e) => {
    const t = e.target.closest('.tile');
    if (t) open(Number(t.dataset.index));
  });

  btnClose.addEventListener('click', close);
  btnPrev.addEventListener('click', () => go(-1));
  btnNext.addEventListener('click', () => go(1));
  lb.addEventListener('click', (e) => {
    if (e.target.closest('.lb-btn, .lb-frame, figcaption')) return;
    close();
  });

  document.addEventListener('keydown', (e) => {
    if (lb.hidden || closing) return;
    if (e.key === 'Escape') { e.preventDefault(); close(); }
    else if (e.key === 'ArrowRight') { e.preventDefault(); go(1); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); go(-1); }
    else if (e.key === 'Tab') {
      const f = [...lb.querySelectorAll('button')].filter((b) => !b.hidden);
      const idx = f.indexOf(document.activeElement);
      e.preventDefault();
      f[(idx + (e.shiftKey ? -1 : 1) + f.length) % f.length].focus();
    }
  });

  let tx = 0, ty = 0;
  lb.addEventListener('touchstart', (e) => {
    if (e.touches.length !== 1) return;
    tx = e.touches[0].clientX; ty = e.touches[0].clientY;
  }, { passive: true });
  lb.addEventListener('touchend', (e) => {
    if (e.changedTouches.length !== 1) return;
    const dx = e.changedTouches[0].clientX - tx;
    const dy = e.changedTouches[0].clientY - ty;
    if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy) * 1.2 && photos.length > 1) go(dx < 0 ? 1 : -1);
    else if (dy > 90 && Math.abs(dy) > Math.abs(dx)) close();
  }, { passive: true });

  addEventListener('resize', () => {
    if (!lb.hidden && current >= 0) sizeFigure(frameWidth(ratioOf(photos[current])));
  }, { passive: true });
})();
