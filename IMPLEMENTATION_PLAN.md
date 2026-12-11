# DUO — Rise Together: Implementation Plan

**Tagline:** Two friends. Individual discipline. Shared growth.

## 1. Product Vision & Behavioral Design
DUO — Rise Together is a mobile-first Progressive Web App built for two friends who repeatedly start disciplined routines (waking up early, studying, exercising) and drop off after 2–3 days. It combines game-like progression, Pinterest visual motivation, positive reinforcement, and a strict **Never Miss Twice** comeback loop—while guaranteeing **zero friend surveillance**.

### Core Behavioral Pillars
1. **Zero-Surveillance Companionship:** Friends share a private 2-person DUO room with side-by-side animated characters, showing only chosen character name & appearance by default (level & overall challenge % are opt-in). Individual habits, wake-up times, logs, timestamps, and online status are strictly private.
2. **Never Miss Twice (Comeback Engine):** Missing a day never erases XP, character levels, or achievements. Instead, it triggers a supportive comeback banner, a comeback motivational poster, a micro-task recommendation, and optional Easy Mode.
3. **Visual Action-First Motivation:** Official Pinterest Pin & Board widgets power the Daily Poster of the Day, Motivation Vault, Vision Board, Procrastination Rescue, and Fullscreen "MOTIVATE ME" experience—always paired with a rich library of original offline motivational cards and a direct "Start My Mission" CTA.
4. **Sustainable Progression:** Server-validated idempotent XP ledger, coins, unlockable character cosmetics (original animated SVG characters across 7 styles and 7 evolution stages), and personal real-life rewards.

---

## 2. Technology Stack (Target ₹0/month)
- **Frontend:** React 19 + TypeScript + Vite
- **Styling & UI:** Tailwind CSS v4, shadcn/ui-style Radix primitives, Lucide React icons, Framer Motion (`motion/react` / `framer-motion`)
- **Charts:** Recharts
- **Backend & DB:** Supabase (PostgreSQL, Auth, Private Storage, Realtime for shared room projection only, Edge Functions, pg_cron)
- **Notifications:** Web Push API (VAPID) + Service Worker + Supabase Edge Function cron dispatcher + in-app fallback
- **Offline:** IndexedDB (`idb`) with offline completion queue & conflict-safe sync
- **Hosting:** Cloudflare Pages (static SPA + `_headers` CSP + `_redirects`)
- **Testing:** Vitest, React Testing Library, Playwright

### Local-First & Supabase Dual Adapter Architecture
To keep the app fully functional offline, testable without paid services, and immediately ready for Supabase:
- When `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` are configured, the app connects directly to Supabase Auth, PostgreSQL (with RLS + RPCs), Private Storage, and Realtime.
- When Supabase credentials are not yet configured (local development / standalone testing), the app automatically operates in an explicitly badged **Local Offline Mode** backed by per-account IndexedDB storage with full multi-account isolation (supporting two separate accounts + an unauthorized third account for privacy verification), zero fake pre-populated activity records, and identical business logic.

---

## 3. Phased Implementation Plan

### Phase 1 — Foundation
- Initialize Vite + React + TypeScript + Tailwind CSS + Framer Motion + Lucide + Recharts + Supabase client + `idb`.
- Author complete PostgreSQL migrations (`supabase/migrations/`) covering all 41 normalized tables, indexes, constraints, RLS policies, transactional RPCs (XP, coins, shop purchase, DUO room creation/join, scoped shared character view), and private storage bucket policies.
- Implement Authentication (unique case-insensitive Username + Password via server-side Supabase Auth mapping, optional verified recovery email, brute-force rate limiting, persistent sessions, secure logout) and multi-step skippable Onboarding (all 10 behavioral questions, 3 priority habit recommendation, character setup, DUO room create/join or Solo mode, `Asia/Kolkata` default timezone).
- Implement Profile & Private DUO Room management (expiring 8-char secure invite codes, 2-member room cap, granular sharing opt-ins, leave room without losing personal progress).

### Phase 2 — Core Consistency Features
- Build the premium dark-mode-first **Home Dashboard** (greeting, date, daily motivational message, Daily Motivational Poster hero, side-by-side animated characters, Today's Missions checklist with complete/undo, progress ring, streak, next habit, quick focus timer, comeback banner, quick motivation, weekly consistency, vision-board preview).
- Build **Daily Habit Management**: 14 editable templates, custom habits (daily, weekdays, weekly target, one-time, morning/evening routines, quantity/duration/time-based, planned rest days), minimum achievable version, schedule versioning to preserve historical records.
- Build **Dedicated Wake-Up Challenge**: target wake-up & bedtime, morning check-in with distinct actual timestamp vs. self-reported wake time, grace period, sleep duration tracking, wake-up calendar & weekly chart, native phone alarm setup guide.
- Build **Guided Morning Routine** (7-step skippable flow) & **Evening Reflection** (5 reflection prompts, 4 ratings, tomorrow prep, bedtime reminder).
- Build **Never Miss Twice Comeback System**, **Emergency Easy Mode** (switches habits to minimum version with partial XP), and **Smart Difficulty Adjustment** (transparent rule-based suggestions requiring explicit user approval).

### Phase 3 — Pinterest Motivation Engine
- Implement reusable **`PinterestEmbed`** component using official `//assets.pinterest.com/js/pinit.js` (`data-pin-build="doBuild"`), supporting `embedPin` and `embedBoard`, strict URL validation, privacy toggle to disable third-party embeds, graceful fallback to original locally rendered motivational cards, and preserved Pinterest attribution/links.
- Implement all **18 motivational categories** with curated official Pinterest search helper links (zero invented Pin URLs), user Pin/Board URL manager, personal collections, favorites, poster history, and swipeable gallery.
- Implement rule-based **Poster Recommendation Engine** (time of day, upcoming/missed habits, user interests, favorite categories, challenge milestones, non-repetition rotation).
- Build **Motivation Vault** (Pinterest pins/boards, private image/audio/video uploads with client-side image compression & 500 MB budget awareness, YouTube validated embeds, personal quotes) and **Fullscreen "MOTIVATE ME" Experience** (7 motivation styles, swipe navigation, optional ambient audio without loud autoplay, "Start My Mission" exit CTA).

### Phase 4 — Gamification
- Build **Original SVG Animated Character System**: 7 styles (Robot Warrior, Samurai, Ninja, Futuristic Soldier, Cyberpunk Hero, Space Explorer, Anime Adventurer), customizable hairstyle, outfit, armor, helmet, color palette, accessories, background, energy aura, poses, and 7 evolution stages (Levels 1–5 up to 76+).
- Implement CSS/Framer Motion character animations (idle breathing, blinking, waking up, studying, exercising, meditating, resting, celebrating, leveling up, comeback transformation). Enforce neutral idle animation for friend's character.
- Build transactional **XP & Leveling System** (graduated XP curve, idempotent ledger, duplicate prevention, undo correction) and **Achievements Engine** (17+ unlockable achievements with server-side validation rules and celebration modals).
- Build **Virtual Reward Shop** (virtual coins only, zero real money/loot boxes, cosmetics + themes + poses + effects) and **Personal Real-Life Rewards** manager.

### Phase 5 — Personal Growth
- Build **Vision Board** (Pinterest embeds + private uploads, captions, target dates, milestones, progress indicators, drag-and-drop reordering, fullscreen presentation).
- Build **Future Me** (6 reflection prompts, written letters, voice recordings via MediaRecorder, video/photo links, scheduled revisit intervals 7/30/90/180/365 days, transformation timeline).
- Build **Personal Commitment System** (discipline contract, 3 core habits, reasons, challenge duration, reward).
- Build **Procrastination Rescue Mode** ("I don't feel like doing it" modal: obstacle selector, relevant poster, personal why, micro-step, 2-min/5-min starting timer, start celebration).
- Build **Distraction-Free Focus Timer** (25m Pomodoro, 50m Deep Work, custom, breaks, timestamp-based accuracy when minimized, character studying alongside, optional Web Audio gentle ambient soundscapes, habit association, focus stats).
- Build **Personal Challenges** (7/21/30/60/90/365-day & custom challenges, optional shared DUO participation with private individual logs, milestone rewards, printable completion certificate).
- Build **Personal Analytics** (progress rings, GitHub-style contribution heatmap, Recharts bar/line charts, calendar views, 7d/30d/90d/year/all-time filters, eligible scheduled habit math excluding rest days, full vs. minimum completion split).

### Phase 6 — PWA, Security, Notifications, Testing & Deployment
- Configure **PWA** (web manifest, original SVG/PNG icons, custom service worker with offline shell, Web Push handler, notification click routing, IndexedDB offline sync queue, logout cache purge, Android/iOS/Desktop install instructions).
- Build **Supabase Edge Functions** (`send-push-notifications`, `export-user-data`, `delete-user-account`) + VAPID Web Push subscription management + pg_cron schedule every 5 minutes.
- Configure **Cloudflare Pages** deployment (`public/_headers` with strict CSP allowing Pinterest official assets, `public/_redirects` for SPA routing).
- Write comprehensive **Vitest** unit/integration tests (XP math, idempotency, streak/comeback logic, timezone date boundaries, Pinterest/YouTube URL validation, recommendation engine, difficulty rules, privacy isolation) and verify live UI/responsiveness/multi-session privacy in browser.
- Produce complete documentation (`README.md`, setup guides, free-tier analysis, security checklist).
