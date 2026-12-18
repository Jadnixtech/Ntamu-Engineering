// The key that signs studio sessions and form tokens.
// Created automatically on first use (48 random bytes) and kept in Netlify Blobs,
// so it is never in the code and needs no setup. CMS_SESSION_SECRET in Netlify,
// if set, takes priority. Deleting the stored key signs everyone out.
import { randomBytes } from 'node:crypto';
import { kv } from './store';

let cached: string | null = null;

export async function signingSecret(): Promise<string> {
  const fromEnv = (process.env.CMS_SESSION_SECRET ?? '').trim();
  if (fromEnv.length >= 32) return fromEnv;
  if (cached) return cached;
  const store = kv('security');
  let value = await store.get<string>('secret/signing');
  if (typeof value !== 'string' || value.length < 32) {
    value = randomBytes(48).toString('base64url');
    await store.set('secret/signing', value);
    // Read back so concurrent first requests on different instances settle on one key.
    value = (await store.get<string>('secret/signing')) ?? value;
  }
  cached = value;
  return value;
}
