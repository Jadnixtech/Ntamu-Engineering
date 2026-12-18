// Studio authentication: no third-party login service.
// - Password: scrypt hash only, never the password. First sign-in uses the built-in hash
//   (admin-default.ts); the studio then requires a new password, stored hashed in Netlify Blobs.
// - Optional second factor: 6-digit authenticator-app code (TOTP) when CMS_TOTP_SECRET is set
// - Session: HMAC-signed (auto-generated key in Netlify Blobs), HttpOnly, Secure, SameSite=Strict cookie, 8 hours
// - Brute-force protection: lockout after repeated failures, per IP and per account
import { createHmac, randomBytes, scrypt as scryptCb, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import type { APIContext, AstroCookies } from 'astro';
import { kv } from './store';
import { signingSecret } from './secret';
import { DEFAULT_ADMIN } from './admin-default';

const scrypt = promisify(scryptCb) as (pw: string, salt: Buffer, len: number, opts: object) => Promise<Buffer>;
const SESSION_HOURS = 8;
const MAX_FAILS = 5;
const LOCK_MINUTES = 15;
export const COOKIE = import.meta.env.DEV ? 'ntamu_studio' : '__Host-ntamu_studio';

const env = (k: string) => (process.env[k] ?? '').trim();

const b64u = (b: Buffer | string) => Buffer.from(b).toString('base64url');
const sign = async (data: string) => createHmac('sha256', await signingSecret()).update(data).digest('base64url');
const eq = (a: string, b: string) => {
  const x = Buffer.from(a); const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
};

/** Format: scrypt$N$r$p$saltB64$hashB64 (made by `npm run cms:password`) */
export async function hashPassword(pw: string) {
  const N = 2 ** 15, r = 8, p = 1;
  const salt = randomBytes(16);
  const hash = await scrypt(pw, salt, 64, { N, r, p, maxmem: 128 * N * r * 2 });
  return `scrypt$${N}$${r}$${p}$${salt.toString('base64')}$${hash.toString('base64')}`;
}

async function verifyPassword(pw: string, stored: string) {
  const [alg, N, r, p, salt, hash] = stored.split('$');
  if (alg !== 'scrypt' || !hash) return false;
  const expected = Buffer.from(hash, 'base64');
  const actual = await scrypt(pw, Buffer.from(salt, 'base64'), expected.length, { N: +N, r: +r, p: +p, maxmem: 128 * +N * +r * 2 });
  return timingSafeEqual(actual, expected);
}

// RFC 6238 TOTP (SHA-1, 30 s, 6 digits) - works with Google Authenticator, Microsoft Authenticator, Authy, 1Password
function base32Decode(s: string) {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  let bits = '';
  for (const c of s.replace(/=+$/, '').toUpperCase().replace(/\s/g, '')) {
    const v = alphabet.indexOf(c);
    if (v < 0) throw new Error('Invalid base32');
    bits += v.toString(2).padStart(5, '0');
  }
  const bytes = [];
  for (let i = 0; i + 8 <= bits.length; i += 8) bytes.push(parseInt(bits.slice(i, i + 8), 2));
  return Buffer.from(bytes);
}
export function totp(secretB32: string, step = Math.floor(Date.now() / 30000)) {
  const msg = Buffer.alloc(8);
  msg.writeBigUInt64BE(BigInt(step));
  const h = createHmac('sha1', base32Decode(secretB32)).update(msg).digest();
  const o = h[h.length - 1] & 0xf;
  const code = ((h.readUInt32BE(o) & 0x7fffffff) % 1_000_000).toString().padStart(6, '0');
  return code;
}
function verifyTotp(code: string) {
  const s = env('CMS_TOTP_SECRET');
  if (!s) return true;
  if (!/^\d{6}$/.test(code)) return false;
  const now = Math.floor(Date.now() / 30000);
  return [-1, 0, 1].some((d) => eq(totp(s, now + d), code));
}
export const totpEnabled = () => Boolean(env('CMS_TOTP_SECRET'));

// ---- rate limiting (stored in Netlify Blobs so it works across function instances)
interface Attempts { fails: number; first: number; lockedUntil?: number }
const rlKey = (kind: string, id: string) => `login/${kind}/${createHmac('sha256', 'rl').update(id).digest('hex').slice(0, 32)}`;

async function lockedUntil(keys: string[]) {
  const now = Date.now();
  const recs = await Promise.all(keys.map((k) => kv('security').get<Attempts>(k)));
  return Math.max(0, ...recs.map((r) => (r?.lockedUntil && r.lockedUntil > now ? r.lockedUntil : 0)));
}
async function recordFail(keys: string[]) {
  const now = Date.now();
  await Promise.all(keys.map(async (k) => {
    const r = (await kv('security').get<Attempts>(k)) ?? { fails: 0, first: now };
    const fresh = now - r.first > LOCK_MINUTES * 60_000 ? { fails: 0, first: now } : r;
    fresh.fails += 1;
    if (fresh.fails >= MAX_FAILS) fresh.lockedUntil = now + LOCK_MINUTES * 60_000;
    await kv('security').set(k, fresh);
  }));
}
async function clearFails(keys: string[]) { await Promise.all(keys.map((k) => kv('security').del(k))); }

export function clientIp(ctx: APIContext) {
  return ctx.request.headers.get('x-nf-client-connection-ip') ?? ctx.clientAddress ?? 'unknown';
}

// ---- the admin account
// The first sign-in uses the built-in account in admin-default.ts (or Netlify overrides).
// The studio then requires a new password, which is stored (hashed) in Netlify Blobs.
// Recovery: put a new hash in admin-default.ts and push - a changed value
// replaces the stored password once and again requires a new one at sign-in.
interface Account { username: string; hash: string; mustChange: boolean; sessionVersion: number; bootstrap: string; changedAt?: number }
const fingerprint = (v: string) => createHmac('sha256', 'bootstrap').update(v).digest('hex').slice(0, 24);

async function account(): Promise<Account | null> {
  const username = env('CMS_ADMIN_USERNAME') || DEFAULT_ADMIN.username;
  const envHash = env('CMS_ADMIN_PASSWORD_HASH') || DEFAULT_ADMIN.passwordHash;
  if (!username || !envHash) return null;
  const stored = await kv('security').get<Account>('account/admin');
  const fp = fingerprint(`${username}|${envHash}`);
  if (stored && stored.bootstrap === fp) return stored;
  const fresh: Account = { username, hash: envHash, mustChange: true, sessionVersion: (stored?.sessionVersion ?? 0) + 1, bootstrap: fp };
  await kv('security').set('account/admin', fresh);
  return fresh;
}

const tooMany = (until: number) => ({ ok: false as const, status: 429, error: `Too many attempts. Try again after ${new Date(until).toLocaleTimeString('en-ZA', { hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Johannesburg' })}.` });

export async function login(ctx: APIContext, username: string, password: string, code: string) {
  const acc = await account();
  if (!acc) return { ok: false as const, status: 503, error: 'The studio is not available.' };

  const keys = [rlKey('ip', clientIp(ctx)), rlKey('user', username.toLowerCase())];
  const until = await lockedUntil(keys);
  if (until) return tooMany(until);

  // Always run the hash so response time doesn't reveal whether the username exists.
  const passOk = await verifyPassword(password, acc.hash);
  const ok = eq(username.toLowerCase(), acc.username.toLowerCase()) && passOk && verifyTotp(code);
  if (!ok) {
    await recordFail(keys);
    return { ok: false as const, status: 401, error: 'Username, password or code is incorrect.' };
  }
  await clearFails(keys);
  await setSession(ctx.cookies, acc.username, acc.sessionVersion);
  return { ok: true as const, mustChange: acc.mustChange };
}

const COMMON = ['password', 'admin', 'ntamu', 'engineers', 'qwerty', '123456', 'letmein', 'welcome', 'nduna'];
export function passwordProblem(next: string, username: string) {
  if (next.length < 12) return 'Use at least 12 characters.';
  if (next.length > 200) return 'Use at most 200 characters.';
  if (new Set(next).size < 6) return 'Use a mix of more different characters.';
  const lower = next.toLowerCase();
  if (lower.includes(username.toLowerCase())) return 'Do not include the username.';
  if (COMMON.some((w) => lower.includes(w)) && next.length < 16) return 'That password is too easy to guess. Avoid company names and common words, or make it 16+ characters.';
  return null;
}

export async function changePassword(ctx: APIContext, user: string, current: string, next: string) {
  const acc = await account();
  if (!acc || !eq(acc.username, user)) return { ok: false as const, status: 401, error: 'Signed out. Please sign in again.' };
  const keys = [rlKey('pw', user.toLowerCase()), rlKey('ip', clientIp(ctx))];
  const until = await lockedUntil(keys);
  if (until) return tooMany(until);
  if (!(await verifyPassword(current, acc.hash))) {
    await recordFail(keys);
    return { ok: false as const, status: 400, error: 'Your current password is not correct.' };
  }
  if (await verifyPassword(next, acc.hash)) return { ok: false as const, status: 400, error: 'Choose a password different from the current one.' };
  const problem = passwordProblem(next, user);
  if (problem) return { ok: false as const, status: 400, error: problem };
  await clearFails(keys);
  const updated: Account = { ...acc, hash: await hashPassword(next), mustChange: false, sessionVersion: acc.sessionVersion + 1, changedAt: Date.now() };
  await kv('security').set('account/admin', updated);
  // Every other signed-in browser is signed out; this one gets a fresh session.
  await setSession(ctx.cookies, updated.username, updated.sessionVersion);
  return { ok: true as const };
}

const versionTag = (n: number) => `${env('CMS_SESSION_VERSION') || '1'}.${n}`;

async function setSession(cookies: AstroCookies, user: string, sessionVersion: number) {
  const payload = b64u(JSON.stringify({ u: user, exp: Date.now() + SESSION_HOURS * 3600_000, v: versionTag(sessionVersion) }));
  cookies.set(COOKIE, `${payload}.${await sign(payload)}`, {
    httpOnly: true, secure: !import.meta.env.DEV, sameSite: 'strict', path: '/', maxAge: SESSION_HOURS * 3600,
  });
}
export function clearSession(cookies: AstroCookies) {
  cookies.delete(COOKIE, { path: '/' });
}

export interface SessionUser { user: string; mustChange: boolean }
export async function currentUser(cookies: AstroCookies): Promise<SessionUser | null> {
  const raw = cookies.get(COOKIE)?.value;
  if (!raw) return null;
  const [payload, sig] = raw.split('.');
  if (!payload || !sig) return null;
  try {
    if (!eq(await sign(payload), sig)) return null;
    const { u, exp, v } = JSON.parse(Buffer.from(payload, 'base64url').toString());
    if (typeof u !== 'string' || Date.now() > exp) return null;
    const acc = await account();
    if (!acc || !eq(acc.username, u) || v !== versionTag(acc.sessionVersion)) return null;
    return { user: u, mustChange: acc.mustChange };
  } catch { return null; }
}

/** Same-origin check for every state-changing request (CSRF defence on top of SameSite=Strict). */
export function sameOrigin(ctx: APIContext) {
  const origin = ctx.request.headers.get('origin');
  const host = ctx.request.headers.get('host');
  if (!origin || !host) return false;
  // Compare with the host the browser actually used (an attacker's page cannot change the victim's Host header).
  return origin === `${new URL(ctx.request.url).protocol}//${host}`;
}
