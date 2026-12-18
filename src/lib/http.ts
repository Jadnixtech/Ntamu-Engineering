import type { APIContext } from 'astro';
import { currentUser, sameOrigin, clientIp } from './auth';
import { kv } from './store';

export const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  });

/** Guards a studio API route: valid session, same origin and the studio's custom header for writes. */
export async function guard(ctx: APIContext, write = false, allowMustChange = false): Promise<{ user: string } | Response> {
  const session = await currentUser(ctx.cookies);
  if (!session) return json({ error: 'Signed out. Please sign in again.' }, 401);
  if (write && (!sameOrigin(ctx) || ctx.request.headers.get('x-studio') !== '1')) return json({ error: 'Request blocked.' }, 403);
  if (session.mustChange && !allowMustChange) return json({ error: 'Please set a new password first.', mustChange: true }, 403);
  return { user: session.user };
}

export async function readJson(ctx: APIContext, maxBytes = 512_000) {
  const len = Number(ctx.request.headers.get('content-length') ?? 0);
  if (len > maxBytes) throw new Error('Too large');
  const body = await ctx.request.text();
  if (body.length > maxBytes) throw new Error('Too large');
  return JSON.parse(body);
}

export interface AuditEntry { at: number; user: string; action: string; ip: string }
export async function audit(ctx: APIContext, user: string, action: string) {
  const store = kv('audit');
  const log = (await store.get<AuditEntry[]>('log')) ?? [];
  log.unshift({ at: Date.now(), user, action, ip: clientIp(ctx) });
  await store.set('log', log.slice(0, 300));
}
