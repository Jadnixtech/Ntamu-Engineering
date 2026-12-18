// @ts-check
import { defineConfig } from 'astro/config';
import sitemap from '@astrojs/sitemap';

// Static output only: no server, no database, nothing to patch at runtime.
export default defineConfig({
  site: 'https://ntamuengineers.co.za',
  trailingSlash: 'always',
  integrations: [
    sitemap({
      filter: (page) => !page.includes('/thank-you/') && !page.includes('/studio/'),
    }),
  ],
  build: {
    // Never inline CSS or JS into the HTML, so the strict Content-Security-Policy
    // in netlify.toml (style-src 'self'; script-src 'self') works without 'unsafe-inline'.
    inlineStylesheets: 'never',
    format: 'directory',
  },
  vite: {
    build: { assetsInlineLimit: 0 },
  },
});
