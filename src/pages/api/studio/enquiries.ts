import type { APIRoute } from 'astro';
import { deleteEnquiry, listEnquiries } from '../../../lib/enquiries';
import { audit, guard, json } from '../../../lib/http';

export const prerender = false;

export const GET: APIRoute = async (ctx) => {
  const g = await guard(ctx);
  if (g instanceof Response) return g;
  return json({ data: await listEnquiries() });
};

export const DELETE: APIRoute = async (ctx) => {
  const g = await guard(ctx, true);
  if (g instanceof Response) return g;
  const id = ctx.url.searchParams.get('id') ?? '';
  await deleteEnquiry(id);
  await audit(ctx, g.user, 'Deleted an enquiry');
  return json({ ok: true });
};
