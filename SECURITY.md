# DUO — Security Architecture & Live Audit Report

**Audit Updated:** 2026-12-12 (Asia/Kolkata)

## 1. Repository & Secret Scan Results
- **Current Source & Bundle Scan (`npm run scan:secrets`):** **PASS (0 findings)** across `src/`, `public/`, `supabase/`, and `dist/`.
- **Gitignore Guardrails:** `.env*`, `.vapid.server.local`, `*.keystore`, `*.jks`, `*.p12`, `*.aab`, `*.apk`, `android/keystore.properties`, and `release-apks/` are explicitly excluded from Git.
- **Android Keystore Protection:** Persistent signing keystore (`C:\Users\Nithya Ganesh\.duo-android-signing\duo-release.keystore`) lives strictly outside the repository.
- **GitHub Repository Visibility Notice:** `https://github.com/nithyaganesh77/consistent` is currently **`PUBLIC`** (0 secrets present; recommended to switch to **Private** in GitHub Settings if preferred).

## 2. Database, Billing & API Hardening (`0001`–`0012` Live on `DUO`)
- **Row Level Security (`FORCE ROW LEVEL SECURITY`):** Enabled and forced across all tables including `0012` commercial tables (`user_entitlements`, `play_purchase_records`, `play_rtdn_events`).
- **Tamper-Proof Entitlements (Verified Live `5/5` via `verify-commercial-security.mjs`):**
  - `user_entitlements` grants `SELECT`-only access to `authenticated` for own row; direct client `INSERT` returns HTTP `403`, direct client `PATCH` affects `0` rows, and `get_my_effective_entitlement_tx()` returns `free`.
  - `play_purchase_records` (`UNIQUE(purchase_token_hash)`) and `play_rtdn_events` have zero client policies (`0` rows readable/writable).
  - `verify-play-purchase` rejects unauthenticated calls (`401`) and fails closed (`503`) without granting Pro until server-side `GOOGLE_PLAY_SERVICE_ACCOUNT_JSON` verification succeeds.
  - `play-rtdn-webhook` rejects missing/invalid `x-rtdn-secret` / `?token=` (`401`).
- **Live Cross-Account Isolation (`verify-production-full.mjs`):** Verified `0` UI leaks, `0` rows across 9 private tables (including AI/RL), and blocked partner Storage signing on `https://duo-rise-together.pages.dev`.

## 3. Native Android Security (`v2.1.0`, API 36)
- **Android Keystore Token Storage (`SecureKeystorePlugin.kt`):** Hardware-backed AES-256-GCM encryption (`android:allowBackup="false"`).
- **Cleartext Disabled (`android:usesCleartextTraffic="false"`):** Enforces HTTPS-only traffic.
- **Minimal Permissions + Prominent Disclosure:** Requests `INTERNET`, `ACCESS_NETWORK_STATE`, `POST_NOTIFICATIONS`, `RECEIVE_BOOT_COMPLETED`, `VIBRATE`, `com.android.vending.BILLING`, and strictly opt-in `PACKAGE_USAGE_STATS` behind `UsageAccessDisclosureModal`.
