# DUO — Rise Together: System Architecture

## 1. High-Level Architecture

```
┌─────────────────────────────────────────────────────────────────────────┐
│                    Cloudflare Pages (Static PWA Host)                   │
│  React 19 + TypeScript + Vite + Tailwind CSS + Framer Motion + Recharts │
│  ┌───────────────────────┐  ┌────────────────────┐  ┌────────────────┐  │
│  │  UI Shell & 5-Tab Nav │  │ Service Worker +   │  │ IndexedDB      │  │
│  │  (Mobile Bottom Bar / │  │ Web Push Receiver  │  │ Offline Store  │  │
│  │   Desktop Sidebar)    │  │ & App Shell Cache  │  │ & Sync Queue   │  │
│  └───────────┬───────────┘  └─────────┬──────────┘  └───────┬────────┘  │
└──────────────┼────────────────────────┼─────────────────────┼───────────┘
               │ HTTPS + JWT            │ VAPID Web Push      │
               ▼                        │                     ▼
┌───────────────────────────────────────┴─────────────────────────────────┐
│                          Supabase Platform                              │
│  ┌──────────────┐  ┌──────────────────────────┐  ┌───────────────────┐  │
│  │ Supabase Auth│  │ PostgreSQL + Strict RLS  │  │ Private Storage   │  │
│  │ @username +  │  │ 45 Normalized Tables     │  │ Signed URLs only  │  │
│  │ Password     │  │ Transactional RPCs       │  │ 500 MB Budget     │  │
│                    │ Scoped DUO Projection    │  └───────────────────┘  │
│  ┌──────────────┐  └────────────┬─────────────┘  ┌───────────────────┐  │
│  │ Realtime     │◄──────────────┘                │ Edge Functions +  │  │
│  │ (DUO Avatar  │  ONLY authorized shared        │ pg_cron (5-min)   │  │
│  │  Cosmetics)  │  projection — NO activity!     │ Push / Export /   │  │
│  └──────────────┘                                │ Account Deletion  │  │
│                                                  └───────────────────┘  │
└─────────────────────────────────────────────────────────────────────────┘
               │
               │ Official Client-Side Embeds Only (Opt-out supported)
               ▼
┌─────────────────────────────────────────────────────────────────────────┐
│              Official Pinterest Widget SDK (assets.pinterest.com)       │
│  embedPin & embedBoard — zero scraping, zero private habit data sent    │
└─────────────────────────────────────────────────────────────────────────┘
```

## 2. Privacy-First Data Boundary (Zero Surveillance)

The architecture enforces privacy at **three layers**:
1. **Database Layer (PostgreSQL RLS):** Every personal table (`habits`, `habit_logs`, `wakeup_logs`, `sleep_logs`, `focus_sessions`, `daily_reflections`, `motivation_items`, `vision_boards`, `future_self_messages`, `xp_transactions`, `comeback_logs`, etc.) enforces `auth.uid() = user_id` for SELECT/INSERT/UPDATE/DELETE. There is **no** policy allowing a DUO room partner to read any personal activity table.
2. **Scoped Shared Projection (`get_duo_partner_summary` RPC & `duo_shared_character_view`):** Partner visibility is mediated exclusively through a `SECURITY DEFINER` function that verifies active membership in the same `duo_rooms` row and checks the partner's `sharing_preferences` row:
   - Always returned (when in same room): `character_name`, `character_style`, `customization_json` (appearance only).
   - Conditionally returned ONLY if `share_character_level = true`: `level`, `evolution_stage`.
   - Conditionally returned ONLY if `share_challenge_progress = true`: `overall_challenge_percent` (aggregate percentage only, never habit breakdown or timestamps).
   - **Never returned:** online status, last_seen, wake-up time, habit names, habit completions, streak timestamps, reflections, or logs.
3. **UI/Animation Layer:** The friend's SVG character component strictly binds to `animationState="idle"` (gentle breathing + occasional blinking), never reflecting real-time habits or activity.

## 3. Frontend Module Structure

```
src/
├── main.tsx                     # App bootstrap, PWA SW registration
├── App.tsx                      # Routing, Auth gate, Onboarding gate, Layout
├── index.css                    # Design tokens, dark/light themes, glassmorphism
├── types/
│   └── domain.ts                # Strongly typed domain models matching DB schema
├── lib/
│   ├── supabase.ts              # Supabase client & environment detection
│   ├── timezone.ts              # UTC <-> User IANA TZ (default Asia/Kolkata) date math
│   ├── xp.ts                    # Level curve, rank stages, XP reward constants
│   ├── streaks.ts               # Eligible-day consistency, streaks, comeback detection
│   ├── difficulty.ts            # Rule-based Smart Difficulty Adjustment engine
│   ├── posterEngine.ts          # Rule-based Pinterest & offline poster recommender
│   ├── urlValidation.ts         # Strict Pinterest Pin/Board & YouTube URL validators
│   ├── imageCompress.ts         # Canvas client-side image compression + size limits
│   ├── offlineDb.ts             # IndexedDB persistence + offline completion queue
│   ├── pushNotifications.ts     # Web Push VAPID subscribe/unsubscribe + in-app alerts
│   └── ambientAudio.ts          # Zero-asset Web Audio API gentle focus soundscapes
├── data/
│   ├── habitTemplates.ts        # 14 editable habit templates
│   ├── posterCategories.ts      # 18 categories + official Pinterest search links + original offline cards
│   ├── shopCatalog.ts           # Virtual cosmetics, themes, poses, energy effects
│   ├── achievementsCatalog.ts   # 17+ unlockable achievements & rule evaluators
│   └── challengeTemplates.ts    # 7/21/30/60/90/365-day challenge presets
├── store/
│   └── AppContext.tsx           # Unified state, Supabase + Local Offline sync engine
├── components/
│   ├── ui/                      # Accessible shadcn-style primitives (Button, Card, Dialog, Tabs, Switch...)
│   ├── layout/                  # Mobile 5-tab BottomNav, Desktop Sidebar, Offline/Status banners
│   ├── character/               # Original SVG CharacterRenderer (7 styles x 7 stages x animations)
│   ├── pinterest/               # Official PinterestEmbed, PosterCard, PosterCarousel, AddPosterModal
│   └── modals/                  # ProcrastinationRescue, FullscreenMotivateMe, MorningRoutine, LevelUpToast
└── pages/
    ├── AuthPage.tsx             # Username + Password Sign In, Register, Verified-Email Recovery
    ├── OnboardingPage.tsx       # 10-question behavioral setup, 3 habits, character, DUO room
    ├── HomePage.tsx             # Hero Dashboard
    ├── MissionsPage.tsx         # Habits, Wake-Up Challenge, Challenges, Focus Timer
    ├── ProgressPage.tsx         # Analytics, Heatmap, Calendar, Streaks, Achievements, Timeline
    ├── MotivationPage.tsx       # Pinterest Gallery, Vault, Vision Board, Future Me, Commitments
    └── ProfilePage.tsx          # Character Studio, Reward Shop, DUO Room, Settings, Export/Delete
```

## 4. Offline-First & Synchronization Strategy
- Every habit completion/undo generates a deterministic idempotency key: `habit_log:${habitId}:${localDate}:${status}`.
- When offline, completions are immediately persisted to IndexedDB (`offline_queue` store) and reflected optimistically in the UI.
- When connectivity returns (`online` event + app focus), the sync manager replays queued mutations in order against Supabase RPCs. Because the PostgreSQL `xp_transactions` table enforces `UNIQUE (user_id, idempotency_key)`, replays cannot award duplicate XP.
- Logout immediately purges all user-scoped IndexedDB tables and browser caches containing sensitive data.

## 5. Free-Tier Sustainability & Quotas (Verified)
- **Supabase Free Tier:** 500 MB Postgres DB, 1 GB File Storage (we enforce a 500 MB combined personal media soft cap), 5 GB egress/month, 50,000 MAU, 500,000 Edge Function calls/month, 2 auth emails/hour on default SMTP, **auto-pauses after 7 days of database inactivity** (documented in README with keep-alive notes).
- **Cloudflare Pages Free Tier:** Unlimited static bandwidth & requests, 500 builds/month, 25 MiB max single asset.
- **Zero Paid Services:** No paid AI APIs, no paid Pinterest API, no paid push providers (direct Web Push VAPID), no paid media CDN (compressed images + external YouTube/Pinterest links).
