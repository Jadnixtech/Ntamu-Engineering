# Ntamu Engineers website

Website for [ntamuengineers.co.za](https://ntamuengineers.co.za), built with [Astro](https://astro.build), with its own content studio built in.

**How it ships:** files in GitHub → GitHub is connected to Netlify → Netlify builds and serves the site.

Everything runs on Netlify: pages, the content studio, the contact form and the content itself (stored in Netlify Blobs). There is **no other service, plugin or connector**, and the studio needs no setup. The only settings to add are the company mailbox details for sending enquiry emails.

---

## 1. What's in here

```
.github/              CI (audit, builds, security checks) and Dependabot updates
brand/                Original logo artwork (vector PDF)
public/               Files served as-is: _redirects, robots.txt, js-flag.js, og-image.png
public/logo/          Logo variants: colour, white, charcoal, mark
scripts/cms-setup.mjs Creates the studio login values (password hash, secrets, 2FA key)
scripts/check-site.mjs End-to-end checks: pages, CSP, login, lockout, CSRF, contact form
src/data/seed/        Starting content (company details, services, projects) used until the first studio save
src/lib/              Server code: content store, login, sessions, contact form, email
src/pages/            Website pages, /studio/ (content studio) and /api/ (form + studio endpoints)
src/components/       Header, Footer, Hero, WhatsApp button, cards, icons
src/scripts/          motion.js (scroll animations) and studio.js (studio screens)
src/styles/           global.css (website) and studio.css (studio)
src/middleware.ts     Security headers and CDN caching on every page
netlify.toml          Build settings and security headers for static files
```

## 2. How it works

- Every public page is rendered by one Netlify Function and then **cached on Netlify's CDN**, so visitors get fast, cached pages.
- When someone clicks **Save and publish** in the studio, the content is stored in **Netlify Blobs** and the CDN cache is cleared. The change is live within seconds, with no rebuild.
- The repository holds the code and the starting content. Content edited in the studio lives in Netlify Blobs, with the last 30 versions of each section kept as history.

## 3. Run it locally

Needs Node.js 22.12 or newer.

```bash
npm ci                  # install exact versions from package-lock.json
npm run dev             # http://localhost:4321 (content saved to .data/ on your machine)
npm run build:local     # build a local Node server
npm run check           # run the end-to-end security checks against it
npm run build           # the Netlify build (what Netlify runs)
```

To try the studio locally, run `npm run dev` and open `/studio/`; it uses the same built-in account. Local data is kept in `.data/` (git-ignored).

## 4. First deploy: GitHub → Netlify

1. **GitHub**
   - Create a private repository named `ntamu-website` under the company's GitHub account or organisation (the company owns it, not the agency).
   - Push this folder to the `main` branch.
   - Settings → Branches → add a rule for `main`: require a pull request, require the **CI** check to pass, block force pushes.
   - Settings → Code security: turn on Dependabot alerts, secret scanning and push protection.
   - Require two-factor authentication for everyone in the organisation.
2. **Netlify**
   - Add new site → Import from Git → GitHub → choose `ntamu-website`. Netlify reads `netlify.toml`, so the build settings fill themselves in.
   - Turn on two-factor authentication for every Netlify team member.
   - Add the email settings in section 5, deploy, then sign in to the studio straight away and set a new password.
3. **Domain (do not break email)**
   - Netlify → Domain management → add `ntamuengineers.co.za` and `www.ntamuengineers.co.za`.
   - At the DNS provider, change **only** the website records (the apex `A`/`ALIAS` and `www` `CNAME`) to the values Netlify shows.
   - **Leave MX, SPF, DKIM and DMARC records exactly as they are**, or company email stops working. Add a DMARC record if there is none.
   - Netlify issues the HTTPS certificate automatically. Then turn on "Force HTTPS".
4. **After go-live**
   - Submit `https://ntamuengineers.co.za/sitemap.xml` in Google Search Console.
   - Take a full backup of the old WordPress site, then **delete it from the old host**. An abandoned WordPress install is the most common way small sites get hacked.

## 5. Settings

Only the email settings below are needed. Add them in Netlify → Site configuration → Environment variables and mark each as **secret**.

### Content studio login (no setup needed)

The studio works straight after the first deploy, with nothing to add in Netlify:

- **Username and first password are built in.** `src/lib/admin-default.ts` holds the username (`Admin`) and a one-way scrypt hash of the first-sign-in password. The password itself is not in the code, the repository or Netlify.
- **New password on first sign-in.** The studio requires a new password before anything else works, and stores it hashed in Netlify Blobs. Change it any time under **Password**.
- **Signing key created automatically.** The key that signs sign-in sessions is generated on first use and kept in Netlify Blobs.

Sign in and set your own password **as soon as the site is deployed**. Until then, anyone who knows the first password could sign in.

**Forgot the password?** Run `npm run cms:setup`, paste the hash it prints into `src/lib/admin-default.ts`, commit and push. The new value replaces the stored password once, signs everyone out, and the studio asks for a new password at the next sign-in.

Optional Netlify settings (secret, Production only):

| Variable | What it does |
|---|---|
| `CMS_TOTP_SECRET` | Adds a 6-digit authenticator-app code to sign-in (made by `npm run cms:setup`) |
| `CMS_ADMIN_USERNAME`, `CMS_ADMIN_PASSWORD_HASH` | Override the built-in first-sign-in account |
| `CMS_SESSION_SECRET` | Use your own signing key instead of the generated one |
| `CMS_SESSION_VERSION` | Change it (e.g. `1` → `2`) and redeploy to sign everyone out |

### Contact form email (company mailbox)

The form emails each enquiry to the address set in the studio (**Company details → Send contact form enquiries to**). It sends through the company's own mailbox over SMTP; ask the email host for these settings.

| Variable | Example |
|---|---|
| `SMTP_HOST` | `mail.ntamuengineers.co.za` or the host's SMTP server |
| `SMTP_PORT` | `465` (SSL) or `587` (STARTTLS) |
| `SMTP_USER` | `admin@ntamuengineers.co.za` |
| `SMTP_PASS` | The mailbox password or app password |
| `SMTP_FROM` | Optional. The sending address; defaults to `SMTP_USER`. Must be a mailbox the server lets you send from |

Until SMTP is set, enquiries are still saved and shown in the studio under **Enquiries**, marked "Not emailed", and the studio shows a reminder.

## 6. Content studio

**To open it:** click the **©** symbol in the website footer **5 times within 2 seconds**. There is no link to it anywhere, and search engines are told not to index it.

| Section | What you can change |
|---|---|
| Company details | Phone, email, office hours, address and map position, company name, tagline, B-BBEE level, social links, **WhatsApp number and greeting**, and **the email address that receives contact form enquiries** |
| Projects | Add, edit and delete projects; choose which appear on the home page |
| Services | All text on the five service pages: introduction, what's included, standards, process steps, lab tests |
| Enquiries | Every quote request from the website, with email status, reply and delete. Deleted automatically after 180 days |
| Activity log | Every sign-in and change, with time and IP address |
| Password | Change the studio password (current password required) |

**WhatsApp button:** enter the number with country code and no `+` or spaces (e.g. `27821234567`). A green WhatsApp button appears on every page and on the contact page. Clear the number to hide it.

## 7. Security built in

| Measure | Where |
|---|---|
| HTTPS only, HSTS | Netlify + `src/middleware.ts` |
| Strict CSP on every page: only the site's own scripts, styles and fonts | `src/middleware.ts`, `netlify.toml` |
| Clickjacking blocked (`X-Frame-Options: DENY`, `frame-ancestors 'none'`) | `src/middleware.ts` |
| Studio password stored only as an scrypt hash (built-in hash for the first sign-in, then Netlify Blobs); the password itself is never in the repo | `src/lib/auth.ts`, `src/lib/admin-default.ts` |
| Password changeable in the studio: needs the current password, at least 12 characters, rejects common words; signs out all other sessions | `src/lib/auth.ts`, `src/pages/api/studio/password.ts` |
| First sign-in (and any reset) must set a new password before anything else works | `src/lib/auth.ts` |
| Optional authenticator-app code (TOTP) on sign-in | `src/lib/auth.ts` |
| Lockout for 15 minutes after 5 failed sign-ins, per IP and per account | `src/lib/auth.ts` |
| Session cookie: HMAC-signed with an auto-generated key, HttpOnly, Secure, SameSite=Strict, `__Host-` prefix, 8 hours | `src/lib/auth.ts`, `src/lib/secret.ts` |
| Every studio change checks the session, the request origin and a custom header (CSRF) | `src/lib/http.ts` |
| All studio input validated on the server; content shown as text, never as HTML | `src/lib/content.ts`, `src/scripts/studio.js` |
| Contact form: same-origin check, honeypot, signed timing token, 5 per hour per IP, length limits, email header injection blocked, text-only email | `src/pages/api/contact.ts`, `src/lib/mail.ts` |
| No auto-reply to visitors, so the form cannot be used to spam others | `src/pages/api/contact.ts` |
| Studio and API never cached, never indexed | `src/middleware.ts` |
| No third-party requests on page load: fonts self-hosted, map loads only on click | `src/styles/global.css`, `src/pages/contact.astro` |
| Old WordPress paths (`/wp-admin`, `/wp-login.php`, `/xmlrpc.php`, `/wp-json`) redirect home | `public/_redirects` |
| Exact dependency versions, lockfile installs, weekly Dependabot, audit + end-to-end checks in CI | `package.json`, `.github/` |

## 8. Brand

| Token | Value | Source |
|---|---|---|
| Amber | `#FBAC23` | Official logo |
| Charcoal | `#262222` | Official logo |
| Charcoal 2 | `#3D3636` | Official logo |
| Amber text on white | `#9A6400` | Darkened amber for readable small text (5:1 contrast) |

Logo use: **colour** on white, **white** on charcoal or photos, **charcoal** on amber, **mark** (helmet and gear) for the favicon and small spaces. All four are in `public/logo/`, cut from `brand/NE Logo Variations HiRes Vector.pdf`.

## 9. Before launch: open items

- [ ] Straight after the first deploy: sign in to the studio as Admin and set a new password.
- [ ] Add the SMTP variables for the company mailbox and send a test enquiry.
- [ ] In the studio: confirm the phone number (the old site showed both 012 065 0213 and (012) 035 0317), office hours, the enquiry email and the WhatsApp number.
- [ ] Add field photos (see below).
- [ ] Add recent projects (2023 to 2026) with client permission.
- [ ] Add real LinkedIn / Facebook / Instagram links or leave them empty.
- [ ] Have the privacy notice (`src/pages/privacy.astro`) reviewed and add the Information Officer's details.

### Adding photos

Put optimised JPEG/WebP files in `src/assets/photos/` and use Astro's `<Image />` component. Use real site photos with descriptive `alt` text, for example `alt="Percussion drilling rig on a dolomite site in Centurion"`.
