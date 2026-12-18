// Key-value storage for the CMS.
// On Netlify: Netlify Blobs (built into the platform, no extra service or connector).
// Locally (CMS_STORE=file): JSON files in .data/ so the CMS can be tested offline.
import { getStore } from '@netlify/blobs';
import { mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

export interface KV {
  get<T>(key: string): Promise<T | null>;
  set(key: string, value: unknown): Promise<void>;
  del(key: string): Promise<void>;
  list(prefix: string): Promise<string[]>;
}

const useFile = () => process.env.CMS_STORE === 'file';
const safe = (key: string) => {
  if (!/^[a-z0-9/_.-]+$/i.test(key) || key.includes('..')) throw new Error('Invalid key');
  return key;
};

function fileStore(name: string): KV {
  const base = join(process.cwd(), '.data', name);
  const path = (k: string) => join(base, `${encodeURIComponent(safe(k))}.json`);
  return {
    async get(key) {
      try { return JSON.parse(await readFile(path(key), 'utf8')); } catch { return null; }
    },
    async set(key, value) {
      await mkdir(base, { recursive: true });
      await writeFile(path(key), JSON.stringify(value));
    },
    async del(key) { await rm(path(key), { force: true }); },
    async list(prefix) {
      try {
        return (await readdir(base))
          .filter((f) => f.endsWith('.json'))
          .map((f) => decodeURIComponent(f.slice(0, -5)))
          .filter((k) => k.startsWith(prefix));
      } catch { return []; }
    },
  };
}

function blobStore(name: string): KV {
  const store = getStore({ name, consistency: 'strong' });
  return {
    async get(key) { return (await store.get(safe(key), { type: 'json' })) ?? null; },
    async set(key, value) { await store.setJSON(safe(key), value); },
    async del(key) { await store.delete(safe(key)); },
    async list(prefix) {
      const { blobs } = await store.list({ prefix: safe(prefix) });
      return blobs.map((b) => b.key);
    },
  };
}

const cache = new Map<string, KV>();
export function kv(name: 'content' | 'security' | 'enquiries' | 'audit'): KV {
  if (!cache.has(name)) cache.set(name, useFile() ? fileStore(name) : blobStore(name));
  return cache.get(name)!;
}
