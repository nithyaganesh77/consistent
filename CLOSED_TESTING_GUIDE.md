# Google Play Closed Testing & Release Guide — DUO — Rise Together

This guide walks through every step to move DUO (`com.duo.risetogether`, `versionCode 3`, `v2.1.0`) from the verified signed `.aab` built locally into a **12-tester Google Play Closed Testing release** without enabling unnecessary paid services.

---

## 1. Pre-Built Release Artifact (Ready for Upload)
- **File:** `release-apks/duo-rise-together-v2.1.0-release-signed.aab` (gitignored locally; NOT in Git)
- **Package ID:** `com.duo.risetogether`
- **Version:** `2.1.0` (`versionCode: 3`)
- **SDK Levels:** `compileSdk 36`, `targetSdk 36`, `minSdk 23`
- **Play Billing Library:** `com.android.billingclient:billing-ktx:8.0.0`
- **Signing Keystore:** Persistent RSA-2048 keystore stored locally outside repo at `C:\Users\Nithya Ganesh\.duo-android-signing\duo-release.keystore` (`alias: duo_release_key`) — **back up this `.keystore` file and `android/keystore.properties` in a password manager before uploading! Google Play uses Play App Signing, and losing your upload key requires key-reset support.**

---

## 2. One-Time Manual Play Console & Billing Setup (Requires User Approval)

> **Cost Note:** Google Play Developer Console requires a **one-time $25 USD registration fee** payable to Google when creating a new Play Console account. No script or AI agent pays this automatically.

1. **Create App in Google Play Console:**
   - Open Google Play Console → *Create app*.
   - App name: `DUO — Rise Together`
   - Default language: English
   - App / Game: App • Free (offers in-app purchases)
2. **Store Listing & Graphics (`play-store-assets/`):**
   - Upload `app-icon-512.png`, `feature-graphic-1024x500.png`, and `01-*.png` through `06-*.png`.
   - Paste Short Description & Full Description from `PLAY_STORE_LISTING.md`.
   - Set Privacy Policy URL: `https://duo-rise-together.pages.dev/privacy`.
3. **App Content Declarations:**
   - **Data Safety:** Fill using `PLAY_STORE_DATA_SAFETY.md` (include `https://duo-rise-together.pages.dev/delete-account`).
   - **Sensitive Permissions (`PACKAGE_USAGE_STATS`):** Declare that `UsageStatsManager` is strictly optional personal productivity / distraction tracking gated behind the in-app **Prominent Disclosure** modal (`UsageAccessDisclosureModal`) and never used for ads or surveillance. Attach a short screen recording showing the disclosure modal → Settings toggle → decline fallback.
   - **Content Rating (IARC):** Complete questionnaire (Everyone / 3+).
4. **Create Google Play In-App Products & Subscriptions:**
   - **Subscriptions** (`Product ID: duo_pro_subscription`):
     - Base plan ID: `monthly` — Price: `₹99` / 1 month (auto-renewing)
     - Base plan ID: `annual` — Price: `₹799` / 1 year (auto-renewing)
   - **One-time In-App Product** (`Product ID: duo_pro_lifetime`):
     - Price: `₹1,499` (non-consumable one-time purchase)
5. **Connect Server-Side Verification & RTDN Secrets to Supabase (`lmxqmcxrnlmkbtrbaxxj`):**
   - In Google Cloud Console (linked to Play Console API Access), create a Service Account with **View financial data** + **Manage orders and subscriptions** permission in Play Console → download JSON key.
   - Generate a random 32-byte RTDN webhook shared secret.
   - Set both secrets securely on Supabase (never commit to Git):
     ```powershell
     npx supabase secrets set --project-ref lmxqmcxrnlmkbtrbaxxj GOOGLE_PLAY_SERVICE_ACCOUNT_JSON='<single-line-json>' PLAY_RTDN_WEBHOOK_SECRET='<random-secret>'
     ```
   - Configure Play Console **Monetization setup → Real-time developer notifications (RTDN)** with Google Cloud Pub/Sub push subscription pointing to:
     `https://lmxqmcxrnlmkbtrbaxxj.supabase.co/functions/v1/play-rtdn-webhook?token=<PLAY_RTDN_WEBHOOK_SECRET>` (or `x-rtdn-secret` header).

---

## 3. Closed Testing Track (12 Testers × 14 Continuous Days)
Google requires personal Play Console accounts to run a **Closed Testing** track with **at least 12 opted-in testers continuously for 14 days** before applying for Production access.

1. In Play Console → **Testing → Closed testing → Create track** (e.g., `Closed Alpha — 12 Testers`).
2. Upload `release-apks/duo-rise-together-v2.1.0-release-signed.aab`.
3. Add **at least 12–15 tester Gmail addresses** (having 14–15 ensures ≥12 remain opted-in even if 1–2 drop out). Also add those emails under **Setup → License testing** so testers can verify `DUO Pro` subscriptions & lifetime passes with Google Play **Test Cards** at **₹0 real charge**!
4. Share the Play Console **Closed Testing Opt-in URL** with your testers:
   - Each tester clicks *Become a tester*, installs DUO from Google Play on an Android phone, signs up with username & password, creates habits, checks AI Insights / Usage Access prominent disclosure, and tests Play Billing License Card purchase + Restore Purchases.
5. Collect tester feedback, deploy hotfix `.aab` updates (`versionCode 4`, etc.) if needed, and once Play Console's dashboard shows **12+ testers opted in for 14 continuous days**, click **Apply for Production**.
