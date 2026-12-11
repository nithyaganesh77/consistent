# DUO — Rise Together

**Two friends. Individual discipline. Shared growth.**

A mobile-first, privacy-first Progressive Web App designed for two friends who repeatedly start disciplined routines (waking up early, studying, exercising) and stop after 2–3 days. DUO turns consistency into an immersive personal growth game with original animated SVG characters, official Pinterest motivational posters, a **Never Miss Twice** comeback loop, and **zero friend surveillance**.

---

## Non-Negotiable Privacy Architecture
- **No Friend Activity Monitoring:** Neither friend can see the other's individual habits, completions, timestamps, wake-up times, journals, focus sessions, analytics, location, or online status.
- **Scoped DUO Room Visibility:** By default, a private 2-person DUO room displays **only** your friend's chosen character name and cosmetic appearance, with neutral idle animation. Sharing character level or aggregate challenge percentage is **OFF by default** and requires explicit opt-in.
- **Solo Mode Included:** Use DUO completely solo or leave a DUO room anytime without losing any personal progress.

---

## Features Implemented
- **Authentication & Onboarding:** Unique case-insensitive `@username` + password authentication via Supabase Auth & server-side mapping (`username-auth` Edge Function), optional verified recovery email for password reset, 10-question skippable behavioral onboarding, top-3 priority habit guidance, `Asia/Kolkata` default timezone, and Dual-Mode storage (Supabase Cloud when `.env` is configured, or Local Offline-First Mode in IndexedDB for zero-config local use).
- **Main Dashboard:** Personalized greeting, prominent Daily Motivational Poster hero (official Pinterest Pin/Board embeds + 24 original offline-ready posters), side-by-side animated characters, Today's Missions with Complete / Minimum / Undo, Never Miss Twice comeback banner, progress ring, streak, quick focus, weekly overview, Smart rule-based difficulty suggestions, and Vision Board preview.
- **Pinterest Motivational Engine:** Official `pinit.js` (`data-pin-build="doBuild"`) `embedPin` and `embedBoard` widgets, strict HTTPS Pinterest URL validation, all 18 categories with official Pinterest search helper links (zero invented URLs), daily non-repeating rule-based recommender, favorites, Motivation Vault (500 MB soft budget, client-side image compression, privacy-enhanced `youtube-nocookie.com` video links), fullscreen **"MOTIVATE ME"** action screen, and privacy kill-switch to disable third-party embeds.
- **Daily Habits & Wake-Up Challenge:** 14 editable templates, custom habits with schedule version history, planned rest days, Emergency Easy Mode, dedicated Wake-Up Challenge distinguishing actual check-in timestamp from self-reported wake time, grace period, sleep tracking, weekly chart, and honest native phone alarm setup instructions.
- **Gamification & Original Characters:** 7 original SVG character styles, 7 evolution stages (Level 1 Beginner → Level 76+ Ascended Champion), idempotent XP/Coin ledgers, 17 unlockable achievements, Virtual Reward Shop (virtual coins only—no real money or loot boxes), and Personal Real-Life Rewards.
- **Personal Growth Tools:** Vision Board with fullscreen presentation, Future Me letters & voice recordings (`MediaRecorder`) with 7/30/90/180/365-day revisit dates, Personal Discipline Contract, **"I don't feel like doing it"** Procrastination Rescue (2m/5m starter timer), Timestamp-accurate Focus Timer (25m/50m/custom + zero-asset Web Audio gentle soundscapes), Personal Challenges (7/21/30/60/90/365d + printable Completion Certificate), Guided Morning Routine, Private Evening Reflection, and Personal Analytics (12-week GitHub heatmap, Recharts bar/area charts, per-habit breakdown).
- **PWA & Smart Notifications:** Web app manifest, custom icons, service worker with offline shell & IndexedDB sync queue, logout cache clearing, Web Push VAPID client subscription, and Supabase Edge Functions (`send-push-notifications`, `export-user-data`, `delete-user-account`).

---

## Local Development

```bash
npm install
npm run dev
```

Run automated tests and production build:
```bash
npm run typecheck
npm test
npm run build
```

Without a `.env` file, DUO runs cleanly in **Local Offline-First Mode** (per-account IndexedDB isolation, zero fabricated activity data). To connect Supabase Cloud, copy `.env.example` to `.env` and populate your free-tier keys.

---

## Supabase Free-Tier Setup Guide
1. Create a free project at [supabase.com](https://supabase.com) (stay strictly on the Free Plan; do not enable paid billing).
2. Open **SQL Editor** and run the five migrations in order:
   - `supabase/migrations/0001_initial_schema.sql`
   - `supabase/migrations/0002_rls_and_rpcs.sql`
   - `supabase/migrations/0003_storage_and_cron.sql`
   - `supabase/migrations/0004_remediation_hardening_and_scheduler.sql`
   - `supabase/migrations/0005_username_auth.sql`
3. In **Authentication → URL Configuration**, add your Cloudflare Pages URL and `/auth/recovery` redirect URL (used only when a user optionally verifies a recovery email). No third-party OAuth providers are needed.
4. Generate free VAPID keys for Web Push:
   ```bash
   npx web-push generate-vapid-keys
   ```
5. Deploy Edge Functions & set server-only secrets (never commit or prefix with `VITE_`):
   ```bash
   supabase secrets set VAPID_PUBLIC_KEY=... VAPID_PRIVATE_KEY=... VAPID_SUBJECT=mailto:you@example.com CRON_SECRET=<random-hex>
   supabase functions deploy username-auth
   supabase functions deploy pinterest-sync
   supabase functions deploy send-push-notifications
   supabase functions deploy export-user-data
   supabase functions deploy delete-user-account
   supabase functions deploy resolve-pinterest-url
   ```
6. Enable `pg_cron` and `pg_net` extensions and schedule `send-push-notifications` every 5 minutes using the commented template in `0003_storage_and_cron.sql`.

---

## Pinterest Integration Guide
- DUO uses only official Pinterest widgets (`https://assets.pinterest.com/js/pinit.js` with `data-pin-build="doBuild"`), strictly complying with Pinterest Developer Guidelines.
- **Initial Motivation Board (Auto-Updating):** Pre-configured with your verified public board `https://www.pinterest.com/nithyaganesh2352005/motivation/`. Simply save new motivational posters to that board inside Pinterest — DUO's official Board widget reflects your updates automatically without copying individual Pin URLs (paired with a 1-tap **Refresh Board** button and 24 original offline daily cards).
- **Optional Official Pinterest API v5 Auto-Sync (`supabase/functions/pinterest-sync`):** If you ever create a free Pinterest Developer App (`PINTEREST_APP_ID`, `PINTEREST_APP_SECRET` in Supabase secrets), DUO supports read-only OAuth (`boards:read,pins:read`) to pull your board's Pins via `GET /v5/boards/{board_id}/pins`, deduplicate by `pin_id`, preserve creator attribution, and feed them into daily Pin rotation. Without API credentials, DUO requires zero Pinterest app setup and relies cleanly on the live Board widget + daily original cards.
- **Optional `pin.it` Short-Link Resolver:** Deploy `supabase/functions/resolve-pinterest-url` (follows redirect `Location` headers only—zero scraping, zero paid APIs) to resolve future `pin.it` links directly inside the UI.
- If a Pin becomes private, deleted, blocked, or offline, DUO automatically displays an original offline-ready motivational poster while preserving the **Open on Pinterest** link.
- Users can disable external third-party embeds completely under **Profile → Settings → Disable External Third-Party Embeds**.

---

## Free Deployment Guide (Cloudflare Pages — ₹0/month)
1. Push this repository to GitHub.
2. In **Cloudflare Dashboard → Workers & Pages → Create → Pages → Connect to Git**, select your repo.
3. Configure build settings:
   - **Build command:** `npm run build`
   - **Build output directory:** `dist`
4. Add Environment Variables: `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `VITE_VAPID_PUBLIC_KEY`.
5. Deploy! `public/_headers` automatically applies strict Content Security Policy (allowing official Pinterest widgets) and `public/_redirects` handles SPA routing.

---

## Mobile PWA Installation Guide
- **Android (Chrome):** Open your Cloudflare Pages URL → Menu (`⋮`) → **Install app**.
- **iPhone (Safari):** Open the URL in Safari → **Share** button → **Add to Home Screen**. Launch DUO from the Home Screen icon before enabling Web Push notifications (required by iOS Safari).
- **Desktop (Chrome/Edge):** Click the install icon in the address bar.

---

## Verified Free-Tier Limits & Known Limitations (₹0 Target)
| Service | Free-Tier Quota | DUO Safeguard / Known Limitation |
|---|---|---|
| **Supabase Database** | 500 MB Postgres, 5 GB egress/mo | Lightweight normalized schema; 2 users use < 10 MB/year. **Important:** Supabase pauses free projects after **7 consecutive days of zero DB activity** (opening the app or running the 5-min notification cron keeps it active). |
| **Supabase Storage** | 1 GB total | Private bucket with 500 MB soft budget, client-side WebP/JPEG compression, and external YouTube/Pinterest links instead of heavy video uploads. |
| **Supabase Auth** | 50,000 MAU, **2 auth emails/hr** on default SMTP | For >2 signups/resets per hour, configure a free custom SMTP (e.g. Resend free tier). |
| **Supabase Edge Functions** | 500,000 invocations/mo | 5-min cron uses ~8,640 calls/mo (< 2% of free quota). |
| **Cloudflare Pages** | Unlimited static bandwidth & requests, 500 builds/mo | Pure static SPA bundle with code splitting; 0 paid Workers needed. |
| **Web Push & Alarms** | Best-effort OS delivery | Browser push cannot guarantee exact wake-up alarms on sleeping phones, and PWAs cannot block other apps. Always pair with your phone's native Clock alarm and Do Not Disturb mode. |

---

## Security & Privacy Checklist
- [x] `ENABLE` + `FORCE ROW LEVEL SECURITY` on all 41 PostgreSQL tables
- [x] Owner-only RLS on all personal habit, wake-up, focus, journal, vision, and media tables
- [x] Narrowly scoped `get_duo_partner_summary()` RPC for DUO room characters only
- [x] Strict 2-member room cap trigger & 24h single-use SHA-256 hashed invite codes
- [x] Idempotent server-validated XP & Coin ledgers (`UNIQUE (user_id, idempotency_key)`)
- [x] Strict HTTPS allowlisting for Pinterest & `youtube-nocookie.com` URLs; zero arbitrary embed HTML
- [x] Content Security Policy (`public/_headers`) + private storage bucket (`private-user-media`)
- [x] Logout cache purge, full JSON data export, and permanent account deletion

See also: [IMPLEMENTATION_PLAN.md](./IMPLEMENTATION_PLAN.md), [ARCHITECTURE.md](./ARCHITECTURE.md), [DATABASE_SCHEMA.md](./DATABASE_SCHEMA.md), [SECURITY.md](./SECURITY.md), [TASKS.md](./TASKS.md).
