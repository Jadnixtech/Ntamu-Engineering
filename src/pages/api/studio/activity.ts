import type { APIRoute } from 'astro';
import { guard, json, type AuditEntry } from '../../../lib/http';
import { kv } from '../../../lib/store';

export const prerender = false;

export const GET: APIRoute = async (ctx) => {
  const g = await guard(ctx);
  if (g instanceof Response) return g;
  return json({ data: (await kv('audit').get<AuditEntry[]>('log')) ?? [] });
};
