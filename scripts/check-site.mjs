// End-to-end security and quality checks against a local build.
// Usage: npm run build:local && npm run check
// Starts the built server with throwaway credentials (overriding the built-in admin hash,
// so no real password is ever written in this repo) and a temporary data folder,
// then tests pages, headers, CSP safety, the studio login and the contact form.
import { spawn } from 'node:child_process';
import { createHmac, randomBytes, scrypt as scryptCb } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { promisify } from 'node:util';

const scrypt = promisify(scryptCb);
const PORT = 4399;
const BASE = `http://localhost:${PORT}`;
const EMAIL = 'Admin';
const PASSWORD = randomBytes(12).toString('base64url');
const TOTP = 'JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP';

const b32 = (s) => { const a = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'; let bits = ''; for (const c of s) bits += a.indexOf(c).toString(2).padStart(5, '0'); const out = []; for (let i = 0; i + 8 <= bits.length; i += 8) out.push(parseInt(bits.slice(i, i + 8), 2)); return Buffer.from(out); };
const totp = () => { const m = Buffer.alloc(8); m.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30000))); const h = createHmac('sha1', b32(TOTP)).update(m).digest(); const o = h[19] & 15; return String((h.readUInt32BE(o) & 0x7fffffff) % 1e6).padStart(6, '0'); };

const salt = randomBytes(16);
const N = 2 ** 15;
const hash = await scrypt(PASSWORD, salt, 64, { N, r: 8, p: 1, maxmem: 128 * N * 16 });
const dataDir = mkdtempSync(join(tmpdir(), 'ntamu-check-'));
const server = spawn(process.execPath, [resolve('dist/server/entry.mjs')], {
  cwd: dataDir,
  env: {
    ...process.env, HOST: '127.0.0.1', PORT: String(PORT), CMS_STORE: 'file',
    CMS_ADMIN_USERNAME: EMAIL, CMS_ADMIN_PASSWORD_HASH: `scrypt$${N}$8$1$${salt.toString('base64')}$${hash.toString('base64')}`,
    CMS_TOTP_SECRET: TOTP, // no CMS_SESSION_SECRET: the signing key must be created automatically
  },
  stdio: ['ignore', 'pipe', 'pipe'],
});
let serverLog = '';
server.stdout.on('data', (d) => { serverLog += d; });
server.stderr.on('data', (d) => { serverLog += d; });

let failures = 0;
const ok = (cond, msg) => { console.log(`${cond ? 'PASS' : 'FAIL'}  ${msg}`); if (!cond) failures += 1; };
const req = (path, opts = {}) => fetch(BASE + path, { redirect: 'manual', ...opts });
const studio = (path, opts = {}) => req(`/api/studio/${path}`, { ...opts, headers: { origin: BASE, 'x-studio': '1', 'content-type': 'application/json', ...(opts.headers || {}) } });

try {
  for (let i = 0; i < 50; i++) { try { await fetch(BASE); break; } catch { await new Promise((r) => setTimeout(r, 200)); } }

  // ---- public pages
  const pages = ['/', '/about/', '/services/', '/services/geotechnical-investigation/', '/services/geophysical-survey/', '/services/borehole-drilling/', '/services/dolomitic-stability/', '/services/laboratory-testing/', '/projects/', '/contact/', '/privacy/', '/thank-you/'];
  for (const p of pages) {
    const res = await req(p);
    const html = await res.text();
    const inlineScript = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)].some(([, a, b]) => b.trim() && !/application\/ld\+json/.test(a));
    ok(res.status === 200 && res.headers.get('content-security-policy')?.includes("script-src 'self'") && !inlineScript && !/<style\b|\sstyle=["']|\son[a-z]+=["']/i.test(html), `${p} renders with strict CSP and no inline code`);
  }
  ok((await req('/services/not-a-service/')).status === 404, 'unknown service returns 404');
  const home = await req('/');
  ok(home.headers.get('netlify-cache-tag') === 'content', 'public pages are CDN-cacheable and tagged for purge');
  ok(home.headers.get('x-frame-options') === 'DENY', 'clickjacking protection header set');

  // ---- studio basics
  const st = await req('/studio/');
  ok(st.status === 200 && st.headers.get('cache-control') === 'no-store' && /noindex/.test(st.headers.get('x-robots-tag') || ''), 'studio page is no-store and noindex');
  ok((await req('/api/studio/content/site/')).status === 401, 'content API refuses requests without a session');
  ok((await studio('login/', { method: 'POST', headers: { origin: 'https://evil.example' }, body: JSON.stringify({ username: EMAIL, password: PASSWORD, code: totp() }) })).status === 403, 'login refuses cross-origin requests');
  ok((await studio('login/', { method: 'POST', body: JSON.stringify({ username: EMAIL, password: PASSWORD, code: '000000' }) })).status === 401, 'login refuses a wrong authenticator code');

  // ---- good login
  const good = await studio('login/', { method: 'POST', body: JSON.stringify({ username: EMAIL, password: PASSWORD, code: totp() }) });
  const setCookie = good.headers.get('set-cookie') || '';
  ok(good.status === 200 && /HttpOnly/i.test(setCookie) && /SameSite=Strict/i.test(setCookie) && /Secure/i.test(setCookie), 'correct login sets an HttpOnly, Secure, SameSite=Strict session cookie');
  const firstCookie = setCookie.split(';')[0];
  ok((await good.json()).mustChange === true, 'first sign-in requires a new password');
  ok((await studio('content/site/', { headers: { cookie: firstCookie } })).status === 403, 'studio content is locked until the password is changed');
  const pw = (cookie, current, next, confirm = next) => studio('password/', { method: 'POST', headers: { cookie }, body: JSON.stringify({ current, next, confirm }) });
  ok((await pw(firstCookie, 'not-the-password', 'Granite Borehole Lantern 47')).status === 400, 'password change needs the correct current password');
  ok((await pw(firstCookie, PASSWORD, 'Ntamu@2027')).status === 400, 'weak new password is rejected');
  ok((await pw(firstCookie, PASSWORD, 'Granite Borehole Lantern 47', 'something else')).status === 400, 'mismatched confirmation is rejected');
  const changed = await pw(firstCookie, PASSWORD, 'Granite Borehole Lantern 47');
  ok(changed.status === 200, 'password can be changed in the studio');
  const cookie = (changed.headers.get('set-cookie') || '').split(';')[0];
  ok((await studio('content/site/', { headers: { cookie: firstCookie } })).status === 401, 'old sessions are signed out after a password change');
  ok((await studio('login/', { method: 'POST', body: JSON.stringify({ username: EMAIL, password: PASSWORD, code: totp() }) })).status === 401, 'the first-sign-in password no longer works');
  ok((await studio('login/', { method: 'POST', body: JSON.stringify({ username: 'admin', password: 'Granite Borehole Lantern 47', code: totp() }) })).status === 200, 'the new password works (username not case-sensitive)');
  const site = await (await studio('content/site/', { headers: { cookie } })).json();
  ok(site.data?.name === 'Ntamu Engineers', 'signed-in user can read content');

  const noHeader = await req('/api/studio/content/site/', { method: 'PUT', headers: { cookie, origin: BASE, 'content-type': 'application/json' }, body: JSON.stringify(site.data) });
  ok(noHeader.status === 403, 'writes without the studio header are blocked (CSRF)');
  const bad = await studio('content/site/', { method: 'PUT', headers: { cookie }, body: JSON.stringify({ ...site.data, whatsapp: '+27 82 abc', formEmail: 'not-an-email' }) });
  ok(bad.status === 422, 'invalid WhatsApp number and email are rejected');
  const saved = await studio('content/site/', { method: 'PUT', headers: { cookie }, body: JSON.stringify({ ...site.data, whatsapp: '27821234567', formEmail: 'enquiries@example.com' }) });
  ok(saved.status === 200, 'valid company details save');
  const after = await (await req('/')).text();
  ok(after.includes('https://wa.me/27821234567'), 'WhatsApp button appears with the number from the studio');
  const forged = cookie.replace(/.$/, (c) => (c === 'A' ? 'B' : 'A'));
  ok((await req('/api/studio/content/site/', { headers: { cookie: forged } })).status === 401, 'tampered session cookie is rejected');

  // ---- contact form
  const contact = await (await req('/contact/')).text();
  const token = contact.match(/name="t" value="([^"]+)"/)?.[1];
  ok(Boolean(token) && /action="\/api\/contact\/"/.test(contact), 'contact form posts to the built-in handler with a signed token');
  const form = (extra = {}) => new URLSearchParams({ t: token, name: 'Test Person', email: 'test@example.com', phone: '012 345 6789', message: 'We need a geotechnical investigation for 40 houses.', consent: 'yes', ...extra });
  ok((await req('/api/contact/', { method: 'POST', headers: { origin: 'https://evil.example', 'content-type': 'application/x-www-form-urlencoded' }, body: form() })).status === 403, 'contact form refuses cross-origin posts');
  await req('/api/contact/', { method: 'POST', headers: { origin: BASE, 'content-type': 'application/x-www-form-urlencoded' }, body: form({ 'company-website': 'spam' }) });
  await new Promise((r) => setTimeout(r, 3100));
  const sent = await req('/api/contact/', { method: 'POST', headers: { origin: BASE, 'content-type': 'application/x-www-form-urlencoded' }, body: form({ name: 'Real Person\r\nBcc: victim@example.com' }) });
  ok(sent.status === 303 && sent.headers.get('location')?.endsWith('/thank-you/'), 'valid enquiry redirects to the thank-you page');
  const enq = await (await studio('enquiries/', { headers: { cookie } })).json();
  ok(enq.data?.length === 1, 'honeypot submission was dropped; real enquiry was saved');
  ok(enq.data?.[0]?.emailed === false && /SMTP/.test(enq.data?.[0]?.emailError || ''), 'without SMTP settings the enquiry is kept and flagged as not emailed');

  // ---- brute force lockout
  let last;
  for (let i = 0; i < 6; i++) last = await studio('login/', { method: 'POST', body: JSON.stringify({ username: EMAIL, password: 'wrong-password', code: totp() }) });
  ok(last.status === 429, 'repeated wrong passwords lock the account');

  const act = await (await studio('activity/', { headers: { cookie } })).json();
  ok(act.data?.some((a) => a.action === 'Updated company details') && act.data?.some((a) => a.action.startsWith('Changed password')), 'changes and password changes are recorded in the activity log');
} catch (err) {
  console.error(err);
  failures += 1;
} finally {
  server.kill();
  rmSync(dataDir, { recursive: true, force: true });
}

if (failures) { console.error(`\n${failures} check(s) failed.\n${serverLog.slice(-2000)}`); process.exit(1); }
console.log('\nAll checks passed.');
