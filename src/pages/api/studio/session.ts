import type { APIRoute } from 'astro';
import { currentUser, totpEnabled } from '../../../lib/auth';
import { json } from '../../../lib/http';
import { mailConfigured } from '../../../lib/mail';

export const prerender = false;

export const GET: APIRoute = async (ctx) => {
  const s = await currentUser(ctx.cookies);
  return json({ user: s?.user ?? null, mustChange: s?.mustChange ?? false, totp: totpEnabled(), mail: s ? mailConfigured() : undefined });
};
