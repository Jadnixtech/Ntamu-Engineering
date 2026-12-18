import type { APIRoute } from 'astro';
import { getServices } from '../lib/content';

export const prerender = false;

export const GET: APIRoute = async ({ site }) => {
  const services = await getServices();
  const paths = ['/', '/about/', '/services/', ...services.map((s) => `/services/${s.id}/`), '/projects/', '/contact/', '/privacy/'];
  const base = (site ?? new URL('https://ntamuengineers.co.za')).origin;
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${paths.map((p) => `  <url><loc>${base}${p}</loc></url>`).join('\n')}
</urlset>`;
  return new Response(xml, { headers: { 'content-type': 'application/xml; charset=utf-8' } });
};
