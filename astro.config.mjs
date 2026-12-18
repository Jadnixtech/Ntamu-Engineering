// @ts-check
import { defineConfig } from 'astro/config';
import netlify from '@astrojs/netlify';
import node from '@astrojs/node';

// Pages are rendered by a Netlify Function so the built-in content studio can
// change them without a rebuild. Netlify's CDN caches every public page and the
// studio purges that cache on save, so visitors still get CDN-speed pages.
// LOCAL_SERVER=1 builds a plain Node server instead, for testing on your machine.
const local = process.env.LOCAL_SERVER === '1';

// Local development only: read studio secrets from a git-ignored .env file if present.
if (!process.env.NETLIFY) { try { process.loadEnvFile('.env'); } catch { /* no .env */ } }

export default defineConfig({
  site: 'https://ntamuengineers.co.za',
  output: 'server',
  trailingSlash: 'always',
  adapter: local ? node({ mode: 'standalone' }) : netlify({ imageCDN: false }),
  security: { checkOrigin: true },
  build: {
    // Never inline CSS or JS, so the strict Content-Security-Policy works without 'unsafe-inline'.
    inlineStylesheets: 'never',
  },
  vite: {
    build: { assetsInlineLimit: 0 },
  },
});
