# Deploying SIGMA

SIGMA is a static-first Next.js app with no database, API routes, cron jobs, or server secrets. Deployment is: build the Next.js app, serve it over HTTPS, and install it from the browser.

This guide covers:

1. Pre-flight checks
2. Deploying with GitHub + Vercel
3. Deploying with the Vercel CLI
4. Attaching a Hostinger domain
5. Post-deploy verification
6. Troubleshooting and rollback

---

## 1. Pre-flight checks

From the project root:

```bash
npm ci
npm run check
npm run build
npm run start
```

Open <http://localhost:3000> and confirm the production build works. The service worker only registers in production, so always test PWA/offline/notification behavior with `build` + `start`, not `next dev`.

Checklist:

- [ ] `npm run check` passes.
- [ ] Onboarding completes and data survives a reload.
- [ ] A task with a reminder fires while SIGMA is open.
- [ ] Offline reload shows the app shell and saved tasks.
- [ ] `npm run build` produces no errors.
- [ ] You have a GitHub/GitLab/Bitbucket repository (optional for CLI deploys) and a Vercel account.
- [ ] You have a domain at Hostinger (optional).

> Node.js 20.9+ is required. Vercel's default Node 22.x is fine. The `engines` field in `package.json` declares the minimum.

---

## 2. Deploy with GitHub + Vercel (recommended)

### 2.1 Push the project

The folder may not be a git repository yet:

```bash
git init
git add .
git commit -m "SIGMA v1"
git branch -M main
git remote add origin https://github.com/<you>/<repo>.git
git push -u origin main
```

`.env.local`, `node_modules`, `.next`, and `.vercel` are already ignored.

### 2.2 Import in Vercel

1. Sign in at <https://vercel.com>.
2. **Add New → Project**.
3. Import the repository.
4. Keep the detected settings:

   | Setting | Value |
   | --- | --- |
   | Framework Preset | Next.js |
   | Root Directory | `./` |
   | Install Command | `npm ci` (or default) |
   | Build Command | `npm run build` |
   | Output Directory | `.next` (default) |
   | Node.js Version | 22.x (or 20.9+) |

5. No environment variables are required. See [Environment variables](#5-environment-variables) for the optional canonical URL.
6. Click **Deploy**.

Every push to `main` produces a production deployment. Pull requests get preview URLs. Preview URLs work, but PWA installation and notification permissions are per-origin; test production on the final domain.

### 2.3 First production smoke test

On the `*.vercel.app` URL:

- Load the app in a private window.
- Complete onboarding.
- Reload; data should persist.
- Add a reminder 1–2 minutes ahead and keep the tab open.
- Install the PWA from the browser.
- Check `/manifest.webmanifest` and `/sw.js` return `200`.

Note: on iPhone, web push works on the `*.vercel.app` origin too, but installing from the final custom domain is cleaner because notification permissions are tied to the origin.

---

## 3. Deploy with the Vercel CLI

Useful for one-off deploys without a Git repository.

```bash
npx vercel login
npx vercel          # preview deployment, links the folder
npx vercel --prod   # production deployment
```

The CLI asks for scope and project name on first run. Accept the detected Next.js defaults. The linked project is recorded in `.vercel/` (ignored by git).

To pull the project settings later:

```bash
npx vercel link
npx vercel env pull .env.local
```

---

## 4. Attach a Hostinger domain

You can buy or transfer a domain at Hostinger, but any registrar works. These steps assume the domain's DNS is managed by **Hostinger nameservers** (the default) and you will add individual records. This keeps Hostinger email working.

### 4.1 Add the domain in Vercel

1. Open the project → **Settings → Domains**.
2. Enter the apex domain, e.g. `sigma.example.com`.
3. Add it. When Vercel offers to add `www.sigma.example.com` and redirect it, accept the recommended option.
4. Vercel shows the DNS records to create. **Always copy the exact values shown in your dashboard** — Vercel can change them. As of 2026, the standard values are:

   | Type | Name / Host | Value | TTL |
   | --- | --- | --- | --- |
   | A | `@` | `76.76.21.21` | 3600 (or default) |
   | CNAME | `www` | `cname.vercel-dns.com` | 3600 (or default) |

   If Vercel asks you to verify ownership of a domain already in use elsewhere, it also shows a TXT record such as:

   | Type | Name / Host | Value |
   | --- | --- | --- |
   | TXT | `_vercel` | `vercel=...` (copy exactly) |

5. Leave the Vercel domain page open. It will keep checking DNS.

### 4.2 Edit DNS at Hostinger

1. Sign in to [Hostinger hPanel](https://hpanel.hostinger.com).
2. Go to **Domains → Domain portfolio** (or **Domains**).
3. Click **Manage** next to your domain.
4. Open **DNS / Nameservers** → **DNS Records** (the exact label varies slightly).
5. Remove conflicting records:
   - Delete existing **A** or **AAAA** records for `@` that point to Hostinger parking or another host.
   - Delete existing **CNAME** records for `www` that point elsewhere.
   - **Keep MX and TXT records** if you use Hostinger email or other services.
6. Add the records from Vercel:

   | Type | Name | Points to | TTL |
   | --- | --- | --- | --- |
   | A | `@` | `76.76.21.21` | 3600 |
   | CNAME | `www` | `cname.vercel-dns.com` | 3600 |

   Hostinger usually adds the trailing dot automatically. Do not include `https://` or a path in the value.

7. Save each record.
8. Return to Vercel and click **Refresh** next to the domain.

### 4.3 Wait for verification and SSL

- DNS propagation is usually minutes, but can take up to 48 hours.
- Vercel issues a free TLS certificate automatically once DNS is correct.
- Both `https://example.com` and `https://www.example.com` should work; Vercel redirects one to the other based on the option you chose.
- Do not enable a third-party proxy (for example a Cloudflare orange-cloud proxy) in front of Vercel during initial setup; it can block certificate issuance.

### 4.4 Alternative: use Vercel nameservers

Instead of individual records, you can delegate the whole DNS zone to Vercel:

| Type | Value |
| --- | --- |
| NS | `ns1.vercel-dns.com` |
| NS | `ns2.vercel-dns.com` |

At Hostinger: **DNS / Nameservers → Change nameservers → Use custom nameservers**. Then recreate any email/verification records in Vercel's DNS panel. This is only recommended if you are comfortable moving all DNS management to Vercel. For most people, the A + CNAME method above is simpler and preserves Hostinger email.

---

## 5. Environment variables

SIGMA needs **no environment variables**.

Optional:

| Name | Environments | Value | Why |
| --- | --- | --- | --- |
| `NEXT_PUBLIC_SITE_URL` | Production | `https://sigma.example.com` | Canonical URL for `metadataBase`, Open Graph, and Twitter cards. |

Set it in Vercel → **Settings → Environment Variables → Production**, then **redeploy**. `NEXT_PUBLIC_*` values are inlined at build time, so changing one requires a new deployment.

If unset, the app falls back to Vercel's production URL (`VERCEL_PROJECT_PRODUCTION_URL`) and finally `http://localhost:3000`. Previews use their deployment URL only when the production override is absent; if you set the production URL globally, preview social metadata points at production. That is usually fine.

Do **not** add Supabase or VAPID keys unless you implement those features. They are not read by v1. See the upgrade path in the [README](../README.md#upgrade-path).

---

## 6. Post-deploy verification

### 6.1 Headers and assets

```bash
curl -I https://sigma.example.com/
curl -I https://sigma.example.com/manifest.webmanifest
curl -I https://sigma.example.com/sw.js
```

Expect:

- `200` and a valid TLS certificate.
- Manifest: `content-type: application/manifest+json`.
- Service worker: `content-type: application/javascript`, `cache-control: no-cache, no-store, must-revalidate`, `service-worker-allowed: /`.
- Security headers: `x-content-type-options: nosniff`, `x-frame-options: DENY`, `referrer-policy: strict-origin-when-cross-origin`.

These are configured in `next.config.mjs`.

### 6.2 PWA install

1. Open the production URL in Chrome/Edge.
2. Confirm the install icon appears in the address bar, or use the in-app install sheet.
3. Install, launch the standalone window, and check the safe areas and bottom navigation.
4. On iPhone, use Safari → Share → Add to Home Screen, then launch from the Home Screen.

### 6.3 Offline

1. Load SIGMA once while online.
2. Open DevTools → **Application → Service Workers** and confirm `/sw.js` is activated.
3. Switch DevTools to **Offline** and reload.
4. The app shell and local tasks should load.
5. Add a task offline; reload online and confirm it persisted.

### 6.4 Notifications

1. In the installed app, open **Settings → Notifications** and allow permission.
2. Tap **Send test**.
3. Create a task 1–2 minutes ahead with a reminder and keep SIGMA open.
4. Confirm the notification appears and the Done / Snooze actions work.
5. Test on a real phone. Desktop headless browsers are not evidence of mobile delivery.
6. Remember: closed-app/background delivery is not guaranteed. See [Notifications, honestly](../README.md#notifications-honestly).

### 6.5 Lighthouse

Run Lighthouse in Chrome DevTools against the production URL. Expected:

- Installable PWA (manifest + service worker + icons).
- HTTPS.
- Good Performance/Accessibility on mobile.
- No console errors.

Lighthouse's PWA category changes between Chrome versions; the functional checks above matter more.

---

## 7. Troubleshooting

| Symptom | Likely cause | Fix |
| --- | --- | --- |
| Vercel says "Invalid Configuration" | Conflicting or missing DNS records | Remove old A/AAAA/CNAME for `@`/`www`; add the exact values Vercel shows; wait for propagation. |
| Domain resolves to a Hostinger parking page | Old A record still present | Delete/replace the `@` A record; clear DNS cache. |
| `www` works, apex does not (or vice versa) | Only one record added | Add both A and CNAME, or let Vercel add the redirect. |
| SSL stuck on "Issuing Certificate" | Proxy/CDN or DNS not propagated | Disable third-party proxying temporarily; verify with `dig`; wait up to 24 hours. |
| "Domain is already in use" | Domain attached to another Vercel project/team | Remove it there, or add the TXT verification record Vercel provides. |
| Email stops working | MX/TXT records removed or nameservers changed | Restore MX/TXT at Hostinger; if using Vercel nameservers, recreate all mail records in Vercel DNS. |
| Install prompt never appears | Not HTTPS, service worker not active, or already installed | Use the production domain, load once, check DevTools → Application → Manifest/Service Workers. On iOS, use Safari's Share menu. |
| Notifications never appear | Permission denied, iOS not installed, OS focus mode, or app closed | Check browser + OS settings; install on iOS 16.4+; keep SIGMA open; use **Send test**. |
| Old version after deploy | Service worker cache | Reload twice; check **Application → Service Workers → Update**; bump `VERSION` in `public/sw.js` for a forced cache rollover. |
| Preview deployment has wrong social image URL | `NEXT_PUBLIC_SITE_URL` set for all environments | Scope it to Production, or accept production metadata on previews. |

Useful DNS checks:

```bash
dig +short sigma.example.com A
dig +short www.sigma.example.com CNAME
dig +short _vercel.sigma.example.com TXT
```

On Windows, use `nslookup -type=A sigma.example.com`.

---

## 8. Rollback and updates

- **Rollback:** Vercel → **Deployments** → choose a previous deployment → **Promote to Production**. This is instant and does not require a rebuild.
- **Routine update:** push to `main`. Vercel builds and promotes automatically.
- **Service worker update:** deploy normally. `PwaRuntime` calls `registration.update()` when the app becomes visible; the new worker calls `skipWaiting()` and claims clients. If you changed precached assets aggressively, bump `VERSION` in `public/sw.js` so old caches are removed on activation.
- **After any service worker change:** re-test offline reload and notification actions. A broken service worker can serve a stale shell even after a successful deploy.

---

<p align="center"><strong>SIGMA</strong><br/>Remember less. Do more.</p>
