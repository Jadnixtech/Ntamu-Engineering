// Fails the build if any page would break the site's strict Content-Security-Policy:
// inline <script> code, inline style="" attributes, inline <style> blocks or on* handlers.
// JSON-LD (<script type="application/ld+json">) is data, not code, and is allowed.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const walk = (dir) => readdirSync(dir).flatMap((f) => {
  const p = join(dir, f);
  return statSync(p).isDirectory() ? (f === 'studio' ? [] : walk(p)) : p.endsWith('.html') ? [p] : [];
});

const problems = [];
for (const file of walk('dist')) {
  const html = readFileSync(file, 'utf8');
  for (const m of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)) {
    const [, attrs, body] = m;
    if (/type=["']application\/ld\+json["']/i.test(attrs)) continue;
    if (body.trim()) problems.push(`${file}: inline <script>`);
  }
  if (/<style\b/i.test(html)) problems.push(`${file}: inline <style> block`);
  if (/\sstyle=["']/i.test(html)) problems.push(`${file}: style="" attribute`);
  if (/\son[a-z]+=["']/i.test(html)) problems.push(`${file}: inline event handler`);
}

if (problems.length) {
  console.error('CSP check failed:\n' + [...new Set(problems)].join('\n'));
  process.exit(1);
}
console.log('CSP check passed: no inline scripts, styles or handlers.');
