# DUO — Rise Together: Deployment & Operations Guide

## 1. Live Deployment Summary (₹0/month Free Tier)
- **Production URL:** https://duo-rise-together.pages.dev
- **Preview Alias URL:** https://preview.duo-rise-together.pages.dev
- **Cloudflare Pages Project:** `duo-rise-together` (Free Plan — `duo.pages.dev` was already claimed externally)
- **GitHub Repository:** https://github.com/nithyaganesh77/consistent (`main` branch)
- **Supabase Project:** `DUO` (`ref: lmxqmcxrnlmkbtrbaxxj`, Free Plan)
- **Framework Preset:** React 19 + TypeScript + Vite 6 (`npm run build` → `dist`)
- **SPA Routing & CSP:** Enforced via `public/_redirects` (`/* /index.html 200`) and `public/_headers` (CSP permitting official `assets.pinterest.com`, `widgets.pinterest.com`, `log.pinterest.com`, `*.pinimg.com`, and `*.supabase.co`).
- *Note on Workers Static Assets:* Because DUO is a client-side React+Vite PWA backed by Supabase, Cloudflare Pages Free Plan provides unlimited static bandwidth at ₹0/month without Workers runtime overhead.

## 2. Deployed Supabase Backend (`lmxqmcxrnlmkbtrbaxxj`)
- **Applied Migrations (`0001`–`0009`):**
  - `0001_initial_schema.sql` through `0006_pinterest_api_sync.sql`
  - `0007_fix_handle_new_user.sql`
  - `0008_fix_evaluate_achievements.sql`
  - `0009_enable_pg_cron.sql` (schedules `enqueue_due_notifications_tx()` every 5 minutes inside Postgres)
- **Deployed Edge Functions (6 total):**
  - `username-auth`
  - `pinterest-sync`
  - `send-push-notifications`
  - `export-user-data`
  - `delete-user-account`
  - `resolve-pinterest-url`
- **Server Secrets Configured (via `supabase secrets set`):** `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`, `CRON_SECRET`.
- **Frontend Build Variables (safe public values only in `.env.local`):** `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`, `VITE_VAPID_PUBLIC_KEY`.

## 3. Optional / Manual Finishing Steps
1. **Supabase Auth Redirect URLs (for optional recovery email links):**
   In **Supabase Dashboard → Authentication → URL Configuration**, set:
   - **Site URL:** `https://duo-rise-together.pages.dev`
   - **Redirect URLs:** `https://duo-rise-together.pages.dev/**`, `https://*.duo-rise-together.pages.dev/**`, `http://localhost:5173/**`
2. **Unattended Cron HTTP Dispatch (Web Push):**
   `enqueue_due_notifications_tx()` is already scheduled every 5 minutes in `pg_cron`. To invoke `send-push-notifications` unattended on that schedule without placing secrets in Git migrations, run the `cron.schedule` SQL snippet in [supabase/migrations/0003_storage_and_cron.sql](supabase/migrations/0003_storage_and_cron.sql) inside the Supabase SQL Editor using your `CRON_SECRET` from `.vapid.server.local`.
3. **Optional GitHub Auto-Builds in Cloudflare Dashboard:**
   Updates can be deployed anytime via `npm run build && npx wrangler pages deploy dist --project-name duo-rise-together --branch main`. To also trigger automatic builds on `git push main`, connect `nithyaganesh77/consistent` in **Cloudflare Dashboard → Workers & Pages → duo-rise-together → Settings → Builds & deployments** and add `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`, and `VITE_VAPID_PUBLIC_KEY`.

## 4. Mobile PWA Installation Instructions
- **Android (Chrome):** Open `https://duo-rise-together.pages.dev` → tap `⋮` (Menu) → **Install app** (or **Add to Home screen**) → launch from Home Screen in standalone mode. Grant notification permission inside **Profile → Smart Notifications**.
- **iPhone (Safari, iOS 16.4+):** Open `https://duo-rise-together.pages.dev` in Safari → tap **Share** (`↑`) → **Add to Home Screen** → open the installed Home Screen icon first, then enable notifications inside **Profile → Smart Notifications**. *(Note: Web Push is best-effort and does not replace a native phone alarm for exact morning wake-ups.)*

## 5. Pre-Deployment Verification Commands
```bash
npm run typecheck
npm run lint
npm test
npm run build
npm run scan:secrets
npm run test:e2e:browser
node scripts/verify-live-url.mjs https://duo-rise-together.pages.dev
```
