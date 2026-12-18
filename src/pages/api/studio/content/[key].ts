import type { APIRoute } from 'astro';
import { getContent, saveContent, schemas, type ContentKey } from '../../../../lib/content';
import { purgeContent } from '../../../../lib/cache';
import { audit, guard, json, readJson } from '../../../../lib/http';

export const prerender = false;

const isKey = (k: string | undefined): k is ContentKey => !!k && k in schemas;
const labels: Record<ContentKey, string> = { site: 'company details', services: 'services', projects: 'projects' };

export const GET: APIRoute = async (ctx) => {
  const g = await guard(ctx);
  if (g instanceof Response) return g;
  if (!isKey(ctx.params.key)) return json({ error: 'Not found' }, 404);
  return json({ data: await getContent(ctx.params.key) });
};

export const PUT: APIRoute = async (ctx) => {
  const g = await guard(ctx, true);
  if (g instanceof Response) return g;
  const key = ctx.params.key;
  if (!isKey(key)) return json({ error: 'Not found' }, 404);
  let body: unknown;
  try { body = await readJson(ctx); } catch { return json({ error: 'Bad request.' }, 400); }
  const result = await saveContent(key, body, g.user);
  if (!result.ok) return json({ error: 'Please fix these fields.', issues: result.issues }, 422);
  await purgeContent();
  await audit(ctx, g.user, `Updated ${labels[key]}`);
  return json({ ok: true, data: result.data });
};
