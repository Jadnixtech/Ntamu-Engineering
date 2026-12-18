// Ntamu Engineers - interaction and scroll animation.
// No libraries, no inline code: bundled by Astro into one external file so the
// site's Content-Security-Policy can stay at script-src 'self'.

const root = document.documentElement;
const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/* ---------- Split headline words for the rise-in effect ---------- */
document.querySelectorAll('[data-rise]').forEach((el) => {
  const words = el.textContent.trim().split(/\s+/);
  el.textContent = '';
  words.forEach((word, i) => {
    const span = document.createElement('span');
    span.className = 'w';
    span.textContent = word;
    span.style.transitionDelay = `${0.1 + i * 0.06}s`;
    el.append(span, i < words.length - 1 ? ' ' : '');
  });
  el.setAttribute('aria-label', words.join(' '));
  el.classList.add('rise');
  requestAnimationFrame(() => requestAnimationFrame(() => el.classList.add('is-in')));
});

/* ---------- Reveal on scroll ---------- */
const revealables = document.querySelectorAll('.reveal, .stagger');
if (reduce || !('IntersectionObserver' in window)) {
  revealables.forEach((el) => el.classList.add('is-in'));
} else {
  const revealObserver = new IntersectionObserver((entries) => {
    entries.forEach((entry) => {
      if (entry.isIntersecting) {
        entry.target.classList.add('is-in');
        revealObserver.unobserve(entry.target);
      }
    });
  }, { rootMargin: '0px 0px -10% 0px', threshold: 0.12 });
  revealables.forEach((el) => revealObserver.observe(el));
}

/* ---------- Count-up numbers ---------- */
const counters = document.querySelectorAll('[data-count]');
const runCount = (el) => {
  const target = Number(el.dataset.count);
  if (reduce) { el.textContent = String(target); return; }
  const start = performance.now();
  const dur = 1400;
  const tick = (now) => {
    const t = Math.min(1, (now - start) / dur);
    const eased = 1 - (1 - t) ** 3;
    el.textContent = String(Math.round(target * eased));
    if (t < 1) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
};
if ('IntersectionObserver' in window) {
  const countObserver = new IntersectionObserver((entries) => {
    entries.forEach((entry) => {
      if (entry.isIntersecting) { runCount(entry.target); countObserver.unobserve(entry.target); }
    });
  }, { threshold: 0.6 });
  counters.forEach((el) => countObserver.observe(el));
} else {
  counters.forEach((el) => { el.textContent = el.dataset.count; });
}

/* ---------- Scroll-linked effects: header, parallax strata, depth gauge, progress lines ---------- */
const header = document.querySelector('[data-header]');
const depth = document.querySelector('[data-depth]');
const depthFill = document.querySelector('[data-depth-fill]');
const depthLabel = document.querySelector('[data-depth-label]');
const parallaxLayers = [...document.querySelectorAll('[data-parallax]')];
const drawLines = [...document.querySelectorAll('[data-draw]')];
const scrollX = [...document.querySelectorAll('[data-scroll-x]')];
const darkSections = [...document.querySelectorAll('.hero, .page-hero, .section--dark, .site-footer')];
const MAX_DEPTH = 60; // metres - nod to the 60 m dolomite investigation depth
let lastY = window.scrollY;
let ticking = false;

const onScroll = () => {
  const y = window.scrollY;
  const vh = window.innerHeight;
  const docH = root.scrollHeight - vh;

  if (header) {
    header.classList.toggle('is-solid', y > 40);
    const goingDown = y > lastY && y > vh * 0.6;
    header.classList.toggle('is-hidden', goingDown && !root.classList.contains('nav-open'));
  }

  if (depth && depthFill && depthLabel) {
    const p = docH > 0 ? Math.min(1, Math.max(0, y / docH)) : 0;
    depthFill.style.transform = `scaleY(${p})`;
    depthLabel.textContent = `${(p * MAX_DEPTH).toFixed(1)} m`;
    const mid = vh / 2;
    const onDark = darkSections.some((s) => { const r = s.getBoundingClientRect(); return r.top < mid && r.bottom > mid; });
    depth.classList.toggle('on-dark', onDark);
  }

  if (!reduce) {
    parallaxLayers.forEach((layer) => {
      const speed = Number(layer.dataset.parallax) || 0;
      layer.style.transform = `translate3d(0, ${(y * speed).toFixed(1)}px, 0)`;
    });
  }

  if (!reduce) {
    scrollX.forEach((el) => {
      const r = el.getBoundingClientRect();
      if (r.bottom < 0 || r.top > vh) return;
      el.style.transform = `translate3d(${((vh - r.top) * Number(el.dataset.scrollX)).toFixed(1)}px, 0, 0)`;
    });
  }

  drawLines.forEach((line) => {
    const scope = line.closest('[data-draw-scope]') || line.parentElement;
    const r = scope.getBoundingClientRect();
    const p = Math.min(1, Math.max(0, (vh * 0.75 - r.top) / (r.height || 1)));
    line.style.transform = line.dataset.draw === 'x' ? `scaleX(${p})` : `scaleY(${p})`;
  });

  lastY = y;
  ticking = false;
};
window.addEventListener('scroll', () => {
  if (!ticking) { requestAnimationFrame(onScroll); ticking = true; }
}, { passive: true });
window.addEventListener('resize', onScroll, { passive: true });
onScroll();

/* ---------- Mobile navigation ---------- */
const navToggle = document.querySelector('[data-nav-toggle]');
navToggle?.addEventListener('click', () => {
  const open = navToggle.getAttribute('aria-expanded') !== 'true';
  navToggle.setAttribute('aria-expanded', String(open));
  root.classList.toggle('nav-open', open);
  document.body.style.overflow = open ? 'hidden' : '';
});
document.querySelectorAll('[data-nav] a').forEach((a) => a.addEventListener('click', () => {
  if (root.classList.contains('nav-open')) navToggle?.click();
}));
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && root.classList.contains('nav-open')) { navToggle?.click(); navToggle?.focus(); }
});

/* ---------- Services sub-menu (click/keyboard) ---------- */
const subBtn = document.querySelector('[data-sub-btn]');
subBtn?.addEventListener('click', () => {
  subBtn.setAttribute('aria-expanded', String(subBtn.getAttribute('aria-expanded') !== 'true'));
});
document.addEventListener('click', (e) => {
  if (subBtn && !subBtn.parentElement.contains(e.target)) subBtn.setAttribute('aria-expanded', 'false');
});

/* ---------- Project filter ---------- */
const filterBtns = document.querySelectorAll('[data-filter]');
const filterItems = document.querySelectorAll('[data-province]');
const filterCount = document.querySelector('[data-filter-count]');
filterBtns.forEach((btn) => btn.addEventListener('click', () => {
  const value = btn.dataset.filter;
  filterBtns.forEach((b) => b.setAttribute('aria-pressed', String(b === btn)));
  let shown = 0;
  filterItems.forEach((item) => {
    const match = value === 'all' || item.dataset.province === value;
    item.hidden = !match;
    if (match) shown += 1;
  });
  if (filterCount) filterCount.textContent = `${shown} project${shown === 1 ? '' : 's'}`;
}));

/* ---------- Click-to-load map (no Google request until the visitor asks) ---------- */
document.querySelectorAll('[data-map]').forEach((box) => {
  const btn = box.querySelector('button');
  btn?.addEventListener('click', () => {
    const iframe = document.createElement('iframe');
    iframe.src = box.dataset.map;
    iframe.title = 'Map showing the Ntamu Engineers office in Rooihuiskraal, Centurion';
    iframe.loading = 'lazy';
    iframe.referrerPolicy = 'strict-origin-when-cross-origin';
    box.replaceChildren(iframe);
  });
});

/* ---------- Contact form: show why a submission was sent back ---------- */
const formError = document.querySelector('[data-form-error]');
if (formError) {
  const code = new URLSearchParams(window.location.search).get('error');
  const messages = {
    invalid: 'Some details were missing or not valid. Please check the form and try again.',
    limit: 'We received several requests from your connection. Please wait an hour, or call or WhatsApp us.',
  };
  if (code && messages[code]) { formError.textContent = messages[code]; formError.hidden = false; }
}

/* ---------- Hidden CMS entry: click the © in the footer 5 times within 2 seconds ----------
   This only hides the door. The studio itself needs a password and an authenticator code,
   with lockout after repeated failures - see README "Content studio". */
const trigger = document.querySelector('[data-cms-trigger]');
if (trigger) {
  let clicks = 0;
  let timer;
  trigger.addEventListener('click', () => {
    clicks += 1;
    clearTimeout(timer);
    if (clicks >= 5) { clicks = 0; window.location.assign('/studio/'); return; }
    timer = setTimeout(() => { clicks = 0; }, 2000);
  });
}
