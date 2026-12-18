import type { APIRoute } from 'astro';
import { changePassword } from '../../../lib/auth';
import { audit, guard, json, readJson } from '../../../lib/http';

export const prerender = false;

export const POST: APIRoute = async (ctx) => {
  const g = await guard(ctx, true, true);
  if (g instanceof Response) return g;
  let body: { current?: unknown; next?: unknown; confirm?: unknown };
  try { body = await readJson(ctx, 4_000); } catch { return json({ error: 'Bad request.' }, 400); }
  const current = typeof body.current === 'string' ? body.current : '';
  const next = typeof body.next === 'string' ? body.next : '';
  if (!current || !next) return json({ error: 'Fill in all the fields.' }, 400);
  if (next !== body.confirm) return json({ error: 'The new passwords do not match.' }, 400);
  const result = await changePassword(ctx, g.user, current, next);
  if (!result.ok) return json({ error: result.error }, result.status);
  await audit(ctx, g.user, 'Changed password (other sessions signed out)');
  return json({ ok: true });
};
