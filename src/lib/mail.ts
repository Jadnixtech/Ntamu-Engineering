// Sends contact-form emails through the company's own mailbox over SMTP.
// Server settings come from environment variables; the recipient comes from the CMS.
import nodemailer from 'nodemailer';

const env = (k: string) => (process.env[k] ?? '').trim();
/** Strip line breaks so nothing can be injected into email headers. */
const oneLine = (s: string) => s.replace(/[\r\n\u2028\u2029]+/g, ' ').trim();

export const mailConfigured = () => Boolean(env('SMTP_HOST') && env('SMTP_USER') && env('SMTP_PASS'));

export async function sendEnquiry(opts: { to: string; replyTo: string; subject: string; text: string }) {
  if (!mailConfigured()) throw new Error('SMTP is not configured');
  const port = Number(env('SMTP_PORT') || 465);
  const transport = nodemailer.createTransport({
    host: env('SMTP_HOST'),
    port,
    secure: port === 465,
    requireTLS: port !== 465,
    auth: { user: env('SMTP_USER'), pass: env('SMTP_PASS') },
    tls: { minVersion: 'TLSv1.2' },
    connectionTimeout: 10_000,
    socketTimeout: 15_000,
  });
  const from = env('SMTP_FROM') || env('SMTP_USER');
  await transport.sendMail({
    from: { name: 'Ntamu Engineers website', address: from },
    to: oneLine(opts.to),
    replyTo: oneLine(opts.replyTo),
    subject: oneLine(opts.subject).slice(0, 150),
    text: opts.text,
  });
}
