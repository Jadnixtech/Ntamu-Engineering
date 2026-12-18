// Ntamu content studio (browser side).
// Security notes: every value from the server is written with textContent / .value,
// never innerHTML; every write sends the X-Studio header and same-origin cookies only.

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const h = (tag, attrs = {}, ...kids) => {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'text') el.textContent = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const kid of kids.flat()) if (kid != null) el.append(kid instanceof Node ? kid : document.createTextNode(String(kid)));
  return el;
};

async function api(path, { method = 'GET', body } = {}) {
  const res = await fetch(`/api/studio/${path}`, {
    method,
    credentials: 'same-origin',
    headers: { 'x-studio': '1', ...(body !== undefined ? { 'content-type': 'application/json' } : {}) },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  let data = {};
  try { data = await res.json(); } catch { /* empty */ }
  if (res.status === 401 && path !== 'login/') { showLogin('Your session ended. Please sign in again.'); throw new Error('signed out'); }
  if (res.status === 403 && data.mustChange) { showChange(); throw new Error('signed out'); }
  if (!res.ok) { const err = new Error(data.error || `Error ${res.status}`); err.issues = data.issues; throw err; }
  return data;
}

let toastTimer;
function toast(msg, bad = false) {
  const t = $('[data-toast]');
  t.textContent = msg;
  t.classList.toggle('toast--bad', bad);
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.hidden = true; }, 3500);
}

const confirmDialog = $('[data-confirm]');
function confirmAction(title, text) {
  return new Promise((resolve) => {
    $('[data-confirm-title]').textContent = title;
    $('[data-confirm-text]').textContent = text;
    confirmDialog.returnValue = '';
    confirmDialog.showModal();
    confirmDialog.addEventListener('close', () => resolve(confirmDialog.returnValue === 'ok'), { once: true });
  });
}

const fmtDate = (ms) => new Date(ms).toLocaleString('en-ZA', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Africa/Johannesburg' });
const getPath = (o, p) => p.split('.').reduce((a, k) => (a == null ? a : a[k]), o);
const setPath = (o, p, v) => { const ks = p.split('.'); const last = ks.pop(); ks.reduce((a, k) => (a[k] ??= {}), o)[last] = v; };

// ---------------------------------------------------------------- state
const state = { site: null, projects: null, services: null, dirty: new Set(), serviceIdx: 0 };
const markDirty = (key) => { state.dirty.add(key); $(`[data-save="${key}"]`)?.classList.add('btn--pulse'); };
const clearDirty = (key) => { state.dirty.delete(key); $(`[data-save="${key}"]`)?.classList.remove('btn--pulse'); };
window.addEventListener('beforeunload', (e) => { if (state.dirty.size) { e.preventDefault(); e.returnValue = ''; } });

// ---------------------------------------------------------------- views
function showLogin(message) {
  $('[data-view="app"]').hidden = true;
  $('[data-view="change"]').hidden = true;
  $('[data-view="login"]').hidden = false;
  const err = $('[data-login-error]');
  err.hidden = !message;
  err.textContent = message || '';
  $('[data-login-form] [name="username"]').focus();
}

function showChange() {
  $('[data-view="login"]').hidden = true;
  $('[data-view="app"]').hidden = true;
  $('[data-view="change"]').hidden = false;
  $('[data-pw-form="forced"] [name="current"]').focus();
}

async function showApp(session) {
  $('[data-view="login"]').hidden = true;
  $('[data-view="change"]').hidden = true;
  $('[data-view="app"]').hidden = false;
  $('[data-user]').textContent = `Signed in as ${session.user}`;
  $('[data-mail-warning]').hidden = session.mail !== false;
  const [site, projects, services] = await Promise.all([api('content/site/'), api('content/projects/'), api('content/services/')]);
  state.site = site.data; state.projects = projects.data; state.services = services.data;
  renderSite(); renderProjects(); renderServices();
  loadEnquiries();
}

$$('[data-tab]').forEach((btn) => btn.addEventListener('click', () => {
  $$('[data-tab]').forEach((b) => b.removeAttribute('aria-current'));
  btn.setAttribute('aria-current', 'page');
  $$('[data-panel]').forEach((p) => { p.hidden = p.dataset.panel !== btn.dataset.tab; });
  if (btn.dataset.tab === 'enquiries') loadEnquiries();
  if (btn.dataset.tab === 'activity') loadActivity();
}));

// ---------------------------------------------------------------- sign in / out
$('[data-login-form]').addEventListener('submit', async (e) => {
  e.preventDefault();
  const f = e.currentTarget;
  const btn = $('button[type="submit"]', f);
  btn.disabled = true;
  try {
    await api('login/', { method: 'POST', body: { username: f.username.value, password: f.password.value, code: f.code.value } });
    f.password.value = ''; f.code.value = '';
    await start();
  } catch (err) {
    if (err.message !== 'signed out') showLogin(err.message);
  } finally { btn.disabled = false; }
});

$('[data-logout]').addEventListener('click', async () => {
  if (state.dirty.size && !(await confirmAction('Sign out without saving?', 'You have changes that are not saved yet.'))) return;
  state.dirty.clear();
  await api('logout/', { method: 'POST' }).catch(() => {});
  showLogin();
});

// ---------------------------------------------------------------- company details
const SITE_SECTIONS = [
  { title: 'Contact details', fields: [
    { p: 'phone', label: 'Phone number (as shown on the site)' },
    { p: 'phoneIntl', label: 'Phone number for tap-to-call', hint: 'International format, e.g. +27120650213' },
    { p: 'email', label: 'Email address shown on the site', type: 'email' },
    { p: 'formEmail', label: 'Send contact form enquiries to', type: 'email', hint: 'Every quote request from the website is emailed here.' },
    { p: 'hours', label: 'Office hours (as shown)' },
    { p: 'hoursSchema', label: 'Office hours for Google', hint: 'e.g. Mo-Fr 08:30-17:00' },
  ] },
  { title: 'WhatsApp', fields: [
    { p: 'whatsapp', label: 'WhatsApp number', hint: 'Digits only with country code, no + or spaces, e.g. 27821234567. Leave empty to hide the WhatsApp button.' },
    { p: 'whatsappMessage', label: 'Greeting that opens in the chat', type: 'textarea', rows: 2 },
  ], extra: 'wa' },
  { title: 'Address', fields: [
    { p: 'address.street', label: 'Street' }, { p: 'address.suburb', label: 'Suburb' },
    { p: 'address.city', label: 'City' }, { p: 'address.postalCode', label: 'Postal code' },
    { p: 'address.province', label: 'Province' }, { p: 'address.country', label: 'Country code', hint: 'ZA' },
    { p: 'geo.lat', label: 'Map latitude', type: 'number' }, { p: 'geo.lng', label: 'Map longitude', type: 'number' },
  ] },
  { title: 'Company', fields: [
    { p: 'name', label: 'Company name' }, { p: 'tagline', label: 'Tagline' },
    { p: 'bbbee', label: 'B-BBEE level' },
    { p: 'description', label: 'Description for search engines', type: 'textarea', rows: 3 },
  ] },
  { title: 'Social media', fields: [
    { p: 'social.linkedin', label: 'LinkedIn page', type: 'url', hint: 'Leave empty to hide' },
    { p: 'social.facebook', label: 'Facebook page', type: 'url' },
    { p: 'social.instagram', label: 'Instagram profile', type: 'url' },
  ] },
];

function field(f, value, onInput) {
  const id = `f-${f.p.replace(/\W/g, '-')}`;
  const input = f.type === 'textarea'
    ? h('textarea', { id, rows: f.rows || 4 })
    : h('input', { id, type: f.type === 'number' ? 'text' : (f.type || 'text'), inputmode: f.type === 'number' ? 'decimal' : null, step: null });
  input.value = value ?? '';
  input.addEventListener('input', () => onInput(input.value));
  return h('div', { class: `field${f.type === 'textarea' ? ' field--wide' : ''}` },
    h('label', { for: id, text: f.label }), input, f.hint ? h('small', { text: f.hint }) : null);
}

function waLink() {
  const n = state.site.whatsapp;
  return n ? `https://wa.me/${n}${state.site.whatsappMessage ? `?text=${encodeURIComponent(state.site.whatsappMessage)}` : ''}` : '';
}

function renderSite() {
  const form = $('[data-form="site"]');
  form.replaceChildren();
  for (const sec of SITE_SECTIONS) {
    const grid = h('div', { class: 'fields' });
    for (const f of sec.fields) {
      grid.append(field(f, getPath(state.site, f.p), (v) => {
        setPath(state.site, f.p, f.type === 'number' ? (v === '' ? '' : Number(v)) : v);
        markDirty('site');
        if (sec.extra) updateWa();
      }));
    }
    const card = h('fieldset', { class: 'card' }, h('legend', { text: sec.title }), grid);
    if (sec.extra === 'wa') card.append(h('p', { class: 'small wa-test' }, 'Test the button: ', h('a', { target: '_blank', rel: 'noopener noreferrer', 'data-wa-test': true })));
    form.append(card);
  }
  updateWa();
}
function updateWa() {
  const a = $('[data-wa-test]');
  if (!a) return;
  const link = waLink();
  a.textContent = link ? 'open WhatsApp chat' : 'no number set, button hidden';
  if (link) a.href = link; else a.removeAttribute('href');
}

// ---------------------------------------------------------------- projects
const SERVICE_NAMES = () => Object.fromEntries((state.services || []).map((s) => [s.id, s.title]));
const projDialog = $('[data-project-dialog]');
const projForm = $('[data-project-form]');
let editing = null;
const pf = (k) => projForm.elements.namedItem(k);

function renderProjects() {
  const rows = $('[data-project-rows]');
  rows.replaceChildren();
  const list = [...state.projects].sort((a, b) => b.date.localeCompare(a.date));
  if (!list.length) rows.append(h('tr', {}, h('td', { colspan: 6, class: 'muted', text: 'No projects yet.' })));
  for (const p of list) {
    rows.append(h('tr', {},
      h('td', { text: p.date }),
      h('td', {}, h('b', { text: p.title }), h('br'), h('span', { class: 'muted small', text: p.client })),
      h('td', { text: p.location }),
      h('td', { text: p.province }),
      h('td', { text: p.featured ? 'Yes' : '' }),
      h('td', { class: 'actions' },
        h('button', { type: 'button', class: 'btn btn--ghost btn--sm', onclick: () => openProject(p) }, 'Edit'),
        h('button', { type: 'button', class: 'btn btn--ghost btn--sm btn--danger-text', onclick: () => removeProject(p) }, 'Delete')),
    ));
  }
  const sel = $('[data-service-options]');
  sel.replaceChildren(...Object.entries(SERVICE_NAMES()).map(([id, t]) => h('option', { value: id, text: t })));
}

function openProject(p) {
  editing = p || null;
  $('[data-project-title]').textContent = p ? 'Edit project' : 'New project';
  $('[data-project-error]').hidden = true;
  const v = p || { title: '', location: '', province: 'Gauteng', date: new Date().toISOString().slice(0, 10), client: '', service: 'geotechnical-investigation', featured: false };
  for (const k of ['title', 'location', 'province', 'date', 'client', 'service']) pf(k).value = v[k] ?? '';
  pf('featured').checked = !!v.featured;
  projDialog.showModal();
}
$('[data-add-project]').addEventListener('click', () => openProject(null));

const slugify = (s) => s.toLowerCase().normalize('NFKD').replace(/[^\w\s-]/g, '').trim().replace(/[\s_-]+/g, '-').slice(0, 60) || 'project';
projForm.addEventListener('submit', (e) => {
  if (e.submitter?.value !== 'ok') return;
  const v = Object.fromEntries(['title', 'location', 'province', 'date', 'client', 'service'].map((k) => [k, pf(k).value.trim()]));
  if (!v.title || !v.location || !v.date) {
    e.preventDefault();
    const err = $('[data-project-error]'); err.textContent = 'Fill in what was done, the location and the date.'; err.hidden = false;
    return;
  }
  v.featured = pf('featured').checked;
  if (editing) Object.assign(editing, v);
  else {
    let id = slugify(`${v.location} ${v.title}`); let n = 2;
    while (state.projects.some((p) => p.id === id)) id = `${slugify(`${v.location} ${v.title}`)}-${n++}`;
    state.projects.push({ id, ...v });
  }
  markDirty('projects');
  renderProjects();
});

async function removeProject(p) {
  if (!(await confirmAction('Delete this project?', `"${p.title}" will be removed when you save and publish.`))) return;
  state.projects = state.projects.filter((x) => x !== p);
  markDirty('projects');
  renderProjects();
}

// ---------------------------------------------------------------- services
const lines = (arr) => arr.join('\n');
const fromLines = (s) => s.split('\n').map((l) => l.trim()).filter(Boolean);
const pairs = (arr, a, b) => arr.map((x) => (x[b] ? `${x[a]} | ${x[b]}` : x[a])).join('\n');
const fromPairs = (s, a, b) => fromLines(s).map((l) => { const [x, ...rest] = l.split('|'); return { [a]: x.trim(), [b]: rest.join('|').trim() }; });

const SERVICE_FIELDS = [
  { p: 'title', label: 'Title' },
  { p: 'short', label: 'Short name', hint: 'Used in buttons and the breadcrumb, e.g. Geotechnical' },
  { p: 'summary', label: 'Summary', type: 'textarea', rows: 2 },
  { p: 'seoTitle', label: 'Title for search engines (optional)' },
  { p: 'body', label: 'Introduction', type: 'textarea', rows: 6, hint: 'Leave a blank line between paragraphs.' },
  { p: 'includes', label: 'What is included', type: 'textarea', rows: 8, hint: 'One item per line.', list: true },
  { p: 'standards', label: 'Standards and compliance', type: 'textarea', rows: 3, hint: 'One per line.', list: true },
  { p: 'process', label: 'Process steps', type: 'textarea', rows: 5, hint: 'One step per line: Step name | description', pair: ['step', 'text'] },
  { p: 'tests', label: 'Laboratory tests', type: 'textarea', rows: 6, hint: 'One per line: Test name | optional note', pair: ['name', 'note'] },
];

function renderServices() {
  const list = $('[data-service-list]');
  list.replaceChildren(...state.services.map((s, i) => h('button', {
    type: 'button', role: 'tab', 'aria-selected': String(i === state.serviceIdx),
    onclick: () => { state.serviceIdx = i; renderServices(); },
  }, s.title)));
  const s = state.services[state.serviceIdx];
  const form = $('[data-service-form]');
  const grid = h('div', { class: 'fields' });
  for (const f of SERVICE_FIELDS) {
    if (f.p === 'tests' && !s.tests.length && s.id !== 'laboratory-testing') continue;
    const val = f.list ? lines(s[f.p]) : f.pair ? pairs(s[f.p], ...f.pair) : s[f.p];
    grid.append(field({ ...f, p: `${s.id}-${f.p}` }, val, (v) => {
      s[f.p] = f.list ? fromLines(v) : f.pair ? fromPairs(v, ...f.pair) : v;
      markDirty('services');
    }));
    grid.lastChild.querySelector('label').textContent = f.label;
  }
  form.replaceChildren(h('fieldset', { class: 'card' }, h('legend', { text: s.title }), grid,
    h('p', { class: 'small' }, h('a', { href: `/services/${s.id}/`, target: '_blank', rel: 'noopener', text: 'View this page on the website' }))));
}

// ---------------------------------------------------------------- save
function showIssues(key, issues) {
  const box = $(`[data-issues="${key}"]`);
  box.replaceChildren();
  box.hidden = !issues?.length;
  if (issues?.length) box.append(h('p', { text: 'Please fix the following, then save again:' }), h('ul', {}, issues.map((i) => h('li', { text: i }))));
}

$$('[data-save]').forEach((btn) => btn.addEventListener('click', async () => {
  const key = btn.dataset.save;
  btn.disabled = true;
  try {
    const res = await api(`content/${key}/`, { method: 'PUT', body: state[key] });
    state[key] = res.data;
    showIssues(key, []);
    clearDirty(key);
    if (key === 'site') renderSite(); else if (key === 'projects') renderProjects(); else renderServices();
    toast('Saved. The website updates within a few seconds.');
  } catch (err) {
    if (err.message === 'signed out') return;
    showIssues(key, err.issues);
    toast(err.message, true);
  } finally { btn.disabled = false; }
}));

// ---------------------------------------------------------------- enquiries
async function loadEnquiries() {
  const box = $('[data-enq-list]');
  try {
    const { data } = await api('enquiries/');
    const badge = $('[data-enq-count]');
    badge.textContent = String(data.length); badge.hidden = !data.length;
    box.replaceChildren();
    if (!data.length) { box.append(h('p', { class: 'muted', text: 'No enquiries yet.' })); return; }
    for (const e of data) {
      box.append(h('article', { class: 'card enq__item' },
        h('header', {},
          h('div', {}, h('h3', { text: e.name }), h('p', { class: 'muted small', text: `${fmtDate(e.at)}${e.company ? ` · ${e.company}` : ''}` })),
          h('span', { class: `chip ${e.emailed ? 'chip--ok' : 'chip--warn'}`, text: e.emailed ? 'Emailed' : 'Not emailed' })),
        h('dl', {},
          h('dt', { text: 'Email' }), h('dd', {}, h('a', { href: `mailto:${e.email}`, text: e.email })),
          h('dt', { text: 'Phone' }), h('dd', {}, h('a', { href: `tel:${e.phone.replace(/[^\d+]/g, '')}`, text: e.phone })),
          h('dt', { text: 'Service' }), h('dd', { text: e.service || 'Not sure yet' }),
          h('dt', { text: 'Site' }), h('dd', { text: e.location || '-' })),
        h('p', { class: 'enq__msg', text: e.message }),
        e.emailError ? h('p', { class: 'small muted', text: `Email problem: ${e.emailError}` }) : null,
        h('div', { class: 'row' },
          h('a', { class: 'btn btn--sm', href: `mailto:${e.email}?subject=${encodeURIComponent('Your enquiry to Ntamu Engineers')}` }, 'Reply by email'),
          h('button', { type: 'button', class: 'btn btn--ghost btn--sm btn--danger-text', onclick: async () => {
            if (!(await confirmAction('Delete this enquiry?', 'This cannot be undone.'))) return;
            await api(`enquiries/?id=${encodeURIComponent(e.id)}`, { method: 'DELETE' });
            loadEnquiries();
          } }, 'Delete')),
      ));
    }
  } catch (err) { if (err.message !== 'signed out') box.replaceChildren(h('p', { class: 'alert alert--error', text: err.message })); }
}
$('[data-refresh-enq]').addEventListener('click', loadEnquiries);

// ---------------------------------------------------------------- activity
async function loadActivity() {
  const rows = $('[data-activity-rows]');
  try {
    const { data } = await api('activity/');
    rows.replaceChildren(...data.map((a) => h('tr', {}, h('td', { text: fmtDate(a.at) }), h('td', { text: a.user }), h('td', { text: a.action }), h('td', { class: 'muted', text: a.ip }))));
  } catch { /* handled in api() */ }
}

// ---------------------------------------------------------------- password
$$('[data-pw-form]').forEach((f) => f.addEventListener('submit', async (e) => {
  e.preventDefault();
  const el = (n) => f.elements.namedItem(n);
  const err = $('[data-pw-error]', f);
  const btn = $('button[type="submit"]', f);
  err.hidden = true;
  if (el('next').value !== el('confirm').value) { err.textContent = 'The new passwords do not match.'; err.hidden = false; return; }
  btn.disabled = true;
  try {
    await api('password/', { method: 'POST', body: { current: el('current').value, next: el('next').value, confirm: el('confirm').value } });
    for (const n of ['current', 'next', 'confirm']) el(n).value = '';
    toast('Password changed. Other browsers have been signed out.');
    if (f.dataset.pwForm === 'forced') await start();
  } catch (ex) {
    if (ex.message !== 'signed out') { err.textContent = ex.message; err.hidden = false; }
  } finally { btn.disabled = false; }
}));

// ---------------------------------------------------------------- boot
async function start() {
  const session = await api('session/');
  $('[data-code-field]').hidden = !session.totp;
  if (!session.user) showLogin();
  else if (session.mustChange) showChange();
  else await showApp(session);
}
start().catch(() => showLogin('Could not reach the studio. Check your connection and reload.'));
