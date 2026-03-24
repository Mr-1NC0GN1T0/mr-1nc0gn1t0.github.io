/* =====================================================
   THIRD ROCK ADVENTURES — app.js
   Connects to Node.js backend API at /api
===================================================== */
(function () {
  'use strict';

  const API = '/api'; // Change to full URL in production e.g. https://api.thirdrockadventures.com

  /* ── Helpers ── */
  const $ = (s, c = document) => c.querySelector(s);
  const $$ = (s, c = document) => [...c.querySelectorAll(s)];
  const on = (el, ev, fn, opts) => el && el.addEventListener(ev, fn, opts);

  /* ─────────────────────────────────────────────
     LOADER
  ───────────────────────────────────────────── */
  function initLoader() {
    const loader = $('#loader');
    if (!loader) return;
    const dismiss = () => {
      loader.classList.add('out');
      setTimeout(() => loader.remove(), 600);
    };
    if (document.readyState === 'complete') setTimeout(dismiss, 1600);
    else on(window, 'load', () => setTimeout(dismiss, 1600));
    setTimeout(dismiss, 5000); // hard cap
  }

  /* ─────────────────────────────────────────────
     SCROLL PROGRESS BAR
  ───────────────────────────────────────────── */
  function initProgress() {
    const bar = document.createElement('div');
    bar.id = 'progress';
    document.body.prepend(bar);
    on(window, 'scroll', () => {
      const p = window.scrollY / (document.documentElement.scrollHeight - window.innerHeight);
      bar.style.width = Math.min(p * 100, 100) + '%';
    }, { passive: true });
  }

  /* ─────────────────────────────────────────────
     NAV — solid on scroll
  ───────────────────────────────────────────── */
  function initNav() {
    const nav = $('#nav');
    if (!nav) return;
    const update = () => nav.classList.toggle('solid', window.scrollY > 50);
    on(window, 'scroll', update, { passive: true });
    update();
  }

  /* ─────────────────────────────────────────────
     MEGAMENU
  ───────────────────────────────────────────── */
  function initMega() {
    const items = $$('.nav-item.has-mega');
    items.forEach(item => {
      const btn = $('.nav-btn', item);
      let timer;
      const open = () => {
        clearTimeout(timer);
        btn.setAttribute('aria-expanded', 'true');
        item.classList.add('open');
      };
      const close = () => {
        timer = setTimeout(() => {
          btn.setAttribute('aria-expanded', 'false');
          item.classList.remove('open');
        }, 120);
      };
      on(item, 'mouseenter', open);
      on(item, 'mouseleave', close);
      on(btn, 'click', e => {
        e.stopPropagation();
        item.classList.contains('open') ? close() : open();
      });
    });
    on(document, 'click', () => {
      items.forEach(i => { i.classList.remove('open'); $('.nav-btn', i)?.setAttribute('aria-expanded', 'false'); });
    });
  }

  /* ─────────────────────────────────────────────
     MOBILE DRAWER
  ───────────────────────────────────────────── */
  function initDrawer() {
    const burger = $('#burger');
    const drawer = $('#drawer');
    if (!burger || !drawer) return;
    let open = false;
    const toggle = () => {
      open = !open;
      burger.setAttribute('aria-expanded', String(open));
      drawer.setAttribute('aria-hidden', String(!open));
      document.body.style.overflow = open ? 'hidden' : '';
    };
    on(burger, 'click', toggle);
    $$('a', drawer).forEach(a => on(a, 'click', () => open && toggle()));
    on(document, 'keydown', e => { if (e.key === 'Escape' && open) toggle(); });
  }

  /* ─────────────────────────────────────────────
     HERO SLIDESHOW
  ───────────────────────────────────────────── */
  function initHero() {
    const slides = $$('.hero-slide');
    const dots   = $$('.hero-dot');
    if (!slides.length) return;
    let cur = 0, timer;
    const goTo = n => {
      slides[cur].classList.remove('active'); dots[cur]?.classList.remove('active');
      cur = ((n % slides.length) + slides.length) % slides.length;
      slides[cur].classList.add('active'); dots[cur]?.classList.add('active');
      dots[cur]?.setAttribute('aria-selected', 'true');
    };
    const start = () => {
      clearInterval(timer);
      if (!window.matchMedia('(prefers-reduced-motion:reduce)').matches)
        timer = setInterval(() => goTo(cur + 1), 5500);
    };
    dots.forEach((d, i) => on(d, 'click', () => { goTo(i); start(); }));
    let tx = 0;
    const hero = $('#hero');
    on(hero, 'touchstart', e => { tx = e.changedTouches[0].screenX; }, { passive: true });
    on(hero, 'touchend', e => {
      const dx = e.changedTouches[0].screenX - tx;
      if (Math.abs(dx) > 40) { goTo(cur + (dx < 0 ? 1 : -1)); start(); }
    }, { passive: true });
    on(document, 'visibilitychange', () => document.hidden ? clearInterval(timer) : start());
    goTo(0); start();
  }

  /* ─────────────────────────────────────────────
     SCROLL REVEAL
  ───────────────────────────────────────────── */
  function initReveal() {
    const reduced = window.matchMedia('(prefers-reduced-motion:reduce)').matches;
    const els = $$('[data-reveal]');
    if (!els.length) return;
    if (reduced) { els.forEach(el => el.classList.add('visible')); return; }
    const obs = new IntersectionObserver(entries => {
      entries.forEach(entry => {
        if (!entry.isIntersecting) return;
        const delay = parseInt(entry.target.dataset.delay || 0);
        setTimeout(() => entry.target.classList.add('visible'), delay);
        obs.unobserve(entry.target);
      });
    }, { threshold: 0.12, rootMargin: '0px 0px -30px 0px' });
    els.forEach(el => obs.observe(el));
  }

  /* ─────────────────────────────────────────────
     TRIPS CAROUSEL — drag + arrows
  ───────────────────────────────────────────── */
  function initTrips() {
    const track = $('#trips-track');
    const prev  = $('#tc-prev');
    const next  = $('#tc-next');
    if (!track) return;

    let down = false, startX, startScroll, dragged = false;
    on(track, 'mousedown', e => { down = true; dragged = false; startX = e.pageX - track.offsetLeft; startScroll = track.scrollLeft; });
    on(track, 'mouseleave', () => { down = false; });
    on(track, 'mouseup',    () => { down = false; });
    on(track, 'mousemove',  e => {
      if (!down) return;
      e.preventDefault();
      const walk = (e.pageX - track.offsetLeft - startX) * 1.35;
      if (Math.abs(walk) > 5) dragged = true;
      track.scrollLeft = startScroll - walk;
    });
    on(track, 'click', e => { if (dragged) e.stopPropagation(); }, true);

    const cardW = () => {
      const c = $('.trip-card', track);
      return c ? c.offsetWidth + parseInt(getComputedStyle(track).gap || 20) : 320;
    };
    on(prev, 'click', () => track.scrollBy({ left: -cardW(), behavior: 'smooth' }));
    on(next, 'click', () => track.scrollBy({ left:  cardW(), behavior: 'smooth' }));

    const updateArrows = () => {
      if (!prev || !next) return;
      const atStart = track.scrollLeft < 4;
      const atEnd   = track.scrollLeft >= track.scrollWidth - track.clientWidth - 4;
      prev.style.opacity = atStart ? '0.3' : '1';
      prev.style.pointerEvents = atStart ? 'none' : 'auto';
      next.style.opacity = atEnd ? '0.3' : '1';
      next.style.pointerEvents = atEnd ? 'none' : 'auto';
    };
    on(track, 'scroll', updateArrows, { passive: true });
    updateArrows();
  }

  /* ─────────────────────────────────────────────
     MARQUEE PAUSE
  ───────────────────────────────────────────── */
  function initMarquee() {
    const m = $('#marquee');
    if (!m) return;
    on(m, 'mouseenter', () => m.style.animationPlayState = 'paused');
    on(m, 'mouseleave', () => m.style.animationPlayState = 'running');
  }

  /* ─────────────────────────────────────────────
     SMOOTH ANCHORS
  ───────────────────────────────────────────── */
  function initAnchors() {
    const navH = parseInt(getComputedStyle(document.documentElement).getPropertyValue('--nav-h')) || 70;
    on(document, 'click', e => {
      const a = e.target.closest('a[href^="#"]');
      if (!a) return;
      const hash = a.getAttribute('href');
      if (hash === '#') return;
      const target = $(hash);
      if (!target) return;
      e.preventDefault();
      window.scrollTo({ top: target.getBoundingClientRect().top + window.scrollY - navH - 8, behavior: 'smooth' });
      history.pushState(null, '', hash);
    });
  }

  /* ─────────────────────────────────────────────
     WHATSAPP FAB
  ───────────────────────────────────────────── */
  function initFab() {
    const fab = $('#wa-fab');
    if (!fab) return;
    let shown = false;
    const show = () => { if (!shown) { shown = true; fab.classList.add('show'); } };
    on(window, 'scroll', () => { if (window.scrollY > 400) show(); }, { passive: true });
    setTimeout(show, 5000);
  }

  /* ─────────────────────────────────────────────
     SEARCH FORM — calls /api/trips
  ───────────────────────────────────────────── */
  function initSearch() {
    const form = $('#search-form');
    if (!form) return;
    on(form, 'submit', async e => {
      e.preventDefault();
      const params = new URLSearchParams(new FormData(form));
      // Remove empty values
      for (const [k, v] of [...params]) { if (!v) params.delete(k); }

      const btn = $('.sf-btn', form);
      btn.textContent = 'Searching…';
      btn.disabled = true;

      try {
        const res = await fetch(`${API}/trips?${params}`);
        const data = await res.json();
        if (data.trips) renderTrips(data.trips);

        // Scroll to trips section
        const sec = $('#trips');
        if (sec) window.scrollTo({ top: sec.getBoundingClientRect().top + window.scrollY - 80, behavior: 'smooth' });
      } catch (err) {
        console.warn('[TRA] Search failed, showing fallback cards', err);
      } finally {
        btn.innerHTML = `<svg width="18" height="18" viewBox="0 0 18 18" fill="none"><circle cx="7.5" cy="7.5" r="5" stroke="currentColor" stroke-width="1.6"/><path d="M11.5 11.5L16 16" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg> Search`;
        btn.disabled = false;
      }
    });
  }

  /* ─────────────────────────────────────────────
     RENDER TRIPS FROM API
  ───────────────────────────────────────────── */
  function renderTrips(trips) {
    const track = $('#trips-track');
    if (!track || !trips.length) return;

    const pillColor = d => {
      const map = { Nepal: '', Bhutan: 'tc-pill--blue', Tibet: 'tc-pill--blue', India: 'tc-pill--amber' };
      return map[d] || '';
    };

    track.innerHTML = trips.map(t => `
      <article class="trip-card" data-id="${t._id}">
        <div class="tc-img">
          <img src="${t.image || 'https://images.unsplash.com/photo-1544735716-392fe2489ffa?w=600&q=80'}" alt="${t.title}" loading="lazy"/>
          ${t.badge ? `<span class="tc-badge${t.badge === 'New' ? ' tc-badge--new' : ''}">${t.badge}</span>` : ''}
        </div>
        <div class="tc-body">
          <div class="tc-meta">
            <span class="tc-pill ${pillColor(t.destination)}">${t.destination}</span>
            <span>${t.duration} days</span>
          </div>
          <h3>${t.title}</h3>
          <div class="tc-rating">★★★★★ <em>${t.rating?.toFixed(1) || '4.9'} · ${t.reviewCount || 0} reviews</em></div>
          <p>${t.summary}</p>
          <div class="tc-foot">
            <div class="tc-price">
              <small>From</small>
              <strong>USD ${t.price?.toLocaleString() || '—'}</strong>
            </div>
            <a href="/trips/${t.slug}" class="btn-sm-green">View Trip</a>
          </div>
        </div>
      </article>
    `).join('');
  }

  /* ─────────────────────────────────────────────
     LOAD TRIPS ON PAGE LOAD FROM API
  ───────────────────────────────────────────── */
  async function loadTrips() {
    try {
      const res = await fetch(`${API}/trips?limit=8`);
      if (!res.ok) return; // Fall back to static HTML
      const data = await res.json();
      if (data.trips?.length) renderTrips(data.trips);
    } catch {
      // API not running — static HTML cards remain visible
    }
  }

  /* ─────────────────────────────────────────────
     ENQUIRY FORM — posts to /api/enquiries
  ───────────────────────────────────────────── */
  function initEnquiryForm() {
    const form = $('#enquiry-form');
    if (!form) return;
    on(form, 'submit', async e => {
      e.preventDefault();
      const data = Object.fromEntries(new FormData(form));
      const btn = $('[type="submit"]', form);
      btn.textContent = 'Sending…'; btn.disabled = true;
      try {
        const res = await fetch(`${API}/enquiries`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(data),
        });
        const json = await res.json();
        if (res.ok) {
          form.innerHTML = `<div class="form-success"><p>✓ Thank you, ${data.name}! We'll reply within 24 hours.</p></div>`;
        } else {
          throw new Error(json.message || 'Something went wrong');
        }
      } catch (err) {
        btn.textContent = 'Try again';
        btn.disabled = false;
        alert(err.message);
      }
    });
  }

  /* ─────────────────────────────────────────────
     IMAGE LAZY FADE
  ───────────────────────────────────────────── */
  function initImages() {
    $$('img').forEach(img => {
      if (img.complete) return;
      img.style.opacity = '0';
      img.style.transition = 'opacity .5s ease';
      on(img, 'load', () => { img.style.opacity = '1'; });
    });
  }

  /* ─────────────────────────────────────────────
     SELECT COLOUR (show placeholder faint)
  ───────────────────────────────────────────── */
  function initSelects() {
    $$('.sf-field select').forEach(sel => {
      const update = () => { sel.style.color = sel.value ? '' : 'var(--ink30, #999)'; };
      on(sel, 'change', update); update();
    });
  }

  /* ─────────────────────────────────────────────
     BOOT
  ───────────────────────────────────────────── */
  function boot() {
    initLoader();
    initProgress();
    initNav();
    initMega();
    initDrawer();
    initHero();
    initReveal();
    initTrips();
    initMarquee();
    initAnchors();
    initFab();
    initSearch();
    initEnquiryForm();
    initImages();
    initSelects();
    loadTrips(); // async — doesn't block anything
  }

  document.readyState === 'loading'
    ? on(document, 'DOMContentLoaded', boot)
    : boot();

})();