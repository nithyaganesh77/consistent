# Google Play Store Commercial Readiness Report — DUO — Rise Together

**Date:** 2026-12-12 (Asia/Kolkata)  
**Application Name:** `DUO — Rise Together`  
**Package ID:** `com.duo.risetogether`  
**Release Version:** `2.1.0` (`versionCode: 3`)  
**Production Website:** `https://duo-rise-together.pages.dev` (`https://14d1ad09.duo-rise-together.pages.dev`)  
**GitHub Repository:** `https://github.com/nithyaganesh77/consistent` (`main` branch)  
**Supabase Project:** `DUO` (`lmxqmcxrnlmkbtrbaxxj`)

---

## 1. Signed Android Build Artifacts (Verified Locally)

| Artifact | Local Path (Gitignored) | Size | SHA-256 Checksum | Verification |
|---|---|---|---|---|
| **Signed Release App Bundle (`.aab`)** | `D:\git\consistent\release-apks\duo-rise-together-v2.1.0-release-signed.aab` | `4,972,093` bytes (`4.74 MB`) | `8384ff855ee6546508039cfdc89dbfdd7e1b77badd0b1f697ac7d4660ce166b4` | `jarsigner -verify -verbose -certs` **PASS** |
| **Signed Release APK (`.apk`)** | `D:\git\consistent\release-apks\duo-rise-together-v2.1.0-release-signed.apk` | `5,245,954` bytes (`5.00 MB`) | `0e9c72c424717e90e9f4ce5d8eda430e0a496baa79196f98981bdf1caf1b4dd3` | `apksigner.jar verify` **PASS** + API 36 Emulator **PASS (`PID 2463`, 0 crashes)** |
| **Debug APK (`.apk`)** | `D:\git\consistent\release-apks\duo-rise-together-v2.1.0-debug.apk` | `6,612,970` bytes (`6.31 MB`) | `d9df4fb2ef6490db7e6895f20cde1446828954dc14def792c474d59acdc78c2d` | Gradle `assembleDebug` **PASS** |

- **Manifest & SDK Verification (`aapt2 dump badging`):** `package: name='com.duo.risetogether' versionCode='3' versionName='2.1.0'`, `compileSdkVersion='36'`, `targetSdkVersion:'36'`, `minSdkVersion:'23'`, `com.android.vending.BILLING`, `android.permission.PACKAGE_USAGE_STATS`.
- **Signing Keystore:** Persistent RSA-2048 upload keystore at `C:\Users\Nithya Ganesh\.duo-android-signing\duo-release.keystore` (`duo_release_key`). Stored strictly outside Git.

---

## 2. Commercial Readiness Checklist

| Requirement | Status | Verified Evidence |
|---|---|---|
| **Target & Compile SDK API 36 (Android 16)** | **Ready & Verified** | `android/variables.gradle` + AGP `8.9.1` + Kotlin `2.1.20` + `aapt2 dump badging` confirms `targetSdkVersion:'36'` |
| **Google Play Billing v8.0.0 (`DUO Free` & `DUO Pro`)** | **Code Complete & Server-Protected** | `billing-ktx:8.0.0` in `PlayBillingPlugin.kt` (`PendingPurchasesParams`, `enableAutoServiceReconnection`); plans `₹99/mo`, `₹799/yr`, `₹1,499` lifetime; **Free limits:** 5 active habits (never locks existing habits), 50 MB vault; **Pro limits:** 999 habits, 500 MB vault |
| **Server-Side Verification, Expiration & Refunds** | **Live & Verified Fail-Closed** | Migration `0012` live (`user_entitlements` `FORCE RLS` + hourly `pg_cron` expiry + `play_purchase_records` token hash dedup + `play_rtdn_events`); `verify-play-purchase` fails closed (`401`/`503`) until `GOOGLE_PLAY_SERVICE_ACCOUNT_JSON` is added; `verify-commercial-security.mjs` **5/5 PASS** |
| **Prominent Disclosure & Consent (`UsageStatsManager`)** | **Verified** | `UsageAccessDisclosureModal.tsx` renders before Android Usage Settings intent; decline preserves 100% core functionality; verified in Vitest |
| **Public Legal Routes (`/privacy`, `/terms`, `/delete-account`)** | **Live HTTP 200** | Served cleanly without login on both `https://duo-rise-together.pages.dev` and `AuthPage` / `ProfilePage` |
| **Data Safety & Privacy Isolation** | **Ready & Verified** | `PLAY_STORE_DATA_SAFETY.md` prepared; 0 ad SDKs; cross-account live check **PASS** (`0` leaked rows, blocked partner storage) |
| **Pinterest Commercial Compliance** | **Ready** | Official `pinit.js` Board widget with attribution + cookie opt-out; `PINTEREST_COMMERCIAL_COMPLIANCE.md` documented |
| **Play Store Listing & Visual Assets (`play-store-assets/`)** | **Generated & Verified** | `512×512` icon, `1024×500` feature graphic, and 6 `1080×1920` screenshots + `PLAY_STORE_LISTING.md` + `CLOSED_TESTING_GUIDE.md` |
| **Cost Guardrail** | **₹0 / month** | Zero paid services or billing enabled automatically (`SCALABILITY_AND_COST_REPORT.md`) |

---

## 3. Verification Runs Executed After Final Code Changes

| Verification | Outcome |
|---|---|
| `npm run typecheck` (`tsc --noEmit`) | **PASS (0 errors)** |
| `npm run lint` (`eslint src`) | **PASS (0 errors)** |
| `npm test` (`vitest run`) | **PASS (8/8 test files, 39/39 tests)** |
| `npm run build` (`vite build`) | **PASS** |
| `npm run scan:secrets` | **PASS (0 findings)** |
| `npm run test:e2e:browser` (Local Chrome E2E) | **PASS (10/10 checks)** |
| `node scripts/verify-production-full.mjs https://preview.duo-rise-together.pages.dev` | **PASS (8/8 checks)** |
| `node scripts/verify-commercial-security.mjs` (Live Supabase `DUO`) | **PASS (5/5 checks)** |
| `node scripts/verify-production-full.mjs https://duo-rise-together.pages.dev` | **PASS (8/8 checks)** |
| Legal Routes HTTP Check (`/privacy`, `/terms`, `/delete-account` on Production) | **PASS (HTTP 200 each)** |
| Android `build-android-apk.mjs all` (`v2.1.0` Debug APK, Signed APK, Signed `.aab`) | **PASS (`apksigner` + `jarsigner` verified)** |
| Android API 36 Emulator Smoke Test (`Medium_Phone_API_36.0`) | **PASS (install Success, `PID 2463`, 0 crashes)** |

---

## 4. Pending Manual Actions Required Before Public Play Store Publishing
1. **Google Play Developer Account ($25 one-time fee):** Register/sign in to Google Play Console (`play.google.com/console`) and complete identity verification.
2. **Play Billing SKU Creation & API Link:** Create `duo_pro_subscription` (`monthly` ₹99, `annual` ₹799) and `duo_pro_lifetime` (₹1,499) in Play Console, link a Google Cloud Service Account JSON + RTDN Pub/Sub push endpoint, and set Supabase secrets (`GOOGLE_PLAY_SERVICE_ACCOUNT_JSON`, `PLAY_RTDN_WEBHOOK_SECRET`).
3. **Closed Testing (12 Testers × 14 Days):** Upload `release-apks/duo-rise-together-v2.1.0-release-signed.aab` to a Closed Testing track with ≥12 license testers (test real Play Billing test-card purchase, restore, and physical-phone UsageStats / notifications).
4. **Pinterest Business Account:** Upgrade Pinterest account `nithyaganesh2352005` to a free Pinterest Business Account at `business.pinterest.com` prior to commercial Play Store launch.
5. **Sensitive Permission Video & Support Email:** Record a brief walkthrough of `UsageAccessDisclosureModal` → Settings consent → Decline fallback for Play Console's `PACKAGE_USAGE_STATS` declaration, and enter your developer support email on the Store Listing page.
