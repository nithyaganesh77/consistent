# DUO — Rise Together: Deployment & Operations Guide

## 1. Hosting Architecture (₹0/month Free Tier)
- **Preferred Hosting:** Cloudflare Pages (Free Plan — unlimited static bandwidth & requests, 500 builds/month, free `*.pages.dev` HTTPS subdomain).
  - **Project Name:** `duo` (fallback: `duo-rise-together` if `duo` is taken globally on `pages.dev`).
  - **Framework Preset:** React + Vite (`npm run build` → `dist`).
  - **Production Branch:** `main` (preview deployments enabled for feature/preview branches).
  - **Node.js Version:** LTS (`20` / `22` / `24`).
  - **SPA Routing & CSP:** Automatically applied via `public/_redirects` (`/* /index.html 200`) and `public/_headers` (strict Content Security Policy supporting official `assets.pinterest.com`, `widgets.pinterest.com`, `*.pinimg.com`, and `*.supabase.co`).
  - *Note on Workers Static Assets:* Cloudflare now also offers Workers Static Assets (free tier: 100,000 dynamic Worker requests/day, unlimited static asset requests). Because DUO is a pure client-side React+Vite PWA backed by Supabase, **Cloudflare Pages with GitHub integration** remains the cleanest zero-cost option without Workers SSR overhead.

## 2. Pre-Deployment Checklist
Run all quality & security gates locally before pushing or promoting to production:
```bash
npm run typecheck
npm run lint
npm test
npm run build
npm run scan:secrets
npm run verify:supabase
```

## 3. Environment Variables Separation
### Frontend Build Variables (Cloudflare Pages → Settings → Environment Variables)
Set for Preview and Production (safe client-side public values ONLY):
- `VITE_SUPABASE_URL` — 20-character Supabase project URL (`https://<project-ref>.supabase.co`)
- `VITE_SUPABASE_PUBLISHABLE_KEY` — Supabase publishable key (`sb_publishable_...`)
- `VITE_VAPID_PUBLIC_KEY` — Public Web Push VAPID key

### Server-Only Secrets (Supabase Edge Function Secrets ONLY — NEVER in Cloudflare frontend env or Git)
```bash
supabase secrets set \
  VAPID_PUBLIC_KEY="<public-key>" \
  VAPID_PRIVATE_KEY="<private-key>" \
  VAPID_SUBJECT="mailto:your-email@example.com" \
  CRON_SECRET="<random-64-char-hex>"
```

## 4. Supabase Configuration & Promotion Gate
Before promoting DUO from a **Preview Deployment** to real-user **Production**:
1. Confirm `VITE_SUPABASE_URL` resolves cleanly via `npm run verify:supabase`.
2. Review and apply all five SQL migrations in exact order inside your DUO Supabase project:
   - `supabase/migrations/0001_initial_schema.sql`
   - `supabase/migrations/0002_rls_and_rpcs.sql`
   - `supabase/migrations/0003_storage_and_cron.sql`
   - `supabase/migrations/0004_remediation_hardening_and_scheduler.sql`
   - `supabase/migrations/0005_username_auth.sql`
   - `supabase/migrations/0006_pinterest_api_sync.sql`
3. Run `supabase/verify_privacy.sql` to verify RLS is enabled & forced on all 47 tables, zero client policies exist on `user_auth_identities`/`auth_login_attempts`/`invite_redemption_attempts`/`pinterest_oauth_connections`/`pinterest_oauth_states`, `private-user-media` is `public = false`, and Realtime only publishes `duo_public_cards`.
4. Deploy Edge Functions (`username-auth`, `pinterest-sync`, `send-push-notifications`, `export-user-data`, `delete-user-account`, `resolve-pinterest-url`).
5. In **Supabase Dashboard → Authentication → URL Configuration**, set:
   - **Site URL:** `https://<your-project>.pages.dev`
   - **Redirect URLs:**
     - `https://<your-project>.pages.dev/**`
     - `https://*.<your-project>.pages.dev/**` (for Cloudflare preview branches)
     - `http://localhost:5173/**` (local dev)
   *(No external Google/third-party OAuth configuration is needed — DUO uses username + password auth exclusively.)*

## 5. GitHub + Cloudflare Pages Integration
- Connect the private `DUO` GitHub repository in **Cloudflare Dashboard → Workers & Pages → Create → Pages → Connect to Git**.
- Keep automatic production deployment paused/manual (or deploy to a `preview` branch first) until Supabase migrations and cross-account privacy checks pass.
- Never create a duplicate Direct Upload Pages project when using GitHub integration for the same project.

## 6. Post-Deployment Verification Matrix
Verify over live HTTPS (`https://<your-project>.pages.dev`):
- Mobile responsiveness (390×844) & desktop layout
- Deep-route refresh returns `200` (no `404`)
- Official Pinterest Motivation Board (`https://www.pinterest.com/nithyaganesh2352005/motivation/`) renders with attribution
- Adding a new Pinterest Pin URL in-app rotates daily without code changes
- PWA manifest & Service Worker register cleanly over HTTPS (Android Chrome + iOS Safari Home Screen)
- Cross-account test with 2 DUO members + 1 outside account confirms zero habit/wake-up/media leakage
