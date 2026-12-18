import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { z } from 'astro/zod';

const services = defineCollection({
  loader: glob({ pattern: '**/*.md', base: './src/content/services' }),
  schema: z.object({
    title: z.string(),
    short: z.string(),
    summary: z.string(),
    order: z.number(),
    icon: z.enum(['geotech', 'geophysics', 'borehole', 'dolomite', 'lab']),
    includes: z.array(z.string()),
    standards: z.array(z.string()).default([]),
    tests: z.array(z.object({ name: z.string(), note: z.string().optional() })).default([]),
    process: z.array(z.object({ step: z.string(), text: z.string() })).default([]),
    projectTag: z.string().optional(),
    seoTitle: z.string().optional(),
  }),
});

const projects = defineCollection({
  loader: glob({ pattern: '**/*.md', base: './src/content/projects' }),
  schema: z.object({
    title: z.string(),
    location: z.string(),
    province: z.enum(['Gauteng', 'Limpopo', 'Mpumalanga', 'North West', 'Free State', 'KwaZulu-Natal', 'Eastern Cape', 'Western Cape', 'Northern Cape']),
    date: z.coerce.date(),
    client: z.string(),
    service: z.enum(['geotechnical-investigation', 'geophysical-survey', 'borehole-drilling', 'dolomitic-stability', 'laboratory-testing']),
    featured: z.boolean().default(false),
  }),
});

export const collections = { services, projects };
