import { createHmac, randomUUID } from 'node:crypto';
import { kv } from './store';
import { signingSecret } from './secret';


/** A signed timestamp put in the form. Rejects posts that never loaded the page, or arrive too fast to be human. */
export async function formToken() {
  const t = Date.now().toString(36);
  return `${t}.${createHmac('sha256', `form:${await signingSecret()}`).update(t).digest('base64url').slice(0, 22)}`;
}
export async function checkFormToken(token: string, minMs = 3000) {
  const [t, sig] = (token || '').split('.');
  if (!t || !sig) return false;
  const expected = createHmac('sha256', `form:${await signingSecret()}`).update(t).digest('base64url').slice(0, 22);
  if (expected !== sig) return false;
  return Date.now() - parseInt(t, 36) >= minMs;
}

export interface Enquiry {
  id: string; at: number; name: string; company: string; email: string; phone: string;
  service: string; location: string; message: string; emailed: boolean; emailError?: string;
}

const RETAIN_DAYS = 180;

export async function saveEnquiry(e: Omit<Enquiry, 'id' | 'at'>) {
  const at = Date.now();
  const id = `${at.toString(36)}-${randomUUID().slice(0, 8)}`;
  const rec: Enquiry = { id, at, ...e };
  await kv('enquiries').set(`e/${id}`, rec);
  return rec;
}
export async function updateEnquiry(rec: Enquiry) { await kv('enquiries').set(`e/${rec.id}`, rec); }

export async function listEnquiries() {
  const store = kv('enquiries');
  const keys = (await store.list('e/')).sort().reverse();
  const cutoff = Date.now() - RETAIN_DAYS * 86400_000;
  const out: Enquiry[] = [];
  for (const k of keys) {
    const rec = await store.get<Enquiry>(k);
    if (!rec) continue;
    if (rec.at < cutoff) { await store.del(k); continue; } // POPIA: don't keep enquiries forever
    out.push(rec);
  }
  return out;
}
export async function deleteEnquiry(id: string) {
  if (!/^[a-z0-9-]{6,40}$/.test(id)) return;
  await kv('enquiries').del(`e/${id}`);
}

/** Simple per-IP limit for the public form: 5 per hour. */
export async function formRateLimited(ip: string) {
  const key = `form/${createHmac('sha256', 'rl').update(ip).digest('hex').slice(0, 32)}`;
  const now = Date.now();
  const rec = (await kv('security').get<{ n: number; first: number }>(key)) ?? { n: 0, first: now };
  const cur = now - rec.first > 3600_000 ? { n: 0, first: now } : rec;
  cur.n += 1;
  await kv('security').set(key, cur);
  return cur.n > 5;
}
