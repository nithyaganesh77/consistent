# Google Play Data Safety Declaration — DUO — Rise Together

**Package ID:** `com.duo.risetogether`  
**Public Privacy Policy:** `https://duo-rise-together.pages.dev/privacy`  
**Public Account Deletion Portal:** `https://duo-rise-together.pages.dev/delete-account`

---

## 1. Overview Answers (Play Console Data Safety Form)

| Question | Accurate Declaration |
|---|---|
| Does your app collect or share any of the required user data types? | **Yes** (Account authentication info, user-entered discipline data synced to Supabase, optional private vault media, and Play Billing purchase metadata — **zero data sold or shared for advertising**) |
| Is all of the user data collected by your app encrypted in transit? | **Yes** — HTTPS / TLS enforced across Cloudflare Pages and Supabase |
| Do you provide a way for users to request that their data be deleted? | **Yes** — Immediate self-service full cloud + storage + local deletion via in-app Profile and `https://duo-rise-together.pages.dev/delete-account` |
| Does your app follow Google Play's Families Policy? | **No** (Target audience: Adults / General productivity users 13+ / 18+) |

---

## 2. Detailed Data Types Declared

### A. Personal Info / Account Credentials
- **Name & Username (`display_name`, `username`):** Collected (required for account & character creation).
  - *Collected / Shared?* Collected only; NOT shared with third-party advertisers.
  - *Required?* Required to create an account.
  - *Purposes:* App functionality, Account management.
- **Email address (Optional Recovery Email):** Collected ONLY if user opts in on registration/profile for password recovery (stored hashed/verified server-side in Supabase Auth, never shown to friends).
  - *Required?* Optional.
  - *Purposes:* Account management.
- **User IDs (`user_id` UUID):** Auto-generated Supabase Auth UUID.
  - *Purposes:* App functionality, Account management, Fraud prevention & entitlement binding (`obfuscatedAccountId` on Play Billing).

### B. App Activity / User-Entered Productivity Data
- **In-app habits, completions, wake-up check-ins, focus sessions, reflections, commitments, AI insights (aggregated if opted in):**
  - Stored in Supabase PostgreSQL under `FORCE ROW LEVEL SECURITY` (`auth.uid() = user_id`).
  - *Shared with DUO partner?* **Never** — partner sees only chosen character name & cosmetics by default (plus optional opt-in XP/level).
  - *Purposes:* App functionality, Personalization (on-device coach & habit charts).

### C. Photos and Videos (Optional)
- **Motivation Vault & Vision Board media:** Uploaded strictly if user adds personal photos/videos.
  - Stored in private Supabase Storage bucket `user-motivation-media` (`<user_id>/...`), accessed exclusively via short-lived signed URLs for the owning user.
  - *Required?* Optional.
  - *Purposes:* App functionality.

### D. Financial Info / Purchase History
- **Google Play Purchase Tokens, Order IDs, Product IDs, Subscription Status:**
  - *Handled by:* Google Play Billing Library 8.0.0 (`com.android.billingclient:billing-ktx:8.0.0`) + Supabase Edge Functions (`verify-play-purchase`, `play-rtdn-webhook`). DUO never collects or sees raw credit card / UPI numbers.
  - *Purposes:* App functionality, Fraud prevention, Security & Compliance.

### E. Device Usage / Installed App Info (Strictly Opt-In Android `UsageStatsManager`)
- **Permission:** `android.permission.PACKAGE_USAGE_STATS` (Settings intent — user must explicitly read the in-app Prominent Disclosure (`UsageAccessDisclosureModal`), click *"I Consent"*, and toggle Usage Access in Android Settings).
- **Data processed:** Foreground duration & opening counts ONLY for the specific apps selected by the user.
- **On-device by default:** Stored locally on the user's phone (`IndexedDB`); optional cloud summary sync of anonymized daily counts (`synced_daily_aggregates`) happens ONLY if user toggles cloud AI sync ON.
- **Zero keylogging / Zero Accessibility Service / Zero notification reading / Zero advertising.**

### F. Device / Push Tokens (Optional)
- **Web Push Subscription / Device Notification Token:** Collected ONLY if user grants notification permission.
- **Purposes:** App functionality (personal habit & comeback reminders).

---

## 3. Data Types Explicitly NOT Collected or Shared
- **No Location Data** (precise or approximate GPS).
- **No Contacts, Call Logs, SMS, or Calendar Access.**
- **No Third-Party Advertising IDs (AAID)** and **No Ad SDKs** (AdMob, Meta Ads, etc. are completely absent).
- **Note on Official Pinterest Embeds:** Public motivation boards load via `assets.pinterest.com/js/pinit.js` when enabled. This is disclosed in `/privacy` and users can toggle **Disable External Pinterest Embeds** in Profile → Privacy Settings at any time.
