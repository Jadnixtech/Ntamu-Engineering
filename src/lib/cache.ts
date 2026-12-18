// Public pages are cached on Netlify's CDN and tagged "content".
// Saving in the studio purges that tag so changes show within seconds.
import { purgeCache } from '@netlify/functions';

export const CONTENT_TAG = 'content';

export async function purgeContent() {
  if (process.env.CMS_STORE === 'file') return;
  try { await purgeCache({ tags: [CONTENT_TAG] }); } catch (err) { console.error('cache purge failed', err); }
}
