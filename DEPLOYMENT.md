# DUO — Rise Together: Deployment & Operations Guide

## 1. Live Production Infrastructure (₹0/month Free Tier)
- **Production Website & PWA:** https://duo-rise-together.pages.dev *(latest verified deployment: https://11283058.duo-rise-together.pages.dev)*
- **Cloudflare Pages Project:** `duo-rise-together` (Free Plan)
- **GitHub Repository:** https://github.com/nithyaganesh77/consistent (`main` branch)
- **CI/CD Workflow:** `.github/workflows/deploy-cloudflare.yml`
- **Supabase Project:** `DUO` (`ref: lmxqmcxrnlmkbtrbaxxj`, Free Plan)

## 2. Live Supabase Backend (`lmxqmcxrnlmkbtrbaxxj`)
- **Applied Migrations (`0001`–`0012`):** Core schema, RLS/RPCs, private media storage, hardening, username-only auth, Pinterest API sync, AI/RL/distraction schema, atomic notification claiming, Vault-backed `pg_cron`/`pg_net` dispatch, and Security Advisor fixes.
- **Deployed Edge Functions:** `username-auth`, `pinterest-sync`, `send-push-notifications`, `export-user-data`, `delete-user-account`, `resolve-pinterest-url`.

## 3. Signed Release Android APK (`v2.2.0`, `versionCode 4`, `com.duo.risetogether`)
- **Signed Release APK (for direct phone installation):** `D:\git\consistent\release-apks\duo-rise-together-v2.2.0-release-signed.apk` (`4,575,225` bytes / `4.36 MB`, SHA-256 `6ac4344152880e043409fee50f5be2858e7b4207db5f7f1a4cfe7998a48e9949`)
- **Signing Keystore:** Persistent RSA-2048 keystore stored outside the repository at `C:\Users\Nithya Ganesh\.duo-android-signing\duo-release.keystore` (`duo_release_key`).
- **Features:** 100% free & unlocked — unlimited habits, Wake-Up Challenge, Focus Timer, AI Coach + LinUCB RL, Pinterest Motivation Board, Animated Characters, Private DUO Room, and Native Android UsageStats + Local Notifications.
