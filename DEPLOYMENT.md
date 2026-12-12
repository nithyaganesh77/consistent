# DUO — Rise Together: Deployment & Operations Guide

## 1. Live Production Infrastructure (₹0/month Free Tier)
- **Production Website & PWA:** https://duo-rise-together.pages.dev *(latest verified deployment: https://14d1ad09.duo-rise-together.pages.dev)*
- **Preview Alias:** https://preview.duo-rise-together.pages.dev *(latest verified deployment: https://ef8ce988.duo-rise-together.pages.dev)*
- **Public Legal Routes (No Login Required):**
  - Privacy Policy: `https://duo-rise-together.pages.dev/privacy`
  - Terms of Service: `https://duo-rise-together.pages.dev/terms`
  - Account & Data Deletion: `https://duo-rise-together.pages.dev/delete-account`
- **Cloudflare Pages Project:** `duo-rise-together` (Free Plan)
- **GitHub Repository:** https://github.com/nithyaganesh77/consistent (`main` branch)
- **CI/CD Workflow:** `.github/workflows/deploy-cloudflare.yml`
- **Supabase Project:** `DUO` (`ref: lmxqmcxrnlmkbtrbaxxj`, Free Plan)

## 2. Live Supabase Backend (`lmxqmcxrnlmkbtrbaxxj`)
- **Applied Migrations (`0001`–`0012`):** Core schema, RLS/RPCs, private media storage, hardening, username-only auth, Pinterest API sync, AI/RL/distraction schema, atomic notification claiming, Vault-backed `pg_cron`/`pg_net` dispatch, Security Advisor fixes, and **`0012_commercial_billing_and_entitlements.sql`** (`user_entitlements`, `play_purchase_records`, `play_rtdn_events`, `get_my_effective_entitlement_tx`, hourly `expire_stale_entitlements_tx` cron).
- **Deployed Edge Functions (8):** `username-auth`, `pinterest-sync`, `send-push-notifications`, `export-user-data` (includes `user_entitlements`), `delete-user-account`, `resolve-pinterest-url`, **`verify-play-purchase`**, and **`play-rtdn-webhook`**.
- **Billing Verification Secrets (Set After Play Console SKU Setup):**
  ```powershell
  npx supabase secrets set --project-ref lmxqmcxrnlmkbtrbaxxj GOOGLE_PLAY_SERVICE_ACCOUNT_JSON='<service-account-json>' PLAY_RTDN_WEBHOOK_SECRET='<32-byte-secret>'
  ```
  Until these secrets are configured, `verify-play-purchase` cleanly fails closed with `HTTP 503` and `play-rtdn-webhook` fails closed with `HTTP 401`.

## 3. Android Release Bundle & APKs (`v2.1.0`, `versionCode 3`, `com.duo.risetogether`)
- **Signed Release `.aab` (Play Console Upload):** `D:\git\consistent\release-apks\duo-rise-together-v2.1.0-release-signed.aab` (`4,972,093` bytes, SHA-256 `8384ff855ee6546508039cfdc89dbfdd7e1b77badd0b1f697ac7d4660ce166b4`)
- **Signed Release `.apk` (Direct Sideload):** `D:\git\consistent\release-apks\duo-rise-together-v2.1.0-release-signed.apk` (`5,245,954` bytes, SHA-256 `0e9c72c424717e90e9f4ce5d8eda430e0a496baa79196f98981bdf1caf1b4dd3`)
- **Debug `.apk`:** `D:\git\consistent\release-apks\duo-rise-together-v2.1.0-debug.apk` (`6,612,970` bytes, SHA-256 `d9df4fb2ef6490db7e6895f20cde1446828954dc14def792c474d59acdc78c2d`)
- See `CLOSED_TESTING_GUIDE.md` and `PLAY_STORE_READINESS_REPORT.md` for Play Console track submission steps.
