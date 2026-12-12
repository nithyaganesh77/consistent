# DUO — Security Architecture & Live Audit Report

**Audit Updated:** 2026-12-12 (Asia/Kolkata)

## 1. Repository & Secret Scan Results
- **Current Source & Bundle Scan (`npm run scan:secrets`):** **PASS (0 findings)** across `src/`, `public/`, `supabase/`, and `dist/`.
- **Gitignore Guardrails:** `.env*`, `.vapid.server.local`, `*.keystore`, `*.jks`, `*.p12`, `*.aab`, `*.apk`, `android/keystore.properties`, and `release-apks/` are excluded from Git.
- **Android Keystore Protection:** Persistent signing keystore (`C:\Users\Nithya Ganesh\.duo-android-signing\duo-release.keystore`) lives strictly outside the repository.
- **GitHub Repository Visibility Notice:** `https://github.com/nithyaganesh77/consistent` is currently **`PUBLIC`** (0 leaked secrets; recommended to switch to **Private** in GitHub Settings if preferred).

## 2. Database & API Hardening (Live on `DUO`)
- **Row Level Security (`FORCE ROW LEVEL SECURITY`):** Enabled and forced across all tables, keeping every user's habits, logs, wake-up timestamps, focus sessions, media, and AI/RL history strictly private.
- **Live Cross-Account Isolation (`verify-production-full.mjs`):** Verified `0` UI leaks, `0` rows across 9 private tables (including AI/RL), and blocked partner Storage signing on `https://duo-rise-together.pages.dev`.

## 3. Native Android Security (`v2.2.0`, API 36)
- **Android Keystore Token Storage (`SecureKeystorePlugin.kt`):** Hardware-backed AES-256-GCM encryption (`android:allowBackup="false"`).
- **Cleartext Disabled (`android:usesCleartextTraffic="false"`):** Enforces HTTPS-only traffic.
- **Minimal Permissions:** Requests ONLY `INTERNET`, `ACCESS_NETWORK_STATE`, `POST_NOTIFICATIONS`, `RECEIVE_BOOT_COMPLETED`, `VIBRATE`, and strictly opt-in `PACKAGE_USAGE_STATS`. Zero Play Billing or advertising SDKs included.
