// Copies the self-hosted Decap CMS bundle into public/studio/cms/ so the CMS
// loads from our own domain (no third-party CDN at runtime).
import { cpSync, mkdirSync, readdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';

const src = 'node_modules/decap-cms/dist';
const dest = 'public/studio/cms';
rmSync(dest, { recursive: true, force: true });
mkdirSync(dest, { recursive: true });
const files = readdirSync(src).filter((f) => f.endsWith('decap-cms.js'));
for (const f of files) cpSync(join(src, f), join(dest, f));
console.log(`copy-cms: ${files.length} files -> ${dest}`);
