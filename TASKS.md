# DUO — Rise Together: Master Task Checklist

## Completed Across Phases 1–9
- [x] **Phases 1–8 — Core Web, Cloud Sync, AI Coach, LinUCB RL, Vault Cron & Android APK v2.0.0:** Complete and live on `https://duo-rise-together.pages.dev` and `DUO` (`lmxqmcxrnlmkbtrbaxxj`).
- [x] **Phase 9 — Google Play Commercial Release Preparation (`v2.1.0`, `versionCode 3`):**
  - [x] Upgraded Android `compileSdk` & `targetSdk` to **API 36 (Android 16)** with AGP `8.9.1`, Kotlin `2.1.20`, and verified via `aapt2 dump badging`.
  - [x] Implemented **Google Play Billing Library 8.0.0** (`PlayBillingPlugin.kt` + `src/lib/billing.ts` + `UpgradeProModal.tsx` + `DUO Free` / `DUO Pro` ₹99/mo, ₹799/yr, ₹1,499 lifetime + 5-habit non-destructive Free cap).
  - [x] Applied migration `0012_commercial_billing_and_entitlements.sql`, deployed `verify-play-purchase`, `play-rtdn-webhook`, and updated `export-user-data`; verified `5/5` fail-closed & RLS tamper resistance live.
  - [x] Implemented Prominent Disclosure consent modal (`UsageAccessDisclosureModal.tsx`) for Android `PACKAGE_USAGE_STATS` and public unauthenticated legal pages (`/privacy`, `/terms`, `/delete-account`).
  - [x] Generated & verified all 8 Play Store graphics (`play-store-assets/`) and authored `PLAY_STORE_LISTING.md`, `PLAY_STORE_DATA_SAFETY.md`, `CLOSED_TESTING_GUIDE.md`, `PINTEREST_COMMERCIAL_COMPLIANCE.md`, `SCALABILITY_AND_COST_REPORT.md`, `PLAY_STORE_READINESS_REPORT.md`.
  - [x] Built & cryptographically verified `duo-rise-together-v2.1.0-release-signed.aab` (`jarsigner`), `duo-rise-together-v2.1.0-release-signed.apk` (`apksigner`), and `duo-rise-together-v2.1.0-debug.apk`; smoke-tested on API 36 emulator (`PID 2463`, `0` crashes).
  - [x] Verified `39/39` Vitest tests, `typecheck`, `eslint`, `scan:secrets` (`0`), `10/10` local Chrome E2E, `8/8` Cloudflare Preview E2E, and `8/8` live Cloudflare Production E2E.

## Remaining Manual Play Console & Business Actions (For You)
- [ ] **Google Play Console Registration ($25 one-time fee):** Register/open Play Console and complete developer verification.
- [ ] **Create Play Billing SKUs & Upload Supabase Secrets:** Add `duo_pro_subscription` (`monthly` ₹99, `annual` ₹799) & `duo_pro_lifetime` (₹1,499) in Play Console, connect RTDN Pub/Sub push, and run `npx supabase secrets set` for `GOOGLE_PLAY_SERVICE_ACCOUNT_JSON` & `PLAY_RTDN_WEBHOOK_SECRET`.
- [ ] **Closed Testing Release (12 Testers × 14 Days):** Upload `D:\git\consistent\release-apks\duo-rise-together-v2.1.0-release-signed.aab` and recruit 12+ opted-in Android testers per `CLOSED_TESTING_GUIDE.md`.
- [ ] **Pinterest Business Upgrade & Permission Video:** Convert Pinterest `nithyaganesh2352005` to a free Business Account, record Usage Access disclosure walkthrough video, and set your Play Store support email.
