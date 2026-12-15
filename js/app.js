/* =====================================================================
   app.js — renders your content and runs every interaction
   ===================================================================== */
(function () {
  'use strict';

  const C = window.PORTFOLIO_CONFIG || {};
  const A = window.PORTFOLIO_ASSETS || { profile: null, certificates: [], diplomas: [] };
  const { Algo } = window;
  const esc = Algo.escapeHtml;

  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const isTouch = matchMedia('(hover: none)').matches;
  const url = (p) => encodeURI(p).replace(/#/g, '%23');

  const fullName = [C.firstName, C.lastName].filter(Boolean).join(' ') || 'Your Name';

  /* ================= Brand icons (inline SVG, no downloads needed) ================= */
  const svgIcon = (d) => `<svg class="social-icon" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="${d}"/></svg>`;
  const ICONS = {
    github: svgIcon('M12 .5C5.65.5.5 5.65.5 12a11.5 11.5 0 0 0 7.86 10.92c.58.1.79-.25.79-.56v-2c-3.2.7-3.87-1.37-3.87-1.37-.53-1.33-1.28-1.69-1.28-1.69-1.05-.72.08-.7.08-.7 1.16.08 1.77 1.19 1.77 1.19 1.03 1.77 2.7 1.26 3.36.96.1-.75.4-1.26.73-1.55-2.55-.29-5.24-1.28-5.24-5.68 0-1.26.45-2.28 1.19-3.09-.12-.29-.52-1.46.11-3.05 0 0 .97-.31 3.17 1.18a11 11 0 0 1 5.77 0c2.2-1.49 3.17-1.18 3.17-1.18.63 1.59.23 2.76.11 3.05.74.81 1.19 1.83 1.19 3.09 0 4.41-2.69 5.39-5.26 5.67.41.36.78 1.06.78 2.14v3.17c0 .31.21.67.8.56A11.5 11.5 0 0 0 23.5 12C23.5 5.65 18.35.5 12 .5z'),
    linkedin: svgIcon('M20.45 20.45h-3.56v-5.57c0-1.33-.03-3.04-1.85-3.04-1.86 0-2.14 1.45-2.14 2.95v5.66H9.34V9h3.41v1.56h.05c.48-.9 1.64-1.85 3.37-1.85 3.6 0 4.27 2.37 4.27 5.46v6.28zM5.34 7.43a2.06 2.06 0 1 1 0-4.13 2.06 2.06 0 0 1 0 4.13zM7.12 20.45H3.56V9h3.56v11.45zM22.22 0H1.77C.79 0 0 .77 0 1.73v20.54C0 23.23.79 24 1.77 24h20.45c.98 0 1.78-.77 1.78-1.73V1.73C24 .77 23.2 0 22.22 0z'),
    discord: svgIcon('M20.32 4.37A19.8 19.8 0 0 0 15.4 2.85a.07.07 0 0 0-.08.04c-.21.38-.45.87-.61 1.25a18.3 18.3 0 0 0-5.49 0 12.6 12.6 0 0 0-.62-1.25.08.08 0 0 0-.08-.04 19.7 19.7 0 0 0-4.92 1.52.07.07 0 0 0-.03.03C.53 9.05-.32 13.58.1 18.06c0 .02.01.04.03.06a19.9 19.9 0 0 0 5.99 3.03.08.08 0 0 0 .08-.03c.46-.63.87-1.3 1.23-1.99a.08.08 0 0 0-.04-.11 13.1 13.1 0 0 1-1.87-.89.08.08 0 0 1-.01-.13l.37-.29a.07.07 0 0 1 .08-.01c3.93 1.79 8.18 1.79 12.06 0a.07.07 0 0 1 .08.01l.37.29a.08.08 0 0 1-.01.13c-.6.35-1.22.65-1.87.89a.08.08 0 0 0-.04.11c.36.7.77 1.36 1.23 1.99a.08.08 0 0 0 .08.03 19.8 19.8 0 0 0 6-3.03.08.08 0 0 0 .03-.05c.5-5.18-.84-9.67-3.55-13.66a.06.06 0 0 0-.03-.03zM8.02 15.33c-1.18 0-2.16-1.08-2.16-2.42 0-1.33.96-2.42 2.16-2.42 1.21 0 2.18 1.1 2.16 2.42 0 1.34-.96 2.42-2.16 2.42zm7.97 0c-1.18 0-2.16-1.08-2.16-2.42 0-1.33.96-2.42 2.16-2.42 1.21 0 2.18 1.1 2.16 2.42 0 1.34-.95 2.42-2.16 2.42z'),
    phone: svgIcon('M6.62 10.79a15.05 15.05 0 0 0 6.59 6.59l2.2-2.2a1 1 0 0 1 1.02-.24c1.12.37 2.33.57 3.57.57a1 1 0 0 1 1 1V20a1 1 0 0 1-1 1A17 17 0 0 1 3 4a1 1 0 0 1 1-1h3.5a1 1 0 0 1 1 1c0 1.25.2 2.45.57 3.57a1 1 0 0 1-.25 1.02l-2.2 2.2z')
  };

  const TL_ICONS = {
    education: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 3 1 9l11 6 9-4.91V17h2V9L12 3zm-6.82 9.53v3.99L12 20l6.82-3.48v-3.99L12 16.2l-6.82-3.67z"/></svg>',
    work: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M10 2h4a2 2 0 0 1 2 2v2h4a2 2 0 0 1 2 2v3H2V8a2 2 0 0 1 2-2h4V4a2 2 0 0 1 2-2zm0 4h4V4h-4v2zM2 13h8v2h4v-2h8v6a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2v-6z"/></svg>'
  };

  /* Skill tile icons: line drawings picked by words in the skill's name. The first match wins
     (order matters: "AI-Assisted Full-Stack" is layers, not AI sparkles); anything else gets the bolt. */
  const skIco = (body) => `<svg viewBox="0 0 24 24" aria-hidden="true">${body}</svg>`;
  const DOTS = (d) => `<path d="${d}" stroke-width="2.8"/>`;     // round dots (keyboard keys, server lights)
  const SKILL_ICONS = [
    [/fullstack|full.?stack/, skIco('<path d="M12 2 2 7l10 5 10-5z"/><path d="m2 12 10 5 10-5"/><path d="m2 17 10 5 10-5"/>')],      // layers
    [/prompt/, skIco('<rect x="3" y="4" width="18" height="16" rx="2.5"/><path d="m7.5 9.5 3 2.5-3 2.5M13 15h3.5"/>')],           // terminal
    [/automat|\bai\b.*integrat|integrat.*\bai\b/, skIco('<rect x="7" y="7" width="10" height="10" rx="2"/>' +
      '<path d="M10 10h4v4h-4zM9.5 3v4M14.5 3v4M9.5 17v4M14.5 17v4M3 9.5h4M3 14.5h4M17 9.5h4M17 14.5h4"/>')],                       // chip
    [/back.?end|\bapi\b|server|database|\bsql\b/, skIco('<rect x="3" y="3.5" width="18" height="7" rx="2"/>' +
      '<rect x="3" y="13.5" width="18" height="7" rx="2"/>' + DOTS('M7 7h.01M7 17h.01'))],                                        // server
    [/\bai\b/, skIco('<path d="M10 5l1.8 6.2L18 13l-6.2 1.8L10 21l-1.8-6.2L2 13l6.2-1.8z"/><path d="M19 2.5v5M16.5 5h5"/>')],     // sparkles
    [/web|html|css|javascript|front.?end|program|coding|python|java\b|php/, skIco('<path d="m8 7-5 5 5 5M16 7l5 5-5 5M14 4l-4 16"/>')], // </>
    [/troubleshoot|repair|support|\bfix/, skIco('<path transform="rotate(45 12 12)" ' +
      'd="M10.4 21V11.74A5 5 0 0 1 10.4 2.26V6h3.2V2.26a5 5 0 0 1 0 9.48V21a1.6 1.6 0 0 1-3.2 0z"/>')],                          // wrench
    [/edit|video|photo/, skIco('<path d="M4 6h9M17 6h3M4 12h3M11 12h9M4 18h11M19 18h1"/>' +
      '<circle cx="15" cy="6" r="2"/><circle cx="9" cy="12" r="2"/><circle cx="17" cy="18" r="2"/>')],                            // sliders
    [/canva|design|graphic/, skIco('<circle cx="7" cy="7.5" r="4"/><path d="M17 3.5l4.5 8h-9z"/>' +
      '<rect x="8.25" y="13.5" width="7.5" height="7.5" rx="1.5"/>')],                                                            // shapes
    [/data.?entry|typing|encod/, skIco('<rect x="2" y="6" width="20" height="12" rx="2"/><path d="M9.5 14h5"/>' +
      DOTS('M6 10h.01M10 10h.01M14 10h.01M18 10h.01M6 14h.01M18 14h.01'))],                                                       // keyboard
    [/admin|clerical/, skIco('<rect x="9" y="2" width="6" height="4" rx="1"/>' +
      '<path d="M9 4H7a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2h-2"/><path d="m9 13.5 2 2 4-4"/>')],         // clipboard ✓
    [/office|\bword\b|excel|powerpoint|sheet|\bdocs?\b/, skIco('<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/>' +
      '<path d="M14 3v5h5M9 13h6M9 17h6"/>')]                                                                                     // document
  ];
  const SKILL_ICON_OTHER = skIco('<path d="M13 2 4 14h7l-1 8 9-12h-7z"/>');                                                      // bolt
  const skillIcon = (name) => {
    const n = String(name || '').toLowerCase();
    const hit = SKILL_ICONS.find(([re]) => re.test(n));
    return hit ? hit[1] : SKILL_ICON_OTHER;
  };
  const isCoreSkill = (s) => (Number(s.level) || 0) >= 85;      // core: the tile glows and gets a ★

  /* ================= Content rendering ================= */

  function initialsAvatar(name) {
    const ini = name.split(/\s+/).filter(Boolean).map((w) => w[0]).slice(0, 2).join('').toUpperCase();
    const svg = `<svg xmlns='http://www.w3.org/2000/svg' width='600' height='600' viewBox='0 0 600 600'>
      <defs><linearGradient id='g' x1='0' y1='0' x2='1' y2='1'>
      <stop offset='0' stop-color='#5ef2ff'/><stop offset='.5' stop-color='#8b5cf6'/><stop offset='1' stop-color='#ff5ea8'/>
      </linearGradient></defs>
      <rect width='600' height='600' fill='#0d1024'/>
      <circle cx='300' cy='300' r='220' fill='none' stroke='url(#g)' stroke-width='4' stroke-dasharray='8 12'/>
      <text x='50%' y='50%' text-anchor='middle' dominant-baseline='central' font-family='Space Grotesk, Arial, sans-serif'
        font-size='190' font-weight='700' fill='url(#g)'>${ini}</text></svg>`;
    return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  }

  function renderContent() {
    // ★ BROWSER TAB TITLE — change the text here to rename the tab
    document.title = 'Agripa | Portfolio';
    $('#hero-first').textContent = C.firstName || 'Your';
    $('#hero-last').textContent = C.lastName || 'Name';
    $('#hero-tagline').textContent = C.tagline || '';
    $('#hero-status').textContent = C.status || 'Available for opportunities';
    $('#footer-name').textContent = fullName;
    $('#year').textContent = new Date().getFullYear();

    // Profile picture (falls back to a generated initials avatar)
    const img = $('#profile-img');
    const fallback = initialsAvatar(fullName);
    img.onerror = () => { img.onerror = null; img.src = fallback; };
    img.src = A.profile ? url(A.profile) : fallback;
    img.alt = `${fullName} — profile picture`;
    $('#profile-location').textContent = C.location || '';

    $('#about-paragraphs').innerHTML = (C.about || []).map((p) => `<p>${esc(p)}</p>`).join('');

    const stats = (C.stats || []).filter((s) => s && s.label);
    if (!stats.length) $('#stats').remove();          // no counters: no empty gap either
    else $('#stats').innerHTML = stats.map((s, i) => `
      <div class="stat glass reveal" style="--d:${0.1 + i * 0.1}s">
        <span class="stat-num gradient-text" data-count="${Number(s.value) || 0}" data-suffix="${esc(s.suffix || '')}">0</span>
        <span class="stat-label">${esc(s.label)}</span>
      </div>`).join('');

    $('#info-list').innerHTML = Object.entries(C.info || {})
      .filter(([, v]) => v)
      .map(([k, v]) => `<li><span class="mono">${esc(k)}</span><span>${esc(v)}</span></li>`).join('');

    // Skills grouped by category (first-seen order) as icon tiles. The level never shows as a
    // number: core skills (85+) glow and get a ★, explained by the small legend under the boxes.
    const groups = new Map();
    (C.skills || []).filter((s) => s && s.name).forEach((s) => {
      const g = s.group || 'Other';
      if (!groups.has(g)) groups.set(g, []);
      groups.get(g).push(s);
    });
    const glist = Array.from(groups.entries());
    const anyCore = glist.some(([, list]) => list.some(isCoreSkill));
    $('#skill-groups').innerHTML = glist.map(([g, list], gi) => `
      <div class="skill-group glass reveal${glist.length % 2 && gi === glist.length - 1 ? ' wide' : ''}" style="--d:${(gi * 0.1).toFixed(1)}s">
        <h3>${esc(g)}</h3>
        <div class="skill-list">${list.map((s, k) => `
          <div class="skill-row${isCoreSkill(s) ? ' is-core' : ''}" style="--i:${k}">
            <span class="skill-ico">${skillIcon(s.name)}</span>
            <span class="skill-name">${esc(s.name)}</span>${isCoreSkill(s) ? `
            <span class="skill-star" aria-hidden="true" title="Core skill">★</span><span class="vh"> (core skill)</span>` : ''}
          </div>`).join('')}
        </div>
      </div>`).join('') + (anyCore
      ? `<p class="skill-legend mono reveal" style="--d:.3s"><span class="skill-star" aria-hidden="true">★</span> core skills</p>` : '');

    // A project with no title and no description is a slot for later: just its number
    $('#projects-grid').innerHTML = (C.projects || []).map((p, i) => `
      <article class="project-card glass tilt reveal${p.title || p.description ? '' : ' is-empty'}" style="--d:${(i % 3) * 0.1}s" data-cursor="hover">
        <div class="glare"></div>
        ${p.image ? `<div class="project-img"><img src="${url(p.image)}" alt="${esc(p.title)}" loading="lazy"></div>`
                  : `<div class="project-num mono">${String(i + 1).padStart(2, '0')}</div>`}
        ${p.title ? `<h3>${esc(p.title)}</h3>` : ''}
        ${p.description ? `<p>${esc(p.description)}</p>` : ''}
        ${(p.tags || []).length ? `<div class="tags">${p.tags.map((t) => `<span>${esc(t)}</span>`).join('')}</div>` : ''}
        ${p.link ? `<a class="project-link" href="${esc(p.link)}" ${p.link.startsWith('#') ? '' : 'target="_blank" rel="noopener"'}>View project <span>↗</span></a>` : ''}
      </article>`).join('');

    $('#timeline').insertAdjacentHTML('beforeend', (C.timeline || []).map((t, i) => `
      <div class="tl-item ${i % 2 ? 'right' : 'left'} reveal">
        <div class="tl-dot ${t.type === 'work' ? 'work' : ''}"></div>
        <div class="tl-card glass tilt">
          <div class="glare"></div>
          <div class="tl-icon ${t.type === 'work' ? 'work' : ''}">${t.type === 'work' ? TL_ICONS.work : TL_ICONS.education}</div>
          <span class="tl-year mono">${esc(t.year)}</span>
          <h3>${esc(t.title)}</h3>
          <p class="tl-place">${esc(t.place)}</p>
          <span class="tl-divider"></span>
          <p class="tl-desc">${esc(t.description)}</p>
        </div>
      </div>`).join(''));

    const contact = C.contact || {};
    $('#contact-lead').textContent = contact.lead || '';
    $('#contact-email-text').textContent = contact.email || '';
    const phone = String(contact.phone || '').trim();
    const phoneEl = $('#contact-phone');
    if (phone) {
      phoneEl.href = 'tel:' + phone.replace(/[^\d+]/g, '');
      $('#contact-phone-text').textContent = phone.replace(/^(\d{4})(\d{3})(\d{4})$/, '$1 $2 $3');
    } else phoneEl.remove();
    $('#socials').innerHTML = (contact.socials || []).filter((s) => s.url || s.copy).map((s) => {
      const key = (s.icon || s.label || '').toLowerCase();
      if (!s.url) {
        // copy-to-clipboard button (e.g. Discord username)
        return `
      <button type="button" class="social social-${esc(key)} magnetic" data-cursor="hover" data-copy="${esc(s.copy)}" title="Click to copy">
        ${ICONS[key] || ''}<span>${esc(s.label)}</span><span class="arrow copy-hint">copy</span></button>`;
      }
      return `
      <a href="${esc(s.url)}" target="_blank" rel="noopener" class="social social-${esc(key)} magnetic" data-cursor="hover" aria-label="${esc(s.label)}">
        ${ICONS[key] || ''}<span>${esc(s.label)}</span><span class="arrow">↗</span></a>`;
    }).join('');
  }

  /* ================= Loader ================= */
  function runLoader(done) {
    const loader = $('#loader');
    const num = $('#loader-num');
    if (/noloader/.test(location.search)) { loader.remove(); done(); return; }
    const start = performance.now();
    let loadedAt = document.readyState === 'complete' ? start : 0;
    window.addEventListener('load', () => { loadedAt = performance.now(); });
    const MIN = 1100; // minimum show time (ms) so the intro is visible
    (function tick() {
      // Time-based (not frame-based): creeps toward 90% while loading, then eases to 100%
      const now = performance.now();
      const creep = 90 * Algo.easeOutExpo((now - start) / 2500);
      const finish = loadedAt ? Algo.easeInOutCubic(Algo.progress(now, Math.max(loadedAt, start + MIN - 500), Math.max(loadedAt, start + MIN - 500) + 500)) : 0;
      const shown = creep + (100 - creep) * finish;
      num.textContent = Math.round(shown);
      if (finish >= 1) {
        num.textContent = '100';
        loader.classList.add('done');
        setTimeout(() => loader.remove(), 900);
        done();
      } else requestAnimationFrame(tick);
    })();
  }

  /* ================= Reveal on scroll + scramble + counters ================= */
  function initObservers() {
    const io = new IntersectionObserver((entries) => {
      entries.forEach((e) => {
        if (!e.isIntersecting) return;
        const el = e.target;
        el.classList.add('in');
        if (el.matches('[data-scramble]')) {
          const text = el.dataset.text || el.textContent;
          el.dataset.text = text;
          el.setAttribute('aria-label', text);
          if (!reduceMotion) {
            el.dataset.decoding = '';                    // (Ezeekiel leaves it alone until it's readable)
            new Algo.TextScramble(el).setText(text).then(() => { delete el.dataset.decoding; });
          }
        }
        $$('[data-count]', el).concat(el.matches('[data-count]') ? [el] : []).forEach(countUp);
        io.unobserve(el);
      });
    }, { threshold: 0.15, rootMargin: '0px 0px -8% 0px' });

    $$('.reveal, [data-scramble], .stat-num').forEach((el) => io.observe(el));
  }

  function countUp(el) {
    if (el.dataset.done) return;
    el.dataset.done = '1';
    const to = Number(el.dataset.count) || 0;
    const suffix = el.dataset.suffix || '';
    const dur = 1800;
    const t0 = performance.now();
    (function step(now) {
      const p = Math.min((now - t0) / dur, 1);
      el.textContent = Math.round(to * Algo.easeOutExpo(p)) + suffix;
      if (p < 1) requestAnimationFrame(step);
    })(t0);
  }

  /* ================= Navigation ================= */
  // Smooth scroll to an element (instant when the visitor prefers reduced motion)
  function scrollToEl(el, block = 'start') {
    if (!el) return;
    const smooth = getComputedStyle(document.documentElement).scrollBehavior === 'smooth';
    el.scrollIntoView({ behavior: smooth ? 'smooth' : 'auto', block });
  }

  function initNav() {
    const links = $$('[data-nav]');
    const nav = $('.nav');
    const toggle = $('#nav-toggle');
    const menu = $('#nav-links');

    toggle.addEventListener('click', () => {
      const open = menu.classList.toggle('open');
      toggle.classList.toggle('open', open);
      toggle.setAttribute('aria-expanded', open);
      document.documentElement.classList.toggle('menu-open', open);
    });
    // Any link in the menu (the sections, the résumé) closes it on phones
    menu.addEventListener('click', (e) => {
      if (!e.target.closest('a')) return;
      menu.classList.remove('open'); toggle.classList.remove('open');
      toggle.setAttribute('aria-expanded', 'false');
      document.documentElement.classList.remove('menu-open');
    });

    // In-page links scroll smoothly without adding "#home", "#about"... to the address bar
    const cleanUrl = () => history.replaceState(null, '', location.pathname + location.search);
    if (location.hash) setTimeout(cleanUrl, 0);
    document.addEventListener('click', (e) => {
      const a = e.target.closest('a[href^="#"]');
      if (!a || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey) return;
      const id = a.getAttribute('href').slice(1);
      const target = id ? document.getElementById(id) : null;
      if (!target) return;
      e.preventDefault();
      scrollToEl(target);
      if (location.hash) cleanUrl();
    });

    // Active section = the one crossing the middle of the viewport
    const io = new IntersectionObserver((entries) => {
      entries.forEach((e) => {
        if (e.isIntersecting) links.forEach((a) => a.classList.toggle('active', a.dataset.nav === e.target.id));
      });
    }, { rootMargin: '-45% 0px -50% 0px' });
    $$('main section').forEach((s) => io.observe(s));

    const bar = $('.scroll-progress');
    const fill = $('#timeline-fill');
    const timeline = $('#timeline');
    const onScroll = () => {
      // measure everything first, then change styles (measuring after a change forces an extra layout)
      const max = document.documentElement.scrollHeight - innerHeight;
      const r = timeline.getBoundingClientRect();
      bar.style.transform = `scaleX(${max > 0 ? scrollY / max : 0})`;
      nav.classList.toggle('scrolled', scrollY > 40);
      // Timeline line fills as you scroll through it
      fill.style.transform = `scaleY(${Algo.progress(innerHeight * 0.6 - r.top, 0, r.height)})`;
    };
    addEventListener('scroll', onScroll, { passive: true });
    onScroll();
  }

  /* ================= Cursor (lerped ring) ================= */
  const cursor = { x: innerWidth / 2, y: innerHeight / 2, rx: innerWidth / 2, ry: innerHeight / 2 };
  function initCursor() {
    if (isTouch) { document.documentElement.classList.add('touch'); return; }
    const dot = $('.cursor-dot'), ring = $('.cursor-ring');
    addEventListener('pointermove', (e) => {
      cursor.x = e.clientX; cursor.y = e.clientY;
      dot.style.transform = `translate(${cursor.x}px, ${cursor.y}px)`;
    }, { passive: true });
    document.addEventListener('pointerover', (e) => {
      const t = e.target.closest('a, button, [data-cursor]');
      ring.classList.toggle('hover', !!t && (t.dataset.cursor !== 'drag'));
      ring.classList.toggle('drag', !!t && t.dataset.cursor === 'drag');
    });
    document.addEventListener('pointerdown', () => ring.classList.add('down'));
    document.addEventListener('pointerup', () => ring.classList.remove('down'));
    cursor.update = (dt) => {
      if (Math.abs(cursor.rx - cursor.x) < 0.1 && Math.abs(cursor.ry - cursor.y) < 0.1) return;   // at rest
      cursor.rx = Algo.damp(cursor.rx, cursor.x, 14, dt);
      cursor.ry = Algo.damp(cursor.ry, cursor.y, 14, dt);
      ring.style.transform = `translate(${cursor.rx}px, ${cursor.ry}px)`;
    };
  }

  /* ================= 3D tilt + glare & magnetic buttons ================= */
  function initTilt() {
    if (isTouch || reduceMotion) return;
    // The card under the pointer and its untilted box, measured once when the pointer
    // arrives (and again after a scroll), not on every mouse move.
    let current = null, box = null;
    addEventListener('scroll', () => { box = null; }, { passive: true });
    document.addEventListener('pointermove', (e) => {
      const el = e.target.closest('.tilt');
      if (current && current !== el) resetTilt(current);
      current = el;
      if (!el) return;
      if (!box || box.el !== el) box = { el, r: el.getBoundingClientRect() };
      const r = box.r;
      const px = Algo.clamp((e.clientX - r.left) / r.width, 0, 1), py = Algo.clamp((e.clientY - r.top) / r.height, 0, 1);
      const max = el.classList.contains('profile-card') ? 16 : 9;
      el.classList.add('tilting');
      el.style.setProperty('--rx', ((0.5 - py) * max).toFixed(2) + 'deg');
      el.style.setProperty('--ry', ((px - 0.5) * max).toFixed(2) + 'deg');
      el.style.setProperty('--gx', (px * 100).toFixed(1) + '%');
      el.style.setProperty('--gy', (py * 100).toFixed(1) + '%');
    }, { passive: true });
    function resetTilt(t) {
      t.classList.remove('tilting');
      t.style.setProperty('--rx', '0deg');
      t.style.setProperty('--ry', '0deg');
    }
  }

  function initMagnetic() {
    if (isTouch || reduceMotion) return;
    const els = document.getElementsByClassName('magnetic');   // live list: no search on every move
    const pulled = new Set();
    document.addEventListener('pointermove', (e) => {
      // measure all buttons first, then move them: mixing the two forces a layout per button
      const boxes = Array.from(els, (el) => el.getBoundingClientRect());
      Array.prototype.forEach.call(els, (el, i) => {
        const r = boxes[i];
        const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
        const dx = e.clientX - cx, dy = e.clientY - cy;
        const dist = Math.hypot(dx, dy);
        const radius = Math.max(r.width, r.height) * 0.9;
        // Pull strength falls off linearly with distance
        const k = dist < radius ? (1 - dist / radius) * 0.35 : 0;
        if (k > 0) { el.style.transform = `translate(${dx * k}px, ${dy * k}px)`; pulled.add(el); }
        else if (pulled.delete(el)) el.style.transform = '';   // only touch buttons that were pulled
      });
    }, { passive: true });
  }

  /* ================= Skills globe (Fibonacci sphere) ================= */
  function SkillSphere(container, names) {
    const pts = Algo.fibonacciSphere(names.length);
    const items = names.map((n) => {
      const s = document.createElement('span');
      s.className = 'sphere-item';
      // long names wrap onto two lines, but never inside a hyphenated word ("Full-Stack")
      s.innerHTML = esc(n).replace(/\S*-\S*/g, '<span class="nw">$&</span>');
      container.appendChild(s);
      return s;
    });
    let ay = 0, ax = -0.3, vy = 0.25, vx = 0.08; // radians & radians/second
    let dragging = false, lx = 0, ly = 0, lastMove = 0, visible = false, hover = false;
    let focus = null; // { ay, ax, until, el } while a skill is being turned to the front
    const TAU = Math.PI * 2;
    const endFocus = () => { if (focus) { focus.el.classList.remove('is-focus'); focus = null; } };

    new IntersectionObserver(([e]) => { visible = e.isIntersecting; }).observe(container);
    container.addEventListener('pointerenter', () => { hover = true; });
    container.addEventListener('pointerleave', () => { hover = false; });
    container.addEventListener('pointerdown', (e) => {
      endFocus();
      dragging = true; lx = e.clientX; ly = e.clientY; lastMove = performance.now();
      container.setPointerCapture(e.pointerId);
    });
    container.addEventListener('pointermove', (e) => {
      if (!dragging) return;
      const now = performance.now();
      const dts = Math.max((now - lastMove) / 1000, 0.008);
      const dx = e.clientX - lx, dy = e.clientY - ly;
      vy = (dx * 0.008) / dts;
      vx = (-dy * 0.008) / dts;
      ay += dx * 0.008; ax -= dy * 0.008;
      lx = e.clientX; ly = e.clientY; lastMove = now;
    });
    const end = () => { dragging = false; };
    container.addEventListener('pointerup', end);
    container.addEventListener('pointercancel', end);

    /**
     * Turn the globe until skill `name` faces the viewer. Inverse of rotateYX:
     * yaw = atan2(-x, z) zeroes x, then pitch = atan2(y, √(x²+z²)) zeroes y,
     * leaving the point at the front (0, 0, 1). Picks the shortest way around.
     */
    this.focus = (name) => {
      const i = names.findIndex((n) => String(n).toLowerCase() === String(name).toLowerCase());
      if (i < 0) return false;
      const p = pts[i];
      let ty = Math.atan2(-p.x, p.z);
      let tx = Math.atan2(p.y, Math.hypot(p.x, p.z));
      ty += Math.round((ay - ty) / TAU) * TAU;
      tx += Math.round((ax - tx) / TAU) * TAU;
      endFocus();
      focus = { ay: ty, ax: tx, until: performance.now() + 4500, el: items[i] };
      items[i].classList.add('is-focus');
      return true;
    };
    // Angular impulse ("spin the globe")
    this.kick = (v = 7) => { endFocus(); vy += v; };

    this.update = (dt) => {
      if (!visible) return;
      if (focus && !dragging) {
        if (performance.now() < focus.until) {
          ay = Algo.damp(ay, focus.ay, 4, dt);
          ax = Algo.damp(ax, focus.ax, 4, dt);
          vy = 0; vx = 0;
        } else endFocus();   // then eases back into the idle spin
      } else if (!dragging) {
        // inertia decays toward a gentle idle spin
        const idle = hover ? 0.05 : 0.25;
        vy = Algo.damp(vy, idle, 1.5, dt);
        vx = Algo.damp(vx, hover ? 0 : 0.06, 1.5, dt);
        ay += vy * dt; ax += vx * dt;
      }
      if (!R) {                                  // measured once (again after a resize), not every frame
        R = container.clientWidth * 0.4;
        const box = container.getBoundingClientRect(), cx = box.left + box.width / 2;
        room = Math.min(cx, document.documentElement.clientWidth - cx) - 6;   // globe centre → nearest screen edge
        items.forEach((el, i) => { half[i] = el.offsetWidth / 2; });
      }
      for (let i = 0; i < items.length; i++) {
        const p = Algo.rotateYX(pts[i], ay, ax);
        const depth = (p.z + 1) / 2; // 0 back → 1 front
        const scale = 0.6 + depth * 0.65;
        const el = items[i], last = shown[i];
        // a long name passing the side of a narrow screen is nudged in, so it's never cut off
        const fit = Math.max(0, room - half[i] * scale);
        const x = Math.max(-fit, Math.min(fit, p.x * R));
        // Only transform + opacity change each frame (the graphics card handles those cheaply);
        // stacking order changes in 10 steps, and nothing is written when it didn't change.
        const tf = `translate(-50%, -50%) translate3d(${x.toFixed(1)}px, ${(p.y * R).toFixed(1)}px, 0) scale(${scale.toFixed(3)})`;
        const op = (0.12 + depth * 0.88).toFixed(2);
        const z = Math.round(depth * 10);
        if (tf !== last.tf) el.style.transform = last.tf = tf;
        if (op !== last.op) el.style.opacity = last.op = op;
        if (z !== last.z) el.style.zIndex = last.z = z;
      }
    };
    let R = 0, room = Infinity;
    const half = items.map(() => 0);           // half of each label's width
    const shown = items.map(() => ({ tf: '', op: '', z: -1 }));
    addEventListener('resize', () => { R = 0; });
    if (document.fonts) document.fonts.ready.then(() => { R = 0; });   // label widths change once the font arrives
  }

  /* ================= Credentials carousel ================= */
  function buildCredentials() {
    const details = C.credentialDetails || {};
    const map = (list, category) => (list || []).map((f) => {
      const d = details[f.name] || {};
      return {
        file: f.file, name: f.name, type: f.type || (/\.pdf$/i.test(f.file) ? 'pdf' : 'image'),
        title: d.title || f.title || Algo.titleFromFilename(f.name || f.file),
        issuer: d.issuer || '', date: d.date || '', category
      };
    });
    return {
      certificates: map(A.certificates, 'Certificate'),
      diplomas: map(A.diplomas, 'Diploma')
    };
  }

  function Carousel(root, track) {
    let items = [], els = [];
    let pos = 0, target = 0, laidOut = NaN;   // laidOut = position last drawn (skip redraws when idle)
    let drag = null;
    const self = this;
    const spacing = () => Math.min(340, root.clientWidth * 0.5);

    this.set = (list) => {
      items = list;
      track.innerHTML = '';
      if (!list.length) {
        track.innerHTML = `
          <div class="cred-card empty active" style="transform:translate(-50%,-50%)">
            <div class="cred-media"><div class="empty-icon">＋</div></div>
            <div class="cred-info"><span class="cred-tag">Nothing here yet</span>
              <h4>Add your files</h4>
              <p>Drop images or PDFs into <b>assets/certificates</b> or <b>assets/diplomas</b>, then run <b>update-gallery.bat</b>.</p>
            </div>
          </div>`;
        els = [];
        $('#car-index').textContent = '0';
        $('#car-total').textContent = '0';
        return;
      }
      els = list.map((it, i) => {
        const el = document.createElement('div');
        el.className = 'cred-card';
        el.dataset.i = i;
        el.innerHTML = `
          <div class="cred-media">
            ${it.type === 'pdf'
              ? `<div class="pdf-thumb"><span class="pdf-icon">PDF</span><span class="mono">${esc(it.name)}</span></div>`
              : `<img src="${url(it.file)}" alt="${esc(it.title)}" loading="lazy" draggable="false">`}
            <div class="glare"></div>
          </div>
          <div class="cred-info">
            <span class="cred-tag ${it.category === 'Diploma' ? 'diploma' : ''}">${it.category}</span>
            <h4>${esc(it.title)}</h4>
            <p>${esc([it.issuer, it.date].filter(Boolean).join(' · ')) || '&nbsp;'}</p>
          </div>`;
        track.appendChild(el);
        return el;
      });
      pos = target = 0;
      $('#car-total').textContent = list.length;
      layout();
    };

    this.go = (i) => { target = Algo.clamp(Math.round(i), 0, Math.max(items.length - 1, 0)); };
    this.next = () => self.go(target + 1);
    this.prev = () => self.go(target - 1);
    this.list = () => items;

    function layout() {
      const sp = spacing();
      for (let i = 0; i < els.length; i++) {
        const o = i - pos;
        const ao = Math.abs(o);
        // Coverflow: x grows sub-linearly so far cards bunch up; depth & rotation grow with distance
        const x = Math.sign(o) * Math.pow(ao, 0.8) * sp;
        const z = -ao * 220;
        const ry = Algo.clamp(-o * 38, -65, 65);
        const s = 1 - Math.min(ao, 3) * 0.06;
        const el = els[i];
        el.style.transform = `translate(-50%, -50%) translate3d(${x.toFixed(1)}px, 0, ${z.toFixed(1)}px) rotateY(${ry.toFixed(2)}deg) scale(${s.toFixed(3)})`;
        el.style.opacity = ao > 3.5 ? 0 : (1 - ao * 0.2).toFixed(2);
        el.style.zIndex = 1000 - Math.round(ao * 10);
        el.style.pointerEvents = ao > 3.5 ? 'none' : '';
        el.classList.toggle('active', ao < 0.5);
      }
      $('#car-index').textContent = els.length ? Math.round(Algo.clamp(pos, 0, els.length - 1)) + 1 : 0;
      laidOut = pos;
    }

    this.update = (dt) => {
      if (!els.length) return;
      // critically-damped-style approach toward target, then snap
      pos = Algo.damp(pos, target, drag ? 20 : 8, dt);
      if (Math.abs(pos - target) < 0.0005) pos = target;
      if (pos !== laidOut) layout();   // nothing moved → touch nothing
    };

    // --- Drag with velocity → inertia → snap ---
    root.addEventListener('pointerdown', (e) => {
      if (!els.length || e.button > 0) return;
      drag = { x: e.clientX, start: target, vel: 0, lastX: e.clientX, lastT: performance.now(), moved: 0,
               card: e.target.closest('.cred-card') };
      root.setPointerCapture(e.pointerId);
    });
    root.addEventListener('pointermove', (e) => {
      if (!drag) return;
      const now = performance.now();
      const dx = e.clientX - drag.x;
      drag.moved = Math.max(drag.moved, Math.abs(dx));
      drag.vel = (e.clientX - drag.lastX) / Math.max(now - drag.lastT, 1); // px/ms
      drag.lastX = e.clientX; drag.lastT = now;
      target = Algo.clamp(drag.start - dx / spacing(), -0.4, els.length - 0.6);
    });
    const release = () => {
      if (!drag) return;
      if (drag.moved < 6 && drag.card && drag.card.dataset.i != null) {
        const i = Number(drag.card.dataset.i);
        if (i === Math.round(pos)) Lightbox.open(items, i);
        else self.go(i);
      } else {
        // project forward using release velocity (flick), then snap to nearest card
        self.go(target - drag.vel * 2.2);
      }
      drag = null;
    };
    root.addEventListener('pointerup', release);
    root.addEventListener('pointercancel', release);

    root.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowRight') { self.next(); e.preventDefault(); }
      if (e.key === 'ArrowLeft') { self.prev(); e.preventDefault(); }
      if (e.key === 'Enter' && items.length) Lightbox.open(items, Math.round(target));
    });
    // Horizontal trackpad swipes only (does not hijack vertical page scroll)
    let wheelLock = 0;
    root.addEventListener('wheel', (e) => {
      if (Math.abs(e.deltaX) <= Math.abs(e.deltaY) || Math.abs(e.deltaX) < 8) return;
      e.preventDefault();
      const now = performance.now();
      if (now - wheelLock < 280) return;
      wheelLock = now;
      e.deltaX > 0 ? self.next() : self.prev();
    }, { passive: false });
    addEventListener('resize', Algo.debounce(layout, 100));
  }

  function initCredentials() {
    const data = buildCredentials();
    const all = data.certificates.concat(data.diplomas);
    const sets = { all, certificates: data.certificates, diplomas: data.diplomas };
    Object.keys(sets).forEach((k) => { $(`[data-tab-count="${k}"]`).textContent = sets[k].length; });

    const carousel = new Carousel($('#carousel'), $('#carousel-track'));
    carousel.set(all);
    $('#car-next').addEventListener('click', carousel.next);
    $('#car-prev').addEventListener('click', carousel.prev);

    const tabs = $$('.cred-tab');
    const indicator = $('#cred-tab-indicator');
    const moveIndicator = (tab) => {
      indicator.style.width = tab.offsetWidth + 'px';
      indicator.style.transform = `translateX(${tab.offsetLeft}px)`;
    };
    const select = (filter) => {
      const tab = tabs.find((t) => t.dataset.filter === filter) || tabs[0];
      tabs.forEach((t) => { t.classList.toggle('active', t === tab); t.setAttribute('aria-selected', t === tab); });
      moveIndicator(tab);
      carousel.set(sets[tab.dataset.filter]);
    };
    tabs.forEach((tab) => tab.addEventListener('click', () => select(tab.dataset.filter)));
    requestAnimationFrame(() => moveIndicator($('.cred-tab.active')));
    addEventListener('resize', Algo.debounce(() => moveIndicator($('.cred-tab.active')), 100));
    return { carousel, select, sets };
  }

  /* ================= Lightbox ================= */
  const Lightbox = (() => {
    const box = $('#lightbox');
    const media = $('#lb-media');
    let list = [], idx = 0, lastFocus = null;

    function show() {
      const it = list[idx];
      if (!it) return;
      const many = list.length > 1;                 // just one thing (the résumé): no arrows, no "1 of 1"
      box.classList.toggle('single', !many);
      media.classList.remove('zoom');
      media.innerHTML = it.type === 'pdf'
        ? `<iframe src="${url(it.file)}" title="${esc(it.title)}"></iframe>`
        : `<img src="${url(it.file)}" alt="${esc(it.title)}">`;
      $('#lb-tag').textContent = it.category;
      $('#lb-tag').className = 'cred-tag' + (it.category === 'Diploma' ? ' diploma' : '');
      $('#lb-title').textContent = it.title;
      $('#lb-meta').textContent = [it.issuer, it.date, many ? `${idx + 1} of ${list.length}` : ''].filter(Boolean).join(' · ');
      $('#lb-open').href = url(it.file);
      media.animate([{ opacity: 0, transform: 'scale(.96) rotateX(6deg)' }, { opacity: 1, transform: 'none' }],
        { duration: 380, easing: 'cubic-bezier(.2,.8,.2,1)' });
    }
    function open(l, i) {
      list = l; idx = i; lastFocus = document.activeElement;
      show();
      box.classList.add('open');
      box.setAttribute('aria-hidden', 'false');
      document.body.style.overflow = 'hidden';
      $('#lb-close').focus();
    }
    function close() {
      box.classList.remove('open');
      box.setAttribute('aria-hidden', 'true');
      document.body.style.overflow = '';
      setTimeout(() => { media.innerHTML = ''; }, 300);
      if (lastFocus) lastFocus.focus();
    }
    const step = (d) => { if (list.length < 2) return; idx = (idx + d + list.length) % list.length; show(); };

    $('#lb-close').addEventListener('click', close);
    $('#lb-next').addEventListener('click', () => step(1));
    $('#lb-prev').addEventListener('click', () => step(-1));
    box.addEventListener('click', (e) => { if (e.target === box) close(); });
    media.addEventListener('click', (e) => {
      if (e.target.tagName !== 'IMG') return;
      const r = e.target.getBoundingClientRect();
      e.target.style.transformOrigin = `${((e.clientX - r.left) / r.width) * 100}% ${((e.clientY - r.top) / r.height) * 100}%`;
      media.classList.toggle('zoom');
    });
    // Swipe left/right on phones to browse
    let sx = null, sy = 0;
    media.addEventListener('touchstart', (e) => { sx = e.touches[0].clientX; sy = e.touches[0].clientY; }, { passive: true });
    media.addEventListener('touchend', (e) => {
      if (sx === null || media.classList.contains('zoom')) return;
      const dx = e.changedTouches[0].clientX - sx, dy = e.changedTouches[0].clientY - sy;
      if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) step(dx < 0 ? 1 : -1);
      sx = null;
    }, { passive: true });
    document.addEventListener('keydown', (e) => {
      if (!box.classList.contains('open')) return;
      if (e.key === 'Escape') close();
      if (e.key === 'ArrowRight') step(1);
      if (e.key === 'ArrowLeft') step(-1);
    });
    return { open };
  })();

  /* ================= Résumé ================= */
  // The file in assets/resume/ (update-gallery.ps1 finds it), or a link in config/profile.js → resume.
  // No résumé: the buttons are taken out. A PDF or a picture opens right here in the viewer on computers;
  // phones and tablets open a PDF in a new tab (their browsers can't scroll a PDF inside a page);
  // a Word file downloads, and a link (Google Drive...) opens in a new tab.
  const RESUME = (() => {
    const link = String(C.resume || (C.chatbot && C.chatbot.resume) || '').trim();
    if (link) {
      if (!/^(https?:|[^:]*$)/i.test(link)) return null;          // web links and paths only
      const ext = ((link.split(/[?#]/)[0].match(/\.([a-z0-9]+)$/i) || [])[1] || '').toLowerCase();
      const type = ext === 'pdf' ? 'pdf' : /^(jpe?g|png|webp|gif|avif|svg)$/.test(ext) ? 'image' : /^docx?$/.test(ext) ? 'doc' : 'link';
      return { file: link, type, external: /^https?:/i.test(link) };
    }
    return A.resume && A.resume.file ? { file: A.resume.file, type: A.resume.type || 'pdf', external: false } : null;
  })();
  const resumeHref = () => (RESUME.external ? RESUME.file : url(RESUME.file));
  const resumeInViewer = () => !!RESUME && !RESUME.external &&
    (RESUME.type === 'image' || (RESUME.type === 'pdf' && !isTouch && innerWidth > 768));
  const showResume = () => Lightbox.open([{ file: RESUME.file, type: RESUME.type, title: fullName, category: 'Résumé' }], 0);

  function initResume() {
    const links = $$('[data-resume]');
    if (!RESUME) { links.forEach((a) => (a.closest('li') || a).remove()); return; }
    links.forEach((a) => {
      a.href = resumeHref();
      if (RESUME.type === 'doc' && !RESUME.external) a.setAttribute('download', '');   // no empty tab for a download
      else { a.target = '_blank'; a.rel = 'noopener'; }
      (a.closest('li') || a).hidden = false;          // the hero button itself; in the menu, its list item
      a.addEventListener('click', (e) => {
        if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || !resumeInViewer()) return;   // a new tab, as asked
        e.preventDefault();
        showResume();
      });
    });
  }

  /* ================= Contact: copy email ================= */
  // Copy that works everywhere: modern Clipboard API, with the classic
  // hidden-textarea fallback for older iPhones/Androids and non-https pages.
  async function copyText(text) {
    try {
      if (navigator.clipboard && window.isSecureContext) { await navigator.clipboard.writeText(text); return true; }
    } catch (e) { /* fall through */ }
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.cssText = 'position:fixed;top:0;left:0;opacity:0;font-size:16px;';
    document.body.appendChild(ta);
    ta.select();
    ta.setSelectionRange(0, text.length);
    let ok = false;
    try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
    ta.remove();
    return ok;
  }

  function initContact() {
    $$('[data-copy]').forEach((b) => b.addEventListener('click', async () => {
      const hint = b.querySelector('.copy-hint');
      hint.textContent = (await copyText(b.dataset.copy)) ? 'copied ✓' : b.dataset.copy;
      setTimeout(() => { hint.textContent = 'copy'; }, 1800);
    }));
    const btn = $('#contact-email');
    const tag = $('#copy-tag');
    const email = (C.contact && C.contact.email) || '';
    // Phones: tapping opens the mail app. Computers: clicking copies the address.
    if (isTouch) tag.textContent = 'tap to send an email';
    btn.addEventListener('click', async () => {
      if (isTouch) { location.href = 'mailto:' + email; return; }
      if (await copyText(email)) tag.textContent = 'copied ✓';
      else { location.href = 'mailto:' + email; }
      setTimeout(() => { tag.textContent = 'click to copy'; }, 1800);
    });
  }

  /* ================= Only animate what's on screen ================= */
  // Every running CSS animation makes the browser redo style work on every frame,
  // even a "cheap" transform-only one, so a section scrolled out of view pauses
  // its looping decorations (pulses, spinners, sheens, the caret): see .offscreen
  // in style.css. Measured: ~200 ms of main-thread work per second saved on an idle page.
  function initOffscreenPause() {
    if (!('IntersectionObserver' in window)) return;
    const io = new IntersectionObserver((entries) => {
      entries.forEach((e) => e.target.classList.toggle('offscreen', !e.isIntersecting));
    }, { rootMargin: '-2px 0px' });          // edge-to-edge sections count as off screen
    $$('main > section').forEach((s) => io.observe(s));
  }

  /* ================= Boot ================= */
  renderContent();
  initResume();
  initNav();
  initCursor();
  initTilt();
  initMagnetic();
  initContact();
  initOffscreenPause();
  const sphere = new SkillSphere($('#skill-sphere'), (C.skills || []).map((s) => s.name));
  const creds = initCredentials();
  const carousel = creds.carousel;

  // Page controls used by js/chatbot.js (also handy from the browser console)
  window.Portfolio = {
    scrollTo: scrollToEl,
    copyText,
    // the résumé: null when there's none; open() shows it in the viewer and returns false where it opens
    // in a new tab instead (that needs a real link tap, so the chatbot offers one)
    resume: {
      info: () => (RESUME ? { href: resumeHref(), type: RESUME.type, inViewer: resumeInViewer() } : null),
      open: () => { if (!resumeInViewer()) return false; showResume(); return true; }
    },
    sphere: { focus: sphere.focus, kick: sphere.kick },
    credentials: {
      counts: () => ({ certificates: creds.sets.certificates.length, diplomas: creds.sets.diplomas.length }),
      items: (filter) => (creds.sets[filter] || creds.sets.all).slice(),
      select: creds.select,
      open(i) {
        const list = carousel.list();
        if (!list[i]) return false;
        carousel.go(i);
        Lightbox.open(list, i);
        return true;
      }
    }
  };

  runLoader(() => {
    document.documentElement.classList.add('loaded');
    initObservers();
    new Algo.Typewriter($('#typewriter'), C.roles || []).start();
  });

  // One shared animation loop for all DOM-based animation
  let last = performance.now();
  (function frame(now) {
    const dt = Math.min((now - last) / 1000, 0.05);
    last = now;
    if (cursor.update) cursor.update(dt);
    sphere.update(dt);
    carousel.update(dt);
    requestAnimationFrame(frame);
  })(last);
})();
