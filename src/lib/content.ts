// Website content: validated, stored in the CMS store, with the repository's
// seed files as the starting point (used until the first save from the studio).
import { z } from 'astro/zod';
import { kv } from './store';
import seedSite from '../data/seed/site.json';
import seedServices from '../data/seed/services.json';
import seedProjects from '../data/seed/projects.json';

const text = (max: number) => z.string().trim().max(max);
const opt = (max: number) => text(max).optional().default('');
const httpsUrl = z.union([z.literal(''), z.string().trim().max(300).url().refine((u) => u.startsWith('https://'), 'Must start with https://')]);

export const siteSchema = z.object({
  name: text(80).min(1),
  tagline: text(140),
  description: text(320),
  phone: text(30).min(5),
  phoneIntl: z.string().trim().regex(/^\+\d{8,15}$/, 'Use international format, e.g. +27120650213'),
  email: z.string().trim().email().max(160),
  formEmail: z.string().trim().email().max(160),
  whatsapp: z.union([z.literal(''), z.string().trim().regex(/^\d{8,15}$/, 'Digits only with country code, e.g. 27821234567')]),
  whatsappMessage: opt(300),
  address: z.object({
    street: text(120), suburb: text(80), city: text(80), postalCode: text(10), province: text(40), country: text(2),
  }),
  geo: z.object({ lat: z.coerce.number().min(-90).max(90), lng: z.coerce.number().min(-180).max(180) }),
  hours: text(120),
  hoursSchema: text(80),
  social: z.object({ linkedin: httpsUrl, facebook: httpsUrl, instagram: httpsUrl }),
  bbbee: text(60),
});

const slug = z.string().trim().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Lowercase letters, numbers and hyphens').max(80);
export const SERVICE_IDS = ['geotechnical-investigation', 'geophysical-survey', 'borehole-drilling', 'dolomitic-stability', 'laboratory-testing'] as const;
export const PROVINCES = ['Gauteng', 'Limpopo', 'Mpumalanga', 'North West', 'Free State', 'KwaZulu-Natal', 'Eastern Cape', 'Western Cape', 'Northern Cape'] as const;

export const serviceSchema = z.object({
  id: z.enum(SERVICE_IDS),
  title: text(80).min(1),
  short: text(30).min(1),
  summary: text(300),
  order: z.coerce.number().int().min(1).max(20),
  icon: z.enum(['geotech', 'geophysics', 'borehole', 'dolomite', 'lab']),
  includes: z.array(text(160)).max(40),
  standards: z.array(text(200)).max(20).default([]),
  tests: z.array(z.object({ name: text(120), note: opt(120) })).max(40).default([]),
  process: z.array(z.object({ step: text(80), text: text(300) })).max(12).default([]),
  seoTitle: opt(90),
  body: text(4000),
});
export const servicesSchema = z.array(serviceSchema).length(SERVICE_IDS.length);

export const projectSchema = z.object({
  id: slug,
  title: text(160).min(1),
  location: text(120).min(1),
  province: z.enum(PROVINCES),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  client: text(160),
  service: z.enum(SERVICE_IDS),
  featured: z.boolean().default(false),
});
export const projectsSchema = z.array(projectSchema).max(500)
  .refine((list) => new Set(list.map((p) => p.id)).size === list.length, 'Each project needs a unique id');

export type Site = z.infer<typeof siteSchema>;
export type Service = z.infer<typeof serviceSchema>;
export type Project = z.infer<typeof projectSchema>;

export const schemas = { site: siteSchema, services: servicesSchema, projects: projectsSchema } as const;
export type ContentKey = keyof typeof schemas;
const seeds = { site: seedSite, services: seedServices, projects: seedProjects };

async function load<K extends ContentKey>(key: K): Promise<z.infer<(typeof schemas)[K]>> {
  let stored: unknown = null;
  try { stored = await kv('content').get(key); } catch (err) { console.error(`content: store read failed for ${key}`, err); }
  const parsed = schemas[key].safeParse(stored ?? seeds[key]);
  if (parsed.success) return parsed.data as never;
  console.error(`content: stored ${key} invalid, using seed`, parsed.error.issues);
  return schemas[key].parse(seeds[key]) as never;
}

export const getSite = () => load('site');
export const getServices = async () => (await load('services')).sort((a, b) => a.order - b.order);
export const getProjects = async () => (await load('projects')).sort((a, b) => b.date.localeCompare(a.date));
export const getContent = (key: ContentKey) => load(key);

const HISTORY_KEEP = 30;
export async function saveContent(key: ContentKey, data: unknown, user: string) {
  const parsed = schemas[key].safeParse(data);
  if (!parsed.success) return { ok: false as const, issues: parsed.error.issues.slice(0, 10).map((i) => `${i.path.join('.') || key}: ${i.message}`) };
  const store = kv('content');
  const previous = await store.get(key);
  if (previous) {
    await store.set(`history/${key}/${Date.now()}`, { by: user, data: previous });
    const old = (await store.list(`history/${key}/`)).sort().slice(0, -HISTORY_KEEP);
    await Promise.all(old.map((k) => store.del(k)));
  }
  await store.set(key, parsed.data);
  return { ok: true as const, data: parsed.data };
}

/** Paragraphs from plain text (blank line = new paragraph). Rendered as text, never as HTML. */
export const paragraphs = (body: string) => body.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);
