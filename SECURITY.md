# DUO — Security Architecture & Live Audit Report

**Audit Updated:** 2026-12-12 (Asia/Kolkata)

## 1. Repository & Secret Scan Results
- **Current Source & Bundle Scan (`npm run scan:secrets`):** **PASS (0 findings)** across `src/`, `public/`, `supabase/`, and `dist/`.
- **Full Git History Scan (10 commits across `git rev-list --all`):** **PASS (0 leaked credentials, 0 sensitive files `.env.local`, `.vapid.server.local`, `.keystore`, `.jks` in history).**
- **GitHub Repository Visibility Notice:** `https://github.com/nithyaganesh77/consistent` is currently **`PUBLIC`**. Although zero secrets exist in the repository or history, switching it to **Private** in GitHub Settings is recommended if you prefer private source control.
- **Android Keystore Protection:** Persistent signing keystore (`C:\Users\Nithya Ganesh\.duo-android-signing\duo-release.keystore`) and `android/keystore.properties` live strictly outside Git and are excluded by `.gitignore`.

## 2. Database & API Hardening (`0001`–`0011` Live on `DUO`)
- **Row Level Security (`FORCE ROW LEVEL SECURITY`):** Enabled and forced on all **57 tables** (including all 9 new AI/RL/distraction tables and server-only `notification_dispatch_runs`, `user_auth_identities`, `auth_login_attempts`, `invite_redemption_attempts`).
- **Supabase Security Advisors Hardening (`0011_security_advisor_hardening.sql`):** Fixed mutable `search_path` on `enforce_duo_room_max_two`, `set_updated_at`, and `compute_level_from_xp`, and revoked direct `anon`/`authenticated` `EXECUTE` privileges on trigger-only `SECURITY DEFINER` functions (`handle_new_user`, `sync_verified_recovery_email`, `trg_sync_duo_card_fn`).
- **Vault-Backed Cron Dispatch (`0010_ai_and_production_cron.sql`):** `CRON_SECRET` and `duo_project_url` are stored strictly inside **Supabase Vault** (`vault.secrets`) — never embedded in SQL migrations, cron jobs, GitHub, frontend code, or docs. Atomic claiming (`claim_due_notifications_tx` with `FOR UPDATE SKIP LOCKED`) prevents duplicate dispatch across overlapping cron runs.
- **Live Cross-Account Verification:** Verified in production Chrome + REST API (`verify-production-full.mjs`): Account B and anonymous requests received **`0` rows** across 9 private tables (`habits`, `habit_logs`, `motivation_items`, `xp_transactions`, `user_achievements`, `ai_preferences`, `distraction_daily_summaries`, `ai_learning_state`, `ai_intervention_events`) and were blocked from signing Account A's `private-user-media` object path.

## 3. Native Android Security
- **Android Keystore Token Storage (`SecureKeystorePlugin.kt`):** Encrypts Supabase Auth session tokens using hardware-backed `AndroidKeyStore` AES-256-GCM (`duo_secure_keystore_prefs`), excluded from cloud & device transfer backups via `data_extraction_rules.xml` (`android:allowBackup="false"`).
- **Cleartext Disabled (`android:usesCleartextTraffic="false"`):** Enforces HTTPS-only network traffic inside the APK.
- **Zero Invasive Permissions:** Requests ONLY `INTERNET`, `ACCESS_NETWORK_STATE`, `POST_NOTIFICATIONS`, `RECEIVE_BOOT_COMPLETED`, `VIBRATE`, and opt-in `PACKAGE_USAGE_STATS`.
