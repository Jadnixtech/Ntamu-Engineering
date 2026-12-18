import type { APIRoute } from 'astro';
import { clearSession, currentUser, sameOrigin } from '../../../lib/auth';
import { audit, json } from '../../../lib/http';

export const prerender = false;

export const POST: APIRoute = async (ctx) => {
  if (!sameOrigin(ctx)) return json({ error: 'Request blocked.' }, 403);
  const s = await currentUser(ctx.cookies);
  clearSession(ctx.cookies);
  if (s) await audit(ctx, s.user, 'Signed out');
  return json({ ok: true });
};
