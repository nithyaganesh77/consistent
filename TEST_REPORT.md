# DUO — Rise Together: Comprehensive Test & Verification Report

**Updated:** 2026-12-12 (Asia/Kolkata)
**Production URL Verified:** https://duo-rise-together.pages.dev (`https://14d1ad09.duo-rise-together.pages.dev`)
**Preview URL Verified:** https://preview.duo-rise-together.pages.dev (`https://ef8ce988.duo-rise-together.pages.dev`)
**Signed Android Release AAB Verified:** `D:\git\consistent\release-apks\duo-rise-together-v2.1.0-release-signed.aab`
**Signed Android Release APK Verified:** `D:\git\consistent\release-apks\duo-rise-together-v2.1.0-release-signed.apk`

## 1. Automated, Simulation, Live Web, Commercial Security & Android Verification Summary

| Suite / Command | Result | Scope Verified |
|---|---|---|
| `npm run typecheck` (`tsc --noEmit`) | **PASS (0 errors)** | Strict TypeScript across frontend, Play Billing client, legal routes, AI/RL engines, Capacitor bridges, and tests |
| `npm run lint` (`eslint src`) | **PASS (0 errors, 0 warnings)** | React Hooks, ESLint 10, TypeScript rules |
| `npm test` (`vitest run`, v5.1.2) | **PASS (8 files, 39/39 tests)** | Core logic, username auth, cloud sync, privacy, multi-account E2E, 5 AI/RL/Coach tests (400-episode LinUCB sim), + **4 commercial billing & compliance tests (`getEffectiveTier`, INR pricing, `UsageAccessDisclosureModal`, `/privacy` `/terms` `/delete-account`)** |
| `npm run build` (`vite build`) | **PASS** | Code-split `dist/` bundle (`UpgradeProModal` 2.56 kB gzip, `AiInsightsPage` 16.14 kB gzip) |
| `npm run scan:secrets` | **PASS (0 findings)** | 0 leaked secrets across `src/`, `public/`, `supabase/`, and `dist/` |
| `npm run test:e2e:browser` (local Chrome) | **PASS (10/10 checks)** | Mobile `390×844` & desktop `1280×800`, 0 page/console errors |
| `node scripts/verify-production-full.mjs https://preview.duo-rise-together.pages.dev` | **PASS (8/8 checks)** | Live Preview pre-promotion gate including cloud sync, Pinterest widgets, 9-table RLS, AI Coach & cleanup |
| `node scripts/verify-commercial-security.mjs` (live Supabase `DUO`) | **PASS (5/5 checks)** | `verify-play-purchase` unauth `401` + fail-closed `503` without granting Pro, `play-rtdn-webhook` bad-secret `401`, direct REST `INSERT` (`403`) & `PATCH` (`0` rows) on `user_entitlements` blocked by RLS (`planTier=free`), `play_purchase_records` & `play_rtdn_events` denied/empty |
| `node scripts/verify-production-full.mjs https://duo-rise-together.pages.dev` | **PASS (8/8 checks)** | Live Production HTTPS + live DUO Supabase + automatic temporary QA account cleanup |
| Legal Routes Check on Production | **PASS (HTTP 200 × 3)** | `/privacy`, `/terms`, `/delete-account` return HTTP 200 (`1,853` bytes SPA shell) |
| Android Gradle Build + `apksigner` + `jarsigner` (`node scripts/build-android-apk.mjs all`) | **PASS (v2.1.0, `versionCode 3`)** | Built & verified Debug APK (`6,612,970` B), Signed Release APK (`5,245,954` B, `apksigner`), and Signed Release `.aab` (`4,972,093` B, `jarsigner`); `aapt2 dump badging` confirmed `targetSdkVersion:'36'`, `com.android.vending.BILLING`, `PACKAGE_USAGE_STATS` |
| Android Emulator ADB Verification (`Medium_Phone_API_36.0`) | **PASS (0 crashes)** | Streamed `v2.1.0` Signed Release APK install (`Success`), COLD launch (`PID 2463`, `0` fatal `AndroidRuntime:E` crashes) |

## 2. Offline RL Policy Evaluation Results (`src/test/ai-rl-and-distraction.test.ts`)
- Evaluated Disjoint Ridge-Regularized LinUCB (`λ = 2.0`, `α = 0.28`, `d = 10` features, `12` actions) vs a fixed rule-based baseline over **400 deterministic episodes**:
  - Outperformed the fixed baseline on **both** average normalized reward and habit completion rate with **0 notification budget violations**.

## 3. Checks Requiring Real Play Console & Physical Android Hardware (Honest Scope Boundary)
- [ ] **Live Google Play Purchase / RTDN Sandbox Flow:** `PlayBillingPlugin.kt`, `verify-play-purchase`, and `play-rtdn-webhook` fail closed cleanly (`503`/`401`), but live end-to-end Google Play License Test Card checkout & RTDN renewal webhooks cannot run until SKUs and `GOOGLE_PLAY_SERVICE_ACCOUNT_JSON` / `PLAY_RTDN_WEBHOOK_SECRET` are configured in Google Play Console.
- [ ] **12-Tester Closed Testing on Physical Android Phones:** Real-world UsageStats accumulation, OEM battery optimization, push notification banners, and email recovery delivery should be validated across the 12 closed testers during the 14-day track.
