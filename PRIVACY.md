# DUO — Privacy Policy & Zero-Surveillance Guarantees

## 1. Zero Friend Surveillance (Non-Negotiable)
DUO is a personal self-improvement application for two friends — never surveillance software.
- **Strictly Never Shared With Friends:** Individual habits, completion logs, wake-up times, sleep logs, focus sessions, journals, photos/videos, analytics, AI insights, distraction summaries, or currently used apps.
- **DUO Room Scope:** By default, your partner sees ONLY your chosen character name and cosmetic appearance via the narrowly scoped `get_duo_partner_summary()` projection (neutral idle animation only). Level and overall challenge percentage are opt-in and OFF by default.

## 2. On-Device Distraction Processing
- Android `UsageStatsManager` tracking is **OFF by default** and requires explicit user consent in Android Settings.
- Raw `UsageEvents` and installed app inventories are processed strictly on-device and never uploaded.
- Only minimal aggregated daily/hourly summaries sync to your private Supabase tables, and ONLY if you explicitly enable **Sync Aggregate Insights to My Private Cloud** (OFF by default).

## 3. Strict Prohibitions
DUO does NOT implement: Accessibility Services, screen recording, keystroke logging, message reading, notification interception, location tracking, browser history extraction, hidden background spying, or competitive leaderboards.

## 4. Full User Control
Inside **AI Insights → Privacy & Apps** and **Profile → Settings**, you can anytime:
- Disable distraction tracking or revoke Android Usage Access in OS Settings
- Disable reinforcement learning personalization
- Toggle off cloud sync of aggregate AI insights
- Roll back or completely reset your RL learning model (`clear_my_ai_and_distraction_data_tx`)
- Clear all local & cloud distraction history
- Export all personal data as JSON (`export-user-data` Edge Function)
- Permanently delete your account, private media files, and all database records (`delete-user-account` Edge Function)

## 5. Commercial Billing & Store Legal Transparency
- Public web policies & account deletion portal are hosted at `https://duo-rise-together.pages.dev/privacy`, `https://duo-rise-together.pages.dev/terms`, and `https://duo-rise-together.pages.dev/delete-account`.
- Android `UsageStatsManager` permission is gated behind a Google Play policy-compliant Prominent Disclosure modal (`UsageAccessDisclosureModal.tsx`) requiring explicit user consent before opening Android Settings.
- Optional `DUO Pro` purchases (`com.android.billingclient:billing-ktx:8.0.0`) process payment cards/UPI exclusively through Google Play; DUO stores only server-verified subscription status and hashed purchase tokens strictly for entitlement management.
- DUO integrates zero ad SDKs and never sells or shares habit, AI, or distraction data for advertising.
