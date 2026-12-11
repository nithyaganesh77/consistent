# DUO — Rise Together: Development Task Checklist

## Phase 0 — Planning & Verification
- [x] Inspect workspace and toolchain (Node v24.14.1, npm 11.11.0)
- [x] Verify official Pinterest widget documentation (`pinit.js`, `data-pin-do`, `data-pin-build`)
- [x] Verify current Supabase and Cloudflare Pages free-tier limits
- [x] Create `IMPLEMENTATION_PLAN.md`
- [x] Create `ARCHITECTURE.md`
- [x] Create `DATABASE_SCHEMA.md`
- [x] Create `SECURITY.md`
- [x] Create `TASKS.md`

## Phase 1 — Foundation
- [x] Scaffold Vite + React + TypeScript + Tailwind CSS + Framer Motion + Lucide + Recharts + Supabase + idb + Vitest
- [x] Configure design system tokens (dark mode default, light mode toggle, emerald/purple accents, glassmorphism, reduced-motion support)
- [x] Create complete PostgreSQL schema migration (`supabase/migrations/0001_initial_schema.sql`)
- [x] Create strict RLS policies & transactional RPCs (`supabase/migrations/0002_rls_and_rpcs.sql`)
- [x] Create Supabase Storage private bucket policies & cron schedule (`supabase/migrations/0003_storage_and_cron.sql`)
- [x] Build Auth flow (Email/Password, Google OAuth, Verification, Password Recovery, Local Offline-First Mode separation)
- [x] Build 10-question Onboarding wizard (skippable, 3 priority habit picks, `Asia/Kolkata` timezone, character setup, DUO Room create/join or Solo)
- [x] Build Profile & Privacy-first DUO Room management (expiring invite codes, 2-member limit, sharing opt-ins)

## Phase 2 — Core Consistency Features
- [x] Build 5-tab mobile bottom nav + responsive desktop sidebar
- [x] Build Main Dashboard (greeting, Daily Poster hero, side-by-side animated characters, Today's Missions, progress ring, streak, quick focus, comeback banner, weekly overview, vision preview)
- [x] Build Daily Habit Management (14 templates, full CRUD, frequency/weekday/rest-day scheduling, schedule versioning, minimum versions, priority flags, completion + undo)
- [x] Build Dedicated Wake-Up Challenge (check-in vs self-reported time, grace period, sleep tracking, calendar, weekly chart, native alarm guide)
- [x] Build Guided Morning Routine & Private Evening Reflection
- [x] Build Never Miss Twice Comeback System, Emergency Easy Mode & Smart Difficulty Adjustment rules

## Phase 3 — Pinterest Motivation
- [x] Build official `PinterestEmbed` component (`pinit.js` + `data-pin-build="doBuild"`, Pin & Board support, strict URL validation, privacy kill-switch, offline fallback)
- [x] Build all 18 Pinterest categories with official search links and curated offline original poster cards (zero invented Pin URLs)
- [x] Build rule-based Poster Recommendation Engine (context-aware, time-of-day, non-repeating rotation)
- [x] Build Pinterest Poster Gallery, Collections, Favorites, History & Swipe viewer
- [x] Build Motivation Vault (Pins, Boards, compressed personal images, YouTube embeds, voice notes, quotes, 500 MB budget tracker)
- [x] Build Fullscreen "MOTIVATE ME" Experience (7 styles, swipe deck, optional gentle audio, "Start My Mission" CTA)

## Phase 4 — Gamification
- [x] Build original animated SVG Character Renderer (7 styles, 7 evolution stages, hairstyle/outfit/armor/helmet/color/accessories/background/aura/poses)
- [x] Enforce private user animations vs neutral friend animations
- [x] Implement server-validated/idempotent XP ledger, level curve, coin rewards, and undo rollback
- [x] Build 17 unlockable Achievements with celebration modal
- [x] Build Virtual Reward Shop (virtual coins only) + Personal Real-Life Rewards

## Phase 5 — Personal Growth
- [x] Build Vision Board (Pinterest embeds + uploads, captions, target dates, milestones, reorder, fullscreen view)
- [x] Build Future Me (6 prompts, letters, voice recorder, revisit reminders 7/30/90/180/365d, transformation timeline)
- [x] Build Personal Commitment Contract system
- [x] Build Procrastination Rescue ("I don't feel like doing it" + 2m/5m starter timer)
- [x] Build Distraction-Free Focus Timer (25m/50m/custom, timestamp-accurate, studying character, Web Audio ambient sound, habit linking, stats)
- [x] Build Personal Challenges (7/21/30/60/90/365d + custom, optional shared DUO room challenge with private logs, printable certificate)
- [x] Build Personal Analytics (progress rings, GitHub heatmap, Recharts bar/area charts, 7d/30d/90d/year filters)

## Phase 6 — PWA, Security, Notifications, Testing & Documentation
- [x] Implement Web Push VAPID client subscription, notification preferences, quiet hours, in-app reminders & Supabase Edge Functions (`send-push-notifications`, `export-user-data`, `delete-user-account`)
- [x] Configure PWA manifest, custom icons, service worker, offline shell, IndexedDB sync queue & logout cleanup
- [x] Configure Cloudflare Pages `_headers` (strict CSP) and `_redirects`
- [x] Write automated Vitest + React Testing Library test suite covering XP, streaks, comeback, URL validation, poster engine, timezone, difficulty rules, multi-account privacy isolation & full E2E user flows
- [ ] Live Chrome DevTools visual QA (requires Chrome remote debugging enabled locally)
- [x] Write `README.md`, `.env.example`, Supabase setup, Pinterest guide, Cloudflare deployment guide, Mobile install guide, Security checklist & Free-tier limitations
