// Security and caching headers for every server-rendered response.
// (netlify.toml sets the same security headers for static files.)
import { defineMiddleware } from 'astro:middleware';
import { CONTENT_TAG } from './lib/cache';
import { getProjects, getServices, getSite } from './lib/content';

const CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self'",
  "img-src 'self' data:",
  "font-src 'self'",
  "connect-src 'self'",
  'frame-src https://www.google.com',
  "form-action 'self'",
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "object-src 'none'",
  'upgrade-insecure-requests',
].join('; ');

export const onRequest = defineMiddleware(async (ctx, next) => {
  // One content read per request, shared by every component on the page.
  const memo: Record<string, Promise<unknown>> = {};
  const once = <T,>(k: string, f: () => Promise<T>) => () => (memo[k] ??= f()) as Promise<T>;
  ctx.locals.cms = { site: once('site', getSite), services: once('services', getServices), projects: once('projects', getProjects) };

  const res = await next();
  const h = res.headers;
  const path = ctx.url.pathname;

  h.set('Content-Security-Policy', CSP);
  h.set('X-Content-Type-Options', 'nosniff');
  h.set('X-Frame-Options', 'DENY');
  h.set('Referrer-Policy', 'strict-origin-when-cross-origin');
  h.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=(), usb=()');
  h.set('Cross-Origin-Opener-Policy', 'same-origin');
  if (!import.meta.env.DEV) h.set('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');

  const isPrivate = path.startsWith('/studio') || path.startsWith('/api/');
  if (isPrivate) {
    h.set('Cache-Control', 'no-store');
    h.set('X-Robots-Tag', 'noindex, nofollow');
  } else if (ctx.request.method === 'GET' && res.status === 200 && !h.has('Cache-Control')) {
    // Browsers always revalidate; Netlify's CDN keeps the page until the studio purges it.
    h.set('Cache-Control', 'public, max-age=0, must-revalidate');
    h.set('Netlify-CDN-Cache-Control', 'public, durable, s-maxage=604800, stale-while-revalidate=86400');
    h.set('Netlify-Cache-Tag', CONTENT_TAG);
  }
  return res;
});
