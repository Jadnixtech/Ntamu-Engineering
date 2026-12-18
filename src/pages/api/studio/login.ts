import type { APIRoute } from 'astro';
import { login, sameOrigin } from '../../../lib/auth';
import { audit, json, readJson } from '../../../lib/http';

export const prerender = false;

export const POST: APIRoute = async (ctx) => {
  if (!sameOrigin(ctx) || ctx.request.headers.get('x-studio') !== '1') return json({ error: 'Request blocked.' }, 403);
  let body: { username?: unknown; password?: unknown; code?: unknown };
  try { body = await readJson(ctx, 4_000); } catch { return json({ error: 'Bad request.' }, 400); }
  const username = typeof body.username === 'string' ? body.username.trim().slice(0, 160) : '';
  const password = typeof body.password === 'string' ? body.password.slice(0, 200) : '';
  const code = typeof body.code === 'string' ? body.code.trim().slice(0, 6) : '';
  if (!username || !password) return json({ error: 'Enter your username and password.' }, 400);

  const result = await login(ctx, username, password, code);
  if (!result.ok) return json({ error: result.error }, result.status);
  await audit(ctx, username, 'Signed in');
  return json({ ok: true, mustChange: result.mustChange });
};
