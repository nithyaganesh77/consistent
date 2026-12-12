# DUO — Rise Together: Deployment & Operations Guide

## 1. Live Production Infrastructure (₹0/month Free Tier)
- **Production Website & PWA:** https://duo-rise-together.pages.dev *(latest verified deployment: https://2cf7650f.duo-rise-together.pages.dev)*
- **Preview Alias:** https://preview.duo-rise-together.pages.dev *(latest verified deployment: https://1e7071fc.duo-rise-together.pages.dev)*
- **Cloudflare Pages Project:** `duo-rise-together` (Free Plan)
- **GitHub Repository:** https://github.com/nithyaganesh77/consistent (`main` branch)
- **CI/CD Workflow:** `.github/workflows/deploy-cloudflare.yml` (runs `typecheck`, `lint`, `test`, `scan:secrets`, `build` on every push/PR, and deploys via `wrangler-action` when optional `CLOUDFLARE_API_TOKEN` & `CLOUDFLARE_ACCOUNT_ID` GitHub secrets are added)
- **Supabase Project:** `DUO` (`ref: lmxqmcxrnlmkbtrbaxxj`, Free Plan)

## 2. Live Supabase Backend (`lmxqmcxrnlmkbtrbaxxj`)
- **Applied Migrations (`0001`–`0011`):** Core schema, RLS/RPCs, private media storage, hardening, username-only auth, Pinterest API sync, AI/RL/distraction 9-table schema, atomic notification claiming, Vault-backed `pg_cron`/`pg_net` dispatch, and Security Advisor fixes.
- **Deployed Edge Functions (6):** `username-auth`, `pinterest-sync`, `send-push-notifications` (atomic `SKIP LOCKED` claiming + audit run logging), `export-user-data` (includes AI/distraction tables), `delete-user-account` (recursive media cleanup across all subfolders), `resolve-pinterest-url`.
- **Automated Unattended Cron Dispatch:** `pg_cron` job `duo-dispatch-notifications` (`*/5 * * * *`, `active: true`) calls `public.dispatch_due_notifications_via_vault()`, reading `duo_cron_secret` & `duo_project_url` securely from Supabase Vault and invoking `net.http_post` to `send-push-notifications` (verified live `HTTP 200` in `net._http_response` & `notification_dispatch_runs`!).

## 3. Android APK Distribution (`v2.0.0`, `com.duo.risetogether`)
- **Signed Release APK:** `D:\git\consistent\release-apks\duo-rise-together-v2.0.0-release-signed.apk` (`4.36 MB`, SHA-256 `ECA7AEF68E9B3BA7A880E78B97291E0058B4C78CA918913E548B206183768498`)
- **Debug APK:** `D:\git\consistent\release-apks\duo-rise-together-v2.0.0-debug.apk` (`5.55 MB`, SHA-256 `2E7C95BF301D073E37BDD96B54A482AC9458469122BA807292777526B11CBD97`)
- See [APK_BUILD_GUIDE.md](APK_BUILD_GUIDE.md) for installation & persistent-keystore upgrade instructions.

## 4. Account Recovery URL Configuration (Supabase Dashboard)
To use optional recovery-email links on web and Android:
- **Site URL:** `https://duo-rise-together.pages.dev`
- **Exact Redirect URLs:** `https://duo-rise-together.pages.dev/auth/recovery`, `com.duo.risetogether://auth/recovery`
*(Note: Supabase Free Tier built-in SMTP is rate-limited to 2 emails/hour; recovery inbox delivery should be tested with a real email address before relying on it.)*
