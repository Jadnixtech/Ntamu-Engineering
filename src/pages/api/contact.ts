// Public contact form handler. Works without JavaScript: a normal form POST that redirects.
import type { APIRoute } from 'astro';
import { z } from 'astro/zod';
import { clientIp, sameOrigin } from '../../lib/auth';
import { getSite } from '../../lib/content';
import { checkFormToken, formRateLimited, saveEnquiry, updateEnquiry } from '../../lib/enquiries';
import { sendEnquiry } from '../../lib/mail';

export const prerender = false;

const field = (max: number) => z.string().trim().max(max);
const schema = z.object({
  name: field(120).min(2),
  company: field(120).default(''),
  email: z.string().trim().email().max(160),
  phone: field(30).regex(/^[0-9 +()\-]{9,30}$/),
  service: field(80).default(''),
  location: field(160).default(''),
  message: field(3000).min(10),
  consent: z.literal('yes'),
});

const back = (ctx: Parameters<APIRoute>[0], path: string) => ctx.redirect(path, 303);

export const POST: APIRoute = async (ctx) => {
  if (!sameOrigin(ctx)) return new Response('Forbidden', { status: 403 });
  const type = ctx.request.headers.get('content-type') ?? '';
  if (!type.includes('application/x-www-form-urlencoded') && !type.includes('multipart/form-data')) return new Response('Unsupported', { status: 415 });
  if (Number(ctx.request.headers.get('content-length') ?? 0) > 20_000) return new Response('Too large', { status: 413 });

  const form = await ctx.request.formData();
  const get = (k: string) => (form.get(k) ?? '').toString();

  // Bots: honeypot filled, or the signed timestamp missing/too fresh. Pretend success, store nothing.
  if (get('company-website') || !(await checkFormToken(get('t')))) return back(ctx, '/thank-you/');
  if (await formRateLimited(clientIp(ctx))) return back(ctx, '/contact/?error=limit#quote');

  const parsed = schema.safeParse(Object.fromEntries(['name', 'company', 'email', 'phone', 'service', 'location', 'message', 'consent'].map((k) => [k, get(k)])));
  if (!parsed.success) return back(ctx, '/contact/?error=invalid#quote');
  const d = parsed.data;

  const site = await getSite();
  const rec = await saveEnquiry({ ...d, emailed: false });
  try {
    await sendEnquiry({
      to: site.formEmail || site.email,
      replyTo: d.email,
      subject: `Website enquiry from ${d.name}${d.service ? ` - ${d.service}` : ''}`,
      text: [
        'New enquiry from the website quote form.',
        '',
        `Name:      ${d.name}`,
        `Company:   ${d.company || '-'}`,
        `Email:     ${d.email}`,
        `Phone:     ${d.phone}`,
        `Service:   ${d.service || 'Not sure yet'}`,
        `Location:  ${d.location || '-'}`,
        '',
        'Message:',
        d.message,
        '',
        '---',
        'Reply to this email to answer the enquirer directly.',
        'The enquiry is also saved in the content studio under Enquiries.',
      ].join('\n'),
    });
    rec.emailed = true;
  } catch (err) {
    console.error('enquiry email failed', err);
    rec.emailError = err instanceof Error ? err.message.slice(0, 200) : 'Send failed';
  }
  await updateEnquiry(rec);
  return back(ctx, '/thank-you/');
};

export const ALL: APIRoute = () => new Response('Method not allowed', { status: 405, headers: { allow: 'POST' } });
