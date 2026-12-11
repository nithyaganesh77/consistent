# DUO — Rise Together: Security & Privacy Architecture

## 1. Non-Negotiable Privacy Guarantees
DUO — Rise Together is engineered from the database up so **friends cannot surveil each other**:
- **Zero Friend Activity Leakage:** There are no endpoints, tables, Realtime subscriptions, or notifications for friend habit completions, wake-up times, timestamps, streaks, online presence, focus sessions, or location.
- **Strict Default Visibility:** Joining a DUO room shares **only** `character_name`, `character_style`, and `customization` (cosmetic appearance). Sharing `level` or `overall_challenge_percent` is `FALSE` by default and requires explicit opt-in in Profile → Privacy.
- **Neutral Partner Animation:** The friend's character only plays neutral idle breathing/blinking animations and never reflects live user actions.
- **Solo Freedom & Clean Exit:** Leaving a DUO room deletes only the user's `room_members` row. All personal habits, XP, character unlocks, vision boards, and reflections remain 100% intact.

## 2. Database & Row Level Security (RLS)
- **RLS Enabled Everywhere:** `ALTER TABLE ... ENABLE ROW LEVEL SECURITY` + `FORCE ROW LEVEL SECURITY` on all 47 tables (42 core + `invite_redemption_attempts`, `user_auth_identities`, `auth_login_attempts`, `pinterest_oauth_connections`, `pinterest_oauth_states`).
- **Ownership Enforcement:** All personal tables enforce `auth.uid() = user_id` across `SELECT`, `INSERT`, `UPDATE`, and `DELETE`.
- **Zero Plaintext Passwords & Zero Email Enumeration:** `user_auth_identities` and `auth_login_attempts` revoke all access from `anon`/`authenticated` (`service_role` only). Passwords are hashed and verified exclusively by Supabase Auth (GoTrue) in cloud mode or salted PBKDF2 (100,000 iterations) in local offline dev mode.
- **No Broad Joins:** Cross-user access is blocked at the table level. Partner cosmetics are read exclusively through the `get_duo_partner_summary()` `SECURITY DEFINER` function, which verifies `room_members` co-membership and masks optional fields per `sharing_preferences`.
- **Anti-IDOR & Economy Integrity:**
  - `xp_transactions`, `coin_transactions`, and `user_achievements` disallow arbitrary client-side `UPDATE`/`DELETE` and validate awards server-side via transactional RPCs with `UNIQUE(user_id, idempotency_key)` to stop duplicate XP farming.
  - Room invite codes are generated with 128-bit entropy (`gen_random_bytes(16)` → 32 hex chars in `0004_remediation_hardening_and_scheduler.sql`), stored only as SHA-256 hashes (`code_hash`), single-use, expire after 24 hours, and are brute-force rate-limited to max 5 failed redemption attempts per user per 15 minutes (`invite_redemption_attempts`).
  - `resolve-pinterest-url` Edge Function enforces strict HTTPS-only port-443 Pinterest domain allowlisting at every redirect hop (blocking IP literals, `localhost`, `.local`, and private networks) with a 5-second timeout to prevent SSRF.
  - `npm audit` verified at **0 vulnerabilities** across all 406 production and development dependencies.
  - Database triggers enforce `<= 2` members per `duo_rooms` row.

## 3. Authentication & Session Security
- Username + password authentication only (Google OAuth removed completely; unique case-insensitive `@username` 3–24 chars via server-only `username-auth` Edge Function mapping to Supabase Auth).
- Brute-force login rate limiting: max 5 failed attempts per username per 15 minutes (server-side in `auth_login_attempts` and client-side in local dev mode), plus registration and recovery request limits.
- Optional account recovery via a user-added, verified recovery email (`sync_verified_recovery_email` trigger updates `user_auth_identities` only after link verification).
- Logout clears Supabase session tokens, purges user-scoped IndexedDB caches, and revokes/deactivates local Web Push subscription bindings if requested.
- Full **Personal Data Export** (JSON download) and **Account Deletion** (cascading delete across DB + private storage objects + Auth user via authenticated Edge Function).

## 4. External Embeds, URL Validation & Content Security Policy (CSP)
- **No Arbitrary Embed HTML:** Users can never submit raw `<script>` or `<iframe>` HTML.
- **Strict URL Allowlisting (`src/lib/urlValidation.ts`):**
  - Pinterest Pins: `^https:\/\/([a-z]{2}\.|www\.)?pinterest\.(com|co\.uk|ca|de|fr|in)\/pin\/[A-Za-z0-9_-]+\/?$`
  - Pinterest Boards: `^https:\/\/([a-z]{2}\.|www\.)?pinterest\.(com|co\.uk|ca|de|fr|in)\/[A-Za-z0-9_-]+\/[A-Za-z0-9_%-]+\/?$`
  - YouTube Videos: Validated `youtube.com/watch?v=` or `youtu.be/` 11-char video IDs rendered via `https://www.youtube-nocookie.com/embed/<id>` only.
- **No Private Data Sent to Pinterest:** Pinterest scripts only receive the public Pin/Board URL—never user IDs, habit names, or personal goals.
- **Privacy Kill-Switch:** Users can enable "Disable external embeds" in Settings to completely block loading `assets.pinterest.com` and YouTube frames, seamlessly falling back to original offline motivational cards.
- **HTTP Security Headers (`public/_headers`):**
  - Strict `Content-Security-Policy` allowing `'self'`, configured Supabase HTTPS/WSS origin, `https://assets.pinterest.com`, `https://widgets.pinterest.com`, `https://*.pinimg.com`, and `https://www.youtube-nocookie.com` (for frames/images), with `object-src 'none'`, `base-uri 'self'`, `frame-ancestors 'none'`.
  - `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy` blocking camera/geolocation/payment unless needed (microphone allowed only on user gesture for Future Me voice notes).

## 5. Private Media Storage Security
- Supabase Storage bucket `private-user-media` is `public = false`.
- Storage RLS enforces folder prefix `(storage.foldername(name))[1] = auth.uid()::text`.
- Media is accessed only via short-lived signed URLs (15-minute expiry).
- Client & bucket-level file type allowlist (`image/jpeg`, `image/png`, `image/webp`, `audio/webm`, `audio/mp4`) and max file size limits (images compressed to ≤ 1.5 MB, audio ≤ 10 MB; combined 500 MB soft budget).

## 6. Secrets Management
- **Client Bundle (`VITE_*`):** Only `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, and `VITE_VAPID_PUBLIC_KEY`.
- **Server-Only (Supabase Edge Function Secrets):** `SUPABASE_SERVICE_ROLE_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`, `CRON_SECRET`. Never committed to Git or bundled into frontend assets.

## 7. Security & Privacy Verification Matrix
1. **Account A & Account B in same DUO room:** Account A sees Account B's character name + appearance only; attempting to query Account B's `habits`, `habit_logs`, `wakeup_logs`, `daily_reflections`, `focus_sessions`, or storage objects returns 0 rows / 403.
2. **Unauthorized Account C (outside room):** Attempting to call `get_duo_partner_summary()` or read room metadata returns empty/denied.
3. **XSS / Injection tests:** Malicious `javascript:` URLs, `<script>` payloads in habit names/captions, and non-Pinterest domains are rejected and safely escaped.
4. **XP Idempotency tests:** Re-submitting completion for the same habit and local date awards XP exactly once; undo reverses exact XP/coin delta.
