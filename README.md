# Ntamu Engineers website

Static website for [ntamuengineers.co.za](https://ntamuengineers.co.za), built with [Astro](https://astro.build).

**How it ships:** files in GitHub → GitHub is connected to Netlify → Netlify builds and serves the site.

There is no database, no server code and no public login page, so there is very little to attack or patch.

---

## 1. What's in here

```
.github/            CI checks (build + dependency audit) and Dependabot updates
brand/              Original logo artwork (vector PDF)
public/             Files served as-is: _redirects, robots.txt, js-flag.js, og-image.png
public/logo/        Logo variants cut from the vector PDF: colour, white, charcoal, mark
public/studio/      Hidden content editor (Decap CMS) - config.yml lives here
scripts/            copy-cms.mjs (self-hosts the CMS) and check-csp.mjs (build guard)
src/content/        Editable content: services/*.md and projects/*.md
src/data/site.json  Phone, email, address, hours, social links - edit in one place
src/components/     Header, Footer, Hero, cards, CTA band, icons
src/layouts/        Page shell (meta tags, structured data, header, footer)
src/pages/          Routes: /, /about/, /services/, /services/<slug>/, /projects/, /contact/, /privacy/
src/scripts/        motion.js - scroll animations and small interactions
src/styles/         global.css - brand tokens, layout, animation classes
netlify.toml        Build settings and security headers
```

## 2. Run it locally

Needs Node.js 22.12 or newer.

```bash
npm ci          # install exact versions from package-lock.json
npm run dev     # http://localhost:4321
npm run build   # production build into dist/, then the CSP safety check
```

## 3. First deploy: GitHub → Netlify

1. **GitHub**
   - Create a private repository named `ntamu-website` under the company's GitHub account or organisation (the company owns it, not the agency).
   - Push this folder to the `main` branch.
   - Settings → Branches → add a rule for `main`: require a pull request, require the **CI** check to pass, block force pushes.
   - Settings → Code security: turn on Dependabot alerts, secret scanning and push protection.
   - Require two-factor authentication for everyone in the organisation.
2. **Netlify**
   - Add new site → Import from Git → GitHub → choose `ntamu-website`. Netlify reads `netlify.toml`, so the build settings fill themselves in.
   - Site configuration → Forms: enable form detection. Add a notification email for the **quote** form.
   - Turn on two-factor authentication for every Netlify team member.
3. **Domain (do not break email)**
   - Netlify → Domain management → add `ntamuengineers.co.za` and `www.ntamuengineers.co.za`.
   - At the DNS provider, change **only** the website records (the apex `A`/`ALIAS` and `www` `CNAME`) to the values Netlify shows.
   - **Leave MX, SPF, DKIM and DMARC records exactly as they are**, or company email stops working. Add a DMARC record if there is none.
   - Netlify issues the HTTPS certificate automatically. Then turn on "Force HTTPS".
4. **After go-live**
   - Submit `https://ntamuengineers.co.za/sitemap-index.xml` in Google Search Console.
   - Take a full backup of the old WordPress site, then **delete it from the old host**. An abandoned WordPress install is the most common way small sites get hacked.

Every pull request gets a Netlify **Deploy Preview** link to check before merging. Rollback is one click under Deploys.

## 4. Content editing (hidden CMS)

Editors use [Decap CMS](https://decapcms.org) at `/studio/`. There is no link to it anywhere on the site.

**To open it:** click the **©** symbol in the footer **5 times within 2 seconds**.

Every save becomes a commit in GitHub. With the editorial workflow on, an edit opens a pull request with a Deploy Preview, and **Publish** merges it to `main`, which makes Netlify rebuild the site.

### One-time setup

1. GitHub → Settings → Developer settings → OAuth Apps → New OAuth App
   - Homepage URL: `https://ntamuengineers.co.za`
   - Authorization callback URL: `https://api.netlify.com/auth/done`
2. Netlify → Site configuration → Access & security → OAuth → Install provider → **GitHub**, paste the Client ID and Client Secret.
3. In `public/studio/config.yml`, replace `OWNER` in `repo: OWNER/ntamu-website` with the GitHub account or organisation name.
4. Give each editor a GitHub account (2FA on) with **write** access to the repository. Nobody else can save.

### Security notes

- The 5-click trigger only hides the door. The lock is GitHub sign-in, 2FA and repository permissions.
- `/studio/*` is served with `noindex` and its own Content-Security-Policy (`netlify.toml`), so the strict policy on the public site is unaffected.
- The CMS script is copied from `node_modules` at build time (`scripts/copy-cms.mjs`) and served from our own domain, not a public CDN.
- Remove editors' repository access when they leave.

## 5. Editing without the CMS

- **Contact details, hours, social links, WhatsApp:** `src/data/site.json`. Empty social or WhatsApp values are hidden automatically.
- **A new project:** copy any file in `src/content/projects/`, rename it, change the fields. `featured: true` puts it on the home page.
- **Service text:** `src/content/services/<service>.md`.

## 6. Brand

| Token | Value | Source |
|---|---|---|
| Amber | `#FBAC23` | Official logo |
| Charcoal | `#262222` | Official logo |
| Charcoal 2 | `#3D3636` | Official logo |
| Amber text on white | `#9A6400` | Darkened amber for readable small text (5:1 contrast) |

Logo use: **colour** on white, **white** on charcoal or photos, **charcoal** on amber, **mark** (helmet and gear) for the favicon and small spaces. All four are in `public/logo/`, cut from `brand/NE Logo Variations HiRes Vector.pdf`.

## 7. Security built in

| Measure | Where |
|---|---|
| HTTPS only, HSTS | Netlify + `netlify.toml` |
| Strict CSP: only our own scripts, styles and fonts; maps iframe from google.com only | `netlify.toml` |
| Build fails if any page has inline script, inline style or `on…=` handlers | `scripts/check-csp.mjs` |
| Clickjacking blocked (`X-Frame-Options: DENY`, `frame-ancestors 'none'`) | `netlify.toml` |
| No third-party requests on page load: fonts self-hosted, map loads only on click | `src/styles/global.css`, `src/pages/contact.astro` |
| Form posts to Netlify over HTTPS (POST), honeypot field, Netlify spam filtering, POPIA consent | `src/pages/contact.astro` |
| Old WordPress paths (`/wp-admin`, `/wp-login.php`, `/xmlrpc.php`, `/wp-json`) redirect home | `public/_redirects` |
| Exact dependency versions, lockfile installs, weekly Dependabot, audit in CI | `package.json`, `.github/` |

Optional: Netlify can add reCAPTCHA to the form (`data-netlify-recaptcha`). If you turn it on, add `https://www.google.com/recaptcha/` and `https://www.gstatic.com/recaptcha/` to `script-src` and `frame-src` in the CSP.

## 8. Before launch: open items

- [ ] Confirm the correct phone number (the old site showed both 012 065 0213 and (012) 035 0317), email and office hours in `src/data/site.json`.
- [ ] Add field photos (see below).
- [ ] Add recent projects (2023 to 2026) with client permission.
- [ ] Add real LinkedIn / Facebook / Instagram links or leave them empty.
- [ ] Have the privacy notice (`src/pages/privacy.astro`) reviewed and add the Information Officer's details.
- [ ] Set `OWNER` in `public/studio/config.yml`.

### Adding photos

Put optimised JPEG/WebP files in `src/assets/photos/` and use Astro's `<Image />` component, which creates responsive, compressed versions at build time. Use real site photos with descriptive `alt` text, for example `alt="Percussion drilling rig on a dolomite site in Centurion"`.
